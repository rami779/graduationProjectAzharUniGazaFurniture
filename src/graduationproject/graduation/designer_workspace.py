"""Design Workspace: the approved designer's own pages.

Dashboard, My Profile, My Portfolio, Consultations workspace, Earnings & Payouts.
The rules (who can answer, terms, publishing a profile ...) stay in services.py and serializers.py;
this file only prepares the data for the templates and receives what the pages send.
Every function works on the logged-in designer's own rows only.
"""
import os
from datetime import time
from decimal import Decimal
from functools import wraps
from urllib.parse import urlencode

from django.db import transaction
from django.db.models import Max, Q
from django.http import FileResponse, Http404, JsonResponse
from django.shortcuts import get_object_or_404, redirect, render
from django.urls import reverse
from django.utils import timezone
from django.views.decorators.http import require_POST
from rest_framework.exceptions import ValidationError

from .account_pages import Problem, is_declined, own, read_json, request_answers
from .designer_pages import DAYS, designer_data, designer_photo, is_seed_square, project_data, project_photos
from .models import (
    Consultation, ConsultationFile, DesignerEarning, DesignStyle, Notification,
    Payout, PortfolioItem, PortfolioMedia, SpaceType, Specialization,
)
from .serializers import (
    ConsultationResponseSerializer, DesignerProfileSerializer, OwnAvailabilitySerializer,
    OwnPortfolioItemSerializer, PortfolioImageUploadSerializer, ReportCreateSerializer,
    SendMessageSerializer, TermsProposalSerializer, UploadFilesSerializer,
)
from .services import (
    ConsultationError, MessagingBlocked, MessagingError, TermsError, add_consultation_files, commission_rate,
    deliver_consultation, find_contact_sharing, messaging_state, participant_consultation, propose_terms, report_in_consultation,
    respond_to_consultation, send_message,
)
from .views import PROJECT_FILE_TYPES
from .workspace_pages import PALESTINE, REPORT_LABELS, clock, day, workspace_data

# Limits written in the form
MIN_PHOTOS, MAX_PHOTOS, MAX_WORDS = 5, 30, 80

NOTICE_LABELS = {
    'consultation_terms_accepted': 'Terms accepted',
    'consultation_confirmed': 'Paid & confirmed',
    'consultation_completed': 'Completed',
    'consultation_cancelled': 'Cancelled',
    'consultation_cancellation_requested': 'Cancellation requested',
    'dispute_opened': 'Dispute opened',
}

# workspace state -> the two labels above the consultation (text, color)
PILLS = {
    'request': [('New request', 'red')],
    'declined': [('Declined', 'grey')],
    'discussion': [('In discussion', 'sand'), ('Payment not started', 'grey')],
    'proposed': [('Terms proposed', 'yellow'), ('Payment not started', 'grey')],
    'agreed': [('Terms agreed', 'green'), ('Payment not started', 'grey')],
    'confirmed': [('Prepare deliverables', 'green'), ('Paid & confirmed', 'green')],
    'delivered': [('Delivered', 'green'), ('Paid & confirmed', 'green')],
    'completed': [('Completed', 'green'), ('Paid & confirmed', 'green')],
    'cancelled': [('Cancelled', 'grey')],
}


# ---------- access ----------
def is_designer(user):
    return (user.is_authenticated and user.status == user.Status.ACTIVE
            and user.designer_status == user.DesignerStatus.APPROVED)


def designer_page(view):
    @wraps(view)
    def wrapper(request, *args, **kwargs):
        if not request.user.is_authenticated:
            return redirect(f"{reverse('login')}?{urlencode({'next': request.get_full_path()})}")
        if not is_designer(request.user):
            return redirect('error_403')
        return view(request, *args, **kwargs)
    return wrapper


def first_error(detail):
    """The first readable message of a REST framework error."""
    while isinstance(detail, (list, dict)):
        detail = next(iter(detail.values() if isinstance(detail, dict) else detail), 'Please check the form.')
    return str(detail)


