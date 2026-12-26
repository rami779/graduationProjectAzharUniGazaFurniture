from django.contrib import admin
from django.urls import path
from django.views.generic import TemplateView
from django.contrib.auth.views import LogoutView

from django.conf import settings
from django.conf.urls.static import static

from graduation import account_pages, designer_pages, designer_workspace, site_auth, storefront, workspace_pages

urlpatterns = [
    path('admin/', admin.site.urls),
    path('', storefront.home_page, name='home'),
    path('login/', TemplateView.as_view(template_name='accounts/login.html'), name='login'),
    path('register/', TemplateView.as_view(template_name='accounts/register.html'), name='register'),
    path('forgot-password/', TemplateView.as_view(template_name='accounts/forgot-password.html'), name='forgot_password'),
    path('about/', TemplateView.as_view(template_name='about.html'), name='about'),
    path('consultation/', TemplateView.as_view(template_name='consultation.html'), name='consultation'),
    path('consultation/request/', designer_pages.consultation_request_page, name='consultation_request'),
    path('consultation/waiting-room/', TemplateView.as_view(template_name='consultation/consultation-waiting-room.html'), name='waiting_room'),
    path('consultation/workspace/', workspace_pages.consultation_workspace_page, name='consultation_workspace'),
    path('designers/', designer_pages.designers_page, name='designers'),
    path('designers/profile/', designer_pages.designer_profile_page, name='designer_profile'),
    path('designers/project/', designer_pages.portfolio_item_page, name='portfolio_item'),
    path('become-designer/', designer_pages.become_designer_page, name='become_designer'),
    path('workspace/', designer_workspace.dashboard_page, name='workspace'),
    path('workspace/profile/', designer_workspace.profile_page, name='workspace_profile'),
    path('workspace/profile/preview/', designer_workspace.preview_profile_page, name='workspace_preview_profile'),
    path('workspace/portfolio/', designer_workspace.portfolio_page, name='workspace_portfolio'),
    path('workspace/portfolio/preview/', designer_workspace.preview_project_page, name='workspace_preview_project'),
    path('workspace/consultations/', designer_workspace.consultations_page, name='workspace_consultations'),
    path('workspace/consultations/<int:pk>/', designer_workspace.consultation_page, name='workspace_consultation'),
    path('workspace/files/<int:pk>/', designer_workspace.consultation_file, name='workspace_file'),
    path('workspace/earnings/', designer_workspace.earnings_page, name='workspace_earnings'),
    path('workspace/api/<slug:action>/', designer_workspace.run_action, name='workspace_action'),
    path('shop/', TemplateView.as_view(template_name='shop.html'), name='shop'),
    path('product/<int:product_id>/', storefront.product_page, name='product'),
    path('api/shop/products/', storefront.shop_products, name='api_shop_products'),
    path('contact/', TemplateView.as_view(template_name='contact.html'), name='contact'),
    path('logout/', LogoutView.as_view(), name='logout'),
    path('cart/', TemplateView.as_view(template_name='cart.html'), name='cart'),
    path('checkout/', TemplateView.as_view(template_name='checkout.html'), name='checkout'),
    path('styles/', TemplateView.as_view(template_name='styles.html'), name='styles'),
    path('session/login/', site_auth.session_login, name='session_login'),
    path('session/register/', site_auth.session_register, name='session_register'),
    path('cart/save/', account_pages.save_cart, name='cart_save'),
    path('account/api/<slug:action>/', account_pages.run_action, name='account_action'),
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
