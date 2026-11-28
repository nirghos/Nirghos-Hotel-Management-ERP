from rest_framework import viewsets
from rest_framework.decorators import api_view
from rest_framework.response import Response
from rest_framework.throttling import ScopedRateThrottle
from rest_framework_simplejwt.views import TokenObtainPairView

from apps.core.permissions import ModulePermission

from .models import Role, User
from .serializers import LoginSerializer, RoleSerializer, UserSerializer, user_payload


class LoginView(TokenObtainPairView):
    serializer_class = LoginSerializer
    throttle_classes = [ScopedRateThrottle]
    throttle_scope = "login"


@api_view(["GET"])
def me(request):
    return Response(user_payload(request.user))


class RoleViewSet(viewsets.ModelViewSet):
    permission_classes = [ModulePermission]
    perm_module = "users"
    serializer_class = RoleSerializer
    queryset = Role.objects.all()

    def get_queryset(self):
        return super().get_queryset().filter(tenant_id=self.request.user.tenant_id)

    def perform_create(self, serializer):
        serializer.save(tenant=self.request.user.tenant)


class UserViewSet(viewsets.ModelViewSet):
    permission_classes = [ModulePermission]
    perm_module = "users"
    serializer_class = UserSerializer
    queryset = User.objects.select_related("role")
    search_fields = ["username", "first_name", "last_name", "email"]

    def get_queryset(self):
        return super().get_queryset().filter(tenant_id=self.request.user.tenant_id)