def designer_action(view):
    """POST from an approved designer. A readable message comes back when it can't be saved."""
    @require_POST
    @wraps(view)
    def wrapper(request):
        if not request.user.is_authenticated:
            return JsonResponse({'message': 'Your session has expired. Please log in again.'}, status=401)
        if not is_designer(request.user):
            return JsonResponse({'message': 'Only approved designers can do this.'}, status=403)
        try:
            with transaction.atomic():
                return JsonResponse(view(request) or {'ok': True})
        except (Problem, ConsultationError, TermsError, MessagingError, MessagingBlocked) as error:
            return JsonResponse({'message': str(error)}, status=400)
        except ValidationError as error:
            return JsonResponse({'message': first_error(error.detail)}, status=400)
    return wrapper


def checked(serializer_class, data, **kwargs):
    serializer = serializer_class(data=data, **kwargs)
    serializer.is_valid(raise_exception=True)
    return serializer


# ---------- consultations ----------
def money(amount):
    sign = '-' if amount < 0 else ''
    return f'{sign}${abs(amount):,.2f}'


def reference(consultation):
    return f'CONS-{consultation.created_at:%Y}-{consultation.pk:06d}'


def state_of(consultation):
    status = consultation.status
    if is_declined(consultation):
        return 'declined'
    if status == Consultation.Status.CANCELLED:
        return 'cancelled'
    if status == Consultation.Status.COMPLETED:
        return 'completed'
    if status == Consultation.Status.CONFIRMED:
        return 'delivered' if consultation.delivered_at else 'confirmed'
    if consultation.designer_response == Consultation.DesignerResponse.PENDING:
        return 'request'
    terms = [t for t in consultation.terms.all() if t.status != 'superseded']
    if not terms:
        return 'discussion'
    latest = max(terms, key=lambda t: t.version_number)
    accepted = {a.user_id for a in latest.acceptances.all()}
    return 'agreed' if {consultation.customer_id, consultation.designer_id} <= accepted else 'proposed'


def new_messages(request, consultation, state):
    """The client's messages after the designer's last one, that were not opened in this session."""
    if state in ('request', 'declined', 'cancelled'):
        return 0
    mine = consultation.messages.filter(sender=request.user).aggregate(last=Max('id'))['last'] or 0
    seen = request.session.get('workspace_seen', {}).get(str(consultation.pk), 0)
    return consultation.messages.filter(id__gt=max(mine, seen)).exclude(sender=request.user).count()


def consultation_rows(request):
    """All consultations of this designer, newest first, with what is new in each."""
    user = request.user
    notices = {}
    for notice in Notification.objects.filter(
            recipient=user, is_read=False, related_type='Consultation',
            notification_type__in=NOTICE_LABELS).order_by('created_at', 'id'):
        notices[notice.related_id] = NOTICE_LABELS[notice.notification_type]      # the latest one wins
    rows = []
    for c in (user.consultations_as_designer.select_related('customer')
              .prefetch_related('answers', 'terms__acceptances').order_by('-created_at', '-id')):
        state, answers = state_of(c), request_answers(c)
        count = new_messages(request, c, state)
        update = ('New request' if state == 'request' else
                  notices.get(c.pk) or (f"{count} new message{'s' if count > 1 else ''}" if count else ''))
        rows.append({
            'id': c.pk, 'ref': reference(c), 'state': state, 'pills': PILLS[state], 'update': update,
            'messages': count, 'client': c.customer.get_full_name() or c.customer.username,
            'about': ' · '.join(v for v in (answers['projectType'], ', '.join(answers['spaceTypes'])) if v),
            'date': c.created_at,
            'group': {'request': 'new', 'declined': 'closed', 'cancelled': 'closed',
                      'completed': 'completed'}.get(state, 'active'),
            'review': state == 'request' and {
                'id': c.pk, 'client': c.customer.get_full_name() or c.customer.username,
                'first': c.customer.first_name or c.customer.username,
                'rows': [['Project type', answers['projectType']],
                         ['Space type', ', '.join(answers['spaceTypes'])],
                         ['Design preferences', ', '.join(s.replace(' Style', '') for s in answers['styles'])],
                         ['Budget', answers['budget']], ['Project details', answers['details']],
                         ['Preferred timing', answers['timing']]]},
        })
    return rows


