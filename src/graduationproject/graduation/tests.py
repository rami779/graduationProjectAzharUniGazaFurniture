from decimal import Decimal
from django.core.exceptions import ValidationError
from django.db import IntegrityError, transaction
from django.db.models import ProtectedError
from django.test import TestCase

from graduation.models import (
    Category,
    Product,
    ProductVariant,
    ShippingZone,
    ShippingZoneDestination,
    WeightBracket,
)
from django.contrib.auth import get_user_model
from graduation.models import (
    Cart,
    CartItem,
    Category,
    Product,
    ProductVariant,
    Review,
    ShippingZone,
    ShippingZoneDestination,
    WeightBracket,
)

User = get_user_model()
from datetime import timedelta
from django.utils import timezone
from graduation.models import (
    Cart,
    CartItem,
    Category,
    OrderHeader,
    Payment,
    Product,
    ProductVariant,
    Review,
    ShippingZone,
    ShippingZoneDestination,
    StockReservation,
    WeightBracket,
)
from graduation.models import (
    Cart,
    CartItem,
    Category,
    Color,
    Material,
    OrderDetail,
    OrderHeader,
    OrderIssue,
    OrderStatusHistory,
    Payment,
    PaymentEvent,
    Product,
    ProductImage,
    ProductVariant,
    Refund,
    Review,
    Shape,
    ShippingZone,
    ShippingZoneDestination,
    StockReservation,
    WeightBracket,
)
from types import SimpleNamespace
from unittest.mock import patch
from django.test import RequestFactory
from graduation.services import (
    CheckoutBlocked,
    PaymentError,
    ShippingError,
    available_stock,
    build_checkout,
    calculate_shipping,
    confirm_payment,
    find_zone,
    get_request_cart,
    merge_guest_cart,
    pay_order,
    place_order,
    retry_order,
    sellable_stock,
    start_payment,
    unit_price,
)
from datetime import timedelta
from decimal import Decimal
from unittest.mock import patch

from django.contrib.auth import get_user_model
from django.test import TestCase
from django.utils import timezone
from rest_framework.test import APIRequestFactory, force_authenticate

from .models import (
    Address,
    Cart,
    CartItem,
    Category,
    Color,
    Material,
    OrderHeader,
    Product,
    Shape,
    ShippingZone,
    ShippingZoneDestination,
    StockReservation,
    WeightBracket,
)
from decimal import Decimal
from django.test import TestCase
from rest_framework.test import APIRequestFactory

from graduation.models import Category, Color, Material, Product, Shape
from graduation.views import ProductDetailView, ProductListView, FilterOptionsView, CategoryListView
from unittest.mock import patch
from django.contrib.auth import get_user_model
from django.test import TestCase
from rest_framework.test import APIRequestFactory, force_authenticate

from graduation.models import OrderHeader, Product
from graduation.views import OrderDetailView

User = get_user_model()

class WeightBracketModelTests(TestCase):
    def setUp(self):
        self.zone = ShippingZone.objects.create(name="Gaza Zone")

    def test_valid_weight_bracket_passes_validation_and_saves(self):
        bracket = WeightBracket(
            zone=self.zone,
            min_weight=Decimal("0.00"),
            max_weight=Decimal("10.00"),
            fee=Decimal("15.00"),
        )
        bracket.full_clean()
        bracket.save()

        self.assertEqual(WeightBracket.objects.count(), 1)
        self.assertEqual(str(bracket), "Gaza Zone: 0.00-10.00 kg")

    def test_overlapping_weight_bracket_raises_validation_error(self):
        WeightBracket.objects.create(
            zone=self.zone,
            min_weight=Decimal("0.00"),
            max_weight=Decimal("10.00"),
            fee=Decimal("15.00"),
        )

        overlapping = WeightBracket(
            zone=self.zone,
            min_weight=Decimal("8.00"),
            max_weight=Decimal("15.00"),
            fee=Decimal("25.00"),
        )

        with self.assertRaises(ValidationError):
            overlapping.full_clean()

    def test_min_weight_greater_or_equal_max_weight_violates_constraint(self):
        # Edge/Negative Case: الحد الأدنى أكبر من أو يساوي الحد الأعلى
        with self.assertRaises(IntegrityError):
            with transaction.atomic():
                WeightBracket.objects.create(
                    zone=self.zone,
                    min_weight=Decimal("10.00"),
                    max_weight=Decimal("10.00"),
                    fee=Decimal("15.00"),
                )


