"""Catalog data in the exact shape static/js/shop.js and static/js/product.js expect."""
import re
from pathlib import Path

from django.conf import settings
from django.http import JsonResponse
from django.shortcuts import get_object_or_404, render
from django.templatetags.static import static
from django.urls import reverse
from django.utils.text import slugify
from django.views.decorators.http import require_GET

from .models import SystemSetting
from .views import catalog_queryset

# Database category name -> type id in shop.js
TYPE_IDS = {'Coffee Tables': 'living-tables'}

# Database room name -> room id in shop.js
ROOM_IDS = {'Dining Room': 'dining-kitchen'}

# Database name -> name used by the shop filters
COLOR_NAMES = {'Grey': 'Gray', 'Walnut': 'Brown', 'Oak': 'Light brown'}
SHAPE_NAMES = {'Round': 'Circular'}

# Shown while a product has no uploaded image
TYPE_IMAGES = {
    'sofas': 'assets/images/shop/type-sofas.jpg',
    'living-tables': 'assets/images/shop/type-living-tables.jpg',
}
ROOM_IMAGES = {
    'living-room': 'assets/images/home/General catalog living room.jpeg',
    'bedroom': 'assets/images/home/General catalog bedroom.jpeg',
    'dining-kitchen': 'assets/images/home/General catalog kitchen & dining.jpeg',
    'home-office': 'assets/images/home/General catalog home office.jpeg',
    'outdoor': 'assets/images/home/General category outdoor.jpeg',
    'gaming-room': 'assets/images/home/General catalog gamming room.jpeg',
}

# To give a product its own photo, add a file named after its SKU to this static folder:
# tab-002.jpg is the main photo, tab-002-2.jpg and tab-002-3.jpg are extra ones.
PHOTO_FOLDER = 'assets/images/products'
PHOTO_TYPES = ('.jpg', '.jpeg', '.png', '.webp')

# Photos already in the project, used until a file named after the SKU is added.
DEFAULT_PHOTOS = {
    'SOF-001': ['products/sofa-1.jpg', 'products/sofa-2.jpeg', 'products/sofa-3.jpeg', 'products/sofa-4.jpeg'],
    'SOF-002': ['home/hawaii-sofas.jpg'],
    'TAB-001': ['shop/type-living-tables.jpg'],
    'BED-001': ['home/soft-dreams-bed.jpg'],
    'BED-002': ['home/General catalog bedroom.jpeg'],
    'DIN-001': ['home/harmony-living-chairs.jpg'],
    'DIN-002': ['home/General catalog kitchen & dining.jpeg'],
    'DSK-001': ['home/home-office.jpg'],
    'DSK-002': ['home/General catalog gamming room.jpeg'],
    'RUG-001': ['shop/type-rugs.jpg', 'home/timeless-rug.jpg'],
    'LGT-001': ['shop/type-lighting.jpg'],
    'OLD-001': ['shop/type-lounge-chairs.jpg'],
}


def sku_photos(sku):
    """Static photos named after the SKU, main photo first."""
    pattern = re.compile(rf'{re.escape(sku)}(?:-(\d+))?', re.IGNORECASE)
    found = []
    for root in settings.STATICFILES_DIRS:
        folder = Path(root) / PHOTO_FOLDER
        if not folder.is_dir():
            continue
        for file in folder.iterdir():
            match = pattern.fullmatch(file.stem)
            if match and file.suffix.lower() in PHOTO_TYPES:
                found.append((int(match.group(1) or 1), file.name))
    return [static(f'{PHOTO_FOLDER}/{name}') for _, name in sorted(found)]


def product_photos(product):
    """Photos uploaded in the admin, then photos by SKU, then the colored squares from seed.py."""
    square = re.compile(rf'{re.escape(product.sku)}-[12](_\w+)?\.png', re.IGNORECASE)
    uploaded, squares = [], []
    for image in product.images.all():
        is_square = square.fullmatch(Path(image.image.name).name)
        (squares if is_square else uploaded).append(image.image.url)
    defaults = [static(f'assets/images/{path}') for path in DEFAULT_PHOTOS.get(product.sku, [])]
    return uploaded or sku_photos(product.sku) or defaults or squares


def products():
    return catalog_queryset().select_related(
        'category__parent', 'color', 'material', 'shape',
    ).prefetch_related('images', 'variants__color', 'variants__material')


def low_stock_threshold():
    value = SystemSetting.objects.filter(
        setting_key='low_stock_threshold').values_list('setting_value', flat=True).first()
    return int(value) if value and value.isdigit() else 5


