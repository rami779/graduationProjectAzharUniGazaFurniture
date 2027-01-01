from django.contrib.auth import authenticate, get_user_model
from django.contrib.auth.password_validation import validate_password
from rest_framework import serializers
from rest_framework.exceptions import AuthenticationFailed
from rest_framework_simplejwt.serializers import TokenObtainPairSerializer
from .models import (AccountDeletionRequest, Address, Cart, CartItem, Category, Color, OrderDetail,
                     OrderHeader, OrderIssue, Payment, Product, ProductImage, ProductVariant, Review,
                     ApplicationDocument, DesignerApplication, DesignerAvailability, PortfolioItem, 
                     PortfolioMedia, DesignerStatusHistory, AnswerOption, Consultation, Question,
                     ConsultationFile, ConsultationMessage, ConsultationTerms, CancellationRequest, Dispute)
from datetime import timedelta
from django.db.models import F
from django.utils import timezone
from decimal import Decimal
from .models import Cart, CartItem
from .services import available_stock, unit_price, profile_missing, REPORT_REASONS, terms_overview
import os
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

User = get_user_model()
MAX_FAILED_LOGINS = 5
LOCKOUT_MINUTES = 15

class UserSerializer(serializers.ModelSerializer):
    class Meta:
        model = User
        fields = ('id', 'email', 'first_name', 'last_name', 'role', 'designer_status')
        read_only_fields = fields   # role and status must never be writable by the client


class RegisterSerializer(serializers.Serializer):
    name = serializers.CharField(max_length=150)
    email = serializers.EmailField()
    password = serializers.CharField(write_only=True)

    def validate_email(self, value):
        value = value.strip().lower()
        if User.objects.filter(email__iexact=value).exists():
            raise serializers.ValidationError('An account with this email already exists.')
        return value

    def validate_password(self, value):
        validate_password(value)   # uses the validators in settings.py
        return value

    def create(self, validated_data):
        first, _, last = validated_data['name'].strip().partition(' ')
        email = validated_data['email']
        return User.objects.create_user(
            username=email, email=email, password=validated_data['password'],
            first_name=first, last_name=last,
        )


def _register_failure(account):
    # F() makes the increment atomic, so parallel guesses can't skip the counter.
    User.objects.filter(pk=account.pk).update(failed_login_count=F('failed_login_count') + 1)
    account.refresh_from_db(fields=['failed_login_count'])
    if account.failed_login_count >= MAX_FAILED_LOGINS:
        User.objects.filter(pk=account.pk).update(
            failed_login_count=0,
            locked_until=timezone.now() + timedelta(minutes=LOCKOUT_MINUTES))


def check_login(request, email, password):
    """Returns the user, or raises AuthenticationFailed. Shared by session and token login."""
    account = User.objects.filter(email__iexact=email).first()

    # While locked, don't even check the password, so guessing during the lock gets nowhere.
    if account and account.locked_until and account.locked_until > timezone.now():
        raise AuthenticationFailed('Too many failed attempts. Please try again later.')

    user = None
    if account:
        user = authenticate(request, username=account.username, password=password)

    # One generic message, so it never reveals which credential was wrong.
    if user is None:
        if account:
            _register_failure(account)
        raise AuthenticationFailed('Invalid email or password.')
    if user.status == User.Status.SUSPENDED:
        raise AuthenticationFailed('This account is suspended. Please contact support.')

    if user.failed_login_count or user.locked_until:      
        User.objects.filter(pk=user.pk).update(failed_login_count=0, locked_until=None)
    return user


class LoginSerializer(serializers.Serializer):
    email = serializers.EmailField()
    password = serializers.CharField(write_only=True, trim_whitespace=False)


class EmailTokenObtainPairSerializer(TokenObtainPairSerializer):
    """Token login with email + password. Used by non-browser clients."""

    def __init__(self, *args, **kwargs):
        super().__init__(*args, **kwargs)
        self.fields.pop(self.username_field, None)
        self.fields['email'] = serializers.EmailField()

    def validate(self, attrs):
        user = check_login(self.context.get('request'), attrs['email'], attrs['password'])
        refresh = self.get_token(user)
        return {'access': str(refresh.access_token), 'refresh': str(refresh),
                'user': UserSerializer(user).data}
    
class ProfileSerializer(serializers.ModelSerializer):
    class Meta:
        model = User
        fields = ('id', 'email', 'first_name', 'last_name', 'phone_number', 'role', 'designer_status')
        read_only_fields = ('id', 'email', 'role', 'designer_status')   # only name and phone are editable


class AddressSerializer(serializers.ModelSerializer):
    class Meta:
        model = Address
        fields = ('id', 'label', 'country', 'province', 'city', 'street_address', 'postal_code', 'is_default')


class AccountDeletionRequestSerializer(serializers.ModelSerializer):
    class Meta:
        model = AccountDeletionRequest
        fields = ('id', 'status', 'reason', 'created_at', 'reviewed_at')
        read_only_fields = ('id', 'status', 'created_at', 'reviewed_at')

    def validate(self, attrs):
        user = self.context['request'].user
        if AccountDeletionRequest.objects.filter(
                user=user, status=AccountDeletionRequest.Status.PENDING).exists():
            raise serializers.ValidationError('You already have a pending deletion request.')
        return attrs

