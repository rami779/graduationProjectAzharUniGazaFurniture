import re
import uuid
from datetime import timedelta
from decimal import Decimal
from django.db import transaction
from django.db.models import F, Q, Sum
from django.utils import timezone
from .models import (Cart, CartItem, OrderDetail, OrderHeader, OrderStatusHistory, 
                     Product, ProductVariant, ShippingZoneDestination, StockReservation, 
                     SystemSetting, Payment, AuditLog, PaymentEvent, ApplicationDocument, 
                     DesignerApplication, DesignerStatusHistory, Notification, PortfolioItem, 
                     PortfolioMedia, User, Consultation, ConsultationAnswer, 
                     ConsultationStatusHistory, Question, ConsultationFile, ConsultationMessage, 
                     ContactSharingFlag, ModerationAction, ConsultationTerms, TermsAcceptance,
                     DesignerEarning, Refund, CancellationRequest, Dispute, Report)
from .payment_providers import get_provider
import os

CART_TOKEN_RE = re.compile(r'^[A-Za-z0-9-]{16,40}$')


def unit_price(product, variant=None):
    """The price a customer pays for one unit right now."""
    if variant is not None:
        return variant.price
    return product.sale_price if product.sale_price is not None else product.price


def available_stock(product, variant=None):
    """How many units can be sold right now (0 if unavailable)."""
    if product.is_discontinued or product.status != Product.Status.PUBLISHED:
        return 0
    if variant is not None:
        return variant.stock_quantity if variant.is_active else 0
    return product.stock_quantity


def get_request_cart(request, create=False):
    """Logged-in users get their own cart; guests are identified by the X-Cart-Token header."""
    user = request.user
    if user.is_authenticated:
        if create:
            return Cart.objects.get_or_create(user=user)[0]
        return Cart.objects.filter(user=user).first()

    token = request.headers.get('X-Cart-Token', '')
    if not CART_TOKEN_RE.match(token):
        return None
    if create:
        return Cart.objects.get_or_create(session_key=token)[0]
    return Cart.objects.filter(session_key=token).first()


@transaction.atomic
def merge_guest_cart(user, token):
    """Move a guest cart into the user's cart after login. Returns a list of notices."""
    notices = []
    if not CART_TOKEN_RE.match(token or ''):
        return notices
    guest = Cart.objects.filter(session_key=token, user__isnull=True).first()
    if guest is None:
        return notices

    cart, _ = Cart.objects.get_or_create(user=user)
    for item in guest.items.select_related('product', 'variant'):
        existing = cart.items.filter(product=item.product, variant=item.variant).first()
        wanted = item.quantity + (existing.quantity if existing else 0)
        final = min(wanted, available_stock(item.product, item.variant))
        name = item.product.name

        if final <= 0:
            notices.append(f'{name} is no longer available and was not added.')
            continue
        if final < wanted:
            notices.append(f'The quantity of {name} was reduced to {final} because of limited stock.')
        if existing:
            existing.quantity = final
            existing.save(update_fields=['quantity'])
        else:
            CartItem.objects.create(cart=cart, product=item.product,
                                    variant=item.variant, quantity=final)
    guest.delete()
    return notices

class ShippingError(Exception):
    """Shipping can't be calculated. The message is safe to show to customers."""


def cart_weight(cart):
    """Total weight in kg. Variants use the weight of their product."""
    total = Decimal('0')
    for item in cart.items.select_related('product'):
        total += item.product.weight * item.quantity
    return total


def find_zone(country, province=''):
    """A province-specific destination wins over a country-wide one."""
    country = (country or '').strip()
    province = (province or '').strip()
    if not country:
        return None
    base = (ShippingZoneDestination.objects
            .filter(zone__is_active=True, country__iexact=country)
            .select_related('zone'))
    if province:
        match = base.filter(province__iexact=province).first()
        if match:
            return match.zone
    match = base.filter(province='').first()     
    return match.zone if match else None


def calculate_shipping(country, province, total_weight):
    """Returns the zone, bracket and fee, or raises ShippingError (FR-CUS-21)."""
    zone = find_zone(country, province)
    if zone is None:
        raise ShippingError('We do not deliver to this destination yet.')

    brackets = list(zone.brackets.order_by('min_weight'))
    if not brackets:
        raise ShippingError('Shipping is not available for this destination yet.')
    if total_weight > brackets[-1].max_weight:
        raise ShippingError('This order is too heavy to ship in one delivery. '
                            'Please reduce the quantity or contact support.')

    for index, bracket in enumerate(brackets):
        # Upper limit inclusive: 5 kg belongs to the 0-5 bracket, not 5-20.
        above_min = total_weight > bracket.min_weight or (
            index == 0 and total_weight >= bracket.min_weight)
        if above_min and total_weight <= bracket.max_weight:
            return {'zone': zone, 'bracket': bracket, 'fee': bracket.fee,
                    'currency': bracket.currency, 'weight': total_weight}

    raise ShippingError('Shipping is not available for this order.')

def reserved_quantity(product, variant=None, exclude_user=None):
    """Units held by other customers' active, unexpired checkout reservations."""
    held = StockReservation.objects.filter(
        product=product, variant=variant,
        status=StockReservation.Status.ACTIVE, expires_at__gt=timezone.now())
    if exclude_user is not None:
        held = held.exclude(user=exclude_user)
    return held.aggregate(total=Sum('quantity'))['total'] or 0


def sellable_stock(product, variant=None, user=None):
    """Stock this customer can actually buy: real stock minus what others are holding."""
    return max(available_stock(product, variant) - reserved_quantity(product, variant, user), 0)


def build_checkout(user, cart, address, expected_prices=None, expected_shipping_fee=None):
    """
    The checkout summary (FR-CUS-20 to FR-CUS-22). `address` is a dict with country,
    province, city, street_address and postal_code. `expected_*` are the prices the
    customer last saw, used to report anything that changed.
    """
    issues, changes, lines = [], [], []
    subtotal = Decimal('0.00')
    items = list(cart.items
                 .select_related('product', 'variant', 'variant__color', 'variant__material')
                 .order_by('added_at'))

    if not items:
        issues.append({'code': 'empty_cart', 'item_id': None, 'message': 'Your cart is empty.'})

    for item in items:
        product, variant = item.product, item.variant
        name = product.name
        price = unit_price(product, variant)

        if available_stock(product, variant) == 0:
            issues.append({'code': 'unavailable', 'item_id': item.id,
                           'message': f'{name} is no longer available. Please remove it from your cart.'})
        elif item.quantity > sellable_stock(product, variant, user):
            issues.append({'code': 'insufficient_stock', 'item_id': item.id,
                           'message': f'There is not enough stock of {name} for your quantity. '
                                      f'Please reduce it.'})

        old_price = (expected_prices or {}).get(str(item.id))
        if old_price is not None and old_price != price:
            changes.append({'code': 'price_changed', 'item_id': item.id,
                            'old': old_price, 'new': price,
                            'message': f'The price of {name} changed from ${old_price} to ${price}.'})

        line_total = price * item.quantity
        subtotal += line_total
        lines.append({
            'item_id': item.id, 'product_id': product.id,
            'variant_id': variant.id if variant else None,
            'name': name, 'sku': variant.sku if variant else product.sku,
            'quantity': item.quantity, 'unit_price': price, 'line_total': line_total,
        })

    shipping_fee = total = charge = None
    if items:
        try:
            shipping = calculate_shipping(address['country'], address.get('province', ''),
                                          cart_weight(cart))
            shipping_fee = shipping['fee']
            total = subtotal + shipping_fee
            if expected_shipping_fee is not None and expected_shipping_fee != shipping_fee:
                changes.append({'code': 'shipping_changed', 'item_id': None,
                                'old': expected_shipping_fee, 'new': shipping_fee,
                                'message': f'The shipping fee changed from ${expected_shipping_fee} '
                                           f'to ${shipping_fee}.'})
        except ShippingError as error:
            issues.append({'code': 'shipping', 'item_id': None, 'message': str(error)})

    if total is not None:
        charge = {'amount': total, 'currency': Product.Currency.USD.value,
                  'amount_minor': int((total * 100).to_integral_value())}   # cents, for the provider

    return {
        'items': lines,
        'destination': {key: address.get(key, '') for key in
                        ('country', 'province', 'city', 'street_address', 'postal_code')},
        'subtotal': subtotal, 'shipping_fee': shipping_fee, 'total': total,
        'currency': Product.Currency.USD.value, 'charge': charge,
        'issues': issues, 'changes': changes,
        'can_pay': not issues and not changes,
    }