class ShippingZoneDestinationModelTests(TestCase):
    def setUp(self):
        self.zone_a = ShippingZone.objects.create(name="Gaza Zone")
        self.zone_b = ShippingZone.objects.create(name="West Bank Zone")

    def test_duplicate_country_and_province_raises_integrity_error(self):
        ShippingZoneDestination.objects.create(
            zone=self.zone_a,
            country="PS",
            province="Gaza",
        )

        with self.assertRaises(IntegrityError):
            with transaction.atomic():
                ShippingZoneDestination.objects.create(
                    zone=self.zone_b,
                    country="PS",
                    province="Gaza",
                )


class CatalogProductModelTests(TestCase):
    def setUp(self):
        self.category = Category.objects.create(name="Sofas")

    def test_product_defaults_and_str(self):
        product = Product.objects.create(
            category=self.category,
            name="Nordic Sofa",
            sku="SOFA-001",
            price=Decimal("450.00"),
            weight=Decimal("35.00"),
        )
        self.assertEqual(product.status, Product.Status.DRAFT)
        self.assertEqual(product.currency, Product.Currency.USD)
        self.assertEqual(product.stock_quantity, 0)
        self.assertFalse(product.has_variants)
        self.assertFalse(product.is_discontinued)
        self.assertEqual(str(product), "Nordic Sofa")

    def test_duplicate_product_sku_raises_integrity_error(self):
        Product.objects.create(
            category=self.category,
            name="Chair One",
            sku="CHR-100",
            price=Decimal("120.00"),
            weight=Decimal("8.50"),
        )

        with self.assertRaises(IntegrityError):
            with transaction.atomic():
                Product.objects.create(
                    category=self.category,
                    name="Chair Two",
                    sku="CHR-100",
                    price=Decimal("140.00"),
                    weight=Decimal("9.00"),
                )

    def test_deleting_category_with_product_is_protected(self):
        Product.objects.create(
            category=self.category,
            name="Dining Table",
            sku="TBL-200",
            price=Decimal("600.00"),
            weight=Decimal("45.00"),
        )

        with self.assertRaises(ProtectedError):
            self.category.delete()


class ProductVariantModelTests(TestCase):
    def setUp(self):
        category = Category.objects.create(name="Armchairs")
        self.product = Product.objects.create(
            category=category,
            name="Lounge Chair",
            sku="LNG-001",
            price=Decimal("300.00"),
            weight=Decimal("14.00"),
            has_variants=True,
        )

    def test_variant_creation_defaults_and_str(self):
        variant = ProductVariant.objects.create(
            product=self.product,
            sku="LNG-001-BLK",
            price=Decimal("320.00"),
        )
        self.assertTrue(variant.is_active)
        self.assertEqual(variant.stock_quantity, 0)
        self.assertEqual(str(variant), "Lounge Chair (LNG-001-BLK)")

    def test_duplicate_variant_sku_raises_integrity_error(self):
        ProductVariant.objects.create(
            product=self.product,
            sku="LNG-001-WHT",
            price=Decimal("310.00"),
        )

        with self.assertRaises(IntegrityError):
            with transaction.atomic():
                ProductVariant.objects.create(
                    product=self.product,
                    sku="LNG-001-WHT",
                    price=Decimal("315.00"),
                )
class CartItemModelTests(TestCase):
    def setUp(self):
        self.user = User.objects.create_user(
            username="marah_test",
            email="marah.test@example.com",
            password="StrongPassword123!",
        )
        self.cart = Cart.objects.create(user=self.user)
        category = Category.objects.create(name="Tables")
        self.product = Product.objects.create(
            category=category,
            name="Oak Desk",
            sku="DSK-001",
            price=Decimal("250.00"),
            weight=Decimal("20.00"),
            has_variants=True,
        )
        self.variant_a = ProductVariant.objects.create(
            product=self.product,
            sku="DSK-001-OAK",
            price=Decimal("270.00"),
        )
        self.variant_b = ProductVariant.objects.create(
            product=self.product,
            sku="DSK-001-WAL",
            price=Decimal("280.00"),
        )

    def test_duplicate_cart_item_without_variant_raises_integrity_error(self):
        CartItem.objects.create(
            cart=self.cart,
            product=self.product,
            variant=None,
            quantity=1,
        )

        with self.assertRaises(IntegrityError):
            with transaction.atomic():
                CartItem.objects.create(
                    cart=self.cart,
                    product=self.product,
                    variant=None,
                    quantity=2,
                )

    def test_same_product_with_different_variants_allowed_but_duplicate_variant_blocked(self):
        CartItem.objects.create(
            cart=self.cart,
            product=self.product,
            variant=self.variant_a,
            quantity=1,
        )
        item_b = CartItem.objects.create(
            cart=self.cart,
            product=self.product,
            variant=self.variant_b,
            quantity=1,
        )
        self.assertEqual(item_b.pk is not None, True)

        with self.assertRaises(IntegrityError):
            with transaction.atomic():
                CartItem.objects.create(
                    cart=self.cart,
                    product=self.product,
                    variant=self.variant_a,
                    quantity=3,
                )


