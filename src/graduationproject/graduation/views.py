from rest_framework.permissions import AllowAny, IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView
from rest_framework_simplejwt.tokens import RefreshToken
from rest_framework_simplejwt.views import TokenObtainPairView
from rest_framework import generics, viewsets
from rest_framework.pagination import PageNumberPagination
from rest_framework.exceptions import ValidationError, AuthenticationFailed
from rest_framework.parsers import FormParser, MultiPartParser, JSONParser
from django.db import transaction
from django.db.models import Avg, BooleanField, Case, Count, Exists, OuterRef, Prefetch, Q, Value, When
from django.db.models.functions import Coalesce
from django_filters.rest_framework import DjangoFilterBackend
from .filters import (ProductFilter, DesignerFilter, ProductFilter)
from .models import (AccountDeletionRequest, Address, Cart, CartItem, Category, Color, Material,
                     OrderHeader, Payment, Product, ProductVariant, Review, Shape, DesignerApplication,
                     ApplicationDocument, AuditLog, PortfolioItem, DesignerAvailability, PortfolioMedia,
                     DesignerStatusHistory, Consultation, ConsultationAnswer, ConsultationFile, Dispute)

from .serializers import (
    CategorySerializer, ColorSerializer, ProductDetailSerializer,
    ProductListSerializer, PlaceOrderSerializer, AddCartItemSerializer,
    CartSerializer, UpdateCartItemSerializer, EmailTokenObtainPairSerializer,
    RegisterSerializer, UserSerializer, AccountDeletionRequestSerializer,
    AddressSerializer, ProfileSerializer, CheckoutRequestSerializer,
    OrderSerializer, PayOrderSerializer, DesignerApplicationCreateSerializer,
    DesignerApplicationSerializer, AdminApplicationSerializer,
    ApplicationDecisionSerializer, DesignerDetailSerializer,
    DesignerListSerializer, DesignerProfileSerializer,
    OwnAvailabilitySerializer, OwnPortfolioItemSerializer,
    PortfolioImageUploadSerializer, AdminDesignerDetailSerializer,
    AdminDesignerListSerializer, AdminPortfolioItemSerializer,
    ModeratePortfolioSerializer, ModerateProfileSerializer,
    ReinstateDesignerSerializer, RemoveMediaSerializer,
    SuspendDesignerSerializer, VerifyDesignerSerializer,
    ConsultationDetailSerializer, ConsultationListSerializer,
    ConsultationRequestSerializer, IntakeQuestionSerializer,
    ConsultationFileSerializer, ConsultationMessageSerializer,
    SendMessageSerializer, UploadFilesSerializer,
    TermsAcceptSerializer, TermsProposalSerializer, TermsSerializer,
    PayConsultationSerializer, ConsultationResponseSerializer,
    CancelConsultationSerializer, DisputeCreateSerializer,
    DisputeSerializer, ReportCreateSerializer,
    LoginSerializer, check_login,
)

from django.http import Http404, FileResponse
from django.shortcuts import get_object_or_404

from .services import (
    get_request_cart, merge_guest_cart, build_checkout, place_order,
    CheckoutBlocked, PaymentError, pay_order, retry_order,
    ApplicationError, submit_designer_application, decide_application,
    DesignerAdminError, moderate_designer_profile,
    moderate_portfolio_item, reinstate_designer, remove_portfolio_media,
    set_designer_verified, suspend_designer, ConsultationError,
    IntakeAnswersInvalid, active_questions, available_designers,
    create_consultation_request, CONTACT_NOTICE, MessagingBlocked,
    MessagingError, add_consultation_files, messaging_state,
    participant_consultation, send_message, TermsError, accept_terms,
    propose_terms, terms_overview, consultation_payment_info,
    pay_consultation, respond_to_consultation, cancel_consultation,
    deliver_consultation, complete_consultation, open_dispute,
    report_in_consultation,
)

from django.utils.decorators import method_decorator
from django.views.decorators.debug import sensitive_post_parameters
from django.views.decorators.csrf import csrf_protect, ensure_csrf_cookie
from .payment_providers import CardDetails, CardError
import os
from .permissions import IsPlatformAdmin, IsApprovedDesigner
from django.contrib.auth import get_user_model, login, logout
from django.middleware.csrf import get_token
User = get_user_model()

class RegisterView(APIView):
    permission_classes = [AllowAny]
    authentication_classes = []

    def post(self, request):
        serializer = RegisterSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        user = serializer.save()
        refresh = RefreshToken.for_user(user)
        return Response({'user': UserSerializer(user).data,
                         'access': str(refresh.access_token),
                         'refresh': str(refresh)}, status=201)


class LoginView(TokenObtainPairView):
    serializer_class = EmailTokenObtainPairSerializer


class MeView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request):
        return Response(UserSerializer(request.user).data)

class ProfileView(generics.RetrieveUpdateAPIView):
    serializer_class = ProfileSerializer
    permission_classes = [IsAuthenticated]
    http_method_names = ['get', 'patch', 'head', 'options']   # partial updates only

    def get_object(self):
        return self.request.user