class CheckoutBlocked(Exception):
    """Checkout can't continue. `summary` has the issues and changes to show the customer."""
    def __init__(self, summary):
        super().__init__('Checkout blocked')
        self.summary = summary


def reservation_minutes():
    setting = SystemSetting.objects.filter(setting_key='reservation_minutes').first()
    try:
        return max(int(setting.setting_value), 1) if setting else 15
    except ValueError:
        return 15


def new_order_number():
    return f"ORD-{timezone.now():%Y%m%d}-{uuid.uuid4().hex[:8].upper()}"


def expire_old_reservations():
    return StockReservation.objects.filter(
        status=StockReservation.Status.ACTIVE, expires_at__lte=timezone.now()
    ).update(status=StockReservation.Status.EXPIRED)


def release_reservations(order, status=StockReservation.Status.RELEASED):
    """Give the stock back (used when payment fails). Safe to call twice."""
    return order.stock_reservations.filter(
        status=StockReservation.Status.ACTIVE).update(status=status)


def place_order(user, cart, address, phone, expected_prices, expected_shipping_fee):
    expire_old_reservations()      # committed on its own, so it survives a blocked checkout
    return _place_order(user, cart, address, phone, expected_prices, expected_shipping_fee)


@transaction.atomic
def _place_order(user, cart, address, phone, expected_prices, expected_shipping_fee):
    list(Product.objects.select_for_update().filter(
        pk__in=cart.items.values_list('product_id', flat=True)))
    list(ProductVariant.objects.select_for_update().filter(
        pk__in=[v for v in cart.items.values_list('variant_id', flat=True) if v]))

    summary = build_checkout(user, cart, address, expected_prices, expected_shipping_fee)
    if not phone:
        summary['issues'].append({
            'code': 'phone_required', 'item_id': None,
            'message': 'Please add a phone number so the courier can reach you.'})
        summary['can_pay'] = False
    if not summary['can_pay']:
        raise CheckoutBlocked(summary)

    StockReservation.objects.filter(
        user=user, status=StockReservation.Status.ACTIVE
    ).update(status=StockReservation.Status.RELEASED)

    order = OrderHeader.objects.create(
        order_number=new_order_number(), user=user,
        subtotal=summary['subtotal'], shipping_fee=summary['shipping_fee'],
        total_price=summary['total'], currency=summary['currency'],
        ship_name=(user.get_full_name() or user.username)[:150], ship_phone=phone,
        ship_country=address['country'], ship_province=address['province'],
        ship_city=address['city'], ship_street_address=address['street_address'],
        ship_postal_code=address['postal_code'],
    )
    expires_at = timezone.now() + timedelta(minutes=reservation_minutes())
    for line in summary['items']:
        OrderDetail.objects.create(
            order_header=order, product_id=line['product_id'], variant_id=line['variant_id'],
            product_name=line['name'], sku=line['sku'], quantity=line['quantity'],
            unit_price=line['unit_price'], line_total=line['line_total'])
        StockReservation.objects.create(
            user=user, product_id=line['product_id'], variant_id=line['variant_id'],
            quantity=line['quantity'], expires_at=expires_at, order_header=order)
    OrderStatusHistory.objects.create(
        order_header=order, old_status='', new_status=order.status, changed_by=user)
    return order, expires_at

class PaymentError(Exception):
    """A payment can't be started. The message is safe to show to the customer."""


IDEMPOTENCY_KEY_RE = re.compile(r'^[A-Za-z0-9_-]{8,100}$')


def start_payment(user, order_number, idempotency_key):
    expire_old_reservations()      
    return _start_payment(user, order_number, idempotency_key)


@transaction.atomic
def _start_payment(user, order_number, idempotency_key):
    """
    Create (or return) the pending payment for an order. Returns (payment, created).
    The idempotency key is generated by the client once per payment attempt, so a double
    click or a repeated request gets the same payment back and never a second one.
    """
    if not IDEMPOTENCY_KEY_RE.match(idempotency_key or ''):
        raise PaymentError('Invalid payment key.')

    order = (OrderHeader.objects.select_for_update()
             .filter(order_number=order_number, user=user).first())
    if order is None:
        raise PaymentError('Order not found.')

    existing = Payment.objects.filter(idempotency_key=idempotency_key).first()
    if existing is not None:
        if existing.order_header_id != order.id or existing.user_id != user.id:
            raise PaymentError('Invalid payment request.')
        return existing, False

    if order.payment_status == OrderHeader.PaymentStatus.PAID:
        raise PaymentError('This order is already paid.')
    if order.status != OrderHeader.Status.PENDING:
        raise PaymentError('This order can no longer be paid.')

    # The stock hold must still be alive for every line of the order (FR-CUS-23).
    live = order.stock_reservations.filter(
        status=StockReservation.Status.ACTIVE, expires_at__gt=timezone.now()).count()
    if live != order.items.count():
        raise PaymentError('Your stock reservation has expired. Please go back to checkout.')

    if order.payments.filter(status=Payment.Status.PENDING).exists():
        raise PaymentError('A payment for this order is already in progress.')

    payment, created = Payment.objects.get_or_create(
        idempotency_key=idempotency_key,
        defaults=dict(payment_type=Payment.PaymentType.ORDER, order_header=order, user=user,
                      provider=get_provider().name, amount=order.total_price,
                      currency=order.currency))
    return payment, created

def _deduct_stock(order):
    """Take the sold units out of stock. Never goes below zero."""
    for line in order.items.all():
        if line.variant_id:
            target = ProductVariant.objects.select_for_update().get(pk=line.variant_id)
        else:
            target = Product.objects.select_for_update().get(pk=line.product_id)
        target.stock_quantity = max(target.stock_quantity - line.quantity, 0)
        target.save(update_fields=['stock_quantity'])


def _clear_cart_lines(order):
    """Remove only what was bought, so items added after checkout stay in the cart."""
    cart = Cart.objects.filter(user=order.user).first()
    if cart is None:
        return
    for line in order.items.all():
        cart.items.filter(product_id=line.product_id, variant_id=line.variant_id).delete()


def _settle_order(payment, succeeded):
    order = OrderHeader.objects.select_for_update().get(pk=payment.order_header_id)
    if succeeded:
        order.payment_status = OrderHeader.PaymentStatus.PAID
        _deduct_stock(order)
        order.stock_reservations.filter(
            status__in=[StockReservation.Status.ACTIVE, StockReservation.Status.EXPIRED]
        ).update(status=StockReservation.Status.CONSUMED)
        _clear_cart_lines(order)
        action = 'payment_succeeded'
    else:
        order.payment_status = OrderHeader.PaymentStatus.FAILED
        release_reservations(order)
        action = 'payment_failed'
    order.save(update_fields=['payment_status'])
    return action, {'order': order.order_number, 'amount': str(payment.amount)}


def commission_rate():
    setting = SystemSetting.objects.filter(setting_key='commission_rate').first()
    try:
        rate = Decimal(setting.setting_value) if setting else Decimal('0.10')
    except (ArithmeticError, ValueError):
        rate = Decimal('0.10')
    return min(max(rate, Decimal('0')), Decimal('1'))


