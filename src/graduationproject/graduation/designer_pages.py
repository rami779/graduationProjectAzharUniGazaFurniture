"""Designer data in the exact shape designers.js, designer-profile.js and portfolio-item.js expect."""
import re
from datetime import datetime
from pathlib import Path
from zoneinfo import ZoneInfo

from django.db.models import Prefetch
from django.shortcuts import render
from django.templatetags.static import static
from django.utils.text import slugify

from .models import DesignerAvailability, DesignStyle, PortfolioItem
from .services import available_designers
from .storefront import ROOM_IMAGES

# Database space type -> room id (photos) and sidebar filters in designers.js
SPACES = {
    'Living room': ('living-room', ['living-rooms']),
    'Bedroom': ('bedroom', ['bedrooms']),
    'Dining and kitchen': ('dining-kitchen', ['dining-rooms', 'kitchens']),
    'Home office': ('home-office', []),
    'Outdoor': ('outdoor', ['outdoors']),
    'Gaming room': ('gaming-room', []),
}

# Database specialization -> sidebar filter in designers.js
SPECIALIZATION_FILTERS = {'Residential': 'residential'}

# Photos already in the project, used until the designer uploads a real one.
DEFAULT_PHOTOS = {
    'designer1': 'lana.png',
    'designer2': 'mera-profile.png',
    'designer3': 'omar.png',
    'designer5': 'sami.png',
}

# Gray silhouette for a designer who has no photo yet
NO_PHOTO = (
    "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 134 162'%3E"
    "%3Crect width='134' height='162' fill='%23e6e0da'/%3E%3Ccircle cx='67' cy='62' r='26' fill='%23a89a8c'/%3E"
    "%3Cpath d='M17 162c0-34 22-54 50-54s50 20 50 54z' fill='%23a89a8c'/%3E%3C/svg%3E")

DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday']


def designers():
    """Approved, active, published designers with their published projects."""
    return available_designers().prefetch_related(
        'specializations', 'styles',
        Prefetch('portfolio_items', queryset=PortfolioItem.objects.filter(
            status=PortfolioItem.Status.PUBLISHED,
        ).select_related('space_type', 'design_style').prefetch_related('media')
            .order_by('-completion_year', '-id')),
        Prefetch('availability_slots', queryset=DesignerAvailability.objects.order_by(
            'day_of_week', 'start_time')),
    ).order_by('first_name', 'last_name', 'id')


def is_seed_square(file, name):
    """True for the colored squares that seed.py creates."""
    return re.fullmatch(rf'{re.escape(name)}(_\w+)?\.png', Path(file.name).name) is not None


def style_key(name):
    """'Japandi Style' -> 'japandi', the key used in the JS files."""
    return slugify(name.removesuffix(' Style'))


def designer_photo(user):
    photo = user.designer_photo
    default = DEFAULT_PHOTOS.get(user.username)
    if photo and not (default and is_seed_square(photo, user.username)):
        return photo.url
    return static(f'assets/images/designers/{default}') if default else NO_PHOTO


def project_photos(user, item):
    """Uploaded photos, or project photos that match the style and the space."""
    uploaded = [m.file.url for m in item.media.all()
                if not is_seed_square(m.file, f'{user.username}-{item.pk}-{m.sort_order}')]
    if uploaded:
        return uploaded
    room_id = SPACES.get(item.space_type.name, ('', []))[0] if item.space_type else ''
    photos = [ROOM_IMAGES.get(room_id, ROOM_IMAGES['living-room'])]
    if item.design_style:
        style = f'assets/images/styles/{style_key(item.design_style.name)}.jpg'
        # The style photos show living rooms, so they only come first for living rooms.
        photos.insert(0 if room_id == 'living-room' else 1, style)
    return [static(path) for path in photos]


def project_data(user, item):
    photos = project_photos(user, item)
    return {
        'title': item.title,
        'image': photos[0],
        'gallery': photos,
        'description': item.description,
        'spec': {
            'space': item.space_type.name if item.space_type else '',
            'styles': item.design_style.name.removesuffix(' Style') if item.design_style else '',
            'area': f'{item.area.normalize():f} m²' if item.area is not None else '',
            'year': str(item.completion_year or ''),
        },
    }


def timezone_label(name):
    try:
        offset = datetime.now(ZoneInfo(name)).strftime('%z')
    except (KeyError, ValueError, OSError):
        return f'All times are in {name}'
    utc = f'UTC{offset[0]}{int(offset[1:3])}' + (f':{offset[3:]}' if offset[3:] != '00' else '')
    if name in ('Asia/Gaza', 'Asia/Hebron'):
        return f'All times are in Palestine Time ({utc})'
    return 'All times are in UTC' if name == 'UTC' else f'All times are in {name} time ({utc})'


def designer_data(user):
    items = list(user.portfolio_items.all())
    specializations = [s.name for s in user.specializations.all()]
    areas = {SPECIALIZATION_FILTERS[name] for name in specializations if name in SPECIALIZATION_FILTERS}
    for item in items:
        if item.space_type:
            areas.update(SPACES.get(item.space_type.name, ('', []))[1])
    projects = [project_data(user, item) for item in items]
    return {
        'id': str(user.pk),
        'name': user.get_full_name() or 'Designer',
        'title': user.professional_title,
        'photo': designer_photo(user),
        'verified': user.is_verified,
        'experience': user.years_experience,
        'specialties': specializations,
        'areas': sorted(areas),
        'styles': [style_key(s.name) for s in user.styles.all()],
        'works': [p['image'] for p in projects[:3]],
        'about': user.designer_about,
        'hours': [[DAYS[slot.day_of_week], f'{slot.start_time:%I:%M %p} – {slot.end_time:%I:%M %p}']
                  for slot in user.availability_slots.all()],
        'timezone': timezone_label(user.time_zone),
        'projects': projects,
    }


def find_designer(value):
    """The designer with this id, or None. Demo ids such as "mera-deep" are left to the JS files."""
    if not value.isascii() or not value.isdigit() or len(value) > 18:
        return None
    user = designers().filter(pk=int(value)).first()
    return designer_data(user) if user else None


def designers_page(request):
    return render(request, 'designers/designers.html', {
        'designers_data': [designer_data(user) for user in designers()]})


def designer_profile_page(request):
    own = str(request.user.pk) if request.user.is_authenticated else ''
    return render(request, 'designers/designer-profile.html', {
        'designer_data': find_designer(request.GET.get('id') or own)})


def portfolio_item_page(request):
    return render(request, 'designers/portfolio-item.html', {
        'designer_data': find_designer(request.GET.get('designer') or request.GET.get('id', ''))})


def consultation_request_page(request):
    return render(request, 'consultation/consultation-request.html', {
        'designer_data': find_designer(request.GET.get('designer', ''))})

def become_designer_page(request):
    """Apply for a Designer Account, in the shape become-designer.js expects (window.NESTRO_APPLICATION)."""
    application = {}
    user = request.user
    if user.is_authenticated:
        application = {'fullName': user.get_full_name(), 'email': user.email, 'phone': user.phone_number}
    names = DesignStyle.objects.order_by('id').values_list('name', flat=True)
    return render(request, 'designers/become-designer.html', {
        'application_data': application,
        'design_styles': [name.removesuffix(' Style') for name in names]})