class CategorySerializer(serializers.ModelSerializer):
    class Meta:
        model = Category
        fields = ('id', 'name', 'parent')


class ColorSerializer(serializers.ModelSerializer):
    class Meta:
        model = Color
        fields = ('id', 'name', 'color_hexa')


class ProductImageSerializer(serializers.ModelSerializer):
    class Meta:
        model = ProductImage
        fields = ('id', 'image', 'sort_order')


class ProductVariantSerializer(serializers.ModelSerializer):
    color = ColorSerializer(read_only=True)
    material = serializers.StringRelatedField()
    in_stock = serializers.SerializerMethodField()

    class Meta:
        model = ProductVariant
        fields = ('id', 'sku', 'price', 'size', 'color', 'material', 'in_stock')

    def get_in_stock(self, obj):
        return obj.stock_quantity > 0   


class ReviewSerializer(serializers.ModelSerializer):
    author = serializers.CharField(source='user.first_name', read_only=True)

    class Meta:
        model = Review
        fields = ('id', 'author', 'rating', 'comment', 'created_at')   # no email or username


class ProductListSerializer(serializers.ModelSerializer):
    category = serializers.StringRelatedField()
    color = ColorSerializer(read_only=True)
    main_image = serializers.SerializerMethodField()
    in_stock = serializers.BooleanField(read_only=True)     # computed in the view
    availability = serializers.SerializerMethodField()
    avg_rating = serializers.FloatField(read_only=True)     # computed in the view

    class Meta:
        model = Product
        fields = ('id', 'name', 'price', 'sale_price', 'currency', 'category', 'color',
                  'main_image', 'in_stock', 'availability', 'avg_rating')

    def get_main_image(self, obj):
        images = list(obj.images.all())          
        if not images:
            return None
        url = images[0].image.url
        request = self.context.get('request')
        return request.build_absolute_uri(url) if request else url

    def get_availability(self, obj):
        return 'In Stock' if obj.in_stock else 'Out of Stock'


class ProductDetailSerializer(ProductListSerializer):
    material = serializers.StringRelatedField()
    shape = serializers.StringRelatedField()
    images = ProductImageSerializer(many=True, read_only=True)
    variants = ProductVariantSerializer(many=True, read_only=True)
    reviews = ReviewSerializer(many=True, read_only=True)
    review_count = serializers.IntegerField(read_only=True)

    class Meta(ProductListSerializer.Meta):
        fields = ProductListSerializer.Meta.fields + (
            'description', 'sku', 'weight', 'length', 'width', 'height', 'material', 'shape',
            'has_variants', 'is_discontinued', 'images', 'variants', 'reviews', 'review_count')

class CartItemSerializer(serializers.ModelSerializer):
    product_id = serializers.IntegerField(source='product.id', read_only=True)
    product_name = serializers.CharField(source='product.name', read_only=True)
    variant = ProductVariantSerializer(read_only=True)
    unit_price = serializers.SerializerMethodField()
    line_total = serializers.SerializerMethodField()
    in_stock = serializers.SerializerMethodField()

    class Meta:
        model = CartItem
        fields = ('id', 'product_id', 'product_name', 'variant', 'quantity',
                  'unit_price', 'line_total', 'in_stock')

    def get_unit_price(self, obj):
        return unit_price(obj.product, obj.variant)     

    def get_line_total(self, obj):
        return unit_price(obj.product, obj.variant) * obj.quantity

    def get_in_stock(self, obj):
        return available_stock(obj.product, obj.variant) >= obj.quantity


class CartSerializer(serializers.ModelSerializer):
    items = CartItemSerializer(many=True, read_only=True)
    item_count = serializers.SerializerMethodField()
    subtotal = serializers.SerializerMethodField()

    class Meta:
        model = Cart
        fields = ('id', 'items', 'item_count', 'subtotal')

    def get_item_count(self, obj):
        return sum(item.quantity for item in obj.items.all())

    def get_subtotal(self, obj):
        return sum((unit_price(i.product, i.variant) * i.quantity for i in obj.items.all()),
                   Decimal('0.00'))


class AddCartItemSerializer(serializers.Serializer):
    product = serializers.PrimaryKeyRelatedField(
        queryset=Product.objects.filter(status=Product.Status.PUBLISHED, category__is_active=True))
    variant = serializers.PrimaryKeyRelatedField(
        queryset=ProductVariant.objects.filter(is_active=True), required=False, allow_null=True)
    quantity = serializers.IntegerField(min_value=1, max_value=99)

    def validate(self, attrs):
        product, variant = attrs['product'], attrs.get('variant')

        if product.is_discontinued:
            raise serializers.ValidationError({'product': 'This product is no longer available.'})
        if product.has_variants and variant is None:
            raise serializers.ValidationError({'variant': 'Please select a variant.'})  
        if not product.has_variants and variant is not None:
            raise serializers.ValidationError({'variant': 'This product has no variants.'})
        if variant is not None and variant.product_id != product.id:
            raise serializers.ValidationError({'variant': 'This variant belongs to another product.'})

        existing = self.context['cart'].items.filter(product=product, variant=variant).first()
        wanted = attrs['quantity'] + (existing.quantity if existing else 0)
        if wanted > available_stock(product, variant):                                  
            raise serializers.ValidationError(
                {'quantity': 'Not enough stock for the requested quantity.'})
        return attrs

    def save(self, **kwargs):
        data = self.validated_data
        item, created = CartItem.objects.get_or_create(
            cart=self.context['cart'], product=data['product'], variant=data.get('variant'),
            defaults={'quantity': data['quantity']})
        if not created:
            item.quantity += data['quantity']
            item.save(update_fields=['quantity'])
        return item


