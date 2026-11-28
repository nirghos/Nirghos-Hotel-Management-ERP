from decimal import Decimal

from django.db import transaction
from django.db.models import F
from django.shortcuts import get_object_or_404
from rest_framework import serializers
from rest_framework.exceptions import ValidationError
from rest_framework.response import Response

from apps.core.crud import make_serializer, make_viewset
from apps.core.models import audit
from apps.core.viewsets import TenantViewSet

from .models import InventoryItem, StockMove


@transaction.atomic
def apply_move(user, item, kind, quantity, unit_cost=0, reason="", reference=""):
    """Single place that changes stock. Row-locks the item so concurrent moves cannot corrupt the balance."""
    item = InventoryItem.objects.select_for_update().get(pk=item.pk)
    q = Decimal(quantity)
    if kind == "in":
        if q <= 0:
            raise ValidationError({"quantity": "Must be greater than zero."})
        delta = q
    elif kind == "out":
        if q <= 0:
            raise ValidationError({"quantity": "Must be greater than zero."})
        if q > item.quantity:
            raise ValidationError({"quantity": f"Only {item.quantity} {item.unit} in stock."})
        delta = -q
    else:  # adjust: quantity is the counted balance
        if q < 0:
            raise ValidationError({"quantity": "Cannot be negative."})
        delta = q - item.quantity
    item.quantity += delta
    if kind == "in" and Decimal(unit_cost) > 0:
        item.cost_price = unit_cost
    item.save(update_fields=["quantity", "cost_price", "updated_at"])
    return StockMove.objects.create(tenant=item.tenant, item=item, kind=kind, quantity=delta, unit_cost=unit_cost or item.cost_price,
                                    balance_after=item.quantity, reason=reason[:120], reference=reference[:40], created_by=user)


class ItemViewSet(make_viewset(InventoryItem, "inventory", search=["name", "category"], filters=["category"], read_only=["quantity"])):
    def get_queryset(self):
        qs = super().get_queryset()
        if self.request.query_params.get("low"):
            qs = qs.filter(quantity__lte=F("min_stock"))
        return qs


class MoveIn(serializers.Serializer):
    item = serializers.IntegerField()
    kind = serializers.ChoiceField(choices=["in", "out", "adjust"])
    quantity = serializers.DecimalField(max_digits=12, decimal_places=3)
    unit_cost = serializers.DecimalField(max_digits=10, decimal_places=2, required=False, default=0)
    reason = serializers.CharField(required=False, allow_blank=True, default="")


MoveSerializer = make_serializer(StockMove)


class MoveViewSet(TenantViewSet):
    queryset = StockMove.objects.select_related("item")
    serializer_class = MoveSerializer
    perm_module = "inventory"
    http_method_names = ["get", "post", "head", "options"]
    filterset_fields = ["item", "kind"]
    search_fields = ["item__name", "reason", "reference"]
    property_field = "item__property_id"

    def create(self, request):
        s = MoveIn(data=request.data)
        s.is_valid(raise_exception=True)
        d = s.validated_data
        item = get_object_or_404(InventoryItem, pk=d["item"], tenant_id=request.user.tenant_id, is_deleted=False)
        mv = apply_move(request.user, item, d["kind"], d["quantity"], d["unit_cost"], d["reason"])
        audit(request, "stock_" + d["kind"], "InventoryItem", item.pk, str(d["quantity"]))
        return Response(self.get_serializer(mv).data, status=201)
