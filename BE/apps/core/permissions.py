from rest_framework.permissions import BasePermission

METHOD_ACTION = {"GET": "view", "HEAD": "view", "OPTIONS": "view", "POST": "create",
                 "PUT": "update", "PATCH": "update", "DELETE": "delete"}


def user_can(user, code):
    if not user.is_authenticated or not user.tenant_id:
        return False
    perms = user.role.permissions if user.role_id else []
    return "*" in perms or code in perms or code.split(".")[0] + ".*" in perms


class ModulePermission(BasePermission):
    """View sets set `perm_module`; custom actions may set `required_perm` via @requires()."""

    def has_permission(self, request, view):
        u = request.user
        if not (u and u.is_authenticated and u.tenant_id):
            return False
        module = getattr(view, "perm_module", None)
        if not module:
            return True
        action_fn = getattr(view, getattr(view, "action", None) or "", None)
        code = getattr(action_fn, "required_perm", None) or f"{module}.{METHOD_ACTION.get(request.method, 'view')}"
        return user_can(u, code)
