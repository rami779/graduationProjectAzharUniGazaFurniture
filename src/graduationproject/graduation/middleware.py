from django.http import JsonResponse
from django.shortcuts import redirect
from django.urls import reverse


class SuspendedAccountMiddleware:
    """A signed-in customer whose account was suspended can only reach the suspended page."""

    def __init__(self, get_response):
        self.get_response = get_response

    def __call__(self, request):
        user = getattr(request, 'user', None)
        if user is not None and user.is_authenticated and getattr(user, 'status', '') == 'suspended':
            allowed = (reverse('account_suspended'), reverse('logout'), reverse('api-logout'))
            if not request.path.startswith(('/static/', '/media/')) and request.path not in allowed:
                if request.path.startswith('/api/'):
                    return JsonResponse({'detail': 'This account is suspended. Please contact support.', 'code': 'account_suspended'}, status=403)
                return redirect('account_suspended')
        return self.get_response(request)