def _settle_consultation(payment, succeeded):
    consultation = Consultation.objects.select_for_update().get(pk=payment.consultation_id)
    details = {'consultation': consultation.pk, 'amount': str(payment.amount)}

    if not succeeded:
        consultation.payment_status = Consultation.PaymentStatus.FAILED
        consultation.save(update_fields=['payment_status'])
        return 'consultation_payment_failed', details

    consultation.payment_status = Consultation.PaymentStatus.PAID
    if consultation.status != Consultation.Status.NOT_CONFIRMED:
        # Paid after the consultation was cancelled: do not confirm it, ask for a refund instead.
        consultation.save(update_fields=['payment_status'])
        Refund.objects.create(payment=payment, amount=payment.amount,
                              currency=payment.currency, requested_by=payment.user)
        return 'consultation_payment_unconfirmed', details

    previous = consultation.status
    consultation.status = Consultation.Status.CONFIRMED
    consultation.confirmed_at = timezone.now()
    consultation.save(update_fields=['payment_status', 'status', 'confirmed_at'])
    ConsultationStatusHistory.objects.create(
        consultation=consultation, old_status=previous, new_status=consultation.status,
        changed_by=payment.user)

    commission = (payment.amount * commission_rate()).quantize(Decimal('0.01'))
    DesignerEarning.objects.create(
        consultation=consultation, payment=payment, designer=consultation.designer,
        gross_amount=payment.amount, commission_amount=commission,
        net_amount=payment.amount - commission, currency=payment.currency,
        status=DesignerEarning.Status.PENDING)
    _notify(consultation.designer, 'consultation_confirmed',
            'A consultation was paid and confirmed.', 'Consultation', consultation.pk)
    _notify(consultation.customer, 'consultation_confirmed',
            'Your consultation is confirmed.', 'Consultation', consultation.pk)
    return 'consultation_payment_succeeded', details


@transaction.atomic
def confirm_payment(payment_id, result):
    """
    Apply a provider result to a payment. Safe to call any number of times with the same
    result: the second call changes nothing (duplicate callbacks, double clicks).
    """
    payment = Payment.objects.select_for_update().get(pk=payment_id)
    if payment.status != Payment.Status.PENDING:
        return payment                                   

    _, is_new_event = PaymentEvent.objects.get_or_create(
        provider_event_id=result.event_id,
        defaults=dict(
            payment=payment, event_type=f'payment.{result.status}',
            payload={'status': result.status, 'transaction_id': result.transaction_id, 'failure_reason': result.failure_reason}))  
    if not is_new_event:
        return payment

    succeeded = result.status == 'succeeded'
    payment.provider_transaction_id = result.transaction_id
    if succeeded:
        payment.status = Payment.Status.SUCCEEDED
        payment.paid_at = timezone.now()
    else:
        payment.status = Payment.Status.FAILED
        payment.failure_reason = result.failure_reason[:255]

    if payment.payment_type == Payment.PaymentType.CONSULTATION:
        action, details = _settle_consultation(payment, succeeded)
    else:
        action, details = _settle_order(payment, succeeded)

    payment.save()
    AuditLog.objects.create(actor=payment.user, action=action, target_type='Payment', target_id=payment.pk, details=details)
    return payment


def pay_order(user, order_number, idempotency_key, card):
    """Charge the card for an order. Raises CardError or PaymentError (both safe to show)."""
    provider = get_provider()
    provider.validate_card(card)     
    payment, _ = start_payment(user, order_number, idempotency_key)
    if payment.status != Payment.Status.PENDING:
        return payment               

    result = provider.charge(int((payment.amount * 100).to_integral_value()),
                             payment.currency, card, payment.idempotency_key)
    return confirm_payment(payment.pk, result)

def order_weight(order):
    return sum((line.product.weight * line.quantity
                for line in order.items.select_related('product')), Decimal('0'))


def retry_order(user, order_number):
    expire_old_reservations()   
    return _retry_order(user, order_number)


@transaction.atomic
def _retry_order(user, order_number):
    """
    Put the stock hold back on an unpaid order so the customer can pay again.
    Returns (order, reserved_until). Raises PaymentError if the order can't be paid as it is.
    """
    order = (OrderHeader.objects.select_for_update()
             .filter(order_number=order_number, user=user).first())
    if order is None:
        raise PaymentError('Order not found.')
    if order.payment_status == OrderHeader.PaymentStatus.PAID:
        raise PaymentError('This order is already paid.')
    if order.status != OrderHeader.Status.PENDING:
        raise PaymentError('This order can no longer be paid.')
    if order.payments.filter(status=Payment.Status.PENDING).exists():
        raise PaymentError('A payment for this order is already in progress.')

    items = list(order.items.select_related('product', 'variant'))

    live = list(order.stock_reservations.filter(
        status=StockReservation.Status.ACTIVE, expires_at__gt=timezone.now()))
    if len(live) == len(items):
        return order, max(r.expires_at for r in live)

    list(Product.objects.select_for_update().filter(pk__in=[i.product_id for i in items]))
    list(ProductVariant.objects.select_for_update().filter(
        pk__in=[i.variant_id for i in items if i.variant_id]))

    problems = []
    for line in items:
        product, variant = line.product, line.variant
        if available_stock(product, variant) == 0:
            problems.append(f'{line.product_name} is no longer available.')
            continue
        if line.quantity > sellable_stock(product, variant, user):
            problems.append(f'There is not enough stock of {line.product_name}.')
        if unit_price(product, variant) != line.unit_price:
            problems.append(f'The price of {line.product_name} changed.')
    try:
        fee = calculate_shipping(order.ship_country, order.ship_province,
                                 order_weight(order))['fee']
        if fee != order.shipping_fee:
            problems.append('The shipping fee changed.')
    except ShippingError as error:
        problems.append(str(error))
    if problems:
        raise PaymentError(' '.join(problems) + ' Please go back to checkout.')

    StockReservation.objects.filter(
        user=user, status=StockReservation.Status.ACTIVE
    ).update(status=StockReservation.Status.RELEASED)
    expires_at = timezone.now() + timedelta(minutes=reservation_minutes())
    for line in items:
        StockReservation.objects.create(
            user=user, product_id=line.product_id, variant_id=line.variant_id,
            quantity=line.quantity, expires_at=expires_at, order_header=order)
    order.payment_status = OrderHeader.PaymentStatus.PENDING
    order.save(update_fields=['payment_status'])
    return order, expires_at

class ApplicationError(Exception):
    """The application can't be submitted. The message is safe to show to the customer."""


@transaction.atomic
def submit_designer_application(user, professional_info, years_experience, identity_files, qualification_files):
    locked = user.__class__.objects.select_for_update().get(pk=user.pk)
    if (locked.role != locked.Role.CUSTOMER or locked.status != locked.Status.ACTIVE
            or locked.designer_status != locked.DesignerStatus.NONE):
        raise ApplicationError('Your account cannot apply as a designer.')
    if locked.designer_applications.filter(status=DesignerApplication.Status.PENDING).exists():
        raise ApplicationError('You already have an application under review.')

    application = DesignerApplication.objects.create(
        user=locked, professional_info=professional_info, years_experience=years_experience)
    for kind, files in ((ApplicationDocument.DocumentType.IDENTITY, identity_files),
                        (ApplicationDocument.DocumentType.QUALIFICATION, qualification_files)):
        for upload in files:
            ApplicationDocument.objects.create(
                application=application, document_type=kind, file=upload,
                original_name=(upload.name or '')[:255])

    AuditLog.objects.create(
        actor=locked, action='designer_application_submitted',
        target_type='DesignerApplication', target_id=application.pk)
    return application