class AddressViewSet(viewsets.ModelViewSet):
    serializer_class = AddressSerializer
    permission_classes = [IsAuthenticated]
    pagination_class = None

    def get_queryset(self):
        # Only the caller's own addresses; anyone else's id returns 404 (FR-CUS-50).
        return Address.objects.filter(user=self.request.user).order_by('-is_default', 'id')

    def _save(self, serializer):
        with transaction.atomic():
            address = serializer.save(user=self.request.user)
            if address.is_default:   # keep a single default address
                (Address.objects.filter(user=self.request.user)
                 .exclude(pk=address.pk).update(is_default=False))

    def perform_create(self, serializer):
        self._save(serializer)

    def perform_update(self, serializer):
        self._save(serializer)


class AccountDeletionRequestView(generics.ListCreateAPIView):
    serializer_class = AccountDeletionRequestSerializer
    permission_classes = [IsAuthenticated]
    pagination_class = None

    def get_queryset(self):
        return AccountDeletionRequest.objects.filter(user=self.request.user).order_by('-created_at')

    def perform_create(self, serializer):
        serializer.save(user=self.request.user)

def catalog_queryset():
    """Only products customers may see, with availability, price and rating computed."""
    variant_in_stock = ProductVariant.objects.filter(
        product=OuterRef('pk'), is_active=True, stock_quantity__gt=0)
    visible_reviews = Q(reviews__status=Review.Status.VISIBLE)

    return (
        Product.objects
        .filter(status=Product.Status.PUBLISHED, category__is_active=True)   # FR-CUS-03
        .annotate(
            in_stock=Case(
                When(is_discontinued=True, then=Value(False)),
                When(has_variants=False, stock_quantity__gt=0, then=Value(True)),
                When(Q(has_variants=True) & Exists(variant_in_stock), then=Value(True)),
                default=Value(False),
                output_field=BooleanField(),
            ),
            current_price=Coalesce('sale_price', 'price'),
            avg_rating=Avg('reviews__rating', filter=visible_reviews),
            review_count=Count('reviews', filter=visible_reviews),
        )
        .select_related('category', 'color', 'material', 'shape')
        .order_by('-created_at', '-id')
    )


class ProductPagination(PageNumberPagination):
    page_size = 12
    page_size_query_param = 'page_size'
    max_page_size = 48


class ProductListView(generics.ListAPIView):
    permission_classes = [AllowAny]
    authentication_classes = []
    serializer_class = ProductListSerializer
    pagination_class = ProductPagination
    filter_backends = [DjangoFilterBackend]
    filterset_class = ProductFilter

    def get_queryset(self):
        return catalog_queryset().prefetch_related('images')


class ProductDetailView(generics.RetrieveAPIView):
    permission_classes = [AllowAny]
    authentication_classes = []
    serializer_class = ProductDetailSerializer

    def get_queryset(self):
        return catalog_queryset().prefetch_related(
            'images',
            Prefetch('variants', queryset=ProductVariant.objects
                     .filter(is_active=True).select_related('color', 'material')),
            Prefetch('reviews', queryset=Review.objects
                     .filter(status=Review.Status.VISIBLE).select_related('user')
                     .order_by('-created_at')),
        )


class CategoryListView(generics.ListAPIView):
    permission_classes = [AllowAny]
    authentication_classes = []
    serializer_class = CategorySerializer
    pagination_class = None
    queryset = Category.objects.filter(is_active=True)


class FilterOptionsView(APIView):
    """Values for the filter dropdowns."""
    permission_classes = [AllowAny]
    authentication_classes = []

    def get(self, request):
        return Response({
            'colors': ColorSerializer(Color.objects.all(), many=True).data,
            'materials': list(Material.objects.values('id', 'name')),
            'shapes': list(Shape.objects.values('id', 'name')),
        })

EMPTY_CART = {'id': None, 'items': [], 'item_count': 0, 'subtotal': '0.00'}


def cart_data(cart, request):
    if cart is None:
        return EMPTY_CART
    cart = Cart.objects.prefetch_related(Prefetch(
        'items',
        queryset=CartItem.objects
        .select_related('product', 'variant', 'variant__color', 'variant__material')
        .order_by('added_at'))).get(pk=cart.pk)
    return CartSerializer(cart, context={'request': request}).data


class CartView(APIView):
    permission_classes = [AllowAny]

    def get(self, request):
        return Response(cart_data(get_request_cart(request), request))


class CartItemAddView(APIView):
    permission_classes = [AllowAny]

    def post(self, request):
        cart = get_request_cart(request, create=True)
        if cart is None:
            return Response(
                {'detail': 'Send an X-Cart-Token header (16-40 letters, digits or dashes).'}, status=400)
        serializer = AddCartItemSerializer(data=request.data, context={'cart': cart})
        serializer.is_valid(raise_exception=True)
        serializer.save()
        return Response(cart_data(cart, request), status=201)


class CartItemDetailView(APIView):
    permission_classes = [AllowAny]

    def _get_item(self, request, pk):
        cart = get_request_cart(request)
        if cart is None:
            raise Http404
        return get_object_or_404(CartItem.objects.select_related('product', 'variant'), pk=pk, cart=cart)

    def patch(self, request, pk):
        item = self._get_item(request, pk)
        serializer = UpdateCartItemSerializer(item, data=request.data)
        serializer.is_valid(raise_exception=True)
        serializer.save()
        return Response(cart_data(item.cart, request))

    def delete(self, request, pk):
        item = self._get_item(request, pk)
        cart = item.cart
        item.delete()
        return Response(cart_data(cart, request))