def updates_count(request):
    """The number on the bell and on "Consultations workspace"."""
    if not hasattr(request, '_workspace_updates'):
        request._workspace_updates = (
            sum(1 for row in consultation_rows(request) if row['update']) if is_designer(request.user) else 0)
    return request._workspace_updates


def show(request, template, active, **context):
    with timezone.override(PALESTINE):          # dates written by the templates
        return render(request, f'workspace/{template}.html', {
            'active': active, 'updates': updates_count(request), **context})


# ---------- earnings ----------
def earnings_data(user):
    zero, status = Decimal('0.00'), DesignerEarning.Status
    totals = {'gross': zero, 'commission': zero, 'refunds': zero, 'pending': zero, 'available': zero}
    labels = {status.PENDING: ('Pending', 'pending'), status.AVAILABLE: ('Available', 'available'),
              status.PAID_OUT: ('Paid out', 'paid'), status.REVERSED: ('Refunded', 'refunded')}
    rows = []
    for earning in (user.earnings.select_related('consultation__customer')
                    .prefetch_related('adjustments__refund').order_by('-created_at', '-id')):
        c = earning.consultation
        base = {'id': c.pk, 'ref': reference(c), 'client': c.customer.get_full_name() or c.customer.username}
        label, color = labels[earning.status]
        net = earning.net_amount
        extra = [(a.created_at, a.amount, a.refund, a.reason) for a in earning.adjustments.all()]
        if earning.status == status.REVERSED and not extra:       # fully refunded, without an adjustment row
            extra = [(earning.created_at, -earning.net_amount, None, '')]
        for at, amount, refund, reason in extra:
            full = earning.status == status.REVERSED and refund is None
            gross = -refund.amount if refund else (-earning.gross_amount if full else None)
            rows.append({**base, 'at': at, 'type': 'Refund' if refund or full else 'Adjustment', 'reason': reason,
                         'gross': money(gross) if gross is not None else '—',
                         'commission': f'+{money(amount - gross)}' if gross is not None else '—',
                         'refund': money(amount), 'net': money(amount),
                         'label': 'Refunded' if refund or full else 'Adjusted',
                         'color': 'refunded' if refund or full else 'paid'})
            totals['refunds'] += amount
            net += amount
        rows.append({**base, 'at': earning.created_at, 'type': 'Consultation payment', 'reason': '',
                     'gross': money(earning.gross_amount), 'commission': money(-earning.commission_amount),
                     'refund': '—', 'net': money(earning.net_amount), 'label': label, 'color': color})
        totals['gross'] += earning.gross_amount
        totals['commission'] += earning.commission_amount
        if earning.status in (status.PENDING, status.AVAILABLE):
            totals[str(earning.status)] += net
    rows.sort(key=lambda row: row['at'], reverse=True)

    paid = Payout.Status.PAID
    payouts = [{
        'ref': f'PO-{p.requested_at:%Y}-{p.pk:04d}', 'at': p.paid_at or p.requested_at, 'amount': money(p.amount),
        'method': p.payout_method.method_type.replace('_', ' ').capitalize(),
        'transaction': p.transaction_reference or '—',
        'label': 'Paid out' if p.status == paid else p.get_status_display(),
        'color': {'paid': 'available', 'failed': 'refunded'}.get(p.status, 'pending'),
    } for p in user.payouts.select_related('payout_method').order_by('-requested_at', '-id')]
    paid_out = sum((p.amount for p in user.payouts.filter(status=paid)), zero)
    method = user.payout_methods.order_by('-is_default', '-updated_at').first()
    return {
        'gross': money(totals['gross']), 'commission': money(-totals['commission']),
        'refunds': money(totals['refunds']),
        'net': money(totals['gross'] - totals['commission'] + totals['refunds']),
        'pending': money(totals['pending']), 'available': money(totals['available']),
        'can_withdraw': totals['available'] > 0, 'paid_out': money(paid_out),
        'rate': f'{(commission_rate() * 100).normalize():f}%', 'rows': rows, 'payouts': payouts,
        'method': method.method_type.replace('_', ' ').capitalize() if method else '',
    }