class UpdateCartItemSerializer(serializers.ModelSerializer):
    quantity = serializers.IntegerField(min_value=1, max_value=99)

    class Meta:
        model = CartItem
        fields = ('quantity',)

    def validate_quantity(self, value):
        item = self.instance
        if value > available_stock(item.product, item.variant):                    
            raise serializers.ValidationError('Not enough stock for the requested quantity.')
        return value

class CheckoutAddressSerializer(serializers.Serializer):
    country = serializers.CharField(max_length=100)
    province = serializers.CharField(max_length=100)
    city = serializers.CharField(max_length=100)
    street_address = serializers.CharField(max_length=255)
    postal_code = serializers.CharField(max_length=20)


class CheckoutRequestSerializer(serializers.Serializer):
    address_id = serializers.IntegerField(required=False)      
    address = CheckoutAddressSerializer(required=False)       
    expected_item_prices = serializers.DictField(               
        child=serializers.DecimalField(max_digits=10, decimal_places=2), required=False)
    expected_shipping_fee = serializers.DecimalField(max_digits=10, decimal_places=2, required=False)

    def validate(self, attrs):
        has_id, has_new = 'address_id' in attrs, 'address' in attrs
        if has_id == has_new:
            raise serializers.ValidationError('Send either address_id or address.')
        if has_id:
            saved = Address.objects.filter(
                pk=attrs['address_id'], user=self.context['request'].user).first()
            if saved is None:                                    
                raise serializers.ValidationError({'address_id': 'Address not found.'})
            attrs['resolved_address'] = {field: getattr(saved, field) for field in
                                         ('country', 'province', 'city', 'street_address', 'postal_code')}
        else:
            attrs['resolved_address'] = dict(attrs['address'])
        return attrs

class PlaceOrderSerializer(CheckoutRequestSerializer):
    expected_item_prices = serializers.DictField(
        child=serializers.DecimalField(max_digits=10, decimal_places=2))
    expected_shipping_fee = serializers.DecimalField(max_digits=10, decimal_places=2)
    phone = serializers.CharField(max_length=20, required=False, allow_blank=True)

class PayOrderSerializer(serializers.Serializer):
    idempotency_key = serializers.RegexField(r'^[A-Za-z0-9_-]{8,100}$')
    card_number = serializers.CharField(max_length=32, write_only=True)
    card_holder = serializers.CharField(max_length=100, write_only=True)
    expiry_month = serializers.IntegerField(min_value=1, max_value=12, write_only=True)
    expiry_year = serializers.IntegerField(min_value=0, max_value=2100, write_only=True)
    cvv = serializers.CharField(max_length=8, write_only=True)


class OrderLineSerializer(serializers.ModelSerializer):
    class Meta:
        model = OrderDetail
        fields = ('product_name', 'sku', 'quantity', 'unit_price', 'line_total')


class OrderIssueSerializer(serializers.ModelSerializer):
    class Meta:
        model = OrderIssue
        fields = ('issue_type', 'status', 'created_at')


class OrderSerializer(serializers.ModelSerializer):
    items = OrderLineSerializer(many=True, read_only=True)
    issues = OrderIssueSerializer(many=True, read_only=True)
    delivery_address = serializers.SerializerMethodField()
    refunds = serializers.SerializerMethodField()
    last_payment = serializers.SerializerMethodField()
    can_retry = serializers.SerializerMethodField()

    class Meta:
        model = OrderHeader
        fields = ('order_number', 'order_date', 'status', 'payment_status', 'subtotal',
                  'shipping_fee', 'extra_fees', 'total_price', 'currency', 'tracking_number',
                  'delivery_address', 'items', 'issues', 'refunds', 'last_payment', 'can_retry')

    def get_delivery_address(self, obj):          # as recorded at checkout (FR-CUS-27)
        return {'name': obj.ship_name, 'phone': obj.ship_phone, 'country': obj.ship_country,
                'province': obj.ship_province, 'city': obj.ship_city,
                'street_address': obj.ship_street_address, 'postal_code': obj.ship_postal_code}

    def get_refunds(self, obj):
        return [{'amount': r.amount, 'status': r.status}
                for p in obj.payments.all() for r in p.refunds.all()]

    def get_last_payment(self, obj):
        payments = sorted(obj.payments.all(), key=lambda p: p.created_at)
        if not payments:
            return None
        last = payments[-1]
        return {'status': last.status, 'failure_reason': last.failure_reason,
                'paid_at': last.paid_at}

    def get_can_retry(self, obj):
        if obj.status != OrderHeader.Status.PENDING:
            return False
        if obj.payment_status not in (OrderHeader.PaymentStatus.PENDING,
                                      OrderHeader.PaymentStatus.FAILED):
            return False
        return not any(p.status == Payment.Status.PENDING for p in obj.payments.all())