@transaction.atomic
def decide_application(admin, application_id, decision, reason=''):
    """Approve or reject a pending application and log who decided"""
    application = (DesignerApplication.objects.select_for_update().filter(pk=application_id).first())
    if application is None:
        raise ApplicationError('Application not found.')
    if application.status != DesignerApplication.Status.PENDING:
        raise ApplicationError('This application has already been decided.')

    applicant = application.user.__class__.objects.select_for_update().get(pk=application.user_id)
    application.reviewed_by = admin
    application.reviewed_at = timezone.now()

    if decision == 'approve':
        if (applicant.status != applicant.Status.ACTIVE
                or applicant.designer_status != applicant.DesignerStatus.NONE):
            raise ApplicationError('The applicant can no longer become a designer.')
        application.status = DesignerApplication.Status.APPROVED
        applicant.designer_status = applicant.DesignerStatus.APPROVED    
        applicant.years_experience = application.years_experience       
        applicant.save(update_fields=['designer_status', 'years_experience'])
        DesignerStatusHistory.objects.create(
            user=applicant, action=DesignerStatusHistory.Action.APPROVED, admin=admin)
        action = 'designer_application_approved'
    else:
        reason = (reason or '').strip()
        if not reason:
            raise ApplicationError('A rejection reason is required.')
        application.status = DesignerApplication.Status.REJECTED
        application.rejection_reason = reason
        action = 'designer_application_rejected'

    application.save()
    AuditLog.objects.create(
        actor=admin, action=action, target_type='DesignerApplication',
        target_id=application.pk, details={'applicant_id': applicant.pk})
    return application

def profile_missing(user, overrides=None):
    """What a designer still has to add before the profile can be published."""
    overrides = overrides or {}

    def current(name):
        return overrides[name] if name in overrides else getattr(user, name)

    missing = []
    if not user.get_full_name().strip():
        missing.append('your name')
    if not current('designer_photo'):
        missing.append('a profile photo')
    if not (current('professional_title') or '').strip():
        missing.append('a professional title')
    if not (current('designer_about') or '').strip():
        missing.append('an about section')
    if current('years_experience') is None:
        missing.append('years of experience')
    specializations = (overrides['specializations'] if 'specializations' in overrides
                       else user.specializations.all())
    if len(specializations) == 0:
        missing.append('at least one specialization')
    styles = overrides['styles'] if 'styles' in overrides else user.styles.all()
    if len(styles) == 0:
        missing.append('at least one design style')
    if not user.availability_slots.exists():
        missing.append('at least one weekly availability slot')
    return missing

class DesignerAdminError(Exception):
    """An admin action on a designer can't be done. The message is safe to show."""


def _clip(value, limit=500):
    value = '' if value is None else str(value)
    return value if len(value) <= limit else value[:limit] + '...'


def _require_reason(reason, message='A reason is required.'):
    reason = (reason or '').strip()
    if not reason:
        raise DesignerAdminError(message)
    return reason


def _lock_designer(designer_id):
    designer = User.objects.select_for_update().filter(
        pk=designer_id,
        designer_status__in=[User.DesignerStatus.APPROVED, User.DesignerStatus.SUSPENDED]).first()
    if designer is None:
        raise DesignerAdminError('Designer not found.')
    return designer


def _notify(user, kind, message, related_type='', related_id=None,
            severity=Notification.Severity.ROUTINE):
    Notification.objects.create(
        recipient=user, notification_type=kind, severity=severity,
        message=message[:255], related_type=related_type, related_id=related_id)


@transaction.atomic
def suspend_designer(admin, designer_id, reason):
    """Deliberately does not touch consultations, payments or refunds (FR-ADM-10)."""
    reason = _require_reason(reason, 'A reason is required to suspend a designer.')
    designer = _lock_designer(designer_id)
    if designer.designer_status == User.DesignerStatus.SUSPENDED:
        raise DesignerAdminError('This designer is already suspended.')
    designer.designer_status = User.DesignerStatus.SUSPENDED
    designer.save(update_fields=['designer_status'])
    DesignerStatusHistory.objects.create(
        user=designer, action=DesignerStatusHistory.Action.SUSPENDED, reason=reason, admin=admin)
    AuditLog.objects.create(
        actor=admin, action='designer_suspended', target_type='User',
        target_id=designer.pk, details={'reason': _clip(reason)})
    _notify(designer, 'designer_suspended',
            'Your designer account has been suspended. Please contact support.',
            'User', designer.pk, Notification.Severity.URGENT)
    return designer


@transaction.atomic
def reinstate_designer(admin, designer_id, note=''):
    designer = _lock_designer(designer_id)
    if designer.designer_status != User.DesignerStatus.SUSPENDED:
        raise DesignerAdminError('This designer is not suspended.')
    designer.designer_status = User.DesignerStatus.APPROVED     # back to their approval status
    designer.save(update_fields=['designer_status'])
    DesignerStatusHistory.objects.create(
        user=designer, action=DesignerStatusHistory.Action.REINSTATED,
        reason=(note or '').strip(), admin=admin)
    AuditLog.objects.create(
        actor=admin, action='designer_reinstated', target_type='User',
        target_id=designer.pk, details={'note': _clip(note)})
    _notify(designer, 'designer_reinstated', 'Your designer account has been reinstated.',
            'User', designer.pk)
    return designer


@transaction.atomic
def set_designer_verified(admin, designer_id, verified, reason=''):
    designer = _lock_designer(designer_id)
    if not verified:
        reason = _require_reason(reason, 'A reason is required to remove the verified badge.')
    if designer.is_verified == verified:
        return designer
    designer.is_verified = verified
    designer.save(update_fields=['is_verified'])
    AuditLog.objects.create(
        actor=admin, action='designer_verified' if verified else 'designer_unverified',
        target_type='User', target_id=designer.pk, details={'reason': _clip(reason)})
    return designer


@transaction.atomic
def moderate_designer_profile(admin, designer_id, changes, reason):
    reason = _require_reason(reason, 'A reason is required to change a designer profile.')
    designer = _lock_designer(designer_id)
    previous = {}
    for field in ('professional_title', 'designer_about'):
        if field in changes and changes[field] != getattr(designer, field):
            previous[field] = _clip(getattr(designer, field))
            setattr(designer, field, changes[field])
    if changes.get('remove_photo') and designer.designer_photo:
        storage, old_name = designer.designer_photo.storage, designer.designer_photo.name
        previous['designer_photo'] = old_name
        designer.designer_photo = ''
        transaction.on_commit(lambda: storage.delete(old_name))
    # A published profile needs a photo, so removing it also unpublishes the profile.
    if (changes.get('unpublish') or 'designer_photo' in previous) and designer.is_profile_published:
        previous['is_profile_published'] = True
        designer.is_profile_published = False
    if not previous:
        raise DesignerAdminError('Nothing to change.')
    designer.save()
    AuditLog.objects.create(
        actor=admin, action='designer_profile_moderated', target_type='User',
        target_id=designer.pk, details={'reason': _clip(reason), 'previous': previous})
    _notify(designer, 'profile_moderated',
            'An administrator changed your designer profile. Please review it.', 'User', designer.pk)
    return designer


@transaction.atomic
def moderate_portfolio_item(admin, item_id, action, reason='', changes=None):
    changes = changes or {}
    item = (PortfolioItem.objects.select_for_update().select_related('user')
            .filter(pk=item_id).first())
    if item is None:
        raise DesignerAdminError('Project not found.')
    previous = {}
    title = item.title[:80]

    if action == 'remove':
        reason = _require_reason(reason, 'A reason is required to remove a project.')
        if item.status == PortfolioItem.Status.REMOVED:
            raise DesignerAdminError('This project is already removed.')
        previous['status'] = item.status
        item.status = PortfolioItem.Status.REMOVED
        log_action, notice = 'portfolio_item_removed', f"Your project '{title}' was removed by an administrator."
    elif action == 'restore':
        if item.status != PortfolioItem.Status.REMOVED:
            raise DesignerAdminError('This project is not removed.')
        previous['status'] = item.status
        item.status = PortfolioItem.Status.DRAFT
        log_action, notice = 'portfolio_item_restored', f"Your project '{title}' was restored as a draft."
    elif action == 'edit':
        reason = _require_reason(reason, 'A reason is required to edit a project.')
        if item.status == PortfolioItem.Status.REMOVED:
            raise DesignerAdminError('Restore this project before editing it.')
        for field in ('title', 'description'):
            if field in changes and changes[field] != getattr(item, field):
                previous[field] = _clip(getattr(item, field))
                setattr(item, field, changes[field])
        if not previous:
            raise DesignerAdminError('Nothing to change.')
        log_action, notice = 'portfolio_item_edited', f"An administrator edited your project '{title}'."
    else:
        raise DesignerAdminError('Unknown action.')

    item.save()
    AuditLog.objects.create(
        actor=admin, action=log_action, target_type='PortfolioItem', target_id=item.pk,
        details={'reason': _clip(reason), 'previous': previous})
    _notify(item.user, log_action, notice, 'PortfolioItem', item.pk)
    return item