class ReviewModelTests(TestCase):
    def setUp(self):
        self.user = User.objects.create_user(
            username="reviewer_user",
            email="reviewer@example.com",
            password="StrongPassword123!",
        )
        category = Category.objects.create(name="Lamps")
        self.product = Product.objects.create(
            category=category,
            name="Table Lamp",
            sku="LMP-001",
            price=Decimal("85.00"),
            weight=Decimal("3.00"),
        )

    def test_review_default_status_and_str(self):
        review = Review.objects.create(
            product=self.product,
            user=self.user,
            rating=5,
            comment="Great build quality.",
        )
        self.assertEqual(review.status, Review.Status.VISIBLE)
        self.assertEqual(str(review), "5/5 on Table Lamp")

    def test_duplicate_review_by_same_user_for_same_product_raises_integrity_error(self):
        Review.objects.create(
            product=self.product,
            user=self.user,
            rating=4,
            comment="First review",
        )

        with self.assertRaises(IntegrityError):
            with transaction.atomic():
                Review.objects.create(
                    product=self.product,
                    user=self.user,
                    rating=5,
                    comment="Second review on same product",
                )
class OrderAndStockReservationModelTests(TestCase):
    def setUp(self):
        self.user = User.objects.create_user(
            username="buyer_user",
            email="buyer@example.com",
            password="StrongPassword123!",
        )
        category = Category.objects.create(name="Tables")
        self.product = Product.objects.create(
            category=category,
            name="Coffee Table",
            sku="CTB-001",
            price=Decimal("180.00"),
            weight=Decimal("12.00"),
            stock_quantity=10,
        )

    def _create_order(self, order_number="ORD-1001"):
        return OrderHeader.objects.create(
            order_number=order_number,
            user=self.user,
            subtotal=Decimal("180.00"),
            shipping_fee=Decimal("15.00"),
            total_price=Decimal("195.00"),
            currency=Product.Currency.USD,
            ship_name="Marah Obied",
            ship_phone="0590000000",
            ship_country="PS",
            ship_province="Gaza",
            ship_city="Gaza",
            ship_street_address="Omar Al-Mukhtar St",
            ship_postal_code="00970",
        )

    def test_order_defaults_and_unique_order_number(self):
        order = self._create_order(order_number="ORD-2001")
        self.assertEqual(order.status, OrderHeader.Status.PENDING)
        self.assertEqual(order.payment_status, OrderHeader.PaymentStatus.PENDING)
        self.assertEqual(order.extra_fees, 0)
        self.assertEqual(str(order), "Order ORD-2001")

        with self.assertRaises(IntegrityError):
            with transaction.atomic():
                self._create_order(order_number="ORD-2001")

    def test_deleting_user_with_order_is_protected(self):
        self._create_order(order_number="ORD-2002")

        with self.assertRaises(ProtectedError):
            self.user.delete()

    def test_stock_reservation_default_status(self):
        reservation = StockReservation.objects.create(
            user=self.user,
            product=self.product,
            quantity=2,
            expires_at=timezone.now() + timedelta(minutes=15),
        )
        self.assertEqual(reservation.status, StockReservation.Status.ACTIVE)


class PaymentModelTests(TestCase):
    def setUp(self):
        self.user = User.objects.create_user(
            username="payer_user",
            email="payer@example.com",
            password="StrongPassword123!",
        )
        category = Category.objects.create(name="Seating")
        product = Product.objects.create(
            category=category,
            name="Accent Chair",
            sku="ACC-001",
            price=Decimal("220.00"),
            weight=Decimal("11.00"),
        )
        self.order = OrderHeader.objects.create(
            order_number="ORD-3001",
            user=self.user,
            subtotal=product.price,
            shipping_fee=Decimal("10.00"),
            total_price=Decimal("230.00"),
            currency=Product.Currency.USD,
            ship_name="Marah Obied",
            ship_phone="0590000000",
            ship_country="PS",
            ship_province="Gaza",
            ship_city="Gaza",
            ship_street_address="Al-Nasser St",
            ship_postal_code="00970",
        )

    def test_valid_order_payment_defaults_and_idempotency_uniqueness(self):
        payment = Payment.objects.create(
            payment_type=Payment.PaymentType.ORDER,
            order_header=self.order,
            user=self.user,
            idempotency_key="idem-key-001",
            amount=Decimal("230.00"),
            currency=Product.Currency.USD,
        )
        self.assertEqual(payment.status, Payment.Status.PENDING)
        self.assertEqual(payment.provider, "stripe")

        with self.assertRaises(IntegrityError):
            with transaction.atomic():
                Payment.objects.create(
                    payment_type=Payment.PaymentType.ORDER,
                    order_header=self.order,
                    user=self.user,
                    idempotency_key="idem-key-001",
                    amount=Decimal("230.00"),
                    currency=Product.Currency.USD,
                )

    def test_order_payment_without_order_header_violates_constraint(self):
        with self.assertRaises(IntegrityError):
            with transaction.atomic():
                Payment.objects.create(
                    payment_type=Payment.PaymentType.ORDER,
                    order_header=None,
                    user=self.user,
                    idempotency_key="idem-key-002",
                    amount=Decimal("230.00"),
                    currency=Product.Currency.USD,
                )