class CartMergeView(APIView):
    """The frontend calls this right after login, sending the guest token it used before."""
    permission_classes = [IsAuthenticated]

    def post(self, request):
        notices = merge_guest_cart(request.user, request.headers.get('X-Cart-Token', ''))
        return Response({'cart': cart_data(get_request_cart(request), request), 'notices': notices})

class CheckoutSummaryView(APIView):
    permission_classes = [IsAuthenticated]    

    def post(self, request):
        serializer = CheckoutRequestSerializer(data=request.data, context={'request': request})
        serializer.is_valid(raise_exception=True)
        data = serializer.validated_data
        cart = get_request_cart(request, create=True)
        summary = build_checkout(request.user, cart, data['resolved_address'],
                                 data.get('expected_item_prices'),
                                 data.get('expected_shipping_fee'))
        return Response(summary)

class PlaceOrderView(APIView):
    permission_classes = [IsAuthenticated]

    def post(self, request):
        serializer = PlaceOrderSerializer(data=request.data, context={'request': request})
        serializer.is_valid(raise_exception=True)
        data = serializer.validated_data

        cart = get_request_cart(request)
        if cart is None:
            return Response({'detail': 'Your cart is empty.'}, status=400)

        phone = (data.get('phone') or request.user.phone_number or '').strip()
        try:
            order, expires_at = place_order(
                request.user, cart, data['resolved_address'], phone,
                data['expected_item_prices'], data['expected_shipping_fee'])
        except CheckoutBlocked as blocked:
            return Response(blocked.summary, status=409)    

        return Response({
            'order_number': order.order_number, 'total': order.total_price,
            'currency': order.currency, 'payment_status': order.payment_status,
            'reserved_until': expires_at,
        }, status=201)

def order_queryset():
    return (OrderHeader.objects
            .prefetch_related('items', 'issues', 'payments__refunds')
            .order_by('-order_date', '-id'))


def payment_error_response(error):
    status = 404 if str(error) == 'Order not found.' else 409
    return Response({'detail': str(error)}, status=status)


class OrderPagination(PageNumberPagination):
    page_size = 10
    page_size_query_param = 'page_size'
    max_page_size = 50


class OrderListView(generics.ListAPIView):
    serializer_class = OrderSerializer
    permission_classes = [IsAuthenticated]
    pagination_class = OrderPagination

    def get_queryset(self):
        return order_queryset().filter(user=self.request.user)      


class OrderDetailView(generics.RetrieveAPIView):
    serializer_class = OrderSerializer
    permission_classes = [IsAuthenticated]
    lookup_field = 'order_number'

    def get_queryset(self):
        return order_queryset().filter(user=self.request.user)      


@method_decorator(sensitive_post_parameters('card_number', 'cvv'), name='dispatch')
class PayOrderView(APIView):
    permission_classes = [IsAuthenticated]

    def post(self, request, order_number):
        serializer = PayOrderSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        data = serializer.validated_data
        card = CardDetails(data['card_number'], data['card_holder'],
                           data['expiry_month'], data['expiry_year'], data['cvv'])
        try:
            payment = pay_order(request.user, order_number, data['idempotency_key'], card)
        except CardError as error:
            return Response({'detail': str(error)}, status=400)
        except PaymentError as error:
            return payment_error_response(error)

        order = order_queryset().get(pk=payment.order_header_id)
        succeeded = payment.status == Payment.Status.SUCCEEDED
        return Response({'payment_status': payment.status,
                         'failure_reason': payment.failure_reason,
                         'order': OrderSerializer(order).data},
                        status=200 if succeeded else 402)


class RetryOrderView(APIView):
    permission_classes = [IsAuthenticated]

    def post(self, request, order_number):
        try:
            order, reserved_until = retry_order(request.user, order_number)
        except PaymentError as error:
            return payment_error_response(error)
        return Response({'order_number': order.order_number, 'reserved_until': reserved_until})

class DesignerApplicationView(APIView):
    permission_classes = [IsAuthenticated]
    parser_classes = [MultiPartParser, FormParser]     

    def get(self, request):
        applications = (DesignerApplication.objects.filter(user=request.user)
                        .prefetch_related('documents').order_by('-submitted_at', '-id'))
        return Response(DesignerApplicationSerializer(applications, many=True).data)

    def post(self, request):
        serializer = DesignerApplicationCreateSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)        
        data = serializer.validated_data
        try:
            application = submit_designer_application(
                request.user, data['professional_info'], data['years_experience'],
                data['identity_documents'], data['qualification_documents'])
        except ApplicationError as error:
            return Response({'detail': str(error)}, status=409)
        return Response(DesignerApplicationSerializer(application).data, status=201)

def application_queryset():
    return (DesignerApplication.objects.select_related('user', 'reviewed_by').prefetch_related('documents'))


class AdminPagination(PageNumberPagination):
    page_size = 20
    page_size_query_param = 'page_size'
    max_page_size = 100


