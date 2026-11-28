from decimal import Decimal

from django.db import transaction
from django.shortcuts import get_object_or_404
from django.utils import timezone
from rest_framework import serializers
from rest_framework.decorators import action
from rest_framework.exceptions import ValidationError
from rest_framework.response import Response

from apps.accounting.models import Expense
from apps.core.crud import AutoSerializer, make_viewset
from apps.core.models import audit
from apps.core.viewsets import TenantViewSet, requires
from apps.inventory.models import InventoryItem
from apps.inventory.views import apply_move
from apps.properties.models import Property
from apps.reservations.services import money

from .models import PurchaseOrder, PurchaseOrderItem, Supplier

SupplierViewSet = make_viewset(Supplier, "purchase", search=["name", "contact_person", "phone"], prop=False)


class POItemSerializer(serializers.ModelSerializer):
    item_name = serializers.CharField(source="item.name", read_only=True)
    unit = serializers.CharField(source="item.unit", read_only=True)

    class Meta:
        model = PurchaseOrderItem
        fields = ["id", "item", "item_name", "unit", "quantity", "unit_cost"]


class POSerializer(AutoSerializer):
    items = POItemSerializer(many=True, read_only=True)
    due = serializers.DecimalField(max_digits=12, decimal_places=2, read_only=True)

    class Meta:
        model = PurchaseOrder
        exclude = ["tenant", "is_deleted"]


class POLine(serializers.Serializer):
    item = serializers.IntegerField()
    quantity = serializers.DecimalField(max_digits=12, decimal_places=3, min_value=Decimal("0.001"))
    unit_cost = serializers.DecimalField(max_digits=10, decimal_places=2, min_value=0)


class POIn(serializers.Serializer):
    property = serializers.IntegerField()
    supplier = serializers.IntegerField()
    order_date = serializers.DateField()
    expected_date = serializers.DateField(required=False, allow_null=True)
    notes = serializers.CharField(required=False, allow_blank=True, default="")
    items = POLine(many=True)


class PurchaseOrderViewSet(TenantViewSet):
    queryset = PurchaseOrder.objects.select_related("supplier").prefetch_related("items__item")
    serializer_class = POSerializer
    perm_module = "purchase"
    http_method_names = ["get", "post", "head", "options"]
    filterset_fields = ["status", "supplier"]
    search_fields = ["number", "supplier__name"]

    @transaction.atomic
    def create(self, request):
        s = POIn(data=request.data)
        s.is_valid(raise_exception=True)
        d = s.validated_data
        t = request.user.tenant
        prop = get_object_or_404(Property, pk=d["property"], tenant=t, is_deleted=False)
        sup = get_object_or_404(Supplier, pk=d["supplier"], tenant=t, is_deleted=False)
        if not d["items"]:
            raise ValidationError({"items": "Add at least one item."})
        n = PurchaseOrder.objects.filter(tenant=t).count() + 1
        while PurchaseOrder.objects.filter(tenant=t, number=f"PO-{n:04d}").exists():
            n += 1
        po = PurchaseOrder.objects.create(tenant=t, property=prop, number=f"PO-{n:04d}", supplier=sup,
                                          order_date=d["order_date"], expected_date=d.get("expected_date"), notes=d["notes"])
        total = Decimal("0")
        for l in d["items"]:
            item = get_object_or_404(InventoryItem, pk=l["item"], tenant=t, property=prop, is_deleted=False)
            PurchaseOrderItem.objects.create(order=po, item=item, quantity=l["quantity"], unit_cost=l["unit_cost"])
            total += l["quantity"] * l["unit_cost"]
        po.total = money(total)
        po.save(update_fields=["total"])
        audit(request, "create", "PurchaseOrder", po.pk, po.number)
        return Response(self.get_serializer(po).data, status=201)

    def _in(self, *states):
        po = self.get_object()
        if po.status not in states:
            raise ValidationError(f"Order is {po.get_status_display().lower()}.")
        return po

    @action(detail=True, methods=["post"])
    @requires("purchase.approve")
    def approve(self, request, pk=None):
        po = self._in("draft")
        po.status = "approved"
        po.save(update_fields=["status", "updated_at"])
        audit(request, "approve", "PurchaseOrder", po.pk)
        return Response(self.get_serializer(po).data)

    @action(detail=True, methods=["post"])
    @requires("purchase.receive")
    @transaction.atomic
    def receive(self, request, pk=None):
        po = self._in("approved")
        for l in po.items.select_related("item"):
            apply_move(request.user, l.item, "in", l.quantity, l.unit_cost, f"Received {po.number}", po.number)
        po.status = "received"
        po.save(update_fields=["status", "updated_at"])
        audit(request, "receive", "PurchaseOrder", po.pk)
        return Response(self.get_serializer(po).data)

    @action(detail=True, methods=["post"])
    @requires("purchase.update")
    def cancel(self, request, pk=None):
        po = self._in("draft", "approved")
        po.status = "cancelled"
        po.save(update_fields=["status", "updated_at"])
        return Response(self.get_serializer(po).data)

    @action(detail=True, methods=["post"])
    @requires("purchase.pay")
    @transaction.atomic
    def pay(self, request, pk=None):
        po = self._in("received")
        try:
            amount = money(request.data.get("amount"))
        except Exception:
            raise ValidationError({"amount": "Invalid amount."})
        if amount <= 0 or amount > po.due:
            raise ValidationError({"amount": f"Enter an amount up to {po.due}."})
        po.paid_amount += amount
        po.save(update_fields=["paid_amount", "updated_at"])
        Expense.objects.create(tenant=po.tenant, property=po.property, category="purchase", amount=amount, date=timezone.localdate(),
                               description=f"{po.number} - {po.supplier.name}", method=request.data.get("method", "bank"), reference=po.number)
        audit(request, "pay", "PurchaseOrder", po.pk, str(amount))
        return Response(self.get_serializer(po).data)
