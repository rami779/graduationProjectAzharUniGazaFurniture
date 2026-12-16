from django.contrib.auth.views import LogoutView
from django.urls import path
from django.views.generic import TemplateView
from rest_framework_simplejwt.views import TokenRefreshView

from . import views


def page(template):
    """Show a template with no extra logic."""
    return TemplateView.as_view(template_name=template)


urlpatterns = [
    # ---- Main pages ----
    path('', page('home.html'), name='home'),
    path('shop/', page('shop.html'), name='shop'),
    path('product/<int:pk>/', page('product.html'), name='product'),
    path('consultation/', page('consultation.html'), name='consultation'),
    path('styles/', page('styles.html'), name='styles'),
    path('about/', page('about.html'), name='about'),
    path('contact/', page('contact.html'), name='contact'),
    path('cart/', page('cart.html'), name='cart'),
    path('checkout/', page('checkout.html'), name='checkout'),

    # ---- Log in, register, log out ----
    path('login/', page('accounts/login.html'), name='login'),
    path('register/', page('accounts/register.html'), name='register'),
    path('forgot-password/', page('accounts/forgot-password.html'), name='forgot_password'),
    path('logout/', LogoutView.as_view(next_page='home'), name='logout'),

    # ---- My account ----
    path('account/profile/', page('account/profile.html'), name='profile'),
    path('account/addresses/', page('account/addresses.html'), name='addresses'),
    path('account/orders/', page('account/orders.html'), name='orders'),
    path('account/orders/details/', page('account/order-details.html'), name='order_details'),
    path('account/orders/report-issue/', page('account/report-issue.html'), name='report_issue'),
    path('account/reviews/', page('account/my-reviews.html'), name='reviews'),
    path('account/consultations/', page('account/my-consultations.html'), name='my_consultations'),
    path('account/delete/', page('account/delete-account.html'), name='delete_account'),
    path('account/delete/status/', page('account/deletion-status.html'), name='deletion_status'),
    path('account/closed/', page('account/account-closed.html'), name='account_closed'),

    # ---- Payment ----
    path('payment/', page('payment/payment.html'), name='payment'),
    path('payment/processing/', page('payment/payment-processing.html'), name='payment_processing'),
    path('payment/success/', page('payment/payment-success.html'), name='payment_success'),
    path('payment/problem/', page('payment/payment-problem.html'), name='payment_problem'),
    path('payment/confirmation/', page('payment/order-confirmation.html'), name='order_confirmation'),

    # ---- Status pages ----
    path('errors/something-went-wrong/', page('errors/something-went-wrong.html'), name='something_went_wrong'),
    path('errors/session-expired/', page('errors/session-expired.html'), name='session_expired'),
    path('errors/no-connection/', page('errors/no-connection.html'), name='no_connection'),
    path('errors/account-suspended/', page('errors/account-suspended.html'), name='account_suspended'),

    path('api/auth/register/', views.RegisterView.as_view()),
    path('api/auth/login/', views.LoginView.as_view()),
    path('api/auth/refresh/', TokenRefreshView.as_view()),
    path('api/auth/me/', views.MeView.as_view()),
]