@transaction.atomic
def remove_portfolio_media(admin, media_id, reason):
    reason = _require_reason(reason, 'A reason is required to remove an image.')
    media = (PortfolioMedia.objects.select_related('portfolio_item__user')
             .filter(pk=media_id).first())
    if media is None:
        raise DesignerAdminError('Image not found.')
    item = media.portfolio_item
    storage, name = media.file.storage, media.file.name
    media.delete()
    transaction.on_commit(lambda: storage.delete(name))
    unpublished = False
    if item.status == PortfolioItem.Status.PUBLISHED and not item.media.exists():
        item.status = PortfolioItem.Status.DRAFT        # a published project needs an image
        item.save(update_fields=['status'])
        unpublished = True
    AuditLog.objects.create(
        actor=admin, action='portfolio_media_removed', target_type='PortfolioItem',
        target_id=item.pk, details={'reason': _clip(reason), 'project_unpublished': unpublished})
    _notify(item.user, 'portfolio_media_removed',
            f"An image was removed from your project '{item.title[:80]}' by an administrator.",
            'PortfolioItem', item.pk)
    return item

class ConsultationError(Exception):
    """A consultation request can't be made. The message is safe to show to the customer."""


class IntakeAnswersInvalid(Exception):
    def __init__(self, errors):
        super().__init__('Invalid answers')
        self.errors = errors          

def available_designers():
    """Approved, active designers with a published profile: the only ones customers can see or book."""
    return User.objects.filter(designer_status=User.DesignerStatus.APPROVED,
                               status=User.Status.ACTIVE, is_profile_published=True)


def active_questions():
    return Question.objects.filter(is_active=True).prefetch_related('options').order_by('sort_order', 'id')


def clean_intake_answers(raw_answers):
    """Check the answers against the questions. Returns (rows, errors)."""
    questions = list(active_questions())
    known = {q.id: q for q in questions}
    given, errors = {}, {}
    for entry in raw_answers:
        qid = entry['question']
        if qid not in known:
            errors[str(qid)] = 'Unknown question.'
        elif qid in given:
            errors[str(qid)] = 'This question was answered more than once.'
        else:
            given[qid] = entry
    chosen = {opt for entry in given.values() for opt in entry.get('options', [])}

    rows = []
    for q in questions:
        entry = given.get(q.id)
        key = str(q.id)
        if q.shown_if_option_id is not None and q.shown_if_option_id not in chosen:
            if entry is not None:
                errors[key] = 'This question does not apply.'
            continue
        options = list(dict.fromkeys((entry or {}).get('options', [])))
        text = ((entry or {}).get('text') or '').strip()

        if q.question_type == Question.QuestionType.TEXT:
            if options:
                errors[key] = 'This question takes a written answer.'
            elif not text:
                if q.is_required:
                    errors[key] = 'This question is required.'
            elif len(text) > q.max_length:
                errors[key] = f'Please keep this answer under {q.max_length} characters.'
            else:
                rows.append({'question': q, 'text': text})
            continue

        if text:
            errors[key] = 'This question takes selected options.'
        elif not options:
            if q.is_required:
                errors[key] = 'This question is required.'
        else:
            by_id = {o.id: o for o in q.options.all()}
            if any(o not in by_id for o in options):
                errors[key] = 'Choose from the listed options.'
                continue
            single = q.question_type == Question.QuestionType.SINGLE
            minimum = 1 if single else q.min_choices
            maximum = 1 if single else q.max_choices
            if minimum == maximum and len(options) != minimum:
                errors[key] = f'Please choose exactly {minimum}.'
            elif len(options) < minimum:
                errors[key] = f'Please choose at least {minimum}.'
            elif maximum is not None and len(options) > maximum:
                errors[key] = f'Please choose at most {maximum}.'
            else:
                selected = [by_id[o] for o in options]
                exclusive = next((o for o in selected if o.is_exclusive), None)
                if exclusive and len(selected) > 1:
                    errors[key] = f'"{exclusive.text}" cannot be combined with other options.'
                else:
                    rows.extend({'question': q, 'text': o.text, 'option': o} for o in selected)
    return rows, errors


@transaction.atomic
def create_consultation_request(customer, designer_id, raw_answers):
    """FR-CUS-38/39: no charge, status Not confirmed."""
    locked = customer.__class__.objects.select_for_update().get(pk=customer.pk)
    if locked.role != locked.Role.CUSTOMER or locked.status != locked.Status.ACTIVE:
        raise ConsultationError('Your account cannot request consultations.')
    if designer_id == locked.pk:
        raise ConsultationError('You cannot request a consultation from yourself.')
    designer = available_designers().filter(pk=designer_id).first()
    if designer is None:
        raise ConsultationError('This designer is currently not available for new consultations.')
    if Consultation.objects.filter(customer=locked, designer=designer,
                                   status=Consultation.Status.NOT_CONFIRMED).exists():
        raise ConsultationError('You already have an open request with this designer.')

    rows, errors = clean_intake_answers(raw_answers)
    if errors:
        raise IntakeAnswersInvalid(errors)

    consultation = Consultation.objects.create(customer=locked, designer=designer)
    ConsultationAnswer.objects.bulk_create([
        ConsultationAnswer(
            consultation=consultation, question=row['question'], answer_option=row.get('option'),
            answer_text=row['text'],             
            question_text_snapshot=row['question'].text[:255])
        for row in rows])
    ConsultationStatusHistory.objects.create(
        consultation=consultation, old_status='', new_status=consultation.status, changed_by=locked)
    AuditLog.objects.create(
        actor=locked, action='consultation_requested', target_type='Consultation',
        target_id=consultation.pk, details={'designer_id': designer.pk})
    _notify(designer, 'consultation_requested', 'You have a new consultation request.',
            'Consultation', consultation.pk)
    return consultation

CONTACT_NOTICE = ('Please keep communication on the platform. '
                  'Messages that share contact details may be reviewed by our team.')
MAX_FILES_PER_CONSULTATION = 30


class MessagingError(Exception):
    """A message or file can't be sent. The message is safe to show."""


class MessagingBlocked(Exception):
    def __init__(self, state):
        super().__init__(state['message'])
        self.state = state


RESTRICTING_ACTIONS = (ModerationAction.ActionType.MESSAGING_RESTRICTION,
                       ModerationAction.ActionType.TEMPORARY_SUSPENSION)


def active_restriction(user):
    """The restriction that currently stops this user from sending, if any."""
    return (ModerationAction.objects
            .filter(target_user=user, action_type__in=RESTRICTING_ACTIONS)
            .filter(Q(expires_at__isnull=True) | Q(expires_at__gt=timezone.now()))
            .order_by(F('expires_at').desc(nulls_first=True))     # an open-ended one wins
            .first())


def participant_consultation(user, consultation_id):
    consultation = (Consultation.objects.select_related('customer', 'designer')
                    .filter(pk=consultation_id)
                    .filter(Q(customer=user) | Q(designer=user)).first())
    if consultation is None:
        raise MessagingError('Consultation not found.')      # outsiders can't tell it exists 
    return consultation


def messaging_state(user, consultation):
    """Can this user add messages or files right now? Shown to the customer."""
    if consultation.status == Consultation.Status.CANCELLED:
        return {'allowed': False, 'reason': 'cancelled', 'until': None,
                'message': 'This consultation was cancelled, so nothing new can be added.'}
    restriction = active_restriction(user)
    if restriction:
        until = restriction.expires_at
        when = f' until {until:%Y-%m-%d %H:%M} UTC' if until else ''
        return {'allowed': False, 'reason': 'restricted', 'until': until,
                'message': f'Your messaging is restricted{when}. '
                           'Please contact support if you think this is a mistake.'}
    return {'allowed': True, 'reason': None, 'until': None, 'message': ''}