class AdminApplicationListView(generics.ListAPIView):
    """Pending applications by default, oldest first (FR-ADM-01). ?status=all shows everything."""
    serializer_class = AdminApplicationSerializer
    permission_classes = [IsPlatformAdmin]
    pagination_class = AdminPagination

    def get_queryset(self):
        status_value = self.request.query_params.get(
            'status', DesignerApplication.Status.PENDING.value)
        queryset = application_queryset().order_by('submitted_at', 'id')
        if status_value == 'all':
            return queryset
        if status_value not in DesignerApplication.Status.values:
            raise ValidationError({'status': 'Unknown status.'})
        return queryset.filter(status=status_value)


class AdminApplicationDetailView(generics.RetrieveAPIView):      
    serializer_class = AdminApplicationSerializer
    permission_classes = [IsPlatformAdmin]
    queryset = application_queryset()


class AdminApplicationDecisionView(APIView):                       
    permission_classes = [IsPlatformAdmin]

    def post(self, request, pk):
        serializer = ApplicationDecisionSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        try:
            application = decide_application(
                request.user, pk, serializer.validated_data['decision'],
                serializer.validated_data.get('reason', ''))
        except ApplicationError as error:
            status = 404 if str(error) == 'Application not found.' else 409
            return Response({'detail': str(error)}, status=status)
        application = application_queryset().get(pk=application.pk)
        return Response(AdminApplicationSerializer(application).data)


