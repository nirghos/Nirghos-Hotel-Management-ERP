from apps.core.viewsets import TenantViewSet

from .models import Property, TaxRule
from .serializers import PropertySerializer, TaxRuleSerializer


class PropertyViewSet(TenantViewSet):
    queryset = Property.objects.all()
    serializer_class = PropertySerializer
    perm_module = "properties"
    property_field = None
    search_fields = ["name", "code", "city"]


class TaxRuleViewSet(TenantViewSet):
    queryset = TaxRule.objects.all()
    serializer_class = TaxRuleSerializer
    perm_module = "properties"