class CatalogAttributesAndImageModelTests(TestCase):
    def test_color_material_shape_unique_constraints(self):
        color = Color.objects.create(name="Walnut Brown", color_hexa="#5C4033")
        material = Material.objects.create(name="Solid Oak")
        shape = Shape.objects.create(name="Round")

        self.assertEqual(str(color), "Walnut Brown")
        self.assertEqual(str(material), "Solid Oak")
        self.assertEqual(str(shape), "Round")

        with self.assertRaises(IntegrityError):
            with transaction.atomic():
                Color.objects.create(name="Walnut Brown", color_hexa="#4A3228")

        with self.assertRaises(IntegrityError):
            with transaction.atomic():
                Material.objects.create(name="Solid Oak")

        with self.assertRaises(IntegrityError):
            with transaction.atomic():
                Shape.objects.create(name="Round")

    def test_product_image_default_sort_order_and_ordering(self):
        category = Category.objects.create(name="Decor")
        product = Product.objects.create(
            category=category,
            name="Ceramic Vase",
            sku="VAS-001",
            price=Decimal("45.00"),
            weight=Decimal("2.00"),
        )
        img_second = ProductImage.objects.create(
            product=product,
            image="products/vase_2.jpg",
            sort_order=2,
        )
        img_first = ProductImage.objects.create(
            product=product,
            image="products/vase_1.jpg",
        )

        self.assertEqual(img_first.sort_order, 0)
        self.assertEqual(str(img_first), "Image of Ceramic Vase")
        self.assertEqual(list(product.images.all()), [img_first, img_second])


class CartModelTests(TestCase):
    def test_one_cart_per_user_and_guest_cart_str(self):
        user = User.objects.create_user(
            username="cart_owner",
            email="cart.owner@example.com",
            password="StrongPassword123!",
        )
        user_cart = Cart.objects.create(user=user)
        guest_cart = Cart.objects.create(session_key="guest-session-123")

        self.assertIn("cart_owner", str(user_cart))
        self.assertIn("guest", str(guest_cart))

        with self.assertRaises(IntegrityError):
            with transaction.atomic():
                Cart.objects.create(user=user)


class OrderLifecycleAndPaymentEventModelTests(TestCase):
    def setUp(self):
        self.user = User.objects.create_user(
            username="lifecycle_user",
            email="lifecycle@example.com",
            password="StrongPassword123!",
        )
        self.order = OrderHeader.objects.create(
            order_number="ORD-5001",
            user=self.user,
            subtotal=Decimal("300.00"),
            shipping_fee=Decimal("20.00"),
            total_price=Decimal("320.00"),
            currency=Product.Currency.USD,
            ship_name="Marah Obied",
            ship_phone="0590000000",
            ship_country="PS",
            ship_province="Gaza",
            ship_city="Gaza",
            ship_street_address="Omar Al-Mukhtar St",
            ship_postal_code="00970",
        )
        self.payment = Payment.objects.create(
            payment_type=Payment.PaymentType.ORDER,
            order_header=self.order,
            user=self.user,
            idempotency_key="idem-key-5001",
            amount=Decimal("320.00"),
            currency=Product.Currency.USD,
        )

    def test_order_status_history_creation(self):
        history = OrderStatusHistory.objects.create(
            order_header=self.order,
            old_status=OrderHeader.Status.PENDING,
            new_status=OrderHeader.Status.PROCESSING,
            changed_by=self.user,
        )
        self.assertEqual(str(history), OrderHeader.Status.PROCESSING)
        self.assertEqual(self.order.status_history.count(), 1)

    def test_order_issue_defaults_and_user_protection(self):
        issue = OrderIssue.objects.create(
            order_header=self.order,
            user=self.user,
            issue_type=OrderIssue.IssueType.DELIVERY,
            reason="Package delayed at courier hub.",
        )
        self.assertEqual(issue.status, OrderIssue.Status.OPEN)
        self.assertEqual(str(issue), OrderIssue.IssueType.DELIVERY)

        with self.assertRaises(ProtectedError):
            self.user.delete()

    def test_payment_event_blocks_duplicate_provider_event_id(self):
        event = PaymentEvent.objects.create(
            payment=self.payment,
            provider_event_id="evt_stripe_9001",
            event_type="payment_intent.succeeded",
            payload={"id": "evt_stripe_9001", "status": "succeeded"},
        )
        self.assertEqual(str(event), "payment_intent.succeeded")

        with self.assertRaises(IntegrityError):
            with transaction.atomic():
                PaymentEvent.objects.create(
                    payment=self.payment,
                    provider_event_id="evt_stripe_9001",
                    event_type="payment_intent.succeeded",
                    payload={"id": "evt_stripe_9001", "status": "succeeded"},
                )