ALLOWED_DOCUMENT_TYPES = {
    '.pdf': b'%PDF',
    '.png': b'\x89PNG',
    '.jpg': b'\xff\xd8\xff',
    '.jpeg': b'\xff\xd8\xff',
}
MAX_DOCUMENT_BYTES = 5 * 1024 * 1024


def validate_document(upload):
    extension = os.path.splitext((upload.name or '').lower())[1]
    if extension not in ALLOWED_DOCUMENT_TYPES:
        raise serializers.ValidationError('Only PDF, JPG or PNG files are accepted.')
    if upload.size > MAX_DOCUMENT_BYTES:
        raise serializers.ValidationError('Each file must be 5 MB or smaller.')
    start = upload.read(8)
    upload.seek(0)
    if not start.startswith(ALLOWED_DOCUMENT_TYPES[extension]):
        raise serializers.ValidationError('The file content does not match its type.')


class DesignerApplicationCreateSerializer(serializers.Serializer):
    professional_info = serializers.CharField(min_length=20, max_length=3000)
    years_experience = serializers.IntegerField(min_value=0, max_value=70)
    identity_documents = serializers.ListField(
        child=serializers.FileField(validators=[validate_document]),
        min_length=1, max_length=3, allow_empty=False)
    qualification_documents = serializers.ListField(
        child=serializers.FileField(validators=[validate_document]),
        min_length=1, max_length=5, allow_empty=False)


class ApplicationDocumentSerializer(serializers.ModelSerializer):
    class Meta:
        model = ApplicationDocument
        fields = ('id', 'document_type', 'original_name', 'uploaded_at')   # never the file itself


class DesignerApplicationSerializer(serializers.ModelSerializer):
    documents = ApplicationDocumentSerializer(many=True, read_only=True)
    status_label = serializers.CharField(source='get_status_display', read_only=True)

    class Meta:
        model = DesignerApplication
        fields = ('id', 'status', 'status_label', 'professional_info', 'years_experience',
                  'rejection_reason', 'submitted_at', 'reviewed_at', 'documents')

class AdminApplicationSerializer(DesignerApplicationSerializer):
    applicant = serializers.SerializerMethodField()
    reviewed_by = serializers.SerializerMethodField()

    class Meta(DesignerApplicationSerializer.Meta):
        fields = DesignerApplicationSerializer.Meta.fields + ('applicant', 'reviewed_by')

    def get_applicant(self, obj):
        user = obj.user
        return {'id': user.id, 'name': user.get_full_name() or user.username,
                'email': user.email, 'phone_number': user.phone_number}

    def get_reviewed_by(self, obj):
        reviewer = obj.reviewed_by
        return (reviewer.get_full_name() or reviewer.username) if reviewer else None


class ApplicationDecisionSerializer(serializers.Serializer):
    decision = serializers.ChoiceField(choices=['approve', 'reject'])
    reason = serializers.CharField(max_length=1000, required=False, allow_blank=True)

    def validate(self, attrs):
        if attrs['decision'] == 'reject' and not attrs.get('reason', '').strip():
            raise serializers.ValidationError({'reason': 'A rejection reason is required.'})
        return attrs

DAY_NAMES = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday']


def public_name(user):
    return user.get_full_name().strip() or 'Designer'


class PortfolioMediaSerializer(serializers.ModelSerializer):
    image = serializers.ImageField(source='file', read_only=True)

    class Meta:
        model = PortfolioMedia
        fields = ('id', 'image', 'sort_order')


class PortfolioItemSerializer(serializers.ModelSerializer):
    space_type = serializers.StringRelatedField()
    design_style = serializers.StringRelatedField()
    images = PortfolioMediaSerializer(source='media', many=True, read_only=True)

    class Meta:
        model = PortfolioItem
        fields = ('id', 'title', 'description', 'space_type', 'design_style', 'area', 'completion_year', 'images')


class AvailabilitySerializer(serializers.ModelSerializer):
    day = serializers.SerializerMethodField()

    class Meta:
        model = DesignerAvailability
        fields = ('day_of_week', 'day', 'start_time', 'end_time')

    def get_day(self, obj):
        return DAY_NAMES[obj.day_of_week] if 0 <= obj.day_of_week <= 6 else ''


class DesignerListSerializer(serializers.ModelSerializer):
    name = serializers.SerializerMethodField()
    photo = serializers.SerializerMethodField()
    specializations = serializers.SlugRelatedField(many=True, read_only=True, slug_field='name')
    styles = serializers.SlugRelatedField(many=True, read_only=True, slug_field='name')

    class Meta:
        model = User
        fields = ('id', 'name', 'photo', 'professional_title', 'specializations', 'styles',
                  'years_experience', 'is_verified')

    def get_name(self, obj):
        return public_name(obj)

    def get_photo(self, obj):
        if not obj.designer_photo:
            return None
        request = self.context.get('request')
        url = obj.designer_photo.url
        return request.build_absolute_uri(url) if request else url


