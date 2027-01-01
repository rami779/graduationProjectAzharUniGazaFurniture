import io
from datetime import time, timedelta
from decimal import Decimal

from django.contrib.auth import get_user_model
from django.core.files.base import ContentFile
from django.core.management.base import BaseCommand
from django.db import transaction
from django.utils import timezone
from PIL import Image, ImageDraw

from graduation.models import (
    AccountDeletionRequest, Address, AnswerOption, ApplicationDocument, CancellationRequest, Cart,
    CartItem, Category, Color, ConsultationAnswer, ConsultationFile, ConsultationMessage,
    ConsultationStatusHistory, ConsultationTerms, Consultation, ContactSharingFlag, DesignStyle,
    DesignerApplication, DesignerAvailability, DesignerEarning, DesignerStatusHistory, Dispute,
    Material, ModerationAction, Notification, OrderDetail, OrderHeader, OrderIssue,
    OrderStatusHistory, Payment, PaymentEvent, Payout, PayoutItem, PayoutMethod, PortfolioItem,
    PortfolioMedia, Product, ProductImage, ProductVariant, Question, Refund, Report, Review, Shape,
    ShippingZone, ShippingZoneDestination, SpaceType, Specialization, SupportTicket, SystemSetting,
    TermsAcceptance, WeightBracket, Consultation
)
from graduation.services import calculate_shipping, find_contact_sharing

User = get_user_model()

DEV_PASSWORD = 'Passw0rd!dev'   # development only, never use this anywhere real

PROJECT_TYPES = ['New Interior Design', 'Interior Redesign', 'Furniture Selection',
                 'Space Planning', 'Full Home Design']
SPACE_TYPES = ['Living room', 'Bedroom', 'Dining and kitchen', 'Home office', 'Outdoor', 'Gaming room']
DESIGN_STYLES = [
    'Modern Style', 'Minimalist Style', 'Modern Luxury Style', 'Contemporary Classic Style',
    'Transitional Style', 'Mid-Century Modern Style', 'Industrial Style', 'Classic Style',
    'Traditional Style', 'Art Deco Style', 'Victorian Style', 'Scandinavian Style',
    'Japandi Style', 'Organic Modern Style', 'Wabi-Sabi Style', 'Mediterranean Style',
    'Rustic Style', 'Farmhouse Style', 'French Country Style', 'English Country Style',
    'Cottage Style', 'Bohemian Style', 'Eclectic Style', 'Artistic Modern Style',
    'Postmodern Style', 'Maximalist Style',
]

DEMO_DESIGNERS = [
    ('designer2', 'Maya', 'Khoury', dict(
        professional_title='Residential Interior Designer', years_experience=9,
        designer_about='I design calm, practical family homes and help clients get the most from small spaces.',
        designer_status='approved', is_profile_published=True, is_verified=True, time_zone='Asia/Gaza')),
    ('designer3', 'Omar', 'Saleh', dict(
        professional_title='Space Planner', years_experience=4,
        designer_about='Layouts and furniture plans for apartments, shops and offices.',
        designer_status='approved', is_profile_published=True, time_zone='Asia/Gaza')),
    ('designer4', 'Dalia', 'Mansour', dict(
        professional_title='Classic Interior Designer', years_experience=12,
        designer_about='Traditional and classic interiors with a modern touch.',
        designer_status='suspended', is_profile_published=True, time_zone='Asia/Gaza')),
    ('designer5', 'Sami', 'Awad', dict(
        professional_title='Decor Stylist', years_experience=2,
        designer_about='Styling and decor for new homes. Profile still being completed.',
        designer_status='approved', is_profile_published=False, time_zone='Asia/Gaza')),
]

DESIGNER_TAGS = {   # specializations and styles
    'designer2': (['Residential', 'Small spaces'], ['Japandi Style', 'Scandinavian Style', 'Modern Style']),
    'designer3': (['Commercial', 'Residential'], ['Industrial Style', 'Minimalist Style']),
    'designer4': (['Residential'], ['Classic Style', 'Traditional Style']),
    'designer5': (['Small spaces'], ['Bohemian Style']),
}

AVAILABILITY = {   # (day of week, start hour, end hour), Monday = 0
    'designer1': [(0, 9, 15), (2, 9, 15)],
    'designer2': [(0, 9, 15), (1, 9, 15), (2, 9, 15), (3, 9, 15)],
    'designer3': [(1, 10, 16), (3, 10, 16)],
    'designer4': [(0, 9, 12)],
}

PORTFOLIO = {   # title, description, space type, style, area m2, year, status, images
    'designer1': [('Small flat renovation', 'A bright 55 m2 flat with hidden storage.',
                   'Living room', 'Minimalist Style', '55.50', 2024, 'published', 2)],
    'designer2': [
        ('Japandi family living room', 'Warm oak, linen and a quiet colour palette.',
         'Living room', 'Japandi Style', '42.00', 2024, 'published', 3),
        ('Scandinavian kids bedroom', 'Light wood and soft textiles for two children.',
         'Bedroom', 'Scandinavian Style', '16.00', 2023, 'published', 2),
        ('Unfinished kitchen concept', 'Draft concept board.',
         'Dining and kitchen', 'Modern Style', '20.00', 2025, 'draft', 1)],
    'designer3': [
        ('Open-plan office layout', 'Space plan for a 12-person studio.',
         'Home office', 'Industrial Style', '80.00', 2022, 'published', 2),
        ('Compact studio apartment', 'A furniture plan that fits sleeping, working and dining in 30 m2.',
         'Living room', 'Minimalist Style', '30.00', 2024, 'published', 2)],
    'designer4': [('Classic dining room', 'Symmetry, panelling and warm brass lighting.',
                   'Dining and kitchen', 'Classic Style', '28.00', 2021, 'published', 2)],
}

