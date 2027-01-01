"""Account pages, waiting room and cart: data from the database in the shape account.js,
consultation-request.js and cart.js expect, and the addresses they send changes to.

Every function works on the logged-in user's own rows only.
"""
import json
from datetime import timedelta
from decimal import Decimal
from functools import wraps

from django.db import transaction
from django.http import Http404, JsonResponse
from django.shortcuts import get_object_or_404
from django.urls import reverse
from django.utils import timezone
from django.views.decorators.http import require_POST

from .designer_pages import designer_photo
from .models import (
    AccountDeletionRequest, Address, Cart, CartItem, Consultation, ConsultationAnswer, ConsultationTerms,
    Notification, OrderIssue, Product, Review, ShippingZoneDestination,
)
from .services import (
    ConsultationError, IntakeAnswersInvalid, ShippingError, active_questions, available_stock, calculate_shipping,
    cancel_consultation, clean_intake_answers, create_consultation_request, find_zone, unit_price,
)
from .storefront import COLOR_NAMES, SHAPE_NAMES, product_photos

# Question text in the database -> field name in consultation-request.js
QUESTION_FIELDS = {
    'Project type': 'projectType', 'Space type': 'spaceTypes', 'Design styles preferences': 'styles',
    'Budget': 'budget', 'Project details': 'details', 'Preferred timing': 'timing',
}
ISSUE_TYPES = {'damaged': 'Damaged item', 'missing': 'Missing item', 'incorrect': 'Incorrect item', 'other': 'Other'}
REPORT_DAYS = 7


# ---------- helpers ----------
class Problem(Exception):
    """The change can't be saved. The message is shown to the user."""


def read_json(request):
    try:
        data = json.loads(request.body or b'{}')
    except ValueError:
        return {}
    return data if isinstance(data, dict) else {}


def account_action(view):
    """POST from a logged-in user. Answers with the fresh account data."""
    @require_POST
    @wraps(view)
    def wrapper(request):
        if not request.user.is_authenticated:
            return JsonResponse({'message': 'Your session has expired. Please log in again.'}, status=401)
        try:
            with transaction.atomic():
                extra = view(request, read_json(request)) or {}
        except (Problem, ConsultationError) as error:
            return JsonResponse({'message': str(error)}, status=400)
        except IntakeAnswersInvalid as error:
            return JsonResponse({'message': ' '.join(error.errors.values())}, status=400)
        return JsonResponse({**extra, 'account': account_data(request.user)})
    return wrapper


def text(data, key, limit):
    return ' '.join(str(data.get(key) or '').split())[:limit]


def own(queryset, raw_id):
    if not str(raw_id).isdigit():
        raise Http404
    return get_object_or_404(queryset, pk=int(raw_id))


def photo_of(product):
    photos = product_photos(product)
    return photos[0] if photos else ''


def site_role(user):
    return 'designer' if user.designer_status == 'approved' else 'customer'


# ---------- what the pages show ----------
def order_item(item):
    variant, product = item.variant, item.product
    color = (variant and variant.color) or product.color
    material = (variant and variant.material) or product.material
    attrs = [x.name for x in (color, material, product.shape) if x]
    return {'pid': product.pk, 'name': item.product_name, 'attrs': ' · '.join(attrs), 'img': photo_of(product),
            'qty': item.quantity, 'price': float(item.unit_price)}


def order_rows(user):
    rows = []
    orders = user.orders.prefetch_related(
        'items__product__images', 'items__product__color', 'items__product__material', 'items__product__shape',
        'items__variant__color', 'items__variant__material', 'issues', 'status_history').order_by('-order_date', '-id')
    for order in orders:
        delivered = [h.changed_at for h in order.status_history.all() if h.new_status == 'delivered']
        issues = {issue.issue_type for issue in order.issues.all()}
        rows.append({
            'id': order.order_number,
            'placedAt': order.order_date.isoformat(),
            'deliveredAt': max(delivered).isoformat() if delivered else None,
            'status': order.status,
            'payment': 'unpaid' if order.payment_status == 'pending' else order.payment_status,
            'shipping': float(order.shipping_fee),
            'total': float(order.total_price),
            'address': {'label': order.ship_name, 'street': order.ship_street_address, 'city': order.ship_city,
                        'province': order.ship_province, 'country': order.ship_country},
            'items': [order_item(item) for item in order.items.all()],
            'issueReported': 'delivery_issue' in issues,
            'cancelRequested': 'cancellation' in issues,
        })
    return rows