# ---------- portfolio ----------
def media_urls(user, item):
    """[(media, address)]. The colored squares of seed.py are replaced by the photos the site shows."""
    fallback, result = None, []
    for number, media in enumerate(item.media.all()):
        url = media.file.url
        if is_seed_square(media.file, f'{user.username}-{item.pk}-{media.sort_order}'):
            fallback = fallback or project_photos(user, item)
            url = fallback[number % len(fallback)]
        result.append((media, url))
    return result


def portfolio_rows(user):
    rows = []
    items = (user.portfolio_items.select_related('space_type', 'design_style').prefetch_related('media')
             .order_by('-completion_year', '-id'))
    for number, item in enumerate(items, start=1):
        rows.append({
            'id': item.pk, 'title': item.title, 'status': item.status, 'image': project_photos(user, item)[0],
            'preview': f"{reverse('workspace_preview_project')}?item={number}",
            'edit': {
                'id': item.pk, 'title': item.title, 'description': item.description, 'status': item.status,
                'space_type': item.space_type_id, 'design_style': item.design_style_id,
                'area': f'{item.area.normalize():f}' if item.area is not None else '',
                'completion_year': item.completion_year,
                'photos': [{'id': media.pk, 'url': url} for media, url in media_urls(user, item)],
            }})
    return rows


# ---------- pages ----------
@designer_page
def dashboard_page(request):
    user, rows = request.user, consultation_rows(request)
    return show(request, 'dashboard', 'dashboard', designer=user, photo=designer_photo(user),
                styles=[s.name.removesuffix(' Style') for s in user.styles.all()],
                news=[row for row in rows if row['update']][:3], earnings=earnings_data(user),
                projects=portfolio_rows(user),
                reviews=[row['review'] for row in rows if row['review']])


@designer_page
def profile_page(request):
    user = request.user
    return show(request, 'profile', 'profile', designer=user, photo=designer_photo(user), profile={
        'specializations': [[s.pk, s.name] for s in Specialization.objects.order_by('name')],
        'styles': [[s.pk, s.name.removesuffix(' Style')] for s in DesignStyle.objects.order_by('id')],
        'chosen': {'specializations': [s.pk for s in user.specializations.all()],
                   'styles': [s.pk for s in user.styles.all()]},
        'slots': [[s.day_of_week, f'{s.start_time:%H:%M}', f'{s.end_time:%H:%M}']
                  for s in user.availability_slots.order_by('day_of_week', 'start_time')],
        'days': DAYS, 'published': user.is_profile_published,
    })


@designer_page
def portfolio_page(request):
    rows = portfolio_rows(request.user)
    return show(request, 'portfolio', 'portfolio', projects=rows,
                spaces=SpaceType.objects.order_by('id'), styles=DesignStyle.objects.order_by('id'),
                this_year=timezone.now().year, min_photos=MIN_PHOTOS, max_photos=MAX_PHOTOS,
                editable=[row['edit'] for row in rows if row['status'] != PortfolioItem.Status.REMOVED])


@designer_page
def consultations_page(request):
    rows = consultation_rows(request)
    return show(request, 'consultations', 'consultations', rows=rows,
                reviews=[row['review'] for row in rows if row['review']])


