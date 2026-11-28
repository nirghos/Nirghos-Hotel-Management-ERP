from apps.core.viewsets import TenantSerializer

from .models import Property, TaxRule


class PropertySerializer(TenantSerializer):
    class Meta:
        model = Property
        exclude = ["tenant", "is_deleted"]


class TaxRuleSerializer(TenantSerializer):
    class Meta:
        model = TaxRule
        exclude = ["tenant", "is_deleted"]