EMAIL_RE = re.compile(r'[\w.+-]+@[\w-]+(?:\.[\w-]+)+')
URL_RE = re.compile(r'(?i)(?:https?://|www\.)\S+'
                    r'|\b[a-z0-9-]{2,}\.(?:com|net|org|io|me|co|ps|app|ly|link|info|biz|xyz)\b')
PHONE_RE = re.compile(r'(?<!\d)(?:\+|00)?\d(?:[\s().-]?\d){8,}(?!\d)')      # 9 or more digits
HANDLE_RE = re.compile(r'(?<![\w@.])@[A-Za-z0-9_.]{3,30}')
# Arabic-Indic and Persian digits are read as normal digits.
DIGITS = {**{0x0660 + i: str(i) for i in range(10)}, **{0x06F0 + i: str(i) for i in range(10)}}


def find_contact_sharing(body):
    """Which contact-sharing rules a message matches. A simple pattern check, not a verdict."""
    text = body.translate(DIGITS)
    rules = []
    if EMAIL_RE.search(text):
        rules.append('email')
    remainder = EMAIL_RE.sub(' ', text)           # the domain in an email is not a separate link
    if URL_RE.search(remainder):
        rules.append('link')
    if PHONE_RE.search(text):
        rules.append('phone_number')
    if HANDLE_RE.search(remainder):
        rules.append('social_handle')
    return rules


@transaction.atomic
def send_message(user, consultation_id, body):
    consultation = participant_consultation(user, consultation_id)
    state = messaging_state(user, consultation)
    if not state['allowed']:
        raise MessagingBlocked(state)
    body = (body or '').strip()
    if not body:
        raise MessagingError('Please write a message.')
    message = ConsultationMessage.objects.create(consultation=consultation, sender=user, body=body)
    rules = find_contact_sharing(body)
    for rule in rules:                           
        ContactSharingFlag.objects.create(message=message, rule_matched=rule)
    return message, rules


@transaction.atomic
def add_consultation_files(user, consultation_id, uploads):
    consultation = participant_consultation(user, consultation_id)
    state = messaging_state(user, consultation)
    if not state['allowed']:
        raise MessagingBlocked(state)
    if consultation.files.count() + len(uploads) > MAX_FILES_PER_CONSULTATION:
        raise MessagingError(
            f'A consultation can hold at most {MAX_FILES_PER_CONSULTATION} files.')
    created = []
    for upload in uploads:
        extension = os.path.splitext((upload.name or '').lower())[1].lstrip('.')
        created.append(ConsultationFile.objects.create(
            consultation=consultation, uploader=user, file=upload,
            file_name=(upload.name or '')[:255], file_type=extension, file_size=upload.size))
    return created

class TermsError(Exception):
    """The terms can't be proposed or accepted. The message is safe to show."""


MAX_TERMS_VERSIONS = 20


def _terms_consultation(user, consultation_id):
    try:
        consultation = participant_consultation(user, consultation_id)
    except MessagingError:
        raise TermsError('Consultation not found.')
    return Consultation.objects.select_for_update().get(pk=consultation.pk)


def _ensure_terms_open(consultation):
    if consultation.status == Consultation.Status.CANCELLED:
        raise TermsError('This consultation was cancelled.')
    if consultation.status != Consultation.Status.NOT_CONFIRMED:
        raise TermsError('The consultation is already confirmed, so the terms can no longer be changed.')


def current_terms(consultation):
    return (consultation.terms.exclude(status=ConsultationTerms.Status.SUPERSEDED).order_by('-version_number').first())


@transaction.atomic
def propose_terms(user, consultation_id, data):
    consultation = _terms_consultation(user, consultation_id)
    if consultation.designer_id != user.id:
        raise TermsError('Only the designer can propose the terms.')
    _ensure_terms_open(consultation)
    if consultation.designer_response != Consultation.DesignerResponse.ACCEPTED:
        raise TermsError('Please accept the consultation request before proposing terms.')
    if consultation.payments.filter(status=Payment.Status.PENDING).exists():
        raise TermsError('A payment is in progress, so the terms cannot be changed right now.')

    cleaned = {
        'price': data['price'], 'currency': data['currency'],
        'scope': data['scope'].strip(), 'duration': data['duration'].strip(),
        'deliverables': data['deliverables'].strip(),
        'scheduling_details': data.get('scheduling_details', '').strip(),
    }
    current = current_terms(consultation)
    if current and all(getattr(current, key) == value for key, value in cleaned.items()):
        raise TermsError('These terms are the same as the current version.')
    latest = consultation.terms.order_by('-version_number').first()
    number = latest.version_number + 1 if latest else 1
    if number > MAX_TERMS_VERSIONS:
        raise TermsError('Too many revisions. Please agree on the terms in the messages first.')

    consultation.terms.exclude(
        status=ConsultationTerms.Status.SUPERSEDED).update(status=ConsultationTerms.Status.SUPERSEDED)
    terms = ConsultationTerms.objects.create(
        consultation=consultation, version_number=number, proposed_by=user, **cleaned)
    TermsAcceptance.objects.create(terms=terms, user=user)    
    AuditLog.objects.create(
        actor=user, action='consultation_terms_proposed', target_type='Consultation',
        target_id=consultation.pk, details={'version': number})
    _notify(consultation.customer, 'consultation_terms_proposed',
            'The designer proposed consultation terms for you to review.',
            'Consultation', consultation.pk)
    return terms


@transaction.atomic
def accept_terms(user, consultation_id, version_number):
    consultation = _terms_consultation(user, consultation_id)
    _ensure_terms_open(consultation)
    terms = current_terms(consultation)
    if terms is None:
        raise TermsError('No terms have been proposed yet.')
    if version_number != terms.version_number:        
        raise TermsError('These terms have changed. Please review the latest version before accepting.')

    _, created = TermsAcceptance.objects.get_or_create(terms=terms, user=user)
    if created:
        AuditLog.objects.create(
            actor=user, action='consultation_terms_accepted', target_type='Consultation',
            target_id=consultation.pk, details={'version': terms.version_number})
        other = consultation.designer if user.id == consultation.customer_id else consultation.customer
        _notify(other, 'consultation_terms_accepted', 'The other party accepted the consultation terms.',
                'Consultation', consultation.pk)
    accepted = set(terms.acceptances.values_list('user_id', flat=True))
    if ({consultation.customer_id, consultation.designer_id} <= accepted
            and terms.status != ConsultationTerms.Status.ACCEPTED):
        terms.status = ConsultationTerms.Status.ACCEPTED
        terms.save(update_fields=['status'])
        AuditLog.objects.create(
            actor=user, action='consultation_terms_agreed', target_type='Consultation',
            target_id=consultation.pk, details={'version': terms.version_number})
    return terms


def terms_overview(consultation):
    """Returns (current terms, older versions, who still has to accept, whether payment can start)."""
    all_terms = list(consultation.terms.select_related('proposed_by').prefetch_related('acceptances').order_by('-version_number'))
    current = next((t for t in all_terms if t.status != ConsultationTerms.Status.SUPERSEDED), None)
    history = [t for t in all_terms if t is not current]
    awaiting, payable = [], False
    if current is not None:
        accepted = {a.user_id for a in current.acceptances.all()}
        awaiting = [role for role, uid in (('customer', consultation.customer_id), ('designer', consultation.designer_id))
                    if uid not in accepted]
        payable = not awaiting and consultation.status == Consultation.Status.NOT_CONFIRMED
    return current, history, awaiting, payable

