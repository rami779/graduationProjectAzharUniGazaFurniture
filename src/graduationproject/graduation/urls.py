from django.contrib.auth.decorators import login_required
from django.contrib.auth.views import LogoutView
from django.urls import include, path
from django.views.generic import TemplateView
from rest_framework.routers import SimpleRouter
from rest_framework_simplejwt.views import TokenRefreshView
from django.core.exceptions import PermissionDenied

from . import views, account_pages


def page(template):
    """A page anyone can open."""
    return TemplateView.as_view(template_name=template)


def protected(template):
    """A page for signed-in users. Visitors go to the login page and come back afterwards."""
    return login_required(TemplateView.as_view(template_name=template))

def designer_page(template):
    """The designer workspace: signed-in users who are, or were, approved designers."""
    view = TemplateView.as_view(template_name=template)

    @login_required
    def wrapped(request, *args, **kwargs):
        if request.user.designer_status == 'none':
            raise PermissionDenied
        return view(request, *args, **kwargs)

    return wrapped

page_patterns = [
    # ---- Public pages ----
    path('', page('home.html'), name='home'),
    path('shop/', page('shop.html'), name='shop'),
    path('product/<int:pk>/', page('product.html'), name='product'),
    path('consultation/', page('consultation.html'), name='consultation'),
    path('styles/', page('styles.html'), name='styles'),
    path('about/', page('about.html'), name='about'),
    path('contact/', page('contact.html'), name='contact'),
    path('cart/', page('cart.html'), name='cart'),
    path('login/', page('accounts/login.html'), name='login'),
    path('register/', page('accounts/register.html'), name='register'),
    path('forgot-password/', page('accounts/forgot-password.html'), name='forgot_password'),
    path('logout/', LogoutView.as_view(next_page='home'), name='logout'),      # POST only
    path('account/closed/', page('account/account-closed.html'), name='account_closed'),

    # ---- Signed-in pages ----
    path('checkout/', protected('checkout.html'), name='checkout'),
    path('account/profile/', protected('account/profile.html'), name='profile'),
    path('account/addresses/', protected('account/addresses.html'), name='addresses'),
    path('account/orders/', protected('account/orders.html'), name='orders'),
    path('account/orders/details/', protected('account/order-details.html'), name='order_details'),
    path('account/orders/report-issue/', protected('account/report-issue.html'), name='report_issue'),
    path('account/reviews/', protected('account/my-reviews.html'), name='reviews'),
    path('account/consultations/', protected('account/my-consultations.html'), name='my_consultations'),
    path('account/delete/', protected('account/delete-account.html'), name='delete_account'),
    path('account/delete/status/', protected('account/deletion-status.html'), name='deletion_status'),
    path('payment/', protected('payment/payment.html'), name='payment'),
    path('payment/processing/', protected('payment/payment-processing.html'), name='payment_processing'),
    path('payment/success/', protected('payment/payment-success.html'), name='payment_success'),
    path('payment/problem/', protected('payment/payment-problem.html'), name='payment_problem'),
    path('payment/confirmation/', protected('payment/order-confirmation.html'), name='order_confirmation'),

    # ---- Status pages ----
    path('errors/something-went-wrong/', page('errors/something-went-wrong.html'), name='something_went_wrong'),
    path('errors/session-expired/', page('errors/session-expired.html'), name='session_expired'),
    path('errors/no-connection/', page('errors/no-connection.html'), name='no_connection'),
    path('errors/account-suspended/', page('errors/account-suspended.html'), name='account_suspended'),

        # ---- Designers ----
    path('designers/', protected('designers/designers.html'), name='designers'),
    path('designers/<int:pk>/', protected('designers/designer-profile.html'), name='designer_profile'),
    path('designers/profile/', protected('designers/designer-profile.html'), name='designer_profile'),
    path('designers/<int:designer_pk>/portfolio/<int:pk>/', protected('designers/portfolio-item.html'), name='portfolio_item'),
    path('designers/portfolio/<int:pk>/', protected('designers/portfolio-item.html'), name='portfolio_item'),
    path('become-designer/', protected('designers/become-designer.html'), name='become_designer'),
    path('designers/portfolio/', protected('designers/portfolio-item.html'), name='portfolio_item_page'),
    
    # ---- Consultation pages ----
    path('consultation/request/', protected('consultation/consultation-request.html'), name='consultation_request'),
    path('consultation/request/<int:pk>/', protected('consultation/consultation-request.html'), name='consultation_request'),
    path('consultation/waiting/', protected('consultation/consultation-waiting-room.html'), name='waiting_room'),
    path('consultation/<int:pk>/waiting/', protected('consultation/consultation-waiting-room.html'), name='waiting_room'),
    path('consultation/room/', protected('consultation/consultation-workspace.html'), name='consultation_workspace'),
    path('consultation/<int:pk>/room/', protected('consultation/consultation-workspace.html'), name='consultation_workspace'),

    # ---- Designer workspace ----
    path('workspace/', designer_page('workspace/dashboard.html'), name='workspace'),
    path('workspace/consultations/', designer_page('workspace/consultations.html'), name='workspace_consultations'),
    path('workspace/consultations/<int:pk>/', designer_page('workspace/consultation.html'), name='workspace_consultation'),
    path('workspace/earnings/', designer_page('workspace/earnings.html'), name='workspace_earnings'),
    path('workspace/portfolio/', designer_page('workspace/portfolio.html'), name='workspace_portfolio'),
    path('workspace/profile/', designer_page('workspace/profile.html'), name='workspace_profile'),
    path('workspace/profile/preview/', designer_page('designers/designer-profile.html'), name='workspace_preview_profile'),
    path('workspace/action/', designer_page('workspace/dashboard.html'), name='workspace_action'),          # placeholder
    path('workspace/action/<str:action>/', designer_page('workspace/dashboard.html'), name='workspace_action'),   # placeholder

    path('errors/not-found/', page('404.html'), name='error_404'),
]