class ShopPricingAndCartServiceTests(TestCase):
    def setUp(self):
        self.factory = RequestFactory()
        self.user = User.objects.create_user(
            username="shop_service_user",
            email="shop.service@example.com",
            password="StrongPassword123!",
        )
        self.category = Category.objects.create(name="Living Room")
        self.product = Product.objects.create(
            category=self.category,
            name="Modern Sofa",
            sku="SOFA-100",
            price=Decimal("500.00"),
            sale_price=Decimal("450.00"),
            weight=Decimal("25.00"),
            stock_quantity=5,
            status=Product.Status.PUBLISHED,
        )
        self.variant = ProductVariant.objects.create(
            product=self.product,
            sku="SOFA-100-GRY",
            price=Decimal("520.00"),
            stock_quantity=3,
            is_active=True,
        )

    def test_unit_price_and_available_stock(self):
        # Product uses sale_price when available; variant uses its own price
        self.assertEqual(unit_price(self.product), Decimal("450.00"))
        self.assertEqual(unit_price(self.product, self.variant), Decimal("520.00"))

        self.assertEqual(available_stock(self.product), 5)
        self.assertEqual(available_stock(self.product, self.variant), 3)

        # Discontinued or unpublished product returns 0 stock
        self.product.is_discontinued = True
        self.assertEqual(available_stock(self.product), 0)
        self.assertEqual(available_stock(self.product, self.variant), 0)

    def test_get_request_cart_for_authenticated_and_guest(self):
        auth_req = self.factory.get("/cart/")
        auth_req.user = self.user
        created_cart = get_request_cart(auth_req, create=True)
        self.assertEqual(created_cart.user, self.user)

        # Valid 20-char guest token
        token = "guest-token-12345678"
        guest_req = self.factory.get("/cart/", HTTP_X_CART_TOKEN=token)
        guest_req.user = SimpleNamespace(is_authenticated=False)
        guest_cart = get_request_cart(guest_req, create=True)
        self.assertEqual(guest_cart.session_key, token)

        # Invalid short token returns None
        bad_req = self.factory.get("/cart/", HTTP_X_CART_TOKEN="short")
        bad_req.user = SimpleNamespace(is_authenticated=False)
        self.assertIsNone(get_request_cart(bad_req, create=True))

    def test_merge_guest_cart_caps_by_stock_and_deletes_guest_cart(self):
        user_cart = Cart.objects.create(user=self.user)
        CartItem.objects.create(cart=user_cart, product=self.product, quantity=3)

        token = "merge-token-12345678"
        guest_cart = Cart.objects.create(session_key=token)
        CartItem.objects.create(cart=guest_cart, product=self.product, quantity=4)

        notices = merge_guest_cart(self.user, token)

        self.assertEqual(len(notices), 1)
        self.assertIn("reduced to 5", notices[0])
        self.assertEqual(user_cart.items.get(product=self.product).quantity, 5)
        self.assertFalse(Cart.objects.filter(pk=guest_cart.pk).exists())