def payment_blocker(consultation):
    """Why this consultation can't be paid right now, or None. Also returns the current terms."""
    if consultation.status == Consultation.Status.CANCELLED:
        return 'This consultation was cancelled.', None
    if (consultation.status != Consultation.Status.NOT_CONFIRMED
            or consultation.payment_status == Consultation.PaymentStatus.PAID):
        return 'This consultation is already paid and confirmed.', None
    current, _history, awaiting, _payable = terms_overview(consultation)
    if current is None:
        return 'The designer has not proposed terms yet.', None
    if awaiting:
        return 'Both sides must accept the current terms before payment.', current
    if consultation.payments.filter(status=Payment.Status.PENDING).exists():
        return 'A payment for this consultation is already in progress.', current
    return None, current


def consultation_payment_info(consultation):
    """What the customer sees before paying: the exact amount and currency."""
    reason, current = payment_blocker(consultation)
    attempts = [{'status': p.status, 'failure_reason': p.failure_reason,
                 'created_at': p.created_at, 'paid_at': p.paid_at}
                for p in consultation.payments.order_by('-created_at', '-id')]
    return {'payable': reason is None, 'blocked_reason': reason,
            'amount': current.price if current else None,
            'currency': current.currency if current else None,
            'terms_version': current.version_number if current else None,
            'payment_status': consultation.payment_status, 'attempts': attempts}


@transaction.atomic
def start_consultation_payment(user, consultation_id, idempotency_key, terms_version):
    """Create (or return) the pending payment. Returns (payment, created)."""
    if not IDEMPOTENCY_KEY_RE.match(idempotency_key or ''):
        raise PaymentError('Invalid payment key.')
    try:
        consultation = participant_consultation(user, consultation_id)
    except MessagingError:
        raise PaymentError('Consultation not found.')
    if consultation.customer_id != user.id:
        raise PaymentError('Only the customer can pay.')
    consultation = Consultation.objects.select_for_update().get(pk=consultation.pk)

    existing = Payment.objects.filter(idempotency_key=idempotency_key).first()
    if existing is not None:                
        if existing.consultation_id != consultation.id or existing.user_id != user.id:
            raise PaymentError('Invalid payment request.')
        return existing, False

    reason, terms = payment_blocker(consultation)
    if reason:
        raise PaymentError(reason)
    if terms_version != terms.version_number:   
        raise PaymentError('These terms have changed. Please review the latest version before paying.')

    payment = Payment.objects.create(
        payment_type=Payment.PaymentType.CONSULTATION, consultation=consultation, user=user,
        provider=get_provider().name, amount=terms.price, currency=terms.currency,
        terms=terms, idempotency_key=idempotency_key)
    Consultation.objects.filter(pk=consultation.pk).update(
        payment_status=Consultation.PaymentStatus.PENDING)
    return payment, True


def pay_consultation(user, consultation_id, idempotency_key, terms_version, card):
    """Charge the card for a consultation. Raises CardError or PaymentError (safe to show)."""
    provider = get_provider()
    provider.validate_card(card)              
    payment, _ = start_consultation_payment(user, consultation_id, idempotency_key, terms_version)
    if payment.status != Payment.Status.PENDING:
        return payment                        
    result = provider.charge(int((payment.amount * 100).to_integral_value()), payment.currency, card, payment.idempotency_key)
    return confirm_payment(payment.pk, result)

@transaction.atomic
def respond_to_consultation(user, consultation_id, decision, reason=''):
    """The designer accepts or declines a request. Final, and only possible once."""
    try:
        participant = participant_consultation(user, consultation_id)
    except MessagingError:
        raise ConsultationError('Consultation not found.')
    if participant.designer_id != user.id:
        raise ConsultationError('Only the designer can respond to this request.')
    designer = participant.designer                       # read fresh from the database
    consultation = Consultation.objects.select_for_update().get(pk=participant.pk)

    if consultation.status != Consultation.Status.NOT_CONFIRMED:
        raise ConsultationError('This request can no longer be answered.')
    if consultation.designer_response != Consultation.DesignerResponse.PENDING:
        raise ConsultationError('You have already responded to this request.')

    consultation.responded_at = timezone.now()
    if decision == 'accept':
        if (designer.designer_status != User.DesignerStatus.APPROVED
                or designer.status != User.Status.ACTIVE):
            raise ConsultationError('Your designer account cannot accept new requests right now.')
        consultation.designer_response = Consultation.DesignerResponse.ACCEPTED
        consultation.save(update_fields=['designer_response', 'responded_at'])
        action, message = 'consultation_accepted', 'Your consultation request was accepted.'
    else:
        previous = consultation.status
        consultation.designer_response = Consultation.DesignerResponse.DECLINED
        consultation.decline_reason = (reason or '').strip()[:500]
        consultation.status = Consultation.Status.CANCELLED
        consultation.save(update_fields=['designer_response', 'decline_reason', 'status', 'responded_at'])
        ConsultationStatusHistory.objects.create(
            consultation=consultation, old_status=previous,
            new_status=consultation.status, changed_by=user)
        action, message = 'consultation_declined', 'Your consultation request was declined.'

    AuditLog.objects.create(actor=user, action=action, target_type='Consultation', target_id=consultation.pk)
    _notify(consultation.customer, action, message, 'Consultation', consultation.pk)
    return consultation

REFUND_WINDOW_DAYS = 14
AUTO_COMPLETE_DAYS = 7
REPORT_REASONS = {
    'harassment': 'Harassment or abusive language',
    'inappropriate_content': 'Inappropriate content',
    'contact_sharing': 'Sharing contact details outside the platform',
    'scam': 'Scam or suspicious behavior',
    'other': 'Other',
}


def _notify_admins(kind, message, related_type='', related_id=None,
                   severity=Notification.Severity.ROUTINE):
    admins = User.objects.filter(role__in=[User.Role.ADMIN, User.Role.SUPER_ADMIN], status=User.Status.ACTIVE)
    Notification.objects.bulk_create([
        Notification(recipient=admin, notification_type=kind, severity=severity, message=message[:255], related_type=related_type, related_id=related_id)
        for admin in admins])


def _lock_consultation(user, consultation_id):
    try:
        participant = participant_consultation(user, consultation_id)
    except MessagingError:
        raise ConsultationError('Consultation not found.')       # outsiders can't tell it exists
    return Consultation.objects.select_for_update().get(pk=participant.pk)


def _other_party(consultation, user):
    return consultation.designer if user.id == consultation.customer_id else consultation.customer


def _open_issue(consultation):
    """A cancellation request or dispute that is still waiting for an admin."""
    return (consultation.cancellation_requests.filter(
                status=CancellationRequest.Status.REQUESTED).exists()
            or consultation.disputes.exclude(status=Dispute.Status.RESOLVED).exists())


@transaction.atomic
def cancel_consultation(user, consultation_id, reason=''):
    """FR-CUS-47. Unpaid: cancelled at once. Paid: a request for an admin to decide."""
    consultation = _lock_consultation(user, consultation_id)
    reason = (reason or '').strip()
    if consultation.status == Consultation.Status.CANCELLED:
        raise ConsultationError('This consultation is already cancelled.')
    if consultation.status == Consultation.Status.COMPLETED:
        raise ConsultationError('A completed consultation cannot be cancelled. '
                                'You can open a refund request or dispute instead.')
    if consultation.payments.filter(status=Payment.Status.PENDING).exists():
        raise ConsultationError('A payment is in progress, so the consultation cannot be cancelled right now.')
    other = _other_party(consultation, user)

    if consultation.payment_status == Consultation.PaymentStatus.PAID:
        if not reason:
            raise ConsultationError('A reason is required to cancel a paid consultation.')
        if consultation.cancellation_requests.filter(
                status=CancellationRequest.Status.REQUESTED).exists():
            raise ConsultationError('A cancellation request is already waiting for review.')
        CancellationRequest.objects.create(
            consultation=consultation, requested_by=user, reason=reason)
        AuditLog.objects.create(
            actor=user, action='consultation_cancellation_requested', target_type='Consultation',
            target_id=consultation.pk)
        _notify_admins('consultation_cancellation_requested',
                       'A cancellation was requested for a paid consultation.',
                       'Consultation', consultation.pk, Notification.Severity.URGENT)
        _notify(other, 'consultation_cancellation_requested',
                'A cancellation was requested for your consultation.', 'Consultation', consultation.pk)
        return {'outcome': 'review',
                'message': 'Your cancellation request was sent to our team. We will review it and '
                           'update the status here. Any refund is tracked separately.'}

    previous = consultation.status
    consultation.status = Consultation.Status.CANCELLED
    consultation.save(update_fields=['status'])
    ConsultationStatusHistory.objects.create(
        consultation=consultation, old_status=previous, new_status=consultation.status, changed_by=user)
    CancellationRequest.objects.create(
        consultation=consultation, requested_by=user, reason=reason,
        status=CancellationRequest.Status.APPROVED, decided_at=timezone.now())
    AuditLog.objects.create(
        actor=user, action='consultation_cancelled', target_type='Consultation',
        target_id=consultation.pk)
    _notify(other, 'consultation_cancelled', 'A consultation was cancelled.',
            'Consultation', consultation.pk)
    return {'outcome': 'cancelled',
            'message': 'The consultation was cancelled. No payment was taken.'}