class DesignerDetailSerializer(DesignerListSerializer):
    about = serializers.CharField(source='designer_about', read_only=True)
    availability = AvailabilitySerializer(source='availability_slots', many=True, read_only=True)
    portfolio = PortfolioItemSerializer(source='portfolio_items', many=True, read_only=True)

    class Meta(DesignerListSerializer.Meta):
        fields = DesignerListSerializer.Meta.fields + ('about', 'time_zone', 'availability', 'portfolio')

IMAGE_FORMATS = {'JPEG', 'PNG', 'WEBP'}
MAX_IMAGE_BYTES = 5 * 1024 * 1024


def validate_image_upload(upload):
    if upload.size > MAX_IMAGE_BYTES:
        raise serializers.ValidationError('Each image must be 5 MB or smaller.')
    image = getattr(upload, 'image', None)       # set by Django's own image check
    if image is not None and image.format not in IMAGE_FORMATS:
        raise serializers.ValidationError('Only JPG, PNG or WebP images are accepted.')


class DesignerProfileSerializer(serializers.ModelSerializer):
    name = serializers.SerializerMethodField()
    designer_photo = serializers.ImageField(required=False, validators=[validate_image_upload])
    missing_for_publishing = serializers.SerializerMethodField()

    class Meta:
        model = User
        fields = ('id', 'name', 'designer_photo', 'professional_title', 'designer_about',
                  'years_experience', 'time_zone', 'specializations', 'styles',
                  'is_profile_published', 'is_verified', 'designer_status',
                  'missing_for_publishing')
        read_only_fields = ('id', 'is_verified', 'designer_status')
        extra_kwargs = {
            'designer_about': {'max_length': 3000},
            'years_experience': {'min_value': 0, 'max_value': 70},
        }

    def get_name(self, obj):
        return public_name(obj)

    def get_missing_for_publishing(self, obj):
        return profile_missing(obj)

    def validate_time_zone(self, value):
        try:
            ZoneInfo(value)
        except (ZoneInfoNotFoundError, ValueError, OSError):
            raise serializers.ValidationError('Unknown time zone.')
        return value

    def validate_specializations(self, value):
        if len(value) > 5:
            raise serializers.ValidationError('Choose at most 5 specializations.')
        return value

    def validate_styles(self, value):
        if len(value) > 5:
            raise serializers.ValidationError('Choose at most 5 styles.')
        return value

    def validate(self, attrs):
        user = self.instance
        if attrs.get('is_profile_published', user.is_profile_published):
            missing = profile_missing(user, attrs)
            if missing:
                raise serializers.ValidationError({'is_profile_published':
                    'Please complete your profile first. Missing: ' + ', '.join(missing) + '.'})
        return attrs

    def update(self, instance, validated_data):
        old_name = instance.designer_photo.name if 'designer_photo' in validated_data else ''
        instance = super().update(instance, validated_data)
        if old_name and old_name != instance.designer_photo.name:
            instance.designer_photo.storage.delete(old_name)     
        return instance


class OwnAvailabilitySerializer(AvailabilitySerializer):
    class Meta(AvailabilitySerializer.Meta):
        fields = ('id',) + AvailabilitySerializer.Meta.fields

    def validate(self, attrs):
        slot = self.instance
        day = attrs.get('day_of_week', getattr(slot, 'day_of_week', None))
        start = attrs.get('start_time', getattr(slot, 'start_time', None))
        end = attrs.get('end_time', getattr(slot, 'end_time', None))
        if start >= end:
            raise serializers.ValidationError('The end time must be after the start time.')
        overlapping = DesignerAvailability.objects.filter(
            user=self.context['request'].user, day_of_week=day,
            start_time__lt=end, end_time__gt=start)
        if slot is not None:
            overlapping = overlapping.exclude(pk=slot.pk)
        if overlapping.exists():
            raise serializers.ValidationError('This time slot overlaps another one on the same day.')
        return attrs


class OwnPortfolioItemSerializer(serializers.ModelSerializer):
    status = serializers.ChoiceField(
        choices=[(PortfolioItem.Status.DRAFT, 'Draft'),
                 (PortfolioItem.Status.PUBLISHED, 'Published')], required=False)
    images = PortfolioMediaSerializer(source='media', many=True, read_only=True)

    PUBLISH_REQUIRED = (('title', 'a project title'), ('description', 'a description'),
                        ('space_type', 'a space type'), ('design_style', 'a design style'),
                        ('area', 'an area'), ('completion_year', 'a completion year'))

    class Meta:
        model = PortfolioItem
        fields = ('id', 'title', 'description', 'space_type', 'design_style',
                  'area', 'completion_year', 'status', 'images')

    def validate(self, attrs):
        item = self.instance
        if item is not None and item.status == PortfolioItem.Status.REMOVED:
            raise serializers.ValidationError(
                'This project was removed by an administrator and cannot be edited.')

        def current(name):
            value = attrs[name] if name in attrs else getattr(item, name, None)
            return value.strip() if isinstance(value, str) else value

        status = attrs.get('status', item.status if item else PortfolioItem.Status.DRAFT)
        if status == PortfolioItem.Status.PUBLISHED:
            missing = [label for name, label in self.PUBLISH_REQUIRED
                       if current(name) in (None, '')]
            if item is None or not item.media.exists():
                missing.append('at least one image')
            if missing:
                raise serializers.ValidationError({'status':
                    'To publish this project, please add: ' + ', '.join(missing) + '.'})
        return attrs