@designer_page
def consultation_page(request, pk):
    user = request.user
    c = get_object_or_404(Consultation.objects.select_related('customer', 'designer')
                          .prefetch_related('terms__acceptances', 'answers'), pk=pk, designer=user)
    state = state_of(c)
    if state == 'request':
        return redirect(f"{reverse('workspace_consultations')}?review={c.pk}")

    unread = new_messages(request, c, state)
    Notification.objects.filter(recipient=user, is_read=False, related_type='Consultation',
                                related_id=c.pk).update(is_read=True)
    data = workspace_data(c, user)
    client = c.customer.first_name or c.customer.username
    if c.designer_response == Consultation.DesignerResponse.ACCEPTED and state != 'declined':
        notice = {'type': 'event', 'text': f'You accepted {client}’s request'}
        if data['messages']:
            data['messages'].insert(1, notice)                    # after the first day
        else:
            data['messages'] = [{'type': 'day', 'text': day(c.responded_at or c.created_at)}, notice]
    files = zip(data['files'], c.files.order_by('created_at', 'id'))
    for item, document in files:
        item['url'] = reverse('workspace_file', args=[document.pk])
    earning = DesignerEarning.objects.filter(consultation=c).first()
    answers = request_answers(c)
    return show(
        request, 'consultation', 'consultations', c=c, data=data, state=state, pills=PILLS[state], unread=unread,
        client=c.customer.get_full_name() or c.customer.username, client_first=client,
        about=' · '.join(v for v in (answers['projectType'], ', '.join(answers['spaceTypes'])) if v),
        has_messages=any('from' in m for m in data['messages']), writing=messaging_state(user, c),
        can_change=state not in ('completed', 'cancelled', 'declined'),
        can_propose=state in ('discussion', 'proposed', 'agreed'), reasons=REPORT_LABELS.items(),
        earned={'gross': money(earning.gross_amount), 'commission': money(earning.commission_amount),
                'net': money(earning.net_amount)} if earning else
               {'gross': '$0.00', 'commission': '$0.00', 'net': '$0.00'})


@designer_page
def earnings_page(request):
    return show(request, 'earnings', 'earnings', earnings=earnings_data(request.user))


def preview_data(user, published_only):
    items = [item for item in user.portfolio_items.select_related('space_type', 'design_style')
             .prefetch_related('media').order_by('-completion_year', '-id')]
    links = [f"{reverse('workspace_preview_project')}?item={n}" for n in range(1, len(items) + 1)]
    data = designer_data(user)
    projects = []
    for item, link in zip(items, links):
        if not published_only or item.status == PortfolioItem.Status.PUBLISHED:
            projects.append({**project_data(user, item), 'link': link})
    return {**data, 'projects': projects}


@designer_page
def preview_profile_page(request):
    return render(request, 'designers/designer-profile.html', {
        'designer_data': preview_data(request.user, True), 'preview': 'profile',
        'back': reverse('workspace_profile')})


@designer_page
def preview_project_page(request):
    return render(request, 'designers/portfolio-item.html', {
        'designer_data': preview_data(request.user, False), 'preview': 'Portfolio',
        'back': reverse('workspace_portfolio')})


def consultation_file(request, pk):
    """Download one consultation file. Only the client and the designer of the consultation can."""
    if not request.user.is_authenticated:
        return redirect('login')
    document = get_object_or_404(
        ConsultationFile.objects.filter(
            Q(consultation__customer=request.user) | Q(consultation__designer=request.user)), pk=pk)
    try:
        handle = document.file.open('rb')
    except FileNotFoundError:
        raise Http404
    extension = os.path.splitext(document.file.name.lower())[1]
    response = FileResponse(handle, as_attachment=True, filename=document.file_name,
                            content_type=PROJECT_FILE_TYPES.get(extension, 'application/octet-stream'))
    response['X-Content-Type-Options'] = 'nosniff'
    response['Cache-Control'] = 'private, no-store'
    return response


# ---------- changes: consultations ----------
def own_consultation(request, data):
    return own(request.user.consultations_as_designer, data.get('id')).pk


@designer_action
def respond(request):
    data = read_json(request)
    pk = own_consultation(request, data)
    answer = checked(ConsultationResponseSerializer, data).validated_data
    reason = answer.get('reason', '').strip()
    if answer['decision'] == 'decline' and not reason:
        raise Problem('Please write the rejection reason.')
    respond_to_consultation(request.user, pk, answer['decision'], reason)
    return {'url': reverse('workspace_consultation', args=[pk])}


