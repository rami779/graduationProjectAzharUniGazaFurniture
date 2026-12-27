"""Consultation workspace page: one consultation from the database, in the shape
consultation-workspace.js expects (window.NESTRO_CONSULTATION).

Open it with /consultation/workspace/?id=<consultation id>
"""
import re
from collections import OrderedDict
from urllib.parse import urlencode
from zoneinfo import ZoneInfo

from django.http import Http404
from django.shortcuts import redirect, render
from django.urls import reverse
from django.utils import timezone

from .designer_pages import NO_PHOTO, designer_photo
from .models import Consultation, ConsultationTerms, Payment

STATUS_LABELS = {
    'not_confirmed': 'Request sent',
    'confirmed': 'Paid & Confirmed',
    'completed': 'Consultation completed',
    'cancelled': 'Consultation cancelled',
}

REPORT_LABELS = {
    'harassment': 'Harassment or abusive language',
    'inappropriate_content': 'Inappropriate content',
    'contact_sharing': 'Sharing contact details outside the platform',
    'scam': 'Scam or suspicious behavior',
    'other': 'Other',
}


# The database keeps UTC; the pages show Palestine time (summer time included).
PALESTINE = ZoneInfo('Asia/Hebron')


def local(dt):
    return timezone.localtime(dt, PALESTINE) if dt else None


def clock(dt):
    dt = local(dt)
    return dt.strftime('%I:%M %p').lstrip('0').lower()


def day(dt):
    dt = local(dt)
    return f'{dt.strftime("%A")}, {dt.day} {dt.strftime("%b")}'


def when(dt):
    return f'{day(dt)} • {clock(dt)}'


def file_size(size):
    if size >= 1024 * 1024:
        return f'{size / (1024 * 1024):.1f} MB'.replace('.0 MB', ' MB')
    return f'{max(1, round(size / 1024))} KB'


def split_list(text):
    """'Mood board, floor plan and furniture list.' -> ['Mood board', 'Floor plan', 'Furniture list']"""
    parts = re.split(r'\s*(?:\n|;|,|\band\b)\s*', (text or '').strip().rstrip('.'))
    return [p[:1].upper() + p[1:] for p in (p.strip() for p in parts) if p]


def who(consultation, user):
    if user is None:
        return 'System'
    role = 'Customer' if user.pk == consultation.customer_id else 'Designer'
    return f'{role} ({user.first_name or user.username})'


def current_terms(consultation):
    return (consultation.terms.exclude(status=ConsultationTerms.Status.SUPERSEDED)
            .prefetch_related('acceptances').order_by('-version_number').first())


def workspace_state(consultation, terms):
    if consultation.status == Consultation.Status.CANCELLED:
        return 'cancelled'
    if consultation.status == Consultation.Status.COMPLETED:
        return 'completed'
    if consultation.status == Consultation.Status.CONFIRMED:
        return 'confirmed'
    if terms is None:
        return 'discussion'
    accepted = {a.user_id for a in terms.acceptances.all()}
    if {consultation.customer_id, consultation.designer_id} <= accepted:
        return 'agreed'
    return 'proposed'


def person(user, consultation):
    if user.pk == consultation.designer_id:
        return {
            'name': user.get_full_name() or user.username,
            'first': user.first_name or user.username,
            'role': getattr(user, 'professional_title', '') or 'Interior Designer',
            'photo': designer_photo(user),
        }
    return {
        'name': user.get_full_name() or user.username,
        'first': user.first_name or user.username,
        'role': 'Customer',
        'photo': NO_PHOTO,
    }


def project_rows(consultation):
    rows = OrderedDict()
    answers = consultation.answers.select_related('question').order_by('question__sort_order', 'id')
    for answer in answers:
        rows.setdefault(answer.question_text_snapshot, []).append(answer.answer_text)
    result = []
    for question, values in rows.items():
        label = 'Design preferences' if question == 'Design styles preferences' else question
        row = [label, ', '.join(v.replace(' Style', '') for v in values if v)]
        if question == 'Project details':
            row.append('long')
        result.append(row)
    return result


def message_items(consultation, viewer_id):
    items, last_day = [], None
    for message in consultation.messages.select_related('sender').order_by('created_at', 'id'):
        label = day(message.created_at)
        if label != last_day:
            items.append({'type': 'day', 'text': label})
            last_day = label
        items.append({
            'id': f'db{message.pk}',
            'from': 'me' if message.sender_id == viewer_id else 'them',
            'time': clock(message.created_at),
            'text': message.body,
        })
    return items


def file_items(consultation, viewer_id):
    result = []
    for document in consultation.files.select_related('uploader').order_by('created_at', 'id'):
        mine = document.uploader_id == viewer_id
        result.append({
            'name': document.file_name,
            'size': file_size(document.file_size),
            'mine': mine,
            'who': 'You' if mine else (document.uploader.first_name or document.uploader.username),
            'time': clock(document.created_at),
        })
    return result