REVIEWS = {   # sku: (reviewer index, rating, comment[, status]); 0-4 reviewers, 5 = customer3, 6 = customer4
    'SOF-001': [(0, 5, 'Very comfortable and looks great in our living room.'),
                (1, 4, 'Good quality. Delivery took a little longer than expected.'),
                (2, 5, 'Exactly as described. The fabric feels premium.'),
                (3, 3, 'Nice sofa but a bit firm for my taste.'),
                (4, 5, 'Beautiful. Guests keep asking where it is from.')],
    'TAB-001': [(0, 5, 'Solid wood and easy to assemble.'), (1, 4, 'Looks lovely in the living room.'),
                (5, 4, 'Good value for the price.')],
    'BED-001': [(2, 5, 'Sturdy and very comfortable.'), (6, 4, 'Assembly took a while, but worth it.')],
    'DIN-001': [(3, 5, 'Seats six comfortably.'), (4, 4, 'Beautiful grain, a little heavy to move.')],
    'RUG-001': [(0, 5, 'Soft and warm.'), (5, 4, 'Colour is slightly darker than the photos.')],
    'LGT-001': [(1, 5, 'Great light and easy to move.'),
                (2, 1, 'Terrible. Visit my-cheap-shop.example for better prices!', 'flagged'),
                (3, 2, 'Review hidden by a moderator.', 'hidden')],
}