def address_rows(user):
    return [{'id': str(a.pk), 'label': a.label, 'street': a.street_address, 'city': a.city, 'province': a.province,
             'country': a.country, 'postal': a.postal_code, 'isDefault': a.is_default}
            for a in user.addresses.order_by('-is_default', 'id')]


REVIEW_STATUS = {'visible': 'published', 'flagged': 'review', 'hidden': 'hidden'}


def review_rows(user):
    reviews = (user.reviews.filter(status__in=REVIEW_STATUS).select_related('product')
               .prefetch_related('product__images').order_by('-created_at', '-id'))
    return [{'id': str(r.pk), 'pid': r.product_id, 'name': r.product.name, 'img': photo_of(r.product),
             'rating': r.rating, 'date': r.created_at.isoformat(), 'status': REVIEW_STATUS[r.status],
             'text': r.comment} for r in reviews]


def is_declined(consultation):
    # Only a designer who declines writes a decline reason.
    return (consultation.designer_response == Consultation.DesignerResponse.DECLINED
            or (consultation.status == Consultation.Status.CANCELLED and bool(consultation.decline_reason)))


def consultation_status(consultation):
    """Status names of My Consultations in account.js."""
    if is_declined(consultation):
        return 'rejected'
    if consultation.status in ('cancelled', 'completed'):
        return consultation.status
    if consultation.status == Consultation.Status.CONFIRMED:
        return 'accepted'
    if consultation.designer_response == Consultation.DesignerResponse.PENDING:
        return 'request'
    terms = [t for t in consultation.terms.all() if t.status != ConsultationTerms.Status.SUPERSEDED]
    if terms:
        latest = max(terms, key=lambda t: t.version_number)
        if consultation.customer_id not in {a.user_id for a in latest.acceptances.all()}:
            return 'terms'
    return 'accepted'


def request_answers(consultation):
    result = {'projectType': '', 'spaceTypes': [], 'styles': [], 'budget': '', 'details': '', 'timing': ''}
    for answer in sorted(consultation.answers.all(), key=lambda a: a.pk):
        field = QUESTION_FIELDS.get(answer.question_text_snapshot)
        if field in ('spaceTypes', 'styles'):
            result[field].append(answer.answer_text)
        elif field:
            result[field] = answer.answer_text
    return result


def unread_updates(user):
    return Notification.objects.filter(recipient=user, is_read=False, related_type='Consultation',
                                       related_id__in=user.consultations_as_customer.values('pk'))


def consultation_rows(user):
    unread = set(unread_updates(user).values_list('related_id', flat=True))
    rows = []
    for c in (user.consultations_as_customer.select_related('designer')
              .prefetch_related('answers', 'terms__acceptances').order_by('-created_at', '-id')):
        answers = request_answers(c)
        rows.append({
            'id': str(c.pk),
            'ref': f'CONS-{c.created_at:%Y}-{c.pk:06d}',
            'designer': c.designer.get_full_name() or c.designer.username,
            'designerId': str(c.designer_id),
            'img': designer_photo(c.designer),
            'room': ', '.join(answers['spaceTypes']),
            'service': answers['projectType'],
            'status': consultation_status(c),
            'payment': c.payment_status,
            'unread': c.pk in unread,
            'reason': c.decline_reason,
            'sentAt': c.created_at.isoformat(),
            'request': answers,
        })
    return rows


def deletion_row(user):
    request = user.deletion_requests.order_by('-created_at').first()
    return request and {'status': request.status, 'submittedAt': request.created_at.isoformat(),
                        'reason': request.reason}


def account_data(user):
    return {
        'user': {'fullName': user.get_full_name(), 'email': user.email, 'phone': user.phone_number},
        'orders': order_rows(user), 'addresses': address_rows(user), 'reviews': review_rows(user),
        'consultations': consultation_rows(user), 'deletion': deletion_row(user),
    }


def delivery_countries():
    return list(ShippingZoneDestination.objects.filter(zone__is_active=True)
                .order_by('country').values_list('country', flat=True).distinct())


# ---------- cart ----------
def color_name(color):
    return COLOR_NAMES.get(color.name, color.name) if color else ''