DOCUMENT_CONTENT_TYPES = {'.pdf': 'application/pdf', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg'}


class AdminApplicationDocumentView(APIView):                       
    """The only way to read a verification document. Admins only, and every access is logged."""
    permission_classes = [IsPlatformAdmin]

    def get(self, request, pk):
        document = get_object_or_404(ApplicationDocument, pk=pk)
        try:
            handle = document.file.open('rb')
        except FileNotFoundError:
            raise Http404
        AuditLog.objects.create(
            actor=request.user, action='application_document_viewed',
            target_type='ApplicationDocument', target_id=document.pk,
            details={'application_id': document.application_id},
            ip_address=request.META.get('REMOTE_ADDR'))
        extension = os.path.splitext(document.file.name.lower())[1]
        response = FileResponse(
            handle, as_attachment=True,
            filename=document.original_name or os.path.basename(document.file.name),
            content_type=DOCUMENT_CONTENT_TYPES.get(extension, 'application/octet-stream'))
        response['X-Content-Type-Options'] = 'nosniff'
        response['Cache-Control'] = 'private, no-store'
        return response

def visible_designers():
    """Approved, active, published designers only."""
    return available_designers().prefetch_related('specializations', 'styles')

class DesignerPagination(PageNumberPagination):
    page_size = 12
    page_size_query_param = 'page_size'
    max_page_size = 48


class DesignerListView(generics.ListAPIView):
    serializer_class = DesignerListSerializer
    permission_classes = [IsAuthenticated]          
    pagination_class = DesignerPagination
    filter_backends = [DjangoFilterBackend]
    filterset_class = DesignerFilter

    def get_queryset(self):
        return (visible_designers().exclude(pk=self.request.user.pk).order_by('first_name', 'last_name', 'id'))

    def list(self, request, *args, **kwargs):
        response = super().list(request, *args, **kwargs)
        if response.data['count'] == 0:
            searched = any(request.query_params.get(key)
                           for key in ('search', 'specialization', 'style'))
            response.data['message'] = ('No designers match your search.' if searched
                                        else 'No designers are available right now.')
        return response


class DesignerDetailView(generics.RetrieveAPIView):
    serializer_class = DesignerDetailSerializer
    permission_classes = [IsAuthenticated]

    def get_queryset(self):
        return visible_designers().prefetch_related(
            Prefetch('portfolio_items',
                     queryset=PortfolioItem.objects
                     .filter(status=PortfolioItem.Status.PUBLISHED)
                     .select_related('space_type', 'design_style')
                     .prefetch_related('media')
                     .order_by('-completion_year', '-id')),
            Prefetch('availability_slots',
                     queryset=DesignerAvailability.objects.order_by('day_of_week', 'start_time')))

class DesignerProfileView(generics.RetrieveUpdateAPIView):
    serializer_class = DesignerProfileSerializer
    permission_classes = [IsApprovedDesigner]
    parser_classes = [JSONParser, MultiPartParser, FormParser]   
    http_method_names = ['get', 'patch', 'head', 'options']

    def get_object(self):
        return self.request.user


class OwnAvailabilityViewSet(viewsets.ModelViewSet):
    serializer_class = OwnAvailabilitySerializer
    permission_classes = [IsApprovedDesigner]
    pagination_class = None

    def get_queryset(self):
        return DesignerAvailability.objects.filter(
            user=self.request.user).order_by('day_of_week', 'start_time')

    def perform_create(self, serializer):
        serializer.save(user=self.request.user)

    def perform_destroy(self, instance):
        user = self.request.user
        if user.is_profile_published and user.availability_slots.count() <= 1:
            raise ValidationError(
                'Unpublish your profile or add another time slot before removing the last one.')
        instance.delete()


class OwnPortfolioViewSet(viewsets.ModelViewSet):
    serializer_class = OwnPortfolioItemSerializer
    permission_classes = [IsApprovedDesigner]
    pagination_class = None

    def get_queryset(self):
        return (PortfolioItem.objects.filter(user=self.request.user)
                .prefetch_related('media').order_by('-created_at', '-id'))

    def perform_create(self, serializer):
        serializer.save(user=self.request.user)

    def perform_destroy(self, instance):
        if instance.status == PortfolioItem.Status.REMOVED:
            raise ValidationError('This project was removed by an administrator.')
        for media in instance.media.all():
            media.file.delete(save=False)           # delete the files too
        instance.delete()


class PortfolioImageUploadView(APIView):
    permission_classes = [IsApprovedDesigner]
    parser_classes = [MultiPartParser, FormParser]
    MAX_IMAGES = 10

    def post(self, request, pk):
        item = get_object_or_404(PortfolioItem, pk=pk, user=request.user)
        if item.status == PortfolioItem.Status.REMOVED:
            return Response({'detail': 'This project was removed by an administrator.'}, status=409)
        serializer = PortfolioImageUploadSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        uploads = serializer.validated_data['images']
        existing = item.media.count()
        if existing + len(uploads) > self.MAX_IMAGES:
            return Response({'detail': f'A project can have at most {self.MAX_IMAGES} images.'},
                            status=400)
        with transaction.atomic():
            for index, upload in enumerate(uploads, start=existing + 1):
                PortfolioMedia.objects.create(portfolio_item=item, file=upload, sort_order=index)
        item = PortfolioItem.objects.prefetch_related('media').get(pk=item.pk)
        return Response(OwnPortfolioItemSerializer(item, context={'request': request}).data,
                        status=201)


class PortfolioImageDeleteView(APIView):
    permission_classes = [IsApprovedDesigner]

    def delete(self, request, pk):
        media = get_object_or_404(PortfolioMedia.objects.select_related('portfolio_item'),
                                  pk=pk, portfolio_item__user=request.user)
        item = media.portfolio_item
        if item.status == PortfolioItem.Status.REMOVED:
            return Response({'detail': 'This project was removed by an administrator.'}, status=409)
        if item.status == PortfolioItem.Status.PUBLISHED and item.media.count() <= 1:
            return Response({'detail': 'A published project needs at least one image. '
                                       'Add another image or unpublish it first.'}, status=409)
        media.file.delete(save=False)
        media.delete()
        return Response(status=204)

def managed_designers():
    return (User.objects
            .filter(designer_status__in=[User.DesignerStatus.APPROVED,
                                         User.DesignerStatus.SUSPENDED])
            .prefetch_related('specializations'))


def admin_designer_queryset():
    return managed_designers().prefetch_related(
        'styles',
        Prefetch('portfolio_items',
                 queryset=PortfolioItem.objects.select_related('space_type', 'design_style')
                 .prefetch_related('media').order_by('-created_at', '-id')),
        Prefetch('designer_status_history',
                 queryset=DesignerStatusHistory.objects.select_related('admin')
                 .order_by('-created_at', '-id')))


def designer_detail_data(pk, request):
    return AdminDesignerDetailSerializer(
        admin_designer_queryset().get(pk=pk), context={'request': request}).data


def portfolio_item_data(pk, request):
    item = (PortfolioItem.objects.select_related('space_type', 'design_style')
            .prefetch_related('media').get(pk=pk))
    return AdminPortfolioItemSerializer(item, context={'request': request}).data


def designer_admin_response(error):
    message = str(error)
    if message.endswith('not found.'):
        status = 404
    elif message.startswith('A reason'):
        status = 400
    else:
        status = 409
    return Response({'detail': message}, status=status)


class AdminDesignerListView(generics.ListAPIView):
    serializer_class = AdminDesignerListSerializer
    permission_classes = [IsPlatformAdmin]
    pagination_class = AdminPagination

    def get_queryset(self):
        queryset = managed_designers().order_by('first_name', 'last_name', 'id')
        status_value = self.request.query_params.get('status')
        if status_value:
            if status_value not in (User.DesignerStatus.APPROVED, User.DesignerStatus.SUSPENDED):
                raise ValidationError({'status': 'Unknown status.'})
            queryset = queryset.filter(designer_status=status_value)
        for term in self.request.query_params.get('search', '').split():
            queryset = queryset.filter(
                Q(first_name__icontains=term) | Q(last_name__icontains=term)
                | Q(email__icontains=term) | Q(professional_title__icontains=term))
        return queryset


class AdminDesignerDetailView(generics.RetrieveAPIView):
    serializer_class = AdminDesignerDetailSerializer
    permission_classes = [IsPlatformAdmin]

    def get_queryset(self):
        return admin_designer_queryset()


class AdminDesignerSuspendView(APIView):                       
    permission_classes = [IsPlatformAdmin]

    def post(self, request, pk):
        serializer = SuspendDesignerSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        try:
            suspend_designer(request.user, pk, serializer.validated_data['reason'])
        except DesignerAdminError as error:
            return designer_admin_response(error)
        return Response(designer_detail_data(pk, request))


class AdminDesignerReinstateView(APIView):                    
    permission_classes = [IsPlatformAdmin]

    def post(self, request, pk):
        serializer = ReinstateDesignerSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        try:
            reinstate_designer(request.user, pk, serializer.validated_data.get('note', ''))
        except DesignerAdminError as error:
            return designer_admin_response(error)
        return Response(designer_detail_data(pk, request))


class AdminDesignerVerifyView(APIView):                        
    permission_classes = [IsPlatformAdmin]

    def post(self, request, pk):
        serializer = VerifyDesignerSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        try:
            set_designer_verified(request.user, pk, serializer.validated_data['verified'],
                                  serializer.validated_data.get('reason', ''))
        except DesignerAdminError as error:
            return designer_admin_response(error)
        return Response(designer_detail_data(pk, request))


class AdminDesignerModerateView(APIView):                     
    permission_classes = [IsPlatformAdmin]

    def post(self, request, pk):
        serializer = ModerateProfileSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        data = dict(serializer.validated_data)
        try:
            moderate_designer_profile(request.user, pk, data, data.pop('reason'))
        except DesignerAdminError as error:
            return designer_admin_response(error)
        return Response(designer_detail_data(pk, request))


class AdminPortfolioModerateView(APIView):                     
    permission_classes = [IsPlatformAdmin]

    def post(self, request, pk):
        serializer = ModeratePortfolioSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        data = serializer.validated_data
        try:
            moderate_portfolio_item(
                request.user, pk, data['action'], data.get('reason', ''),
                {key: data[key] for key in ('title', 'description') if key in data})
        except DesignerAdminError as error:
            return designer_admin_response(error)
        return Response(portfolio_item_data(pk, request))


class AdminPortfolioMediaRemoveView(APIView):                 
    permission_classes = [IsPlatformAdmin]

    def post(self, request, pk):
        serializer = RemoveMediaSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        try:
            item = remove_portfolio_media(request.user, pk, serializer.validated_data['reason'])
        except DesignerAdminError as error:
            return designer_admin_response(error)
        return Response(portfolio_item_data(item.pk, request))

def consultation_queryset():
    return (Consultation.objects.select_related('customer', 'designer')
            .prefetch_related(Prefetch('answers', queryset=ConsultationAnswer.objects.order_by('id'))))

def consultation_detail_queryset():
    return consultation_queryset().prefetch_related(
        'payments', 'cancellation_requests',
        Prefetch('disputes', queryset=Dispute.objects.prefetch_related('refunds')
                 .order_by('-created_at', '-id')))


def consultation_error_response(error):
    message = str(error)
    if message.endswith('not found.'):
        status = 404
    elif message.startswith('Only'):
        status = 403
    elif message.startswith('A reason'):
        status = 400
    else:
        status = 409
    return Response({'detail': message}, status=status)


def consultation_detail_data(pk, request):
    consultation = consultation_detail_queryset().get(pk=pk)
    return ConsultationDetailSerializer(consultation, context={'request': request}).data


class IntakeQuestionsView(generics.ListAPIView):
    serializer_class = IntakeQuestionSerializer
    permission_classes = [IsAuthenticated]      
    pagination_class = None

    def get_queryset(self):
        return active_questions()


class ConsultationRequestView(APIView):
    permission_classes = [IsAuthenticated]

    def post(self, request):
        serializer = ConsultationRequestSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        data = serializer.validated_data
        try:
            consultation = create_consultation_request(
                request.user, data['designer'], data['answers'])
        except IntakeAnswersInvalid as invalid:
            return Response({'answers': invalid.errors}, status=400)     
        except ConsultationError as error:
            return Response({'detail': str(error)}, status=409)
        consultation = consultation_queryset().get(pk=consultation.pk)
        return Response(ConsultationDetailSerializer(consultation).data, status=201)


class ConsultationListView(generics.ListAPIView):
    serializer_class = ConsultationListSerializer
    permission_classes = [IsAuthenticated]
    pagination_class = OrderPagination

    def get_queryset(self):
        user = self.request.user
        role = self.request.query_params.get('as', '')
        queryset = consultation_queryset()
        if role == 'customer':
            queryset = queryset.filter(customer=user)
        elif role == 'designer':
            queryset = queryset.filter(designer=user)
        elif role == '':
            queryset = queryset.filter(Q(customer=user) | Q(designer=user))
        else:
            raise ValidationError({'as': 'Use customer or designer.'})

        response = self.request.query_params.get('response')
        if response:
            if response not in Consultation.DesignerResponse.values:
                raise ValidationError({'response': 'Unknown value.'})
            queryset = queryset.filter(designer_response=response)
        return queryset.order_by('-created_at', '-id')


class ConsultationDetailView(generics.RetrieveAPIView):
    serializer_class = ConsultationDetailSerializer
    permission_classes = [IsAuthenticated]

    def get_queryset(self):
        user = self.request.user
        return consultation_detail_queryset().filter(Q(customer=user) | Q(designer=user))   # others: 404

def messaging_error_response(error):
    status = 404 if str(error).endswith('not found.') else 400
    return Response({'detail': str(error)}, status=status)


def blocked_response(blocked):
    state = blocked.state
    return Response({'detail': state['message'], 'reason': state['reason'],
                     'until': state['until']}, status=403)


def int_param(request, name, default, minimum, maximum):
    raw = request.query_params.get(name)
    if raw in (None, ''):
        return default
    try:
        value = int(raw)
    except ValueError:
        raise ValidationError({name: 'Must be a number.'})
    return max(minimum, min(value, maximum))


class ConsultationMessagesView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request, pk):
        """Oldest first. Poll with ?after=<last message id>. Also says whether you can write."""
        try:
            consultation = participant_consultation(request.user, pk)
        except MessagingError as error:
            return messaging_error_response(error)
        after = int_param(request, 'after', 0, 0, 10 ** 12)
        limit = int_param(request, 'limit', 50, 1, 200)
        items = list(consultation.messages.select_related('sender')
                     .filter(id__gt=after).order_by('id')[:limit])
        return Response({
            'messages': ConsultationMessageSerializer(
                items, many=True, context={'request': request}).data,
            'messaging': messaging_state(request.user, consultation)})

    def post(self, request, pk):
        serializer = SendMessageSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        try:
            message, rules = send_message(request.user, pk, serializer.validated_data['body'])
        except MessagingBlocked as blocked:
            return blocked_response(blocked)
        except MessagingError as error:
            return messaging_error_response(error)
        data = {'message': ConsultationMessageSerializer(
            message, context={'request': request}).data}
        if rules:
            data['notice'] = CONTACT_NOTICE
        return Response(data, status=201)


