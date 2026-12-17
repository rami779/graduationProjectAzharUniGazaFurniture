from django.contrib import admin
from django.urls import path
from django.views.generic import TemplateView
from django.contrib.auth.views import LogoutView

from django.conf import settings
from django.conf.urls.static import static

from graduation import storefront

urlpatterns = [
    path('admin/', admin.site.urls),
    path('', TemplateView.as_view(template_name='home.html'), name='home'),
    path('login/', TemplateView.as_view(template_name='accounts/login.html'), name='login'),
    path('register/', TemplateView.as_view(template_name='accounts/register.html'), name='register'),
    path('forgot-password/', TemplateView.as_view(template_name='accounts/forgot-password.html'), name='forgot_password'),
    path('about/', TemplateView.as_view(template_name='about.html'), name='about'),
    path('consultation/', TemplateView.as_view(template_name='consultation.html'), name='consultation'),
    path('consultation/request/', TemplateView.as_view(template_name='consultation/consultation-request.html'), name='consultation_request'),
    path('consultation/waiting-room/', TemplateView.as_view(template_name='consultation/consultation-waiting-room.html'), name='waiting_room'),
    path('designers/', TemplateView.as_view(template_name='designers/designers.html'), name='designers'),
    path('designers/profile/', TemplateView.as_view(template_name='designers/designer-profile.html'), name='designer_profile'),
    path('designers/project/', TemplateView.as_view(template_name='designers/portfolio-item.html'), name='portfolio_item'),
    path('shop/', TemplateView.as_view(template_name='shop.html'), name='shop'),
    path('product/<int:product_id>/', storefront.product_page, name='product'),
    path('api/shop/products/', storefront.shop_products, name='api_shop_products'),
    path('contact/', TemplateView.as_view(template_name='contact.html'), name='contact'),
    path('logout/', LogoutView.as_view(), name='logout'),
    path('cart/', TemplateView.as_view(template_name='cart.html'), name='cart'),
    path('checkout/', TemplateView.as_view(template_name='checkout.html'), name='checkout'),
    path('styles/', TemplateView.as_view(template_name='styles.html'), name='styles'),
    path('account/profile/', TemplateView.as_view(template_name='account/profile.html'), name='profile'),
    path('account/orders/', TemplateView.as_view(template_name='account/orders.html'), name='orders'),
    path('account/orders/details/', TemplateView.as_view(template_name='account/order-details.html'), name='order_details'),
    path('account/orders/report/', TemplateView.as_view(template_name='account/report-issue.html'), name='report_issue'),
    path('account/addresses/', TemplateView.as_view(template_name='account/addresses.html'), name='addresses'),
    path('account/reviews/', TemplateView.as_view(template_name='account/my-reviews.html'), name='reviews'),
    path('account/consultations/', TemplateView.as_view(template_name='account/my-consultations.html'), name='my_consultations'),
    path('account/delete/', TemplateView.as_view(template_name='account/delete-account.html'), name='delete_account'),
    path('account/delete/status/', TemplateView.as_view(template_name='account/deletion-status.html'), name='deletion_status'),
    path('account/closed/', TemplateView.as_view(template_name='account/account-closed.html'), name='account_closed'),
    path('payment/', TemplateView.as_view(template_name='payment/payment.html'), name='payment'),
    path('payment/processing/', TemplateView.as_view(template_name='payment/payment-processing.html'), name='payment_processing'),
    path('payment/success/', TemplateView.as_view(template_name='payment/payment-success.html'), name='payment_success'),
    path('payment/problem/', TemplateView.as_view(template_name='payment/payment-problem.html'), name='payment_problem'),
    path('order/confirmation/', TemplateView.as_view(template_name='payment/order-confirmation.html'), name='order_confirmation'),
    path('errors/something-went-wrong/', TemplateView.as_view(template_name='errors/something-went-wrong.html'), name='something_went_wrong'),
    path('errors/session-expired/', TemplateView.as_view(template_name='errors/session-expired.html'), name='session_expired'),
    path('errors/no-connection/', TemplateView.as_view(template_name='errors/no-connection.html'), name='no_connection'),
    path('account/suspended/', TemplateView.as_view(template_name='errors/account-suspended.html'), name='account_suspended'),
    path('errors/404/', TemplateView.as_view(template_name='404.html'), name='error_404'),
    path('errors/500/', TemplateView.as_view(template_name='500.html'), name='error_500'),
    path('errors/403/', TemplateView.as_view(template_name='403.html'), name='error_403'),
]

urlpatterns += static(settings.MEDIA_URL, document_root=settings.MEDIA_ROOT)
