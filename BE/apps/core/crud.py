"""Tiny factory so simple master-data screens (tables, suppliers, coupons...) need no boilerplate,
while still getting tenant isolation, permissions, soft delete, audit and FK tenant validation."""
from rest_framework import serializers

from .viewsets import TenantSerializer, TenantViewSet


class AutoSerializer(TenantSerializer):
    """Adds `<fk>_name` next to every foreign key for display."""

    def to_representation(self, obj):
        data = super().to_representation(obj)
        for f in obj._meta.concrete_fields:
            if f.is_relation and f.name not in ("tenant",):
                rel = getattr(obj, f.name, None)
                data[f.name + "_name"] = str(rel) if rel is not None else None
        return data


def make_serializer(model, read_only=(), extra=None):
    meta = type("Meta", (), {"model": model, "exclude": ["tenant", "is_deleted"], "read_only_fields": list(read_only)})
    attrs = {"Meta": meta, **(extra or {})}
    return type(f"{model.__name__}Serializer", (AutoSerializer,), attrs)


def make_viewset(model, module, search=(), filters=(), prop=True, read_only=(), select=(), ordering=None, serializer=None, base=TenantViewSet, **attrs):
    qs = model.objects.all()
    if select:
        qs = qs.select_related(*select)
    body = {
        "queryset": qs, "serializer_class": serializer or make_serializer(model, read_only), "perm_module": module,
        "search_fields": list(search), "filterset_fields": list(filters), "property_field": "property_id" if prop else None,
        **attrs,
    }
    if ordering:
        body["ordering"] = ordering
    return type(f"{model.__name__}ViewSet", (base,), body)