class ConsultationFilesView(APIView):
    permission_classes = [IsAuthenticated]
    parser_classes = [MultiPartParser, FormParser]

    def get(self, request, pk):
        try:
            consultation = participant_consultation(request.user, pk)
        except MessagingError as error:
            return messaging_error_response(error)
        files = consultation.files.select_related('uploader').order_by('id')
        return Response(ConsultationFileSerializer(files, many=True).data)

    def post(self, request, pk):
        serializer = UploadFilesSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)       # invalid files get an understandable message
        try:
            created = add_consultation_files(request.user, pk, serializer.validated_data['files'])
        except MessagingBlocked as blocked:
            return blocked_response(blocked)
        except MessagingError as error:
            return messaging_error_response(error)
        return Response(ConsultationFileSerializer(created, many=True).data, status=201)


PROJECT_FILE_TYPES = {
    '.pdf': 'application/pdf', '.png': 'image/png', '.jpg': 'image/jpeg',
    '.jpeg': 'image/jpeg', '.webp': 'image/webp',
    '.docx': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    '.xlsx': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
}


class ConsultationFileDownloadView(APIView):
    """The only way to read a consultation file, and only for its two participants."""
    permission_classes = [IsAuthenticated]

    def get(self, request, pk):
        document = (ConsultationFile.objects.filter(pk=pk)
                    .filter(Q(consultation__customer=request.user) | Q(consultation__designer=request.user)).first())
        if document is None:
            raise Http404
        try:
            handle = document.file.open('rb')
        except FileNotFoundError:
            raise Http404
        extension = os.path.splitext(document.file.name.lower())[1]
        response = FileResponse(
            handle, as_attachment=True, filename=document.file_name,
            content_type=PROJECT_FILE_TYPES.get(extension, 'application/octet-stream'))
        response['X-Content-Type-Options'] = 'nosniff'
        response['Cache-Control'] = 'private, no-store'
        return response

