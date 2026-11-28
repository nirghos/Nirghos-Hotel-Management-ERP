from django.contrib.auth.models import AbstractUser
from django.db import models

from apps.core.models import TimeStamped


class Role(TimeStamped):
    tenant = models.ForeignKey("tenants.Tenant", on_delete=models.CASCADE, related_name="roles")
    name = models.CharField(max_length=60)
    permissions = models.JSONField(default=list)  # ["*"] or ["rooms.view", "rooms.*"]

    class Meta:
        unique_together = ("tenant", "name")

    def __str__(self):
        return self.name


class User(AbstractUser):
    tenant = models.ForeignKey("tenants.Tenant", null=True, blank=True, on_delete=models.CASCADE, related_name="users")
    role = models.ForeignKey(Role, null=True, blank=True, on_delete=models.SET_NULL, related_name="users")
    phone = models.CharField(max_length=20, blank=True)
    default_property = models.ForeignKey("properties.Property", null=True, blank=True, on_delete=models.SET_NULL, related_name="+")


class LoginHistory(models.Model):
    user = models.ForeignKey(User, null=True, on_delete=models.CASCADE, related_name="logins")
    username = models.CharField(max_length=150)
    success = models.BooleanField()
    ip = models.GenericIPAddressField(null=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["-created_at"]
