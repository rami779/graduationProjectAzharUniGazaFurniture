from rest_framework.permissions import BasePermission


class IsPlatformAdmin(BasePermission):
    """Active ordinary admins and super admins. Customers and designers are refused."""

    def has_permission(self, request, view):
        user = request.user
        return bool(
            user and user.is_authenticated
            and user.status == user.Status.ACTIVE
            and user.role in (user.Role.ADMIN, user.Role.SUPER_ADMIN))

class IsApprovedDesigner(BasePermission):
    """Active users whose designer status is approved. Suspended designers are refused."""

    def has_permission(self, request, view):
        user = request.user
        return bool(
            user and user.is_authenticated
            and user.status == user.Status.ACTIVE
            and user.designer_status == user.DesignerStatus.APPROVED)