def history_items(consultation):
    events = []
    for row in consultation.status_history.select_related('changed_by'):
        if row.new_status == 'not_confirmed' and not row.old_status:
            label, user = 'Request sent', consultation.customer
        else:
            label, user = STATUS_LABELS.get(row.new_status, row.new_status), row.changed_by
        events.append((row.changed_at, who(consultation, user), label))

    responded = getattr(consultation, 'responded_at', None)
    if responded and getattr(consultation, 'designer_response', '') == 'accepted':
        events.append((responded, who(consultation, consultation.designer), 'Accepted - In discussion'))

    for terms in consultation.terms.select_related('proposed_by').prefetch_related('acceptances__user'):
        events.append((terms.created_at, who(consultation, terms.proposed_by),
                       f'Terms proposed (version {terms.version_number})'))
        for acceptance in terms.acceptances.all():
            if acceptance.user_id == consultation.customer_id:
                events.append((acceptance.accepted_at, who(consultation, acceptance.user), 'Terms agreed'))

    for document in consultation.files.select_related('uploader'):
        events.append((document.created_at, who(consultation, document.uploader),
                       f'File shared: {document.file_name}'))

    for payment in consultation.payments.filter(status=Payment.Status.SUCCEEDED):
        events.append((payment.paid_at or payment.created_at, who(consultation, payment.user), 'Payment successful'))

    delivered = getattr(consultation, 'delivered_at', None)
    if delivered:
        events.append((delivered, who(consultation, consultation.designer), 'Final deliverables uploaded'))

    for request in consultation.cancellation_requests.select_related('requested_by'):
        events.append((request.requested_at, who(consultation, request.requested_by),
                       f'Cancellation requested ({request.get_status_display().lower()})'))

    for dispute in consultation.disputes.select_related('raised_by'):
        label = 'Refund requested' if dispute.dispute_type == 'refund_request' else 'Dispute opened'
        events.append((dispute.created_at, who(consultation, dispute.raised_by),
                       f'{label} ({dispute.get_status_display().lower()})'))

    for report in consultation.reports.select_related('reporter'):
        events.append((report.created_at, who(consultation, report.reporter),
                       f'Problem reported: {REPORT_LABELS.get(report.reason, report.reason)}'))

    events.sort(key=lambda e: e[0])
    return [{'when': when(at), 'who': person_label, 'what': label} for at, person_label, label in events]


def workspace_data(consultation, viewer):
    terms = current_terms(consultation)
    state = workspace_state(consultation, terms)
    viewer_id = viewer.pk
    other = consultation.designer if viewer_id == consultation.customer_id else consultation.customer

    data = {
        'id': str(consultation.pk),
        'ref': f'CONS-{consultation.created_at:%Y}-{consultation.pk:06d}',
        'state': state,
        'me': {'name': viewer.first_name or viewer.username, 'fullName': viewer.get_full_name()},
        'designer': person(consultation.designer, consultation),
        'other': person(other, consultation),
        'project': project_rows(consultation),
        'messages': message_items(consultation, viewer_id),
        'files': file_items(consultation, viewer_id),
        'history': history_items(consultation),
        'sent': {
            'cancel': consultation.cancellation_requests.filter(status='requested').exists(),
            'refund': consultation.disputes.filter(dispute_type='refund_request').exclude(status='resolved').exists(),
        },
    }
    if terms is not None:
        data['terms'] = {
            'version': terms.version_number,
            'proposedOn': when(terms.created_at),
            'proposedBy': terms.proposed_by.get_full_name() or terms.proposed_by.username,
            'fee': float(terms.price),
            'currency': terms.currency,
            'delivery': terms.duration,
            'scope': terms.scope,
            'deliverables': split_list(terms.deliverables),
            'scheduling': terms.scheduling_details,
        }
    else:
        data['terms'] = None
    return data


def consultation_workspace_page(request):
    raw_id = request.GET.get('id', '')
    if not raw_id.isdigit():
        raise Http404
    consultation = (Consultation.objects.select_related('customer', 'designer')
                    .filter(pk=int(raw_id)).first())
    if consultation is None:
        raise Http404

    user = request.user
    if not user.is_authenticated:
        return redirect(f"{reverse('login')}?{urlencode({'next': request.get_full_path()})}")
    if user.pk not in (consultation.customer_id, consultation.designer_id):
        raise Http404                        # outsiders can't tell it exists
    if user.pk == consultation.designer_id:      # the designer has a page inside the Design Workspace
        return redirect('workspace_consultation', pk=consultation.pk)
    viewer = user

    response = getattr(consultation, 'designer_response', 'accepted')
    if response == 'declined' or (response == 'pending' and consultation.status == 'not_confirmed'):
        return redirect(f"{reverse('waiting_room')}?id={consultation.pk}")

    return render(request, 'consultation/consultation-workspace.html', {
        'workspace': workspace_data(consultation, viewer),
    })
