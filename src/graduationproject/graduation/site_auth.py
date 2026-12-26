"""Log in and register from the site pages (login.js and register.js, through common.js).

The rules (wrong password counter, lock, suspended accounts, password strength) are the ones
in serializers.py; here the browser also gets a normal Django session.
"""
from django.contrib.auth import login
from django.http import JsonResponse
from django.views.decorators.http import require_POST
from rest_framework.exceptions import APIException, ValidationError

from .account_pages import add_to_cart, read_json, site_role
from .models import User
from .serializers import EmailTokenObtainPairSerializer, RegisterSerializer


@require_POST
def session_login(request):
    data = read_json(request)
    email = str(data.get('email') or '').strip()
    serializer = EmailTokenObtainPairSerializer(
        data={'email': email, 'password': str(data.get('password') or '')}, context={'request': request})
    try:
        serializer.is_valid(raise_exception=True)
    except ValidationError:
        return JsonResponse({'reason': 'credentials'}, status=400)
    except APIException as error:
        text = str(error.detail)
        reason = ('suspended' if 'suspended' in text else
                  'locked' if 'Too many' in text else 'credentials')
        return JsonResponse({'reason': reason, 'message': text}, status=403)

    user = User.objects.get(pk=serializer.validated_data['user']['id'])
    login(request, user, backend='django.contrib.auth.backends.ModelBackend')
    add_to_cart(user, data.get('cart'))          # what was added before logging in
    return JsonResponse({'user': {'email': user.email, 'name': user.first_name, 'role': site_role(user)}})


@require_POST
def session_register(request):
    data = read_json(request)
    serializer = RegisterSerializer(data={
        'name': data.get('name'), 'email': data.get('email'), 'password': data.get('password')})
    if serializer.is_valid():
        user = serializer.save()
        return JsonResponse({'email': user.email}, status=201)
    errors = serializer.errors
    if 'email' in errors:
        exists = 'exists' in str(errors['email'][0])
        return JsonResponse({'reason': 'exists' if exists else 'email', 'message': str(errors['email'][0])}, status=400)
    if 'password' in errors:
        return JsonResponse({'reason': 'password', 'message': str(errors['password'][0])}, status=400)
    return JsonResponse({'reason': 'invalid'}, status=400)