def describe(product):
    """Values both pages need."""
    room = product.category.parent or product.category
    room_id = ROOM_IDS.get(room.name, slugify(room.name))
    type_id = TYPE_IDS.get(product.category.name, slugify(product.category.name))

    variants = [v for v in product.variants.all() if v.is_active] if product.has_variants else []
    if product.is_discontinued:
        stock = 0
    elif product.has_variants:
        stock = sum(v.stock_quantity for v in variants)
    else:
        stock = product.stock_quantity

    # Colors that are sold out are hidden, unless the whole product is sold out.
    options = [v for v in variants if v.stock_quantity > 0] or variants or [product]
    colors, materials = {}, []
    for option in options:
        if option.color:
            name = COLOR_NAMES.get(option.color.name, option.color.name)
            colors[name] = option.color.color_hexa
        material = option.material or product.material
        if material and material.name not in materials:
            materials.append(material.name)

    images = product_photos(product)
    if not images:
        fallback = TYPE_IMAGES.get(type_id) or ROOM_IMAGES.get(room_id) or ROOM_IMAGES['living-room']
        images = [static(fallback)]

    price = float(product.price)
    sale = float(product.sale_price) if product.sale_price is not None else None
    return {
        'room': room, 'room_id': room_id, 'type_id': type_id, 'stock': stock,
        'colors': colors, 'materials': materials, 'images': images, 'price': price,
        'sale': sale if sale is not None and sale < price else None,
        'shape': SHAPE_NAMES.get(product.shape.name, product.shape.name) if product.shape else '',
        'rating': round(product.avg_rating or 0, 1),
    }


HOME_PRODUCTS = 6


@require_GET
def home_page(request):
    """Best Products on sales: products with a sale price, in stock and best rated first."""
    cards = []
    for product in products():
        d = describe(product)
        if d['sale'] is None:
            continue
        cards.append({
            'name': product.name,
            'category': product.category.name,
            'image': d['images'][0],
            'inStock': d['stock'] > 0,
            'rating': d['rating'],
            'reviews': product.review_count,
            'oldPrice': d['price'],
            'price': d['sale'],
            'colors': list(d['colors'].values())[:4],
            'href': reverse('product', args=[product.pk]),
        })
    cards.sort(key=lambda c: (c['inStock'], c['rating'], c['reviews']), reverse=True)
    return render(request, 'home.html', {'home_products': cards[:HOME_PRODUCTS]})


@require_GET
def shop_products(request):
    low = low_stock_threshold()
    result = []
    for product in products():
        d = describe(product)
        on_sale = d['sale'] is not None
        result.append({
            'id': product.id,
            'name': product.name,
            'type': d['type_id'],
            'room': d['room_id'],
            'price': d['sale'] if on_sale else d['price'],
            'oldPrice': d['price'] if on_sale else None,
            'stock': 'out' if d['stock'] <= 0 else 'low' if d['stock'] <= low else 'in',
            'material': d['materials'][0] if d['materials'] else '',
            'shape': d['shape'],
            'colors': list(d['colors']),
            'rating': d['rating'],
            'reviews': product.review_count,
            'addedAt': product.created_at.isoformat(),
            'img': d['images'][0],
        })
    return JsonResponse({'results': result})


@require_GET
def product_page(request, product_id):
    product = get_object_or_404(products(), pk=product_id)
    d = describe(product)
    shop = reverse('shop')
    details = [
        f'{label} is {value.normalize():f} {unit}'
        for label, value, unit in (
            ('Length', product.length, 'cm'), ('Width', product.width, 'cm'),
            ('Height', product.height, 'cm'), ('Weight', product.weight, 'kg'))
        if value is not None
    ]
    reviews = product.reviews.filter(status='visible').select_related('user').order_by('-created_at')
    return render(request, 'product.html', {'product_data': {
        'id': product.id,
        'name': product.name,
        'sku': product.sku,
        'room': d['room'].name,
        'category': product.category.name,
        'breadcrumb': [
            {'label': 'Shop', 'href': shop},
            {'label': d['room'].name, 'href': f"{shop}?room={d['room_id']}"},
            {'label': product.name, 'href': ''},
        ],
        'description': product.description,
        'price': d['price'],
        'salePrice': d['sale'],
        'currency': '$',
        'stock': d['stock'],
        'lowStockThreshold': low_stock_threshold(),
        'rating': d['rating'],
        'reviewsCount': product.review_count,
        'purchased': False,
        'images': d['images'],
        'details': details,
        'colors': [{'name': name, 'hex': value} for name, value in d['colors'].items()],
        'materials': d['materials'],
        'shapes': [d['shape']] if d['shape'] else [],
        'reviews': [{'name': r.user.first_name or 'Customer', 'rating': r.rating, 'text': r.comment}
                    for r in reviews],
    }})