class ShopShippingServiceTests(TestCase):
    def setUp(self):
        self.country_zone = ShippingZone.objects.create(name="Palestine General")
        self.gaza_zone = ShippingZone.objects.create(name="Gaza Express")

        ShippingZoneDestination.objects.create(
            zone=self.country_zone, country="PS", province=""
        )
        ShippingZoneDestination.objects.create(
            zone=self.gaza_zone, country="PS", province="Gaza"
        )

        WeightBracket.objects.create(
            zone=self.gaza_zone,
            min_weight=Decimal("0.00"),
            max_weight=Decimal("5.00"),
            fee=Decimal("10.00"),
        )
        WeightBracket.objects.create(
            zone=self.gaza_zone,
            min_weight=Decimal("5.00"),
            max_weight=Decimal("20.00"),
            fee=Decimal("25.00"),
        )

    def test_find_zone_province_specificity_wins(self):
        self.assertEqual(find_zone("PS", "Gaza"), self.gaza_zone)
        self.assertEqual(find_zone("PS", "Hebron"), self.country_zone)
        self.assertIsNone(find_zone("JO", ""))

    def test_calculate_shipping_brackets_and_errors(self):
        # Boundary: 5.00 kg belongs to 0-5 bracket (upper limit inclusive)
        res_5kg = calculate_shipping("PS", "Gaza", Decimal("5.00"))
        self.assertEqual(res_5kg["fee"], Decimal("10.00"))

        res_12kg = calculate_shipping("PS", "Gaza", Decimal("12.00"))
        self.assertEqual(res_12kg["fee"], Decimal("25.00"))

        # Over max weight raises ShippingError
        with self.assertRaises(ShippingError):
            calculate_shipping("PS", "Gaza", Decimal("25.00"))

        # Unsupported country raises ShippingError
        with self.assertRaises(ShippingError):
            calculate_shipping("US", "NY", Decimal("2.00"))
class ShopCheckoutAndOrderServiceTests(TestCase):
    def setUp(self):
        self.user = User.objects.create_user(
            username="checkout_buyer",
            email="checkout.buyer@example.com",
            password="StrongPassword123!",
        )
        self.other_user = User.objects.create_user(
            username="other_buyer",
            email="other.buyer@example.com",
            password="StrongPassword123!",
        )
        category = Category.objects.create(name="Bedroom")
        self.product = Product.objects.create(
            category=category,
            name="Wooden Bed",
            sku="BED-200",
            price=Decimal("400.00"),
            weight=Decimal("10.00"),
            stock_quantity=5,
            status=Product.Status.PUBLISHED,
        )
        zone = ShippingZone.objects.create(name="Standard Zone")
        ShippingZoneDestination.objects.create(
            zone=zone, country="PS", province="Gaza"
        )
        WeightBracket.objects.create(
            zone=zone,
            min_weight=Decimal("0.00"),
            max_weight=Decimal("50.00"),
            fee=Decimal("15.00"),
        )
        self.cart = Cart.objects.create(user=self.user)
        self.item = CartItem.objects.create(
            cart=self.cart, product=self.product, quantity=2
        )
        self.address = {
            "country": "PS",
            "province": "Gaza",
            "city": "Gaza",
            "street_address": "Al-Jalaa St",
            "postal_code": "00970",
        }

    def test_build_checkout_totals_and_price_change_detection(self):
        summary = build_checkout(
            self.user,
            self.cart,
            self.address,
            expected_prices={str(self.item.id): Decimal("350.00")},
            expected_shipping_fee=Decimal("15.00"),
        )
        self.assertEqual(summary["subtotal"], Decimal("800.00"))
        self.assertEqual(summary["shipping_fee"], Decimal("15.00"))
        self.assertEqual(summary["total"], Decimal("815.00"))
        self.assertEqual(len(summary["changes"]), 1)
        self.assertEqual(summary["changes"][0]["code"], "price_changed")
        self.assertFalse(summary["can_pay"])

    def test_sellable_stock_excludes_active_reservations_of_other_users(self):
        StockReservation.objects.create(
            user=self.other_user,
            product=self.product,
            quantity=3,
            expires_at=timezone.now() + timedelta(minutes=15),
        )
        self.assertEqual(sellable_stock(self.product, user=self.user), 2)

    def test_place_order_creates_order_details_reservations_and_history(self):
        order, expires_at = place_order(
            user=self.user,
            cart=self.cart,
            address=self.address,
            phone="0599123456",
            expected_prices={str(self.item.id): Decimal("400.00")},
            expected_shipping_fee=Decimal("15.00"),
        )
        self.assertEqual(order.user, self.user)
        self.assertEqual(order.total_price, Decimal("815.00"))
        self.assertEqual(order.items.count(), 1)
        self.assertEqual(order.stock_reservations.count(), 1)
        self.assertEqual(order.status_history.count(), 1)
        self.assertGreater(expires_at, timezone.now())

    def test_place_order_blocks_when_phone_missing(self):
        with self.assertRaises(CheckoutBlocked) as ctx:
            place_order(
                user=self.user,
                cart=self.cart,
                address=self.address,
                phone="",
                expected_prices={str(self.item.id): Decimal("400.00")},
                expected_shipping_fee=Decimal("15.00"),
            )
        codes = [issue["code"] for issue in ctx.exception.summary["issues"]]
        self.assertIn("phone_required", codes)