def terms_error_response(error):
    message = str(error)
    if message.endswith('not found.'):
        status = 404
    elif message.startswith('Only the designer'):
        status = 403
    else:
        status = 409
    return Response({'detail': message}, status=status)


def terms_data(consultation, request):
    current, history, awaiting, payable = terms_overview(consultation)
    context = {'consultation': consultation, 'request': request}
    return {
        'current': TermsSerializer(current, context=context).data if current else None,
        'history': TermsSerializer(history, many=True, context=context).data,
        'awaiting': awaiting,         
        'payable': payable,           
    }


class ConsultationTermsView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request, pk):
        try:
            consultation = participant_consultation(request.user, pk)
        except MessagingError as error:
            return messaging_error_response(error)
        return Response(terms_data(consultation, request))

    def post(self, request, pk):
        serializer = TermsProposalSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        try:
            propose_terms(request.user, pk, serializer.validated_data)
        except TermsError as error:
            return terms_error_response(error)
        consultation = participant_consultation(request.user, pk)
        return Response(terms_data(consultation, request), status=201)


class ConsultationTermsAcceptView(APIView):
    permission_classes = [IsAuthenticated]

    def post(self, request, pk):
        serializer = TermsAcceptSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        try:
            accept_terms(request.user, pk, serializer.validated_data['version_number'])
        except TermsError as error:
            return terms_error_response(error)
        consultation = participant_consultation(request.user, pk)
        return Response(terms_data(consultation, request))

def consultation_payment_error(error):
    message = str(error)
    if message.endswith('not found.'):
        status = 404
    elif message.startswith('Only the customer'):
        status = 403
    else:
        status = 409
    return Response({'detail': message}, status=status)