class PortfolioImageUploadSerializer(serializers.Serializer):
    images = serializers.ListField(
        child=serializers.ImageField(validators=[validate_image_upload]),
        min_length=1, max_length=10, allow_empty=False)

class AdminDesignerListSerializer(serializers.ModelSerializer):
    name = serializers.SerializerMethodField()
    account_status = serializers.CharField(source='status', read_only=True)
    specializations = serializers.SlugRelatedField(many=True, read_only=True, slug_field='name')

    class Meta:
        model = User
        fields = ('id', 'name', 'email', 'designer_status', 'account_status',
                  'is_profile_published', 'is_verified', 'professional_title', 'specializations')

    def get_name(self, obj):
        return obj.get_full_name() or obj.username


class DesignerHistorySerializer(serializers.ModelSerializer):
    admin = serializers.SerializerMethodField()

    class Meta:
        model = DesignerStatusHistory
        fields = ('action', 'reason', 'admin', 'created_at')

    def get_admin(self, obj):
        return (obj.admin.get_full_name() or obj.admin.username) if obj.admin else None


class AdminPortfolioItemSerializer(PortfolioItemSerializer):
    class Meta(PortfolioItemSerializer.Meta):
        fields = PortfolioItemSerializer.Meta.fields + ('status',)


class AdminDesignerDetailSerializer(AdminDesignerListSerializer):
    about = serializers.CharField(source='designer_about', read_only=True)
    styles = serializers.SlugRelatedField(many=True, read_only=True, slug_field='name')
    photo = serializers.SerializerMethodField()
    portfolio = AdminPortfolioItemSerializer(source='portfolio_items', many=True, read_only=True)
    history = DesignerHistorySerializer(source='designer_status_history', many=True, read_only=True)

    class Meta(AdminDesignerListSerializer.Meta):
        fields = AdminDesignerListSerializer.Meta.fields + (
            'about', 'styles', 'years_experience', 'time_zone', 'photo', 'portfolio', 'history')

    def get_photo(self, obj):
        if not obj.designer_photo:
            return None
        request = self.context.get('request')
        url = obj.designer_photo.url
        return request.build_absolute_uri(url) if request else url


class SuspendDesignerSerializer(serializers.Serializer):
    reason = serializers.CharField(max_length=1000)


class ReinstateDesignerSerializer(serializers.Serializer):
    note = serializers.CharField(max_length=1000, required=False, allow_blank=True)


class VerifyDesignerSerializer(serializers.Serializer):
    verified = serializers.BooleanField()
    reason = serializers.CharField(max_length=1000, required=False, allow_blank=True)

    def validate(self, attrs):
        if not attrs['verified'] and not attrs.get('reason', '').strip():
            raise serializers.ValidationError({'reason': 'A reason is required to remove the badge.'})
        return attrs


class ModerateProfileSerializer(serializers.Serializer):
    reason = serializers.CharField(max_length=1000)
    professional_title = serializers.CharField(max_length=120, required=False)
    designer_about = serializers.CharField(max_length=3000, required=False)
    remove_photo = serializers.BooleanField(default=False)
    unpublish = serializers.BooleanField(default=False)

    def validate(self, attrs):
        if not any(key in attrs for key in ('professional_title', 'designer_about')) \
                and not attrs['remove_photo'] and not attrs['unpublish']:
            raise serializers.ValidationError('Nothing to change.')
        return attrs


class ModeratePortfolioSerializer(serializers.Serializer):
    action = serializers.ChoiceField(choices=['remove', 'restore', 'edit'])
    reason = serializers.CharField(max_length=1000, required=False, allow_blank=True)
    title = serializers.CharField(max_length=200, required=False)
    description = serializers.CharField(max_length=3000, required=False)

    def validate(self, attrs):
        if attrs['action'] in ('remove', 'edit') and not attrs.get('reason', '').strip():
            raise serializers.ValidationError({'reason': 'A reason is required.'})
        return attrs


class RemoveMediaSerializer(serializers.Serializer):
    reason = serializers.CharField(max_length=1000)

class IntakeOptionSerializer(serializers.ModelSerializer):
    class Meta:
        model = AnswerOption
        fields = ('id', 'text', 'is_exclusive')


class IntakeQuestionSerializer(serializers.ModelSerializer):
    options = IntakeOptionSerializer(many=True, read_only=True)

    class Meta:
        model = Question
        fields = ('id', 'text', 'question_type', 'is_required', 'min_choices', 'max_choices', 'max_length', 'shown_if_option', 'options')
        read_only_fields = fields


class IntakeAnswerSerializer(serializers.Serializer):
    question = serializers.IntegerField()
    options = serializers.ListField(child=serializers.IntegerField(), required=False, max_length=30)
    text = serializers.CharField(required=False, allow_blank=True, max_length=5000)


