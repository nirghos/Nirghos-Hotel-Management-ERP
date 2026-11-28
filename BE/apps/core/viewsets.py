from rest_framework import serializers, viewsets

from .models import audit
from .permissions import ModulePermission


class TenantSerializer(serializers.ModelSerializer):
    """Blocks cross-tenant foreign keys: any related object must belong to the caller's tenant."""

    def validate(self, attrs):
        tenant_id = self.context["request"].user.tenant_id
        for key, val in attrs.items():
            if hasattr(val, "tenant_id") and val.tenant_id != tenant_id:
                raise serializers.ValidationError({key: "Not found."})
        return attrs


class TenantViewSet(viewsets.ModelViewSet):
    permission_classes = [ModulePermission]
    perm_module = None
    property_field = "property_id"   # filter by ?property=<id>; set None to disable

    def get_queryset(self):
        qs = super().get_queryset().filter(tenant_id=self.request.user.tenant_id)
        if hasattr(qs.model, "is_deleted"):
            qs = qs.filter(is_deleted=False)
        prop = self.request.query_params.get("property")
        if prop and self.property_field:
            qs = qs.filter(**{self.property_field: prop})
        return qs

    def perform_create(self, serializer):
        obj = serializer.save(tenant=self.request.user.tenant)
        audit(self.request, "create", obj.__class__.__name__, obj.pk)

    def perform_update(self, serializer):
        obj = serializer.save()
        audit(self.request, "update", obj.__class__.__name__, obj.pk)

    def perform_destroy(self, instance):
        audit(self.request, "delete", instance.__class__.__name__, instance.pk)
        if hasattr(instance, "is_deleted"):
            instance.is_deleted = True
            instance.save(update_fields=["is_deleted"])
        else:
            instance.delete()


def requires(code):
    def deco(fn):
        fn.required_perm = code
        return fn
    return deco