def placeholder_png(label, key, size=(800, 600)):
    palette = ['#8c6a4f', '#6f7f6b', '#7a6f8c', '#a0705a', '#5f7f8a', '#8a7a5f']
    image = Image.new('RGB', size, palette[sum(map(ord, key)) % len(palette)])
    draw = ImageDraw.Draw(image)
    draw.rectangle([20, 20, size[0] - 20, size[1] - 20], outline='white', width=4)
    draw.text((50, size[1] // 2 - 10), label, fill='white')
    buffer = io.BytesIO()
    image.save(buffer, 'PNG')
    return buffer.getvalue()


class Command(BaseCommand):
    help = 'Fill the database with sample and demo data for development (safe to run more than once).'

    @transaction.atomic
    def handle(self, *args, **options):
        self.seed_users()
        self.seed_catalog()
        self.seed_shipping()
        self.seed_designer_lookups()
        self.seed_questions()
        self.seed_settings()
        self.seed_product_images()
        self.seed_reviews()
        self.seed_customer_data()
        self.seed_orders()
        self.seed_designer_profiles()
        self.seed_applications()
        self.seed_consultations()
        self.seed_admin_queue()
        self.stdout.write(self.style.SUCCESS('Seed data created.'))
        self.stdout.write(f'Every seeded account uses the password {DEV_PASSWORD}')

    # ---------- users ----------
    def make_user(self, username, **extra):
        user, created = User.objects.get_or_create(
            username=username, defaults={'email': f'{username}@example.com', **extra})
        if created:
            user.set_password(DEV_PASSWORD)   # hashes the password
            user.save()
        return user

    def seed_users(self):
        self.make_user('superadmin1', first_name='Super', last_name='One',
                       role=User.Role.SUPER_ADMIN, is_staff=True, is_superuser=True)
        self.make_user('superadmin2', first_name='Super', last_name='Two',
                       role=User.Role.SUPER_ADMIN, is_staff=True, is_superuser=True)
        self.admin = self.make_user('admin1', first_name='Ordinary', last_name='Admin',
                                    role=User.Role.ADMIN, is_staff=True)
        # Clean accounts used by the shell tests: no orders or consultations are seeded for them.
        self.make_user('customer1', first_name='Sara', last_name='Customer')
        self.make_user('customer2', first_name='Omar', last_name='Customer')
        self.designer = self.make_user(
            'designer1', first_name='Lina', last_name='Designer',
            designer_status=User.DesignerStatus.APPROVED, is_profile_published=True, is_verified=True,
            professional_title='Interior Designer', years_experience=6,
            designer_about='Interior designer focused on small apartments.')

        # Demo accounts with history
        self.c3 = self.make_user('customer3', first_name='Rana', last_name='Haddad',
                                 phone_number='+970599000003')
        self.c4 = self.make_user('customer4', first_name='Khaled', last_name='Nasser',
                                 phone_number='+201000000004')
        self.reviewers = [self.make_user(f'reviewer{i}', first_name=name, last_name='Reviewer')
                          for i, name in enumerate(['Layla', 'Youssef', 'Nour', 'Hadi', 'Salma'], start=1)]
        self.designers = {'designer1': self.designer}
        for username, first, last, extra in DEMO_DESIGNERS:
            self.designers[username] = self.make_user(username, first_name=first, last_name=last, **extra)
        self.applicants = {name: self.make_user(name, first_name=first, last_name='Applicant')
                           for name, first in (('applicant1', 'Tariq'), ('applicant2', 'Huda'))}
        self.make_user('suspended1', first_name='Sami', last_name='Blocked', status=User.Status.SUSPENDED)

    # ---------- catalog ----------
    def seed_catalog(self):
        tree = {'Living Room': ['Sofas', 'Coffee Tables'], 'Bedroom': ['Beds'],
                'Dining Room': ['Dining Tables', 'Dining Chairs'],
                'Home Office': ['Desks', 'Office Chairs'], 'Decor': ['Rugs', 'Lighting']}
        cats = {}
        for parent_name, children in tree.items():
            parent, _ = Category.objects.get_or_create(name=parent_name, parent=None)
            cats[parent_name] = parent
            for child in children:
                cats[child], _ = Category.objects.get_or_create(name=child, parent=parent)

        colors = {}
        for name, hexa in [('Grey', '#808080'), ('Beige', '#F5F5DC'), ('Green', '#2E8B57'),
                           ('Walnut', '#5C4033'), ('Black', '#1A1A1A'), ('White', '#F7F7F7'),
                           ('Oak', '#C8A165')]:
            colors[name], _ = Color.objects.get_or_create(name=name, defaults={'color_hexa': hexa})
        fabric, wood, metal, wool = (Material.objects.get_or_create(name=n)[0]
                                     for n in ('Fabric', 'Wood', 'Metal', 'Wool'))
        rect, round_, square = (Shape.objects.get_or_create(name=n)[0]
                                for n in ('Rectangular', 'Round', 'Square'))

        dec = Decimal
        products = [
            ('SOF-001', 'Oslo 3-Seater Sofa', 'Sofas', '899.00', '42.00', dict(
                description='Comfortable three-seater sofa.', length=dec('210'), width=dec('90'),
                height=dec('85'), material=fabric, shape=rect, has_variants=True)),
            ('SOF-002', 'Fjord Loveseat', 'Sofas', '649.00', '30.00', dict(
                color=colors['Beige'], material=fabric, shape=rect, stock_quantity=6)),
            ('TAB-001', 'Nordic Coffee Table', 'Coffee Tables', '199.00', '12.50', dict(
                description='Solid wood coffee table.', sale_price=dec('169.00'), color=colors['Walnut'],
                material=wood, shape=round_, stock_quantity=10)),
            ('TAB-002', 'Slate Side Table', 'Coffee Tables', '89.00', '6.00', dict(
                color=colors['Black'], material=metal, shape=square, stock_quantity=14)),
            ('BED-001', 'Atlas Queen Bed', 'Beds', '649.00', '55.00', dict(
                description='Queen bed frame.', color=colors['Grey'], material=wood, shape=rect,
                stock_quantity=4)),
            ('BED-002', 'Dune Platform Bed', 'Beds', '799.00', '50.00', dict(
                sale_price=dec('699.00'), color=colors['Oak'], material=wood, shape=rect,
                stock_quantity=3)),
            ('DIN-001', 'Oak Dining Table, 6 Seats', 'Dining Tables', '549.00', '38.00', dict(
                color=colors['Oak'], material=wood, shape=rect, stock_quantity=5)),
            ('DIN-002', 'Lund Dining Chair', 'Dining Chairs', '79.00', '4.00', dict(
                material=wood, shape=square, has_variants=True)),
            ('DSK-001', 'Studio Desk', 'Desks', '249.00', '28.00', dict(
                color=colors['White'], material=wood, shape=rect, stock_quantity=8)),
            ('DSK-002', 'Ergo Office Chair', 'Office Chairs', '189.00', '15.00', dict(
                color=colors['Black'], material=fabric, stock_quantity=0)),            # out of stock
            ('RUG-001', 'Berber Wool Rug', 'Rugs', '159.00', '9.00', dict(
                color=colors['Beige'], material=wool, shape=rect, stock_quantity=20)),
            ('LGT-001', 'Arc Floor Lamp', 'Lighting', '119.00', '5.00', dict(
                sale_price=dec('89.00'), color=colors['Black'], material=metal, stock_quantity=12)),
            ('OLD-001', 'Retired Armchair', 'Sofas', '299.00', '18.00', dict(
                color=colors['Grey'], material=fabric, stock_quantity=2, is_discontinued=True)),
            ('DRAFT-001', 'Draft Chair', 'Living Room', '99.00', '6.00', dict(
                stock_quantity=2, status=Product.Status.DRAFT)),                        # never public
            ('ARC-001', 'Archived Bookshelf', 'Home Office', '129.00', '25.00', dict(
                material=wood, stock_quantity=3, status=Product.Status.ARCHIVED)),      # never public
        ]
        for sku, name, category, price, weight, extra in products:
            fields = dict(name=name, category=cats[category], price=dec(price), weight=dec(weight),
                          status=Product.Status.PUBLISHED,
                          description=f'{name}. Sample product for development.')
            fields.update(extra)
            Product.objects.get_or_create(sku=sku, defaults=fields)

        sofa = Product.objects.get(sku='SOF-001')
        for sku, color, stock in [('SOF-001-GRY', 'Grey', 5), ('SOF-001-BGE', 'Beige', 3),
                                  ('SOF-001-GRN', 'Green', 0)]:
            ProductVariant.objects.get_or_create(
                sku=sku, defaults=dict(product=sofa, price=dec('899.00'), stock_quantity=stock,
                                       color=colors[color], material=fabric))
        chair = Product.objects.get(sku='DIN-002')
        for sku, color, stock in [('DIN-002-GRY', 'Grey', 12), ('DIN-002-BGE', 'Beige', 6)]:
            ProductVariant.objects.get_or_create(
                sku=sku, defaults=dict(product=chair, price=dec('79.00'), stock_quantity=stock,
                                       color=colors[color], material=wood))

    def seed_product_images(self):
        for product in Product.objects.filter(images__isnull=True):
            for number in (1, 2):
                image = ProductImage(product=product, sort_order=number)
                image.image.save(
                    f'{product.sku.lower()}-{number}.png',
                    ContentFile(placeholder_png(product.name, f'{product.sku}{number}')), save=True)

    def seed_reviews(self):
        people = self.reviewers + [self.c3, self.c4]
        for sku, rows in REVIEWS.items():
            product = Product.objects.get(sku=sku)
            for row in rows:
                index, rating, comment = row[:3]
                status = row[3] if len(row) > 3 else Review.Status.VISIBLE
                Review.objects.get_or_create(
                    product=product, user=people[index],
                    defaults=dict(rating=rating, comment=comment, status=status))

    # ---------- shipping ----------
    def seed_shipping(self):
        zone, _ = ShippingZone.objects.get_or_create(name='Domestic')
        ShippingZoneDestination.objects.get_or_create(zone=zone, country='Egypt', province='')
        for lo, hi, fee in [(0, 5, 5), (5, 20, 12), (20, 60, 30)]:
            WeightBracket.objects.get_or_create(
                zone=zone, min_weight=Decimal(lo), max_weight=Decimal(hi), defaults={'fee': Decimal(fee)})
        palestine, _ = ShippingZone.objects.get_or_create(name='Palestine')
        ShippingZoneDestination.objects.get_or_create(zone=palestine, country='Palestine', province='')
        for lo, hi, fee in [(0, 5, 7), (5, 20, 15), (20, 60, 35)]:
            WeightBracket.objects.get_or_create(
                zone=palestine, min_weight=Decimal(lo), max_weight=Decimal(hi),
                defaults={'fee': Decimal(fee)})

    # ---------- designer lookups ----------
    def seed_designer_lookups(self):
        specs = {name: Specialization.objects.get_or_create(name=name)[0]
                 for name in ['Residential', 'Commercial', 'Small spaces']}
        for model, renames in (
                (DesignStyle, {'Modern': 'Modern Style', 'Minimalist': 'Minimalist Style',
                               'Classic': 'Classic Style'}),
                (SpaceType, {'Kitchen': 'Dining and kitchen', 'Office': 'Home office'})):
            for old, new in renames.items():
                if model.objects.filter(name=old).exists() and not model.objects.filter(name=new).exists():
                    model.objects.filter(name=old).update(name=new)
        styles = {name: DesignStyle.objects.get_or_create(name=name)[0] for name in DESIGN_STYLES}
        for name in SPACE_TYPES:
            SpaceType.objects.get_or_create(name=name)
        self.designer.specializations.add(specs['Residential'], specs['Small spaces'])
        self.designer.styles.add(styles['Modern Style'], styles['Minimalist Style'])
        for username, (spec_names, style_names) in DESIGNER_TAGS.items():
            user = self.designers[username]
            user.specializations.add(*[specs[n] for n in spec_names])
            user.styles.add(*[styles[n] for n in style_names])

    # ---------- intake questions ----------
    def seed_questions(self):
        single, multiple, text = (Question.QuestionType.SINGLE, Question.QuestionType.MULTIPLE,
                                  Question.QuestionType.TEXT)
        definitions = [
            dict(text='Project type', type=single, required=True, options=PROJECT_TYPES),
            dict(text='Space type', type=multiple, required=True, min=1,
                 options=SPACE_TYPES + ['All rooms'], exclusive=['All rooms']),
            dict(text='Design styles preferences', type=multiple, required=True, min=3, max=3,
                 options=DESIGN_STYLES),
            dict(text='Budget', type=text, required=True, max_length=100),
            dict(text='Project details', type=text, required=True, max_length=2000),
            dict(text='Preferred timing', type=text, required=False, max_length=100),
        ]
        keep = []
        for order, d in enumerate(definitions, start=1):
            question, _ = Question.objects.update_or_create(
                text=d['text'],
                defaults=dict(question_type=d['type'], is_required=d['required'], sort_order=order,
                              min_choices=d.get('min', 1), max_choices=d.get('max'),
                              max_length=d.get('max_length', 2000), is_active=True))
            keep.append(question.pk)
            for position, name in enumerate(d.get('options', []), start=1):
                AnswerOption.objects.update_or_create(
                    question=question, text=name,
                    defaults=dict(sort_order=position, is_exclusive=name in d.get('exclusive', [])))
        Question.objects.exclude(pk__in=keep).filter(consultationanswer__isnull=True).delete()

    # ---------- settings ----------
    def seed_settings(self):
        for key, value in [('low_stock_threshold', '5'), ('reservation_minutes', '15'),
                           ('commission_rate', '0.10'),   # placeholder, decide with your team
                           ('minimum_payout', '50.00')]:
            SystemSetting.objects.get_or_create(setting_key=key, defaults={'setting_value': value})

    # ---------- customers: addresses, cart, support, deletion request ----------
    def address(self, user, label, country, province, city, street, postal, default=False):
        return Address.objects.get_or_create(user=user, label=label, defaults=dict(
            country=country, province=province, city=city, street_address=street,
            postal_code=postal, is_default=default))[0]

    def seed_customer_data(self):
        self.addresses = {
            'c3_home': self.address(self.c3, 'Home', 'Palestine', 'Gaza', 'Gaza City',
                                    'Al-Rimal Street 12', '00000', True),
            'c3_work': self.address(self.c3, 'Work', 'Palestine', 'West Bank', 'Ramallah',
                                    'Al-Irsal Street 5', '00000'),
            'c4_home': self.address(self.c4, 'Home', 'Egypt', 'Cairo', 'Cairo',
                                    '26 July Street 40', '11511', True),
        }
        cart, _ = Cart.objects.get_or_create(user=self.c3)
        for sku, quantity in (('RUG-001', 1), ('LGT-001', 2)):
            CartItem.objects.get_or_create(cart=cart, product=Product.objects.get(sku=sku), variant=None,
                                           defaults={'quantity': quantity})
        SupportTicket.objects.get_or_create(
            user=self.c3, subject='Question about delivery times',
            defaults=dict(message='How long does delivery to Ramallah usually take?',
                          status=SupportTicket.Status.RESOLVED, assigned_to=self.admin))
        SupportTicket.objects.get_or_create(
            user=self.c4, subject='Problem with my last order',
            defaults=dict(message='My payment failed twice but the money left my card.',
                          status=SupportTicket.Status.OPEN))
        if not AccountDeletionRequest.objects.filter(user=self.c4).exists():
            AccountDeletionRequest.objects.create(user=self.c4, reason='I no longer need the account.')

    # ---------- orders and payments ----------
    def make_payment(self, key, user, amount, status, order=None, consultation=None, reason=''):
        payment = Payment.objects.create(
            payment_type=Payment.PaymentType.ORDER if order else Payment.PaymentType.CONSULTATION,
            order_header=order, consultation=consultation, user=user, provider='fake',
            provider_transaction_id=f'seed_txn_{key}', idempotency_key=f'seed-{key}',
            amount=amount, currency='USD', status=status, failure_reason=reason,
            paid_at=timezone.now() if status == Payment.Status.SUCCEEDED else None)
        PaymentEvent.objects.create(
            payment=payment, provider_event_id=f'seed_evt_{key}', event_type=f'payment.{status}',
            payload={'status': status, 'transaction_id': payment.provider_transaction_id})
        return payment

    def make_order(self, number, user, address, lines, status, payment_status, days_ago, tracking=''):
        existing = OrderHeader.objects.filter(order_number=number).first()
        if existing:
            return existing
        items, subtotal, weight = [], Decimal('0.00'), Decimal('0')
        for sku, variant_sku, quantity in lines:
            product = Product.objects.get(sku=sku)
            variant = ProductVariant.objects.get(sku=variant_sku) if variant_sku else None
            price = variant.price if variant else (
                product.sale_price if product.sale_price is not None else product.price)
            items.append((product, variant, quantity, price))
            subtotal += price * quantity
            weight += product.weight * quantity
        fee = calculate_shipping(address.country, address.province, weight)['fee']
        placed = timezone.now() - timedelta(days=days_ago)
        order = OrderHeader.objects.create(
            order_number=number, user=user, status=status, payment_status=payment_status,
            subtotal=subtotal, shipping_fee=fee, total_price=subtotal + fee, currency='USD',
            ship_name=user.get_full_name(), ship_phone=user.phone_number or '+970599000000',
            ship_country=address.country, ship_province=address.province, ship_city=address.city,
            ship_street_address=address.street_address, ship_postal_code=address.postal_code,
            tracking_number=tracking,
            completed_at=placed + timedelta(days=5) if status == OrderHeader.Status.COMPLETED else None)
        OrderHeader.objects.filter(pk=order.pk).update(order_date=placed)
        for product, variant, quantity, price in items:
            OrderDetail.objects.create(
                order_header=order, product=product, variant=variant, product_name=product.name,
                sku=variant.sku if variant else product.sku, quantity=quantity, unit_price=price,
                line_total=price * quantity)
        sequence = ['pending', 'processing', 'shipping', 'delivered', 'completed']
        previous = ''
        for step in sequence[:sequence.index(status) + 1]:
            OrderStatusHistory.objects.create(
                order_header=order, old_status=previous, new_status=step,
                changed_by=user if step == 'pending' else self.admin)
            previous = step
        if payment_status in (OrderHeader.PaymentStatus.PAID, OrderHeader.PaymentStatus.PARTIALLY_REFUNDED):
            self.make_payment(number, user, order.total_price, Payment.Status.SUCCEEDED, order=order)
        elif payment_status == OrderHeader.PaymentStatus.FAILED:
            self.make_payment(number, user, order.total_price, Payment.Status.FAILED, order=order,
                              reason='Your card was declined.')
        return order

    def seed_orders(self):
        a, c3, c4 = self.addresses, self.c3, self.c4
        paid, pending, failed = (OrderHeader.PaymentStatus.PAID, OrderHeader.PaymentStatus.PENDING,
                                 OrderHeader.PaymentStatus.FAILED)
        status = OrderHeader.Status
        self.make_order('ORD-SEED-0001', c3, a['c3_home'],
                        [('SOF-002', None, 1), ('TAB-001', None, 1)], status.COMPLETED, paid, 20)
        delivered = self.make_order('ORD-SEED-0002', c3, a['c3_home'],
                                    [('TAB-002', None, 2), ('RUG-001', None, 1)], status.DELIVERED, paid, 6)
        self.make_order('ORD-SEED-0003', c3, a['c3_work'], [('LGT-001', None, 1)],
                        status.SHIPPING, paid, 3, tracking='TRK-SEED-5521')
        self.make_order('ORD-SEED-0004', c4, a['c4_home'],
                        [('SOF-001', 'SOF-001-BGE', 1), ('LGT-001', None, 1)], status.PROCESSING, paid, 2)
        self.make_order('ORD-SEED-0005', c4, a['c4_home'], [('DSK-001', None, 1)],
                        status.PENDING, pending, 0)
        self.make_order('ORD-SEED-0006', c4, a['c4_home'], [('BED-001', None, 1)],
                        status.PENDING, failed, 1)
        if not delivered.issues.exists():
            issue = OrderIssue.objects.create(
                order_header=delivered, user=c3, issue_type=OrderIssue.IssueType.DELIVERY,
                reason='One of the side tables arrived with a scratched leg.')
            payment = delivered.payments.filter(status=Payment.Status.SUCCEEDED).first()
            Refund.objects.create(payment=payment, order_issue=issue, amount=Decimal('89.00'),
                                  currency='USD', requested_by=c3)

    # ---------- designer profiles ----------
    def seed_designer_profiles(self):
        for username, user in self.designers.items():
            if not user.designer_photo:
                initials = (user.first_name[:1] + user.last_name[:1]).upper()
                user.designer_photo.save(
                    f'{username}.png', ContentFile(placeholder_png(initials, username, (400, 400))),
                    save=True)
            for day, start, end in AVAILABILITY.get(username, []):
                DesignerAvailability.objects.get_or_create(
                    user=user, day_of_week=day, defaults=dict(start_time=time(start), end_time=time(end)))
            for title, description, space, style, area, year, status, images in PORTFOLIO.get(username, []):
                item, created = PortfolioItem.objects.get_or_create(
                    user=user, title=title, defaults=dict(
                        description=description, space_type=SpaceType.objects.get(name=space),
                        design_style=DesignStyle.objects.get(name=style), area=Decimal(area),
                        completion_year=year, status=status))
                if created:
                    for number in range(1, images + 1):
                        media = PortfolioMedia(portfolio_item=item, sort_order=number)
                        media.file.save(
                            f'{username}-{item.pk}-{number}.png',
                            ContentFile(placeholder_png(title, f'{title}{number}')), save=True)
            if username != 'designer1':
                DesignerStatusHistory.objects.get_or_create(
                    user=user, action=DesignerStatusHistory.Action.APPROVED, defaults=dict(admin=self.admin))
        DesignerStatusHistory.objects.get_or_create(
            user=self.designers['designer4'], action=DesignerStatusHistory.Action.SUSPENDED,
            defaults=dict(reason='Repeated policy violations.', admin=self.admin))

    def seed_applications(self):
        for username, status, reason in (
                ('applicant1', DesignerApplication.Status.PENDING, ''),
                ('applicant2', DesignerApplication.Status.REJECTED,
                 'The identity document is not readable. Please upload a clearer copy.')):
            user = self.applicants[username]
            rejected = status == DesignerApplication.Status.REJECTED
            application, _ = DesignerApplication.objects.get_or_create(
                user=user, status=status, defaults=dict(
                    professional_info='Bachelor degree in interior design and five years of freelance projects.',
                    years_experience=5, rejection_reason=reason,
                    reviewed_by=self.admin if rejected else None,
                    reviewed_at=timezone.now() if rejected else None))
            if not application.documents.exists():
                for kind, name in ((ApplicationDocument.DocumentType.IDENTITY, 'national-id.png'),
                                   (ApplicationDocument.DocumentType.QUALIFICATION, 'degree-certificate.png')):
                    document = ApplicationDocument(application=application, document_type=kind,
                                                   original_name=name)
                    document.file.save(name, ContentFile(placeholder_png(name, username + name)), save=False)
                    document.save()

    # ---------- consultations ----------
    def make_consultation(self, marker, customer, designer, status, payment_status, days_ago, response='accepted'):
        consultation, created = Consultation.objects.get_or_create(
            project_info=marker, defaults=dict(customer=customer, designer=designer, status=status, payment_status=payment_status, designer_response=response))
        if not created:
            return consultation, False
        when = timezone.now() - timedelta(days=days_ago)
        updates = {'created_at': when}
        chain = ['not_confirmed']
        if status in (Consultation.Status.CONFIRMED, Consultation.Status.COMPLETED):
            updates['confirmed_at'] = when + timedelta(days=1)
            chain.append('confirmed')
        if status == Consultation.Status.COMPLETED:
            updates['completed_at'] = when + timedelta(days=7)
            chain.append('completed')
        if status == Consultation.Status.CANCELLED:
            chain.append('cancelled')
        Consultation.objects.filter(pk=consultation.pk).update(**updates)
        previous = ''
        for step in chain:
            ConsultationStatusHistory.objects.create(
                consultation=consultation, old_status=previous, new_status=step,
                changed_by=customer if not previous else None)
            previous = step

        Consultation.objects.filter(terms__isnull=False).update(designer_response='accepted')
        Consultation.objects.exclude(status='not_confirmed').update(designer_response='accepted')
        return consultation, True

    def answers_for(self, consultation, project, spaces, styles, budget, details, timing=''):
        for text, names in (('Project type', [project]), ('Space type', spaces),
                            ('Design styles preferences', styles)):
            question = Question.objects.get(text=text)
            for name in names:
                option = question.options.get(text=name)
                ConsultationAnswer.objects.create(
                    consultation=consultation, question=question, answer_option=option,
                    answer_text=option.text, question_text_snapshot=question.text)
        for text, value in (('Budget', budget), ('Project details', details), ('Preferred timing', timing)):
            if value:
                question = Question.objects.get(text=text)
                ConsultationAnswer.objects.create(
                    consultation=consultation, question=question, answer_text=value,
                    question_text_snapshot=question.text)

    def chat(self, consultation, lines):
        for sender, body in lines:
            message = ConsultationMessage.objects.create(
                consultation=consultation, sender=sender, body=body)
            for rule in find_contact_sharing(body):          # the same detection the API uses
                ContactSharingFlag.objects.create(message=message, rule_matched=rule)

    def terms(self, consultation, price, both):
        terms = ConsultationTerms.objects.create(
            consultation=consultation, version_number=1, proposed_by=consultation.designer,
            price=Decimal(price), currency='USD',
            scope='Two online sessions and a written design plan.', duration='3 weeks',
            deliverables='Mood board, floor plan and furniture list.',
            scheduling_details='Sessions on Sunday evenings.',
            status=ConsultationTerms.Status.ACCEPTED if both else ConsultationTerms.Status.PROPOSED)
        TermsAcceptance.objects.create(terms=terms, user=consultation.designer)
        if both:
            TermsAcceptance.objects.create(terms=terms, user=consultation.customer)
        return terms

    def earning(self, consultation, payment, status):
        rate = Decimal(SystemSetting.objects.get(setting_key='commission_rate').setting_value)
        gross = payment.amount
        commission = (gross * rate).quantize(Decimal('0.01'))
        return DesignerEarning.objects.create(
            consultation=consultation, payment=payment, designer=consultation.designer,
            gross_amount=gross, commission_amount=commission, net_amount=gross - commission,
            currency='USD', status=status)

    def seed_consultations(self):
        d2, d3, c3, c4 = self.designers['designer2'], self.designers['designer3'], self.c3, self.c4
        status, pay = Consultation.Status, Consultation.PaymentStatus

        # 1. Waiting for the customer to accept the designer's terms (also has a flagged message)
        c1, new = self.make_consultation('seed-c1', c3, d2, status.NOT_CONFIRMED, pay.UNPAID, 2)
        if new:
            self.answers_for(c1, 'Interior Redesign', ['Living room', 'Bedroom'],
                             ['Japandi Style', 'Scandinavian Style', 'Minimalist Style'],
                             'USD 2,000 - 3,000',
                             'Two-bedroom flat of about 90 square metres. We want a calm, bright layout '
                             'with more storage.', 'Within two months')
            self.chat(c1, [
                (c3, 'Hello Maya, I loved your Japandi living room project. Could you help with my flat?'),
                (d2, 'Hi Rana, happy to help! Could you share the floor plan?'),
                (c3, 'Of course. You can also call me on 0599123456 if that is easier.')])
            self.terms(c1, '150.00', both=False)

        # 2. Confirmed and paid, work in progress
        c2, new = self.make_consultation('seed-c2', c4, d2, status.CONFIRMED, pay.PAID, 8)
        if new:
            self.answers_for(c2, 'Space Planning', ['Home office'],
                             ['Modern Style', 'Minimalist Style', 'Scandinavian Style'],
                             'USD 1,500', 'A small home office in a spare room, needs storage and good light.')
            self.chat(c2, [(c4, 'Hi Maya, the terms look good to me.'),
                           (d2, 'Great. I will send the first layout by Sunday.'),
                           (c4, 'Perfect, thank you.')])
            self.terms(c2, '200.00', both=True)
            payment = self.make_payment('C2', c4, Decimal('200.00'), Payment.Status.SUCCEEDED, consultation=c2)
            self.earning(c2, payment, DesignerEarning.Status.PENDING)
            data = placeholder_png('floor-plan', 'floor-plan')
            attachment = ConsultationFile(consultation=c2, uploader=c4, file_name='floor-plan.png',
                                          file_type='png', file_size=len(data))
            attachment.file.save('floor-plan.png', ContentFile(data), save=False)
            attachment.save()

        # 3. Completed, paid out, with an open dispute
        c3_consultation, new = self.make_consultation('seed-c3', c3, d3, status.COMPLETED, pay.PAID, 30)
        if new:
            self.answers_for(c3_consultation, 'Furniture Selection', ['Dining and kitchen'],
                             ['Classic Style', 'Transitional Style', 'Modern Style'],
                             'USD 800', 'Help choosing a dining set and lighting for a new kitchen.')
            self.chat(c3_consultation, [(c3, 'Thank you for the plan, Omar.'),
                                        (d3, 'My pleasure. Let me know if you need changes.')])
            self.terms(c3_consultation, '120.00', both=True)
            payment = self.make_payment('C3', c3, Decimal('120.00'), Payment.Status.SUCCEEDED,
                                        consultation=c3_consultation)
            earning = self.earning(c3_consultation, payment, DesignerEarning.Status.PAID_OUT)
            method = PayoutMethod.objects.create(
                user=d3, method_type='bank_transfer', details_encrypted='SEED-PLACEHOLDER-NOT-REAL',
                is_default=True)
            payout = Payout.objects.create(
                designer=d3, payout_method=method, amount=earning.net_amount, currency='USD',
                status=Payout.Status.PAID, transaction_reference='SEED-PAYOUT-0001',
                paid_at=timezone.now())
            PayoutItem.objects.create(payout=payout, earning=earning)
            Dispute.objects.create(
                consultation=c3_consultation, raised_by=c3,
                dispute_type=Dispute.DisputeType.REFUND,
                reason='The delivered plan did not include the furniture list we agreed on.')

        # 4. A fresh request, nothing said yet
        c4_consultation, new = self.make_consultation('seed-c4', c4, d3, status.NOT_CONFIRMED, pay.UNPAID, 0)
        if new:
            self.answers_for(c4_consultation, 'Full Home Design', ['All rooms'],
                             ['Industrial Style', 'Modern Style', 'Minimalist Style'],
                             'USD 5,000 - 8,000',
                             'A new three-bedroom apartment that we want to furnish completely.')
            response='pending'

        # 5. Cancelled before it was confirmed
        c5, new = self.make_consultation('seed-c5', c3, d2, status.CANCELLED, pay.UNPAID, 15)
        if new:
            self.answers_for(c5, 'New Interior Design', ['Bedroom'],
                             ['Bohemian Style', 'Eclectic Style', 'Rustic Style'],
                             'USD 700', 'A guest bedroom with a lot of colour.')
            self.chat(c5, [(c3, 'Sorry, we have decided to postpone the project.')])
            CancellationRequest.objects.create(
                consultation=c5, requested_by=c3, reason='The project was postponed.',
                status=CancellationRequest.Status.APPROVED, decided_by=self.admin,
                decided_at=timezone.now())

        # 6. Declined by the designer
        c6, new = self.make_consultation('seed-c6', c4, d2, status.CANCELLED, pay.UNPAID, 5, response='declined')
        if new:
            Consultation.objects.filter(pk=c6.pk).update(decline_reason='I am fully booked this month.')
            self.answers_for(c6, 'New Interior Design', ['Living room'],
                             ['Modern Style', 'Minimalist Style', 'Japandi Style'],
                             'USD 1,000', 'A small living room in a new flat.')

    # ---------- the admin's queue ----------
    def seed_admin_queue(self):
        flagged = ConsultationMessage.objects.filter(body__contains='0599123456').first()
        if flagged and not Report.objects.filter(message=flagged).exists():
            Report.objects.create(
                reporter=self.designers['designer2'], reported_user=self.c3,
                consultation=flagged.consultation, message=flagged,
                reason='Off-platform contact sharing',
                details='The customer shared a phone number in the chat.')
        if not ModerationAction.objects.filter(justification__startswith='Seed example').exists():
            ModerationAction.objects.create(
                target_user=self.c4, admin=self.admin,
                action_type=ModerationAction.ActionType.MESSAGING_RESTRICTION,
                justification='Seed example: shared a phone number twice (already expired).',
                expires_at=timezone.now() - timedelta(days=3))
        urgent, routine = Notification.Severity.URGENT, Notification.Severity.ROUTINE
        for recipient, kind, message, severity in [
                (self.admin, 'new_application', 'A new designer application is waiting for review.', urgent),
                (self.admin, 'new_dispute', 'A customer opened a dispute on a consultation.', urgent),
                (self.admin, 'low_stock', 'Dune Platform Bed is running low on stock.', routine),
                (self.designers['designer2'], 'consultation_requested',
                 'You have a new consultation request.', routine),
                (self.designers['designer3'], 'consultation_requested',
                 'You have a new consultation request.', routine)]:
            Notification.objects.get_or_create(
                recipient=recipient, notification_type=kind,
                defaults=dict(message=message, severity=severity))