@designer_action
def write_message(request):
    data = read_json(request)
    pk = own_consultation(request, data)
    message, rules = send_message(request.user, pk, checked(SendMessageSerializer, data).validated_data['body'])
    return {'id': f'db{message.pk}', 'text': message.body, 'time': clock(message.created_at), 'day': day(message.created_at),
            'notice': 'For your safety, please don’t share contact details in messages.' if rules else ''}


def own_message(request, data):
    """One message the designer wrote, while the conversation is still open."""
    consultation = own(request.user.consultations_as_designer, data.get('id'))
    state = messaging_state(request.user, consultation)
    if not state['allowed']:
        raise MessagingBlocked(state)
    if consultation.status == Consultation.Status.COMPLETED:
        raise Problem('This consultation is completed, so its messages can’t be changed.')
    message = own(consultation.messages.filter(sender=request.user), str(data.get('message', '')).removeprefix('db'))
    if message.contact_flags.exists() or message.reports.exists():      # our team may need to read it
        raise Problem('This message can’t be edited or deleted.')
    return message


@designer_action
def edit_message(request):
    data = read_json(request)
    message = own_message(request, data)
    body = checked(SendMessageSerializer, data).validated_data['body'].strip()
    if not body:
        raise Problem('Please write a message first.')
    if find_contact_sharing(body):
        raise Problem('For your safety, remove phone numbers, emails or links before saving.')
    message.body = body
    message.save(update_fields=['body'])
    return {'text': body}


@designer_action
def delete_message(request):
    own_message(request, read_json(request)).delete()


@designer_action
def read_messages(request):
    pk = own_consultation(request, read_json(request))
    last = participant_consultation(request.user, pk).messages.aggregate(last=Max('id'))['last'] or 0
    request.session['workspace_seen'] = {**request.session.get('workspace_seen', {}), str(pk): last}


@designer_action
def upload_files(request):
    pk = own_consultation(request, request.POST)
    files = checked(UploadFilesSerializer, {'files': request.FILES.getlist('files')}).validated_data['files']
    add_consultation_files(request.user, pk, files)


@designer_action
def save_terms(request):
    data = read_json(request)
    propose_terms(request.user, own_consultation(request, data),
                  checked(TermsProposalSerializer, data).validated_data)


@designer_action
def deliver(request):
    deliver_consultation(request.user, own_consultation(request, read_json(request)))


@designer_action
def report(request):
    data = read_json(request)
    pk = own_consultation(request, data)
    values = checked(ReportCreateSerializer, data).validated_data
    report_in_consultation(request.user, pk, values['reason'], values.get('details', ''))


# ---------- changes: profile ----------
@designer_action
def save_profile(request):
    user, data = request.user, request.POST
    publish = data.get('publish') == '1'
    name = ' '.join(str(data.get('name') or '').split())[:150]
    if len(name) < 3:
        raise Problem('Your display name must be at least 3 characters.')
    first, _, last = name.partition(' ')
    user.first_name, user.last_name = first, last
    user.save(update_fields=['first_name', 'last_name'])

    slots = list(zip(data.getlist('day'), data.getlist('start'), data.getlist('end')))
    if len(slots) > 21:
        raise Problem('Too many working hours.')
    user.availability_slots.all().delete()
    for number, start, end in slots:
        try:
            row = {'day_of_week': int(number), 'start_time': time.fromisoformat(start),
                   'end_time': time.fromisoformat(end)}
            label = DAYS[row['day_of_week']]
        except (ValueError, IndexError):
            raise Problem('Please check your availability hours.')
        serializer = OwnAvailabilitySerializer(data=row, context={'request': request})
        if not serializer.is_valid():
            raise Problem(f'{label}: {first_error(serializer.errors)}')
        serializer.save(user=user)

    values = {
        'professional_title': str(data.get('professional_title') or '').strip(),
        'designer_about': str(data.get('designer_about') or '').replace('\r\n', '\n').strip(),
        'years_experience': data.get('years_experience') or None,
        'specializations': data.getlist('specializations'), 'styles': data.getlist('styles'),
        'is_profile_published': publish,
    }
    if request.FILES.get('designer_photo'):
        values['designer_photo'] = request.FILES['designer_photo']
    checked(DesignerProfileSerializer, values, instance=user, partial=True).save()


