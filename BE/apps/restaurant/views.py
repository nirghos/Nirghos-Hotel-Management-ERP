from decimal import Decimal

from django.db import transaction
from django.shortcuts import get_object_or_404
from django.utils import timezone
from rest_framework import serializers
from rest_framework.decorators import action
from rest_framework.exceptions import ValidationError
from rest_framework.response import Response

from apps.core.crud import AutoSerializer, make_viewset
from apps.core.models import audit
from apps.core.viewsets import TenantViewSet, requires
from apps.properties.models import Property
from apps.reservations.models import FolioEntry, Reservation
from apps.reservations.services import money

from .models import MenuCategory, MenuItem, Order, OrderItem, RestaurantTable

TableViewSet = make_viewset(RestaurantTable, "restaurant", search=["name"])
CategoryViewSet = make_viewset(MenuCategory, "restaurant", search=["name"])
MenuItemViewSet = make_viewset(MenuItem, "restaurant", search=["name"], filters=["category", "is_available", "is_veg"], select=["category"])


class OrderItemSerializer(serializers.ModelSerializer):
    class Meta:
        model = OrderItem
        fields = ["id", "menu_item", "name", "price", "tax_percent", "quantity", "note"]


class OrderSerializer(AutoSerializer):
    items = OrderItemSerializer(many=True, read_only=True)
    room_numbers = serializers.SerializerMethodField()

    class Meta:
        model = Order
        exclude = ["tenant", "is_deleted"]

    def get_room_numbers(self, o):
        return [x.room.number for x in o.reservation.rooms.select_related("room")] if o.reservation_id else []


class LineIn(serializers.Serializer):
    menu_item = serializers.IntegerField()
    quantity = serializers.IntegerField(min_value=1, max_value=99)
    note = serializers.CharField(required=False, allow_blank=True, default="")


class OrderIn(serializers.Serializer):
    property = serializers.IntegerField()
    kind = serializers.ChoiceField(choices=[k for k, _ in Order.KINDS], default="dine_in")
    table = serializers.IntegerField(required=False, allow_null=True)
    discount = serializers.DecimalField(max_digits=10, decimal_places=2, min_value=0, default=0)
    notes = serializers.CharField(required=False, allow_blank=True, default="")
    items = LineIn(many=True)


def recompute(order):
    subtotal = tax = Decimal("0")
    for i in order.items.all():
        line = i.price * i.quantity
        subtotal += line
        tax += line * i.tax_percent / 100
    if order.discount > subtotal:
        raise ValidationError({"discount": "Discount cannot exceed the bill."})
    if subtotal:
        tax = tax * (subtotal - order.discount) / subtotal
    order.subtotal, order.tax_total = money(subtotal), money(tax)
    order.total = money(subtotal - order.discount + tax)
    order.save(update_fields=["subtotal", "tax_total", "total", "discount", "updated_at"])


def add_lines(order, tenant_id, lines):
    menu = {m.id: m for m in MenuItem.objects.filter(tenant_id=tenant_id, property_id=order.property_id, is_deleted=False,
                                                       id__in=[l["menu_item"] for l in lines])}
    for l in lines:
        m = menu.get(l["menu_item"])
        if not m or not m.is_available:
            raise ValidationError({"items": "Item not available."})
        OrderItem.objects.create(order=order, menu_item=m, name=m.name, price=m.price, tax_percent=m.tax_percent,
                                 quantity=l["quantity"], note=l.get("note", ""))


class OrderViewSet(TenantViewSet):
    queryset = Order.objects.select_related("table", "reservation").prefetch_related("items")
    serializer_class = OrderSerializer
    perm_module = "restaurant"
    http_method_names = ["get", "post", "head", "options"]
    filterset_fields = ["status", "kind", "kitchen_status", "table"]
    search_fields = ["number", "table__name"]

    @transaction.atomic
    def create(self, request):
        s = OrderIn(data=request.data)
        s.is_valid(raise_exception=True)
        d = s.validated_data
        tenant = request.user.tenant
        prop = get_object_or_404(Property, pk=d["property"], tenant=tenant, is_deleted=False)
        table = None
        if d.get("table"):
            table = get_object_or_404(RestaurantTable, pk=d["table"], tenant=tenant, property=prop, is_deleted=False)
        if not d["items"]:
            raise ValidationError({"items": "Add at least one item."})
        n = Order.objects.filter(tenant=tenant).count() + 1
        while Order.objects.filter(tenant=tenant, number=f"ORD-{n:05d}").exists():
            n += 1
        order = Order.objects.create(tenant=tenant, property=prop, number=f"ORD-{n:05d}", kind=d["kind"], table=table,
                                     discount=d["discount"], notes=d["notes"], created_by=request.user)
        add_lines(order, tenant.id, [dict(l) for l in d["items"]])
        recompute(order)
        audit(request, "create", "Order", order.pk, order.number)
        return Response(self.get_serializer(order).data, status=201)

    def _open(self):
        o = self.get_object()
        if o.status != "open":
            raise ValidationError("Order is already closed.")
        return o

    @action(detail=True, methods=["post"], url_path="add-items")
    @requires("restaurant.create")
    @transaction.atomic
    def add_items(self, request, pk=None):
        o = self._open()
        s = LineIn(data=request.data.get("items", []), many=True)
        s.is_valid(raise_exception=True)
        add_lines(o, request.user.tenant_id, [dict(l) for l in s.validated_data])
        o.kitchen_status = "new"
        o.save(update_fields=["kitchen_status"])
        recompute(o)
        return Response(self.get_serializer(o).data)

    @action(detail=True, methods=["post"])
    @requires("restaurant.update")
    def pay(self, request, pk=None):
        o = self._open()
        method = request.data.get("method")
        if method not in ("cash", "upi", "card"):
            raise ValidationError({"method": "Choose cash, upi or card."})
        o.status, o.payment_method, o.paid_at = "paid", method, timezone.now()
        if o.kitchen_status == "new":
            o.kitchen_status = "served"
        o.save()
        audit(request, "pay", "Order", o.pk, f"{o.total} {method}")
        return Response(self.get_serializer(o).data)

    @action(detail=True, methods=["post"], url_path="post-to-room")
    @requires("restaurant.update")
    @transaction.atomic
    def post_to_room(self, request, pk=None):
        o = self._open()
        res = get_object_or_404(Reservation, pk=request.data.get("reservation"), tenant_id=request.user.tenant_id,
                                property_id=o.property_id, status="checked_in", is_deleted=False)
        FolioEntry.objects.create(tenant=o.tenant, reservation=res, kind="charge", category="food", amount=o.total,
                                  description=f"Restaurant order {o.number}", posted_by=request.user)
        o.reservation, o.status = res, "posted_to_room"
        o.save()
        audit(request, "post_to_room", "Order", o.pk, res.code)
        return Response(self.get_serializer(o).data)

    @action(detail=True, methods=["post"])
    @requires("restaurant.update")
    def kitchen(self, request, pk=None):
        o = self.get_object()
        st = request.data.get("status")
        if st not in dict(Order.KITCHEN):
            raise ValidationError({"status": "Invalid."})
        o.kitchen_status = st
        o.save(update_fields=["kitchen_status", "updated_at"])
        return Response(self.get_serializer(o).data)

    @action(detail=True, methods=["post"])
    @requires("restaurant.update")
    def cancel(self, request, pk=None):
        o = self._open()
        o.status = "cancelled"
        o.save(update_fields=["status", "updated_at"])
        audit(request, "cancel", "Order", o.pk)
        return Response(self.get_serializer(o).data)