class ConsultationRequestSerializer(serializers.Serializer):
    designer = serializers.IntegerField()
    answers = IntakeAnswerSerializer(many=True)

    def validate_answers(self, value):
        if len(value) > 30:
            raise serializers.ValidationError('Too many answers.')
        return value


def person(user, fallback):
    return {'id': user.id, 'name': user.get_full_name().strip() or fallback}   


class ConsultationListSerializer(serializers.ModelSerializer):
    customer = serializers.SerializerMethodField()
    designer = serializers.SerializerMethodField()
    status_label = serializers.CharField(source='get_status_display', read_only=True)
    payment_status_label = serializers.CharField(source='get_payment_status_display', read_only=True)

    class Meta:
        model = Consultation
        fields = ('id', 'customer', 'designer', 'status', 'status_label',
                  'payment_status', 'payment_status_label',
                  'designer_response', 'decline_reason',
                  'delivered_at', 'completed_at', 'created_at')
    def get_customer(self, obj):
        return person(obj.customer, 'Customer')

    def get_designer(self, obj):
        return person(obj.designer, 'Designer')


def role_in(consultation, user_id):
    return 'customer' if user_id == consultation.customer_id else 'designer'


class PaymentRecordSerializer(serializers.ModelSerializer):
    class Meta:
        model = Payment
        fields = ('status', 'amount', 'currency', 'failure_reason', 'created_at', 'paid_at')


class CancellationSerializer(serializers.ModelSerializer):
    requested_by = serializers.SerializerMethodField()
    status_label = serializers.CharField(source='get_status_display', read_only=True)
    next_steps = serializers.SerializerMethodField()

    class Meta:
        model = CancellationRequest
        fields = ('id', 'requested_by', 'reason', 'status', 'status_label', 'next_steps',
                  'requested_at', 'decided_at')

    def get_requested_by(self, obj):
        return role_in(self.context['consultation'], obj.requested_by_id)

    def get_next_steps(self, obj):
        return {
            'requested': 'Our team is reviewing the request. A refund, if approved, is tracked separately.',
            'approved': 'The consultation was cancelled.',
            'rejected': 'The request was declined and the consultation continues. '
                        'You can open a dispute if you disagree.',
        }[obj.status]


class DisputeSerializer(serializers.ModelSerializer):
    raised_by = serializers.SerializerMethodField()
    refund = serializers.SerializerMethodField()

    class Meta:
        model = Dispute
        fields = ('id', 'dispute_type', 'raised_by', 'reason', 'status', 'decision',
                  'decision_rationale', 'created_at', 'decided_at', 'refund')

    def get_raised_by(self, obj):
        return role_in(self.context['consultation'], obj.raised_by_id)

    def get_refund(self, obj):
        refund = obj.refunds.first()
        if refund is None:
            return None
        return {'amount': refund.amount, 'currency': refund.currency, 'status': refund.status,
                'status_label': refund.get_status_display()}


class ConsultationDetailSerializer(ConsultationListSerializer):
    answers = serializers.SerializerMethodField()
    terms = serializers.SerializerMethodField()
    payments = serializers.SerializerMethodField()
    cancellations = serializers.SerializerMethodField()
    disputes = serializers.SerializerMethodField()

    class Meta(ConsultationListSerializer.Meta):
        fields = ConsultationListSerializer.Meta.fields + (
            'answers', 'terms', 'payments', 'cancellations', 'disputes')

    def get_answers(self, obj):
        grouped = {}
        for row in obj.answers.all():            
            entry = grouped.setdefault(row.question_id, {
                'question': row.question_id, 'question_text': row.question_text_snapshot,
                'answers': []})
            entry['answers'].append(row.answer_text)
        return list(grouped.values())

    def get_terms(self, obj):
        current, history, awaiting, payable = terms_overview(obj)
        context = {**self.context, 'consultation': obj}
        return {'current': TermsSerializer(current, context=context).data if current else None,
                'history': TermsSerializer(history, many=True, context=context).data,
                'awaiting': awaiting, 'payable': payable}

    def get_payments(self, obj):
        request = self.context.get('request')
        if request is None or request.user.id != obj.customer_id:
            return None                        
        rows = sorted(obj.payments.all(), key=lambda p: (p.created_at, p.id), reverse=True)
        return PaymentRecordSerializer(rows, many=True).data

    def get_cancellations(self, obj):
        rows = sorted(obj.cancellation_requests.all(), key=lambda r: (r.requested_at, r.id), reverse=True)
        return CancellationSerializer(rows, many=True, context={'consultation': obj}).data

    def get_disputes(self, obj):
        return DisputeSerializer(obj.disputes.all(), many=True, context={'consultation': obj}).data


class CancelConsultationSerializer(serializers.Serializer):
    reason = serializers.CharField(max_length=1000, required=False, allow_blank=True)


class DisputeCreateSerializer(serializers.Serializer):
    dispute_type = serializers.ChoiceField(choices=['refund_request', 'dispute'])
    reason = serializers.CharField(min_length=10, max_length=2000)