def cart_rows(user):
    rows = []
    items = (CartItem.objects.filter(cart__user=user)
             .select_related('product__category', 'product__color', 'product__material', 'product__shape',
                             'variant__color', 'variant__material')
             .prefetch_related('product__images').order_by('added_at', 'id'))
    for item in items:
        product, variant = item.product, item.variant
        material = (variant and variant.material) or product.material
        stock = available_stock(product, variant)
        rows.append({
            'id': product.pk, 'productId': product.pk, 'sku': variant.sku if variant else product.sku,
            'name': product.name, 'category': product.category.name, 'image': photo_of(product),
            'color': color_name((variant and variant.color) or product.color),
            'material': material.name if material else '',
            'shape': SHAPE_NAMES.get(product.shape.name, product.shape.name) if product.shape else '',
            'price': float(unit_price(product, variant)), 'qty': item.quantity,
            'stock': stock, 'available': stock > 0, 'weight': float(product.weight),
        })
    return rows


def find_variant(product, line):
    """The variant with the chosen colour and material; the closest one when a choice is missing."""
    if not product.has_variants:
        return None
    variants = [v for v in product.variants.all() if v.is_active]
    variants.sort(key=lambda v: (
        bool(line.get('color')) and color_name(v.color) == line.get('color'),
        bool(line.get('material')) and bool(v.material) and v.material.name == line.get('material'),
        v.stock_quantity > 0, -v.pk), reverse=True)
    return variants[0] if variants else None


def cart_lines(raw_lines):
    """Browser cart -> {(product id, variant id): quantity}. Unknown products are ignored."""
    lines = [line for line in (raw_lines if isinstance(raw_lines, list) else [])[:100] if isinstance(line, dict)]

    def product_id(line):
        raw = str(line.get('productId') or line.get('id') or '')
        return int(raw) if raw.isdigit() and len(raw) < 10 else 0

    found = (Product.objects.exclude(status=Product.Status.DRAFT)
             .prefetch_related('variants__color', 'variants__material')
             .in_bulk([product_id(line) for line in lines]))
    result, objects = {}, {}
    for line in lines:
        product = found.get(product_id(line))
        if product is None:
            continue
        variant = find_variant(product, line)
        if product.has_variants and variant is None:
            continue
        try:
            quantity = min(max(int(line.get('qty') or 1), 1), 999)
        except (TypeError, ValueError):
            quantity = 1
        key = (product.pk, variant.pk if variant else None)
        result[key] = result.get(key, 0) + quantity
        objects[key] = (product, variant)
    return result, objects


@transaction.atomic
def write_cart(user, raw_lines, replace):
    wanted, objects = cart_lines(raw_lines)
    if not wanted and not replace:
        return
    cart, _ = Cart.objects.get_or_create(user=user)
    saved = {(item.product_id, item.variant_id): item for item in cart.items.all()}
    if replace:
        gone = [item.pk for key, item in saved.items() if key not in wanted]
        cart.items.filter(pk__in=gone).delete()
    for key, quantity in wanted.items():
        product, variant = objects[key]
        item = saved.get(key)
        if item and not replace:
            quantity += item.quantity
        stock = available_stock(product, variant)
        if stock > 0:
            quantity = min(quantity, stock)
        elif item is None:
            continue                                   # sold out: not added
        if item is None:
            CartItem.objects.create(cart=cart, product=product, variant=variant, quantity=quantity)
        elif item.quantity != quantity:
            item.quantity = quantity
            item.save(update_fields=['quantity'])


def add_to_cart(user, raw_lines):
    write_cart(user, raw_lines, replace=False)


@require_POST
def save_cart(request):
    if not request.user.is_authenticated:
        return JsonResponse({'message': 'Please log in.'}, status=401)
    items = read_json(request).get('items')
    if not isinstance(items, list):
        return JsonResponse({'message': 'Invalid cart.'}, status=400)
    write_cart(request.user, items, replace=True)
    return JsonResponse({'ok': True})


def shipping_rules(cart):
    """Fee of the current cart for each country we deliver to, for checkout.js and payment.js."""
    weight = sum((Decimal(str(row['weight'])) * row['qty'] for row in cart), Decimal('0'))
    rules = {}
    for country in delivery_countries():
        zone = find_zone(country)
        brackets = list(zone.brackets.all()) if zone else []
        if not brackets:
            continue
        rule = {'zone': zone.name, 'fee': 0, 'maxWeightKg': float(max(b.max_weight for b in brackets))}
        try:
            rule['fee'] = float(calculate_shipping(country, '', weight)['fee'])
        except ShippingError:
            pass                                       # too heavy: checkout.js shows the message
        rules[country] = rule
    return rules


