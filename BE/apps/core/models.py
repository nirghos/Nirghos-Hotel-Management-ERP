from django.conf import settings
from django.db import models


class TimeStamped(models.Model):
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        abstract = True


class TenantModel(TimeStamped):
    """Every business row belongs to exactly one tenant (hotel company)."""
    tenant = models.ForeignKey("tenants.Tenant", on_delete=models.CASCADE, related_name="+")
    is_deleted = models.BooleanField(default=False, db_index=True)

    class Meta:
        abstract = True


class AuditLog(models.Model):
    tenant = models.ForeignKey("tenants.Tenant", null=True, on_delete=models.CASCADE, related_name="+")
    user = models.ForeignKey(settings.AUTH_USER_MODEL, null=True, on_delete=models.SET_NULL, related_name="+")
    action = models.CharField(max_length=60)
    entity = models.CharField(max_length=60)
    entity_id = models.CharField(max_length=40, blank=True)
    detail = models.TextField(blank=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["-created_at"]
        indexes = [models.Index(fields=["tenant", "entity", "entity_id"])]


def audit(request_or_user, action, entity, entity_id="", detail=""):
    user = getattr(request_or_user, "user", request_or_user)
    AuditLog.objects.create(
        tenant=getattr(user, "tenant", None), user=user if getattr(user, "pk", None) else None,
        action=action, entity=entity, entity_id=str(entity_id), detail=detail[:2000],
    )