@method_decorator(sensitive_post_parameters('card_number', 'cvv'), name='dispatch')
class ConsultationPaymentView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request, pk):
        """The exact amount and currency before paying, and the payment history (both participants)."""
        try:
            consultation = participant_consultation(request.user, pk)
        except MessagingError as error:
            return messaging_error_response(error)
        return Response(consultation_payment_info(consultation))

    def post(self, request, pk):
        serializer = PayConsultationSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        data = serializer.validated_data
        card = CardDetails(data['card_number'], data['card_holder'], data['expiry_month'], data['expiry_year'], data['cvv'])
        try:
            payment = pay_consultation(request.user, pk, data['idempotency_key'], data['terms_version'], card)
        except CardError as error:
            return Response({'detail': str(error)}, status=400)
        except PaymentError as error:
            return consultation_payment_error(error)

        consultation = participant_consultation(request.user, pk)
        succeeded = payment.status == Payment.Status.SUCCEEDED
        return Response(
            {
                'payment_status': payment.status,
                'failure_reason': payment.failure_reason,
                'consultation': ConsultationListSerializer(consultation).data,
                'payment': consultation_payment_info(consultation),
            },
            status=200 if succeeded else 402
        )
        return Response({'payment_status': payment.status,
                         'failure_reason': payment.failure_reason,
                         'consultation': ConsultationListSerializer(consultation).data,
                         'payment': consultation_payment_info(consultation)},
                        status=200 if succeeded else 402)

class ConsultationRespondView(APIView):
    permission_classes = [IsAuthenticated]

    def post(self, request, pk):
        serializer = ConsultationResponseSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        data = serializer.validated_data
        try:
            respond_to_consultation(request.user, pk, data['decision'], data.get('reason', ''))
        except ConsultationError as error:
            message = str(error)
            if message.endswith('not found.'):
                status = 404
            elif message.startswith('Only the designer'):
                status = 403
            else:
                status = 409
            return Response({'detail': message}, status=status)
        consultation = consultation_queryset().get(pk=pk)
        return Response(ConsultationDetailSerializer(consultation).data)

class ConsultationCancelView(APIView):
    permission_classes = [IsAuthenticated]

    def post(self, request, pk):
        serializer = CancelConsultationSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        try:
            outcome = cancel_consultation(request.user, pk, serializer.validated_data.get('reason', ''))
        except ConsultationError as error:
            return consultation_error_response(error)
        return Response({**outcome, 'consultation': consultation_detail_data(pk, request)})


class ConsultationDeliverView(APIView):
    permission_classes = [IsAuthenticated]

    def post(self, request, pk):
        try:
            deliver_consultation(request.user, pk)
        except ConsultationError as error:
            return consultation_error_response(error)
        return Response(consultation_detail_data(pk, request))


class ConsultationCompleteView(APIView):
    permission_classes = [IsAuthenticated]

    def post(self, request, pk):
        try:
            complete_consultation(request.user, pk)
        except ConsultationError as error:
            return consultation_error_response(error)
        return Response(consultation_detail_data(pk, request))


class ConsultationDisputeView(APIView):
    permission_classes = [IsAuthenticated]

    def post(self, request, pk):
        serializer = DisputeCreateSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        data = serializer.validated_data
        try:
            dispute = open_dispute(request.user, pk, data['dispute_type'], data['reason'])
        except ConsultationError as error:
            return consultation_error_response(error)
        return Response({
            'detail': 'Your request was sent to our team. We will review it and update the status here.',
            'dispute': DisputeSerializer(dispute, context={'consultation': dispute.consultation}).data},
            status=201)


class ConsultationReportView(APIView):
    permission_classes = [IsAuthenticated]

    def post(self, request, pk):
        serializer = ReportCreateSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        data = serializer.validated_data
        try:
            report = report_in_consultation(request.user, pk, data['reason'], data.get('details', ''), data.get('message'))
        except ConsultationError as error:
            return consultation_error_response(error)

        return Response({'detail': 'Thank you. Your report was submitted and our team will review it.', 'report_id': report.pk}, status=201)

@method_decorator(ensure_csrf_cookie, name='dispatch')
class CsrfView(APIView):
    """Sets the CSRF cookie. Call it once if a page was not rendered by Django."""
    permission_classes = [AllowAny]
    authentication_classes = []

    def get(self, request):
        return Response({'csrfToken': get_token(request._request)})


@method_decorator(csrf_protect, name='dispatch')      
class SessionLoginView(APIView):
    permission_classes = [AllowAny]
    authentication_classes = []

    def post(self, request):
        serializer = LoginSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        try:
            user = check_login(request, serializer.validated_data['email'], serializer.validated_data['password'])
        except AuthenticationFailed as error:
            return Response({'detail': str(error.detail)}, status=401)
        login(request, user)
        notices = merge_guest_cart(user, request.headers.get('X-Cart-Token', ''))
        return Response({'user': UserSerializer(user).data, 'cart_notices': notices})


@method_decorator(csrf_protect, name='dispatch')
class SessionRegisterView(APIView):
    permission_classes = [AllowAny]
    authentication_classes = []

    def post(self, request):
        serializer = RegisterSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        user = serializer.save()
        login(request, user, backend='django.contrib.auth.backends.ModelBackend')
        notices = merge_guest_cart(user, request.headers.get('X-Cart-Token', ''))
        return Response({'user': UserSerializer(user).data, 'cart_notices': notices}, status=201)


class SessionLogoutView(APIView):
    permission_classes = [IsAuthenticated]

    def post(self, request):
        logout(request)
        return Response(status=204)
        return Response({'detail': 'Thank you. Your report was submitted and our team will review it.', 'report_id': report.pk}, status=201)
    