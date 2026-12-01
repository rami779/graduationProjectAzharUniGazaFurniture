import re
import uuid
from datetime import timedelta
from decimal import Decimal
from django.db import transaction
from django.db.models import Sum
from django.utils import timezone
from .models import (Cart, CartItem, OrderDetail, OrderHeader, OrderStatusHistory, Product, ProductVariant, ShippingZoneDestination, StockReservation, SystemSetting)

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


@transaction.atomic
def place_order(user, cart, address, phone, expected_prices, expected_shipping_fee):
    expire_old_reservations()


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