# ---------- changes: portfolio ----------
def check_images(files):
    for start in range(0, len(files), 10):            # the serializer checks up to 10 at a time
        checked(PortfolioImageUploadSerializer, {'images': files[start:start + 10]})


@designer_action
def save_project(request):
    """Add or edit a project. The cover is the first photo, then the other photos in their order."""
    user, data = request.user, request.POST
    item = None
    if data.get('id'):
        item = own(user.portfolio_items.select_for_update(), data['id'])
    description = str(data.get('description') or '').strip()
    if len(description.split()) > MAX_WORDS:
        raise Problem(f'The description can have at most {MAX_WORDS} words.')

    cover, photos = request.FILES.get('cover'), request.FILES.getlist('photos')
    check_images([cover] if cover else [])
    check_images(photos)
    media = list(item.media.all()) if item else []
    if not media and not cover:
        raise Problem('Please add a project cover.')
    removed_ids = set(data.getlist('removed'))
    removed = [m for m in media[1:] if str(m.pk) in removed_ids]      # the cover is replaced, not removed
    count = max(len(media) - 1, 0) - len(removed) + len(photos)
    # Older projects can have fewer photos; they can be edited but never go below what they had.
    minimum = MIN_PHOTOS if item is None else min(MIN_PHOTOS, max(len(media) - 1, 0))
    if count < minimum or count > MAX_PHOTOS:
        raise Problem(f'Please add {MIN_PHOTOS} to {MAX_PHOTOS} project photos.')

    values = {
        'title': str(data.get('title') or '').strip(), 'description': description,
        'space_type': data.get('space_type') or None, 'design_style': data.get('design_style') or None,
        'area': data.get('area') or None, 'completion_year': data.get('completion_year') or None,
    }
    missing = [key for key, value in values.items() if not value]
    if missing:
        raise Problem('Please fill in all the required fields.')
    serializer = checked(OwnPortfolioItemSerializer, values, instance=item)
    item = serializer.save() if item else serializer.save(user=user)

    old_files = [m.file.name for m in removed]
    for m in removed:
        m.delete()
    if cover:
        order = media[0].sort_order if media else 1
        if media:
            old_files.append(media[0].file.name)
            media[0].delete()
        PortfolioMedia.objects.create(portfolio_item=item, file=cover, sort_order=order)
    last = item.media.aggregate(last=Max('sort_order'))['last'] or 0
    for number, photo in enumerate(photos, start=last + 1):
        PortfolioMedia.objects.create(portfolio_item=item, file=photo, sort_order=number)
    delete_files(old_files)

    published = PortfolioItem.Status.PUBLISHED
    if item.status != published:
        fresh = PortfolioItem.objects.get(pk=item.pk)
        checked(OwnPortfolioItemSerializer, {'status': published}, instance=fresh, partial=True).save()


def delete_files(names):
    """Removes the image files only after the database change is saved."""
    storage = PortfolioMedia._meta.get_field('file').storage
    transaction.on_commit(lambda: [storage.delete(name) for name in names])


@designer_action
def delete_project(request):
    item = own(request.user.portfolio_items, read_json(request).get('id'))
    if item.status == PortfolioItem.Status.REMOVED:
        raise Problem('This project was removed by an administrator.')
    delete_files([m.file.name for m in item.media.all()])
    item.delete()


ACTIONS = {
    'respond': respond, 'message': write_message, 'message-edit': edit_message,
    'message-delete': delete_message, 'read': read_messages, 'files': upload_files,
    'terms': save_terms, 'deliver': deliver, 'report': report, 'profile': save_profile,
    'project': save_project, 'project-delete': delete_project,
}


def run_action(request, action):
    if action not in ACTIONS:
        raise Http404
    return ACTIONS[action](request)