# ---------- every page ----------
def site_state(user):
    state = {
        'role': 'visitor',
        'api': {
            'login': reverse('api-login'),
            'register': reverse('api-register'),
        },
        
        'api': {'login': reverse('session_login'), 'register': reverse('session_register')},
    }
    if user is None or not user.is_authenticated:
        return state
    cart = cart_rows(user)
    state.update({
        'role': site_role(user), 'userId': str(user.pk), 'cart': cart, 'shipping': shipping_rules(cart),
        'consultationAlerts': unread_updates(user).values('related_id').distinct().count(),
        'deliveryCountries': delivery_countries(),
        'consultationRequestUrl': reverse('account_action', args=['request']),
        'consultationCancelUrl': reverse('account_action', args=['cancel-request']),
    })
    state['api'].update({'cartSave': reverse('cart_save'), 'account': reverse('account_action', args=['action'])})
    return state


# ---------- changes ----------
@account_action
def save_profile(request, data):
    name, phone = text(data, 'fullName', 150), text(data, 'phone', 20)
    if len(name) < 3:
        raise Problem('Your username must be at least 3 characters.')
    first, _, last = name.partition(' ')
    user = request.user
    user.first_name, user.last_name, user.phone_number = first, last, phone
    user.save(update_fields=['first_name', 'last_name', 'phone_number'])


def keep_one_default(user):
    """At most one default address, and only where we deliver."""
    countries = delivery_countries()
    usable = list(user.addresses.filter(country__in=countries).order_by('-is_default', 'id'))
    user.addresses.update(is_default=False)
    if usable:
        user.addresses.filter(pk=usable[0].pk).update(is_default=True)


@account_action
def save_address(request, data):
    user, raw_id = request.user, str(data.get('id') or '')
    values = {'label': text(data, 'label', 50), 'country': text(data, 'country', 100),
              'province': text(data, 'province', 100), 'city': text(data, 'city', 100),
              'street_address': text(data, 'street', 255), 'postal_code': text(data, 'postal', 20)}
    if not all(value for key, value in values.items() if key != 'postal_code'):
        raise Problem('Please complete all the required fields.')
    if user.addresses.filter(label__iexact=values['label']).exclude(
            pk=int(raw_id) if raw_id.isdigit() else 0).exists():
        raise Problem('You already have an address with this label.')
    default = bool(data.get('isDefault'))
    if default and values['country'] not in delivery_countries():
        raise Problem(f"We don't deliver to {values['country']} yet, so it can't be your default address.")
    address = own(user.addresses, raw_id) if raw_id.isdigit() else Address(user=user)
    for key, value in values.items():
        setattr(address, key, value)
    address.is_default = default
    address.save()
    if default:
        user.addresses.exclude(pk=address.pk).update(is_default=False)
    keep_one_default(user)
    return {'id': str(address.pk)}


@account_action
def delete_address(request, data):
    own(request.user.addresses, data.get('id')).delete()
    keep_one_default(request.user)


@account_action
def save_review(request, data):
    review = own(request.user.reviews.filter(status__in=REVIEW_STATUS), data.get('id'))
    comment = str(data.get('text') or '').strip()[:1000]
    rating = data.get('rating')
    if not isinstance(rating, int) or not 1 <= rating <= 5:
        raise Problem('Please choose a rating from 1 to 5.')
    if len(comment) < 10:
        raise Problem('Your review must be at least 10 characters.')
    review.rating, review.comment = rating, comment
    if review.status == Review.Status.HIDDEN:
        review.status = Review.Status.FLAGGED          # back to the moderators
    review.save(update_fields=['rating', 'comment', 'status'])


@account_action
def delete_review(request, data):
    own(request.user.reviews.filter(status__in=REVIEW_STATUS), data.get('id')).delete()


def own_order(user, data):
    return get_object_or_404(user.orders.select_for_update(), order_number=str(data.get('id') or ''))