@transaction.atomic
def deliver_consultation(user, consultation_id):
    consultation = _lock_consultation(user, consultation_id)
    if consultation.designer_id != user.id:
        raise ConsultationError('Only the designer can mark the work as delivered.')
    if (consultation.status != Consultation.Status.CONFIRMED
            or consultation.payment_status != Consultation.PaymentStatus.PAID):
        raise ConsultationError('This consultation must be paid and confirmed before it can be delivered.')
    if consultation.delivered_at is not None:
        raise ConsultationError('The work is already marked as delivered.')
    consultation.delivered_at = timezone.now()
    consultation.save(update_fields=['delivered_at'])
    AuditLog.objects.create(
        actor=user, action='consultation_delivered', target_type='Consultation',
        target_id=consultation.pk)
    _notify(consultation.customer, 'consultation_delivered',
            'Your designer marked the work as delivered. Please review it and confirm.',
            'Consultation', consultation.pk)
    return consultation


def _complete(consultation, actor, automatic=False):
    previous = consultation.status
    consultation.status = Consultation.Status.COMPLETED
    consultation.completed_at = timezone.now()
    consultation.save(update_fields=['status', 'completed_at'])
    ConsultationStatusHistory.objects.create(
        consultation=consultation, old_status=previous, new_status=consultation.status,
        changed_by=actor)
    AuditLog.objects.create(
        actor=actor, action='consultation_completed', target_type='Consultation',
        target_id=consultation.pk, details={'automatic': automatic})
    _notify(consultation.designer, 'consultation_completed', 'A consultation was completed.',
            'Consultation', consultation.pk)
    if automatic:
        _notify(consultation.customer, 'consultation_completed',
                'Your consultation was completed automatically.', 'Consultation', consultation.pk)


@transaction.atomic
def complete_consultation(user, consultation_id):
    consultation = _lock_consultation(user, consultation_id)
    if consultation.customer_id != user.id:
        raise ConsultationError('Only the customer can confirm that the work is complete.')
    if consultation.status == Consultation.Status.COMPLETED:
        raise ConsultationError('This consultation is already completed.')
    if consultation.status != Consultation.Status.CONFIRMED:
        raise ConsultationError('This consultation cannot be completed right now.')
    if consultation.delivered_at is None:
        raise ConsultationError('The designer has not marked the work as delivered yet.')
    if _open_issue(consultation):
        raise ConsultationError('You have an open request that must be resolved first.')
    _complete(consultation, user)
    return consultation


def complete_overdue_consultations(days=AUTO_COMPLETE_DAYS):
    """Complete consultations delivered more than `days` ago. Run daily by a scheduled job."""
    cutoff = timezone.now() - timedelta(days=days)
    ids = list(Consultation.objects.filter(
        status=Consultation.Status.CONFIRMED, payment_status=Consultation.PaymentStatus.PAID,
        delivered_at__isnull=False, delivered_at__lte=cutoff).values_list('pk', flat=True))
    done = 0
    for pk in ids:
        with transaction.atomic():
            consultation = Consultation.objects.select_for_update().get(pk=pk)
            if consultation.status != Consultation.Status.CONFIRMED or _open_issue(consultation):
                continue
            _complete(consultation, None, automatic=True)
            done += 1
    return done


@transaction.atomic
def open_dispute(user, consultation_id, dispute_type, reason):
    """FR-CUS-48. A refund request also creates the Refund record, in the Requested state."""
    consultation = _lock_consultation(user, consultation_id)
    reason = (reason or '').strip()
    is_refund = dispute_type == Dispute.DisputeType.REFUND
    if is_refund and consultation.customer_id != user.id:
        raise ConsultationError('Only the customer can request a refund.')
    if consultation.status == Consultation.Status.NOT_CONFIRMED:
        raise ConsultationError('There is nothing to dispute yet because the consultation has not been confirmed.')
    if (consultation.status == Consultation.Status.COMPLETED and consultation.completed_at
            and timezone.now() > consultation.completed_at + timedelta(days=REFUND_WINDOW_DAYS)):
        raise ConsultationError(
            f'The {REFUND_WINDOW_DAYS}-day period for refund requests and disputes has ended.')
    payment = consultation.payments.filter(status=Payment.Status.SUCCEEDED).order_by('-id').first()
    if is_refund and payment is None:
        raise ConsultationError('There is no payment to refund for this consultation.')
    if (consultation.disputes.filter(raised_by=user, dispute_type=dispute_type)
            .exclude(status=Dispute.Status.RESOLVED).exists()):
        raise ConsultationError('You already have an open request of this kind for this consultation.')
    if is_refund and Refund.objects.filter(
            payment=payment, status__in=[Refund.Status.REQUESTED, Refund.Status.APPROVED,
                                         Refund.Status.PROCESSED]).exists():
        raise ConsultationError('A refund for this payment has already been requested or issued.')

    dispute = Dispute.objects.create(
        consultation=consultation, raised_by=user, dispute_type=dispute_type, reason=reason)
    if is_refund:
        Refund.objects.create(payment=payment, dispute=dispute, amount=payment.amount, currency=payment.currency, requested_by=user)
    AuditLog.objects.create(
        actor=user, action='dispute_opened', target_type='Consultation', target_id=consultation.pk,
        details={'dispute_id': dispute.pk, 'type': dispute_type})
    _notify_admins('new_dispute', 'A refund request or dispute needs review.',
                   'Consultation', consultation.pk, Notification.Severity.URGENT)
    _notify(_other_party(consultation, user), 'dispute_opened',
            'A dispute was opened on your consultation.', 'Consultation', consultation.pk)
    return dispute


@transaction.atomic
def report_in_consultation(user, consultation_id, reason, details='', message_id=None):
    """FR-CUS-49. Always possible, even when the consultation is cancelled or messaging is restricted."""
    try:
        consultation = participant_consultation(user, consultation_id)
    except MessagingError:
        raise ConsultationError('Consultation not found.')
    message = None
    if message_id is not None:
        message = consultation.messages.filter(pk=message_id).first()
        if message is None:
            raise ConsultationError('Message not found.')
        if message.sender_id == user.id:
            raise ConsultationError('You can only report messages from the other person.')
        if Report.objects.filter(reporter=user, message=message).exists():
            raise ConsultationError('You have already reported this message.')
    elif (Report.objects.filter(reporter=user, consultation=consultation, message__isnull=True)
          .exclude(status=Report.Status.RESOLVED).exists()):
        raise ConsultationError('You already have an open report about this consultation.')

    report = Report.objects.create(
        reporter=user, reported_user=_other_party(consultation, user), consultation=consultation,
        message=message, reason=reason, details=(details or '').strip())
    AuditLog.objects.create(
        actor=user, action='consultation_reported', target_type='Consultation',
        target_id=consultation.pk, details={'report_id': report.pk, 'reason': reason})
    _notify_admins('consultation_reported', 'A consultation was reported.',
                   'Consultation', consultation.pk)
    return report