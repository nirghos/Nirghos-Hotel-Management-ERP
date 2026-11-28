from decimal import Decimal

from django.db import transaction
from django.shortcuts import get_object_or_404
from django.utils import timezone
from rest_framework.decorators import action
from rest_framework.exceptions import ValidationError
from rest_framework.response import Response

from apps.core.crud import make_serializer
from apps.core.models import audit
from apps.core.viewsets import TenantViewSet, requires
from apps.reservations.models import Reservation
from apps.reservations.services import money

from .models import Invoice

InvoiceSerializer = make_serializer(Invoice, read_only=["number", "lines", "subtotal", "discount", "cgst", "sgst", "total", "paid", "status"])


class InvoiceViewSet(TenantViewSet):
    queryset = Invoice.objects.select_related("reservation")
    serializer_class = InvoiceSerializer
    perm_module = "invoices"
    http_method_names = ["get", "post", "head", "options"]
    filterset_fields = ["status", "reservation"]
    search_fields = ["number", "guest_name", "guest_gstin"]

    @action(detail=False, methods=["post"])
    @requires("invoices.create")
    @transaction.atomic
    def generate(self, request):
        t = request.user.tenant
        res = get_object_or_404(Reservation.objects.select_related("guest", "property"), pk=request.data.get("reservation"),
                                tenant=t, is_deleted=False)
        if res.status not in ("checked_in", "checked_out"):
            raise ValidationError("Invoice can be generated after check-in.")
        existing = Invoice.objects.filter(tenant=t, reservation=res, status="issued").first()
        if existing:
            return Response(self.get_serializer(existing).data)
        nights = res.nights
        lines = []
        for rr in res.rooms.select_related("room__room_type"):
            lines.append({"description": f"Room {rr.room.number} ({rr.room.room_type.name})", "quantity": nights, "rate": str(rr.rate),
                          "amount": str(money(rr.rate * nights)), "tax_percent": str(rr.tax_percent)})
        extras = Decimal("0")
        for e in res.folio.filter(kind="charge"):
            lines.append({"description": e.description or e.category.title(), "quantity": 1, "rate": str(e.amount),
                          "amount": str(e.amount), "tax_percent": "0"})
            extras += e.amount
        charges, payments = res.folio_totals()
        n = Invoice.objects.filter(tenant=t).count() + 1
        while Invoice.objects.filter(tenant=t, number=f"INV-{timezone.localdate():%y}-{n:05d}").exists():
            n += 1
        tax = res.tax_total
        half = money(tax / 2)
        inv = Invoice.objects.create(
            tenant=t, property=res.property, number=f"INV-{timezone.localdate():%y}-{n:05d}", reservation=res,
            guest_name=res.guest.name, guest_gstin=str(request.data.get("guest_gstin", ""))[:20],
            guest_address=res.guest.address[:250], issue_date=timezone.localdate(), lines=lines,
            subtotal=money(res.room_total + extras), discount=res.discount, cgst=half, sgst=tax - half,
            total=money(res.total + extras), paid=payments)
        audit(request, "generate", "Invoice", inv.pk, inv.number)
        return Response(self.get_serializer(inv).data, status=201)

    @action(detail=True, methods=["post"])
    @requires("invoices.update")
    def cancel(self, request, pk=None):
        inv = self.get_object()
        inv.status = "cancelled"
        inv.save(update_fields=["status", "updated_at"])
        audit(request, "cancel", "Invoice", inv.pk)
        return Response(self.get_serializer(inv).data)