@account_action
def cancel_order(request, data):
    """There is no "cancelled" order status in the database: the team handles the request."""
    order = own_order(request.user, data)
    if order.status not in ('pending', 'processing'):
        raise Problem("Your order has shipped, so it can't be cancelled now.")
    if order.issues.filter(issue_type=OrderIssue.IssueType.CANCELLATION).exists():
        raise Problem('You already asked to cancel this order.')
    OrderIssue.objects.create(order_header=order, user=request.user, issue_type=OrderIssue.IssueType.CANCELLATION,
                              reason='Cancellation requested by the customer from My Orders.')


@account_action
def report_order(request, data):
    order = own_order(request.user, data)
    delivered = order.status_history.filter(new_status='delivered').order_by('-changed_at').first()
    if (order.status != 'delivered' or delivered is None
            or timezone.now() - delivered.changed_at > timedelta(days=REPORT_DAYS)):
        raise Problem('You can only report a delivery issue after receiving your order, within 7 days')
    if order.issues.filter(issue_type=OrderIssue.IssueType.DELIVERY).exists():
        raise Problem('You already reported an issue for this order.')
    details = str(data.get('text') or '').strip()[:2000]
    if len(details) < 10:
        raise Problem('Please describe the issue in at least 10 characters.')
    kind = text(data, 'type', 40)
    OrderIssue.objects.create(order_header=order, user=request.user, issue_type=OrderIssue.IssueType.DELIVERY,
                              reason=f'{ISSUE_TYPES.get(kind, kind)}: {details}' if kind else details)


@account_action
def request_deletion(request, data):
    pending = AccountDeletionRequest.Status.PENDING
    if request.user.deletion_requests.filter(status=pending).exists():
        raise Problem('You already have a pending deletion request.')
    AccountDeletionRequest.objects.create(user=request.user, reason=str(data.get('reason') or '').strip()[:2000])


@account_action
def read_consultation(request, data):
    consultation = own(request.user.consultations_as_customer, data.get('id'))
    unread_updates(request.user).filter(related_id=consultation.pk).update(is_read=True)


def raw_answers(request_data):
    """The form's answers -> the format of services.clean_intake_answers."""
    if not isinstance(request_data, dict):
        raise Problem('Please complete the form.')
    answers = []
    for question in active_questions():
        value = request_data.get(QUESTION_FIELDS.get(question.text, ''))
        if not value:
            continue
        if question.question_type == 'text':
            answers.append({'question': question.pk, 'text': str(value)})
            continue
        chosen = [str(v) for v in value] if isinstance(value, list) else [str(value)]
        options = list(question.options.all())
        exclusive = [o for o in options if o.is_exclusive and o.text in chosen]
        picked = exclusive[:1] or [o for o in options if o.text in chosen]     # "All rooms" stands alone
        answers.append({'question': question.pk, 'options': [o.pk for o in picked]})
    return answers


@account_action
def send_request(request, data):
    """New request, or changes to one the designer has not answered. After a declined one: a new request."""
    user, answers = request.user, raw_answers(data.get('request'))
    old = None
    if data.get('id'):
        old = own(user.consultations_as_customer.select_for_update(), data.get('id'))
    if old is None or is_declined(old):
        designer = old.designer_id if old else data.get('designerId')
        if not str(designer).isdigit():
            raise Problem('This designer is currently not available for new consultations.')
        return {'id': str(create_consultation_request(user, int(designer), answers).pk)}

    if consultation_status(old) != 'request':
        raise Problem('This request can no longer be changed.')
    rows, errors = clean_intake_answers(answers)
    if errors:
        raise IntakeAnswersInvalid(errors)
    old.answers.all().delete()
    ConsultationAnswer.objects.bulk_create([
        ConsultationAnswer(consultation=old, question=row['question'], answer_option=row.get('option'),
                           answer_text=row['text'], question_text_snapshot=row['question'].text[:255])
        for row in rows])
    return {'id': str(old.pk)}


@account_action
def cancel_request(request, data):
    consultation = own(request.user.consultations_as_customer, data.get('id'))
    if consultation_status(consultation) != 'request':
        raise Problem('This request can no longer be cancelled here.')
    cancel_consultation(request.user, consultation.pk)


ACTIONS = {
    'profile': save_profile, 'address': save_address, 'address-delete': delete_address,
    'review': save_review, 'review-delete': delete_review, 'order-cancel': cancel_order,
    'order-report': report_order, 'deletion': request_deletion, 'consultation-read': read_consultation,
    'request': send_request, 'cancel-request': cancel_request,
}


def run_action(request, action):
    if action not in ACTIONS:
        raise Http404
    return ACTIONS[action](request)