class ReportCreateSerializer(serializers.Serializer):
    reason = serializers.ChoiceField(choices=list(REPORT_REASONS))
    details = serializers.CharField(max_length=1000, required=False, allow_blank=True)
    message = serializers.IntegerField(required=False, min_value=1)     # the message being reported

    def validate(self, attrs):
        if attrs['reason'] == 'other' and not attrs.get('details', '').strip():
            raise serializers.ValidationError({'details': 'Please describe the problem.'})
        return attrs

    def get_answers(self, obj):
        grouped = {}
        for row in obj.answers.all():            
            entry = grouped.setdefault(row.question_id, {
                'question': row.question_id, 'question_text': row.question_text_snapshot,
                'answers': []})
            entry['answers'].append(row.answer_text)
        return list(grouped.values())

PROJECT_FILE_SIGNATURES = {
    '.pdf': lambda head: head.startswith(b'%PDF'),
    '.png': lambda head: head.startswith(b'\x89PNG'),
    '.jpg': lambda head: head.startswith(b'\xff\xd8\xff'),
    '.jpeg': lambda head: head.startswith(b'\xff\xd8\xff'),
    '.webp': lambda head: head[:4] == b'RIFF' and head[8:12] == b'WEBP',
    '.docx': lambda head: head.startswith(b'PK\x03\x04'),
    '.xlsx': lambda head: head.startswith(b'PK\x03\x04'),
}
MAX_PROJECT_FILE_BYTES = 10 * 1024 * 1024


def validate_project_file(upload):
    name = (upload.name or 'file')[:60]
    extension = os.path.splitext(name.lower())[1]
    check = PROJECT_FILE_SIGNATURES.get(extension)
    if check is None:
        raise serializers.ValidationError(
            f'"{name}": only PDF, JPG, PNG, WebP, DOCX or XLSX files are accepted.')
    if upload.size > MAX_PROJECT_FILE_BYTES:
        raise serializers.ValidationError(f'"{name}" is larger than 10 MB.')
    head = upload.read(12)
    upload.seek(0)
    if not check(head):
        raise serializers.ValidationError(f'"{name}" does not look like a valid {extension[1:].upper()} file.')


class SendMessageSerializer(serializers.Serializer):
    body = serializers.CharField(max_length=2000)


class ConsultationMessageSerializer(serializers.ModelSerializer):
    sender = serializers.SerializerMethodField()
    mine = serializers.SerializerMethodField()

    class Meta:
        model = ConsultationMessage
        fields = ('id', 'sender', 'mine', 'body', 'created_at')      
    def get_sender(self, obj):
        return person(obj.sender, 'User')

    def get_mine(self, obj):
        return obj.sender_id == self.context['request'].user.id


class UploadFilesSerializer(serializers.Serializer):
    files = serializers.ListField(
        child=serializers.FileField(validators=[validate_project_file]),
        min_length=1, max_length=5, allow_empty=False)


class ConsultationFileSerializer(serializers.ModelSerializer):
    uploader = serializers.SerializerMethodField()

    class Meta:
        model = ConsultationFile
        fields = ('id', 'file_name', 'file_type', 'file_size', 'uploader', 'created_at')   
    def get_uploader(self, obj):
        return person(obj.uploader, 'User')

class TermsProposalSerializer(serializers.Serializer):
    price = serializers.DecimalField(max_digits=10, decimal_places=2, min_value=Decimal('1.00'), max_value=Decimal('50000.00'))
    currency = serializers.ChoiceField(choices=Product.Currency.choices, default=Product.Currency.USD)
    scope = serializers.CharField(min_length=10, max_length=2000)
    duration = serializers.CharField(max_length=100)
    deliverables = serializers.CharField(min_length=5, max_length=2000)
    scheduling_details = serializers.CharField(max_length=1000, required=False, allow_blank=True)


class TermsAcceptSerializer(serializers.Serializer):
    version_number = serializers.IntegerField(min_value=1)


class TermsSerializer(serializers.ModelSerializer):
    status_label = serializers.CharField(source='get_status_display', read_only=True)
    proposed_by = serializers.SerializerMethodField()
    accepted_by = serializers.SerializerMethodField()

    class Meta:
        model = ConsultationTerms
        fields = ('version_number', 'price', 'currency', 'scope', 'duration', 'deliverables',
                  'scheduling_details', 'status', 'status_label', 'proposed_by', 'accepted_by',
                  'created_at')

    def _role(self, user_id):
        return 'designer' if user_id == self.context['consultation'].designer_id else 'customer'

    def get_proposed_by(self, obj):
        return self._role(obj.proposed_by_id)

    def get_accepted_by(self, obj):
        rows = sorted(obj.acceptances.all(), key=lambda a: a.accepted_at)
        return [{'role': self._role(a.user_id), 'accepted_at': a.accepted_at} for a in rows]

class PayConsultationSerializer(PayOrderSerializer):
    terms_version = serializers.IntegerField(min_value=1)   

class ConsultationResponseSerializer(serializers.Serializer):
    decision = serializers.ChoiceField(choices=['accept', 'decline'])
    reason = serializers.CharField(max_length=500, required=False, allow_blank=True)