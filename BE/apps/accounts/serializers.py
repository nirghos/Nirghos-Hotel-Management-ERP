from rest_framework import serializers
from rest_framework_simplejwt.serializers import TokenObtainPairSerializer

from apps.core.viewsets import TenantSerializer

from .models import LoginHistory, Role, User


def user_payload(user):
    return {
        "id": user.id, "username": user.username, "name": user.get_full_name() or user.username,
        "email": user.email, "phone": user.phone,
        "role": user.role.name if user.role_id else None,
        "permissions": user.role.permissions if user.role_id else [],
        "tenant": {"id": user.tenant_id, "name": user.tenant.name, "modules": user.tenant.modules,
                   "currency": user.tenant.currency, "plan": user.tenant.plan} if user.tenant_id else None,
        "default_property": user.default_property_id,
    }


class LoginSerializer(TokenObtainPairSerializer):
    def validate(self, attrs):
        request = self.context["request"]
        ip = request.META.get("REMOTE_ADDR")
        try:
            data = super().validate(attrs)
        except Exception:
            LoginHistory.objects.create(username=str(attrs.get("username", ""))[:150], success=False, ip=ip)
            raise
        if not self.user.tenant_id or not self.user.tenant.is_active:
            raise serializers.ValidationError("This account is not linked to an active hotel.")
        LoginHistory.objects.create(user=self.user, username=self.user.username, success=True, ip=ip)
        data["user"] = user_payload(self.user)
        return data


class RoleSerializer(TenantSerializer):
    class Meta:
        model = Role
        fields = ["id", "name", "permissions"]


class UserSerializer(TenantSerializer):
    password = serializers.CharField(write_only=True, required=False, min_length=8)
    role_name = serializers.CharField(source="role.name", read_only=True)

    class Meta:
        model = User
        fields = ["id", "username", "first_name", "last_name", "email", "phone", "role", "role_name",
                  "is_active", "password", "default_property"]

    def create(self, validated):
        pw = validated.pop("password", None)
        if not pw:
            raise serializers.ValidationError({"password": "Required."})
        user = User(**validated, tenant=self.context["request"].user.tenant)
        user.set_password(pw)
        user.save()
        return user

    def update(self, instance, validated):
        pw = validated.pop("password", None)
        for k, v in validated.items():
            setattr(instance, k, v)
        if pw:
            instance.set_password(pw)
        instance.save()
        return instance