router = SimpleRouter()
router.register('account/addresses', views.AddressViewSet, basename='api-address')
router.register('designer/availability', views.OwnAvailabilityViewSet, basename='api-designer-availability')
router.register('designer/portfolio', views.OwnPortfolioViewSet, basename='api-designer-portfolio')

api_patterns = [
    # ---- Account: cookie session (the website) ----
    path('auth/csrf/', views.CsrfView.as_view(), name='api-csrf'),                       # GET: sets the CSRF cookie
    path('auth/login/', views.SessionLoginView.as_view(), name='api-login'),             # POST {email, password}
    path('auth/register/', views.SessionRegisterView.as_view(), name='api-register'),    # POST {name, email, password}
    path('auth/logout/', views.SessionLogoutView.as_view(), name='api-logout'),          # POST
    path('auth/me/', views.MeView.as_view(), name='api-me'),                             # GET
    # ---- Account: tokens (other clients) ----
    path('token/login/', views.LoginView.as_view(), name='api-token-login'),
    path('token/register/', views.RegisterView.as_view(), name='api-token-register'),
    path('token/refresh/', TokenRefreshView.as_view(), name='api-token-refresh'),

    # ---- My account ----
    path('account/profile/', views.ProfileView.as_view(), name='api-profile'),           # GET, PATCH
    # account/addresses/ and account/addresses/<id>/ come from the router (list, create, update, delete)
    path('account/deletion-requests/', views.AccountDeletionRequestView.as_view(), name='api-deletion-requests'),

    # ---- Shop (public) ----
    path('products/', views.ProductListView.as_view(), name='api-products'),             # filters, sort, pages
    path('products/<int:pk>/', views.ProductDetailView.as_view(), name='api-product'),
    path('categories/', views.CategoryListView.as_view(), name='api-categories'),
    path('filter-options/', views.FilterOptionsView.as_view(), name='api-filter-options'),

    # ---- Cart (guests send an X-Cart-Token header) ----
    path('cart/', views.CartView.as_view(), name='api-cart'),
    path('cart/items/', views.CartItemAddView.as_view(), name='api-cart-items'),         # POST
    path('cart/items/<int:pk>/', views.CartItemDetailView.as_view(), name='api-cart-item'),   # PATCH, DELETE
    path('cart/merge/', views.CartMergeView.as_view(), name='api-cart-merge'),           # POST

    # ---- Checkout and orders ----
    path('checkout/summary/', views.CheckoutSummaryView.as_view(), name='api-checkout-summary'),
    path('checkout/place-order/', views.PlaceOrderView.as_view(), name='api-place-order'),
    path('orders/', views.OrderListView.as_view(), name='api-orders'),
    path('orders/<str:order_number>/', views.OrderDetailView.as_view(), name='api-order'),
    path('orders/<str:order_number>/pay/', views.PayOrderView.as_view(), name='api-order-pay'),
    path('orders/<str:order_number>/retry/', views.RetryOrderView.as_view(), name='api-order-retry'),

    # ---- Designers (signed-in users) ----
    path('designers/', views.DesignerListView.as_view(), name='api-designers'),
    path('designers/<int:pk>/', views.DesignerDetailView.as_view(), name='api-designer'),

    # ---- Becoming a designer, and the designer's own dashboard ----
    path('designer-application/', views.DesignerApplicationView.as_view(), name='api-designer-application'),   # multipart
    path('designer/profile/', views.DesignerProfileView.as_view(), name='api-designer-profile'),               # GET, PATCH
    # designer/availability/ and designer/portfolio/ come from the router
    path('designer/portfolio/<int:pk>/images/', views.PortfolioImageUploadView.as_view(), name='api-portfolio-images'),
    path('designer/portfolio-images/<int:pk>/', views.PortfolioImageDeleteView.as_view(), name='api-portfolio-image'),

    # ---- Consultations ----
    path('consultation-questions/', views.IntakeQuestionsView.as_view(), name='api-consultation-questions'),
    path('consultations/', views.ConsultationListView.as_view(), name='api-consultations'),     # ?as=customer|designer&response=
    path('consultations/request/', views.ConsultationRequestView.as_view(), name='api-consultation-request'),
    path('consultations/<int:pk>/', views.ConsultationDetailView.as_view(), name='api-consultation'),
    path('consultations/<int:pk>/respond/', views.ConsultationRespondView.as_view(), name='api-consultation-respond'),
    path('consultations/<int:pk>/messages/', views.ConsultationMessagesView.as_view(), name='api-consultation-messages'),
    path('consultations/<int:pk>/files/', views.ConsultationFilesView.as_view(), name='api-consultation-files'),
    path('consultation-files/<int:pk>/download/', views.ConsultationFileDownloadView.as_view(), name='api-consultation-file-download'),
    path('consultations/<int:pk>/terms/', views.ConsultationTermsView.as_view(), name='api-consultation-terms'),
    path('consultations/<int:pk>/terms/accept/', views.ConsultationTermsAcceptView.as_view(), name='api-consultation-terms-accept'),
    path('consultations/<int:pk>/payment/', views.ConsultationPaymentView.as_view(), name='api-consultation-payment'),
    path('consultations/<int:pk>/cancel/', views.ConsultationCancelView.as_view(), name='api-consultation-cancel'),
    path('consultations/<int:pk>/deliver/', views.ConsultationDeliverView.as_view(), name='api-consultation-deliver'),
    path('consultations/<int:pk>/complete/', views.ConsultationCompleteView.as_view(), name='api-consultation-complete'),
    path('consultations/<int:pk>/disputes/', views.ConsultationDisputeView.as_view(), name='api-consultation-disputes'),
    path('consultations/<int:pk>/report/', views.ConsultationReportView.as_view(), name='api-consultation-report'),

    # ---- Admin ----
    path('admin/applications/', views.AdminApplicationListView.as_view(), name='api-admin-applications'),
    path('admin/applications/<int:pk>/', views.AdminApplicationDetailView.as_view(), name='api-admin-application'),
    path('admin/applications/<int:pk>/decision/', views.AdminApplicationDecisionView.as_view(), name='api-admin-application-decision'),
    path('admin/application-documents/<int:pk>/', views.AdminApplicationDocumentView.as_view(), name='api-admin-application-document'),
    path('admin/designers/', views.AdminDesignerListView.as_view(), name='api-admin-designers'),
    path('admin/designers/<int:pk>/', views.AdminDesignerDetailView.as_view(), name='api-admin-designer'),
    path('admin/designers/<int:pk>/suspend/', views.AdminDesignerSuspendView.as_view(), name='api-admin-designer-suspend'),
    path('admin/designers/<int:pk>/reinstate/', views.AdminDesignerReinstateView.as_view(), name='api-admin-designer-reinstate'),
    path('admin/designers/<int:pk>/verify/', views.AdminDesignerVerifyView.as_view(), name='api-admin-designer-verify'),
    path('admin/designers/<int:pk>/moderate/', views.AdminDesignerModerateView.as_view(), name='api-admin-designer-moderate'),
    path('admin/portfolio/<int:pk>/moderate/', views.AdminPortfolioModerateView.as_view(), name='api-admin-portfolio-moderate'),
    path('admin/portfolio-media/<int:pk>/remove/', views.AdminPortfolioMediaRemoveView.as_view(), name='api-admin-portfolio-media-remove'),

    path('products/', views.ProductListView.as_view(), name='api_shop_products'),
] + router.urls

urlpatterns = page_patterns + [
    path('cart/save/', account_pages.save_cart, name='cart_save'),
    path('account/api/<slug:action>/', account_pages.run_action, name='account_action'),
    path('api/', include(api_patterns)),
]