class ShopPaymentAndRetryServiceTests(TestCase):
    def setUp(self):
        self.user = User.objects.create_user(
            username="payment_buyer",
            email="payment.buyer@example.com",
            password="StrongPassword123!",
        )
        category = Category.objects.create(name="Office")
        self.product = Product.objects.create(
            category=category,
            name="Desk Lamp",
            sku="LMP-300",
            price=Decimal("100.00"),
            weight=Decimal("2.00"),
            stock_quantity=4,
            status=Product.Status.PUBLISHED,
        )
        zone = ShippingZone.objects.create(name="Local Zone")
        ShippingZoneDestination.objects.create(
            zone=zone, country="PS", province="Gaza"
        )
        WeightBracket.objects.create(
            zone=zone,
            min_weight=Decimal("0.00"),
            max_weight=Decimal("20.00"),
            fee=Decimal("10.00"),
        )
        self.cart = Cart.objects.create(user=self.user)
        CartItem.objects.create(cart=self.cart, product=self.product, quantity=2)
        self.address = {
            "country": "PS",
            "province": "Gaza",
            "city": "Gaza",
            "street_address": "Al-Naser St",
            "postal_code": "00970",
        }
        self.order, _ = place_order(
            user=self.user,
            cart=self.cart,
            address=self.address,
            phone="0599000111",
            expected_prices=None,
            expected_shipping_fee=None,
        )

    def test_start_payment_idempotency_key_returns_same_payment(self):
        key = "idem_key_test_123456"
        with patch("graduation.services.get_provider") as mock_get_provider:
            mock_get_provider.return_value = SimpleNamespace(name="mock_gateway")
            p1, created1 = start_payment(self.user, self.order.order_number, key)
            p2, created2 = start_payment(self.user, self.order.order_number, key)

        self.assertTrue(created1)
        self.assertFalse(created2)
        self.assertEqual(p1.pk, p2.pk)

    def test_confirm_payment_succeeded_deducts_stock_and_clears_cart_item(self):
        payment = Payment.objects.create(
            payment_type=Payment.PaymentType.ORDER,
            order_header=self.order,
            user=self.user,
            provider="mock_gateway",
            idempotency_key="idem_key_success_01",
            amount=self.order.total_price,
            currency=Product.Currency.USD,
        )
        provider_result = SimpleNamespace(
            event_id="evt_success_001",
            status="succeeded",
            transaction_id="txn_success_001",
            failure_reason="",
        )

        confirm_payment(payment.pk, provider_result)
        # Duplicate event with same event_id should be ignored
        confirm_payment(payment.pk, provider_result)

        self.product.refresh_from_db()
        self.order.refresh_from_db()
        self.assertEqual(self.product.stock_quantity, 2)
        self.assertEqual(self.order.payment_status, OrderHeader.PaymentStatus.PAID)
        self.assertEqual(self.cart.items.count(), 0)
        self.assertEqual(PaymentEvent.objects.filter(provider_event_id="evt_success_001").count(), 1)

    def test_confirm_payment_failed_releases_reservations_and_allows_retry(self):
        payment = Payment.objects.create(
            payment_type=Payment.PaymentType.ORDER,
            order_header=self.order,
            user=self.user,
            provider="mock_gateway",
            idempotency_key="idem_key_fail_01",
            amount=self.order.total_price,
            currency=Product.Currency.USD,
        )
        failed_result = SimpleNamespace(
            event_id="evt_fail_001",
            status="failed",
            transaction_id="txn_fail_001",
            failure_reason="Card declined",
        )

        confirm_payment(payment.pk, failed_result)
        self.order.refresh_from_db()
        self.assertEqual(self.order.payment_status, OrderHeader.PaymentStatus.FAILED)
        self.assertFalse(
            self.order.stock_reservations.filter(status=StockReservation.Status.ACTIVE).exists()
        )

        # Retry re-creates active stock reservation
        _, reserved_until = retry_order(self.user, self.order.order_number)
        self.assertGreater(reserved_until, timezone.now())
        self.assertTrue(
            self.order.stock_reservations.filter(status=StockReservation.Status.ACTIVE).exists()
        )

    def test_pay_order_end_to_end_with_mock_provider(self):
        fake_provider = SimpleNamespace(
            name="mock_gateway",
            validate_card=lambda card: None,
            charge=lambda amount_minor, currency, card, idem_key: SimpleNamespace(
                event_id="evt_pay_order_001",
                status="succeeded",
                transaction_id="txn_pay_order_001",
                failure_reason="",
            ),
        )
        with patch("graduation.services.get_provider", return_value=fake_provider):
            payment = pay_order(
                self.user,
                self.order.order_number,
                "idem_key_pay_order_001",
                card={"token": "tok_test"},
            )

        self.assertEqual(payment.status, Payment.Status.SUCCEEDED)
class ShopCatalogFirstTest(TestCase):
    def setUp(self):
        self.factory = APIRequestFactory()
        active_cat = Category.objects.create(name="Chairs", is_active=True)
        hidden_cat = Category.objects.create(name="Hidden", is_active=False)
        color = Color.objects.create(name="Oak", color_hexa="#8B5A2B")
        material = Material.objects.create(name="Wood")
        shape = Shape.objects.create(name="Round")

        self.pub_product = Product.objects.create(
            name="Oak Chair",
            sku="CHR-OAK-001",
            category=active_cat,
            color=color,
            material=material,
            shape=shape,
            price=Decimal("100.00"),
            weight=Decimal("10.00"),
            status=Product.Status.PUBLISHED,
            stock_quantity=5,
            has_variants=False,
        )
        self.hidden_product = Product.objects.create(
            name="Secret Chair",
            sku="CHR-SEC-002",
            category=hidden_cat,
            price=Decimal("50.00"),
            weight=Decimal("5.00"),
            status=Product.Status.PUBLISHED,
            stock_quantity=5,
            has_variants=False,
        )

    def test_product_list_only_published_in_active_category(self):
        req = self.factory.get("/api/products/")
        res = ProductListView.as_view()(req)

        self.assertEqual(res.status_code, 200)
        ids = [item["id"] for item in res.data["results"]]
        self.assertIn(self.pub_product.id, ids)
        self.assertNotIn(self.hidden_product.id, ids)
    def test_product_detail_200_and_404(self):
        req_ok = self.factory.get(f"/api/products/{self.pub_product.id}/")
        res_ok = ProductDetailView.as_view()(req_ok, pk=self.pub_product.id)
        self.assertEqual(res_ok.status_code, 200)

        req_404 = self.factory.get(f"/api/products/{self.hidden_product.id}/")
        res_404 = ProductDetailView.as_view()(req_404, pk=self.hidden_product.id)
        self.assertEqual(res_404.status_code, 404)

    def test_category_list_only_active_and_filter_options(self):
        req_cats = self.factory.get("/api/categories/")
        res_cats = CategoryListView.as_view()(req_cats)
        self.assertEqual(res_cats.status_code, 200)
        names = [c["name"] for c in res_cats.data]
        self.assertIn("Chairs", names)
        self.assertNotIn("Hidden", names)

        req_filters = self.factory.get("/api/filter-options/")
        res_filters = FilterOptionsView.as_view()(req_filters)
        self.assertEqual(res_filters.status_code, 200)
        self.assertIn("colors", res_filters.data)
        self.assertIn("materials", res_filters.data)
        self.assertIn("shapes", res_filters.data)
class ShopOrderDetailSecurityTest(TestCase):
    def setUp(self):
        self.factory = APIRequestFactory()
        self.owner = User.objects.create_user(
            username="order_owner",
            email="order.owner@example.com",
            password="StrongPassword123!",
        )
        self.other_user = User.objects.create_user(
            username="order_other",
            email="order.other@example.com",
            password="StrongPassword123!",
        )
        self.order = OrderHeader.objects.create(
            order_number="ORD-SEC-001",
            user=self.owner,
            subtotal="150.00",
            shipping_fee="15.00",
            total_price="165.00",
            currency=Product.Currency.USD,
            ship_name="Marah Obied",
            ship_phone="0590000000",
            ship_country="PS",
            ship_province="Gaza",
            ship_city="Gaza",
            ship_street_address="Omar Al-Mukhtar St",
            ship_postal_code="00970",
        )

    def test_order_detail_404_for_missing_and_other_user(self):
        req_missing = self.factory.get("/api/orders/ORD-NOPE/")
        force_authenticate(req_missing, user=self.owner)
        with patch.object(OrderHeader, "__str__", lambda self: f"Order {self.order_number}"):
            res_missing = OrderDetailView.as_view()(req_missing, order_number="ORD-NOPE")
        self.assertEqual(res_missing.status_code, 404)

        req_other = self.factory.get(f"/api/orders/{self.order.order_number}/")
        force_authenticate(req_other, user=self.other_user)
        with patch.object(OrderHeader, "__str__", lambda self: f"Order {self.order_number}"):
            res_other = OrderDetailView.as_view()(req_other, order_number=self.order.order_number)
        self.assertIn(res_other.status_code, (403, 404))

