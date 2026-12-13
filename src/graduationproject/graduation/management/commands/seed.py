from decimal import Decimal

from django.contrib.auth import get_user_model
from django.core.management.base import BaseCommand
from django.db import transaction

from graduation.models import (
    AnswerOption, Category, Color, DesignStyle, Material, Product,
    ProductVariant, Question, Shape, ShippingZone, ShippingZoneDestination,
    Specialization, SystemSetting, WeightBracket, SpaceType
)

User = get_user_model()

DEV_PASSWORD = 'Passw0rd!dev'   # development only, never use this anywhere real

PROJECT_TYPES = ['New Interior Design', 'Interior Redesign', 'Furniture Selection', 'Space Planning', 'Full Home Design']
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


class Command(BaseCommand):
    help = 'Fill the database with sample data for development (safe to run more than once).'

    @transaction.atomic
    def handle(self, *args, **options):
        self.seed_users()
        self.seed_catalog()
        self.seed_shipping()
        self.seed_designer_lookups()
        self.seed_questions()
        self.seed_settings()
        self.stdout.write(self.style.SUCCESS('Seed data created.'))

    # ---------- users ----------
    def make_user(self, username, **extra):
        user, created = User.objects.get_or_create(
            username=username,
            defaults={'email': f'{username}@example.com', **extra},
        )
        if created:
            user.set_password(DEV_PASSWORD)   # hashes the password
            user.save()
        return user

    def seed_users(self):
        self.make_user('superadmin1', first_name='Super', last_name='One', role=User.Role.SUPER_ADMIN, is_staff=True, is_superuser=True)
        self.make_user('superadmin2', first_name='Super', last_name='Two', role=User.Role.SUPER_ADMIN, is_staff=True, is_superuser=True)
        self.make_user('admin1', first_name='Ordinary', last_name='Admin', role=User.Role.ADMIN, is_staff=True)
        self.make_user('customer1', first_name='Sara', last_name='Customer')
        self.make_user('customer2', first_name='Omar', last_name='Customer')

        self.designer = self.make_user(
            'designer1', first_name='Lina', last_name='Designer',
            designer_status=User.DesignerStatus.APPROVED,
            is_profile_published=True, is_verified=True,
            professional_title='Interior Designer',
            designer_about='Interior designer focused on small apartments.',
            years_experience=6,
        )

    # ---------- catalog ----------
    def seed_catalog(self):
        living, _ = Category.objects.get_or_create(name='Living Room', parent=None)
        bedroom, _ = Category.objects.get_or_create(name='Bedroom', parent=None)
        sofas, _ = Category.objects.get_or_create(name='Sofas', parent=living)
        tables, _ = Category.objects.get_or_create(name='Coffee Tables', parent=living)
        beds, _ = Category.objects.get_or_create(name='Beds', parent=bedroom)

        colors = {}
        for name, hexa in [('Grey', '#808080'), ('Beige', '#F5F5DC'), ('Green', '#2E8B57'), ('Walnut', '#5C4033')]:
            colors[name], _ = Color.objects.get_or_create(name=name, defaults={'color_hexa': hexa})

        fabric, _ = Material.objects.get_or_create(name='Fabric')
        wood, _ = Material.objects.get_or_create(name='Wood')
        rect, _ = Shape.objects.get_or_create(name='Rectangular')
        round_, _ = Shape.objects.get_or_create(name='Round')

        sofa, _ = Product.objects.get_or_create(
            sku='SOF-001',
            defaults=dict(name='Oslo 3-Seater Sofa', description='Comfortable three-seater sofa.',
                          category=sofas, price=Decimal('899.00'), weight=Decimal('42.00'),
                          length=Decimal('210'), width=Decimal('90'), height=Decimal('85'),
                          material=fabric, shape=rect, has_variants=True,
                          status=Product.Status.PUBLISHED),
        )
        for sku, color, stock in [('SOF-001-GRY', 'Grey', 5), ('SOF-001-BGE', 'Beige', 3), ('SOF-001-GRN', 'Green', 0)]:
            ProductVariant.objects.get_or_create(
                sku=sku,
                defaults=dict(product=sofa, price=Decimal('899.00'), stock_quantity=stock, color=colors[color], material=fabric),
            )

        Product.objects.get_or_create(
            sku='TAB-001',
            defaults=dict(name='Nordic Coffee Table', description='Solid wood coffee table.',
                          category=tables, price=Decimal('199.00'), sale_price=Decimal('169.00'),
                          weight=Decimal('12.50'), color=colors['Walnut'], material=wood,
                          shape=round_, stock_quantity=10, status=Product.Status.PUBLISHED),
        )
        Product.objects.get_or_create(
            sku='BED-001',
            defaults=dict(name='Atlas Queen Bed', description='Queen bed frame.',
                          category=beds, price=Decimal('649.00'), weight=Decimal('55.00'),
                          color=colors['Grey'], material=wood, shape=rect,
                          stock_quantity=4, status=Product.Status.PUBLISHED),
        )
        Product.objects.get_or_create(      # unpublished: must not appear in the catalog
            sku='DRAFT-001',
            defaults=dict(name='Draft Chair', category=living, price=Decimal('99.00'), weight=Decimal('6.00'), stock_quantity=2, status=Product.Status.DRAFT),
        )

    # ---------- shipping ----------
    def seed_shipping(self):
        zone, _ = ShippingZone.objects.get_or_create(name='Domestic')
        ShippingZoneDestination.objects.get_or_create(zone=zone, country='Egypt', province='')
        for lo, hi, fee in [(0, 5, 5), (5, 20, 12), (20, 60, 30)]:
            WeightBracket.objects.get_or_create(
                zone=zone, min_weight=Decimal(lo), max_weight=Decimal(hi),
                defaults={'fee': Decimal(fee)},
            )

    # ---------- designer lookups ----------
    def seed_designer_lookups(self):
        specs = [Specialization.objects.get_or_create(name=n)[0]
                 for n in ['Residential', 'Commercial', 'Small spaces']]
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
        self.designer.specializations.add(specs[0], specs[2])
        self.designer.styles.add(styles['Modern Style'], styles['Minimalist Style'])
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
        # Remove placeholder questions from earlier seeds, but never ones that already have answers.
        Question.objects.exclude(pk__in=keep).filter(consultationanswer__isnull=True).delete()
    # ---------- settings ----------
    def seed_settings(self):
        for key, value in [('low_stock_threshold', '5'),
                           ('reservation_minutes', '15'),
                           ('commission_rate', '0.00'),   
                           ('minimum_payout', '50.00')]:
            SystemSetting.objects.get_or_create(setting_key=key, defaults={'setting_value': value})