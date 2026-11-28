"""Tabular reports. Each returns (title, columns, rows) so the UI can render, print and export them uniformly."""
import csv
from collections import defaultdict
from datetime import timedelta
from decimal import Decimal

from django.http import HttpResponse
from django.utils import timezone
from django.utils.dateparse import parse_date
from rest_framework.decorators import api_view
from rest_framework.exceptions import NotFound, PermissionDenied, ValidationError
from rest_framework.response import Response

from apps.accounting.models import Expense
from apps.core.permissions import user_can
from apps.hr.views import payroll_rows
from apps.inventory.models import InventoryItem
from apps.reservations.models import FolioEntry, Reservation, ReservationRoom
from apps.reservations.services import money
from apps.restaurant.models import Order
from apps.rooms.models import Room

D = Decimal


def _days(start, end):
    d = start
    while d <= end:
        yield d
        d += timedelta(days=1)


def bookings(t, prop, start, end, **_):
    qs = Reservation.objects.filter(tenant_id=t, is_deleted=False, check_in_date__gte=start, check_in_date__lte=end)
    if prop:
        qs = qs.filter(property_id=prop)
    rows = [[r.code, r.guest.name, ", ".join(x.room.number for x in r.rooms.all()), r.check_in_date, r.check_out_date, r.nights,
             r.get_source_display(), r.get_status_display(), r.total, r.balance]
            for r in qs.select_related("guest").prefetch_related("rooms__room", "folio").order_by("check_in_date")]
    return "Bookings", ["Code", "Guest", "Rooms", "Check-in", "Check-out", "Nights", "Source", "Status", "Total", "Balance"], rows


def occupancy(t, prop, start, end, **_):
    total = Room.objects.filter(tenant_id=t, is_deleted=False, **({"property_id": prop} if prop else {})).count()
    rows = []
    for d in _days(start, end):
        sold = ReservationRoom.objects.filter(tenant_id=t, reservation__status__in=("confirmed", "checked_in", "checked_out"),
                                              check_in_date__lte=d, check_out_date__gt=d, **({"room__property_id": prop} if prop else {}))
        n = sold.count()
        rev = sum((x.rate for x in sold), D("0"))
        rows.append([d, n, total, f"{min(n / total * 100, 100):.1f}%" if total else "0%", money(rev / n) if n else 0, money(rev / total) if total else 0, money(rev)])
    return "Occupancy, ADR and RevPAR", ["Date", "Rooms sold", "Rooms", "Occupancy", "ADR", "RevPAR", "Room revenue"], rows


def revenue(t, prop, start, end, **_):
    f = FolioEntry.objects.filter(tenant_id=t, kind__in=("payment", "refund"), created_at__date__gte=start, created_at__date__lte=end)
    o = Order.objects.filter(tenant_id=t, status="paid", paid_at__date__gte=start, paid_at__date__lte=end)
    if prop:
        f, o = f.filter(reservation__property_id=prop), o.filter(property_id=prop)
    table = defaultdict(lambda: defaultdict(D))
    for e in f:
        table[e.created_at.astimezone().date()][e.method or "other"] += e.amount if e.kind == "payment" else -e.amount
    for x in o:
        table[x.paid_at.astimezone().date()][x.payment_method or "other"] += x.total
    methods = ["cash", "upi", "card", "bank"]
    rows = []
    for d in _days(start, end):
        r = table.get(d, {})
        parts = [r.get(m, D("0")) for m in methods]
        rows.append([d, *parts, sum(r.values(), D("0"))])
    return "Collections by payment method", ["Date", "Cash", "UPI", "Card", "Bank", "Total"], rows


def restaurant(t, prop, start, end, **_):
    qs = Order.objects.filter(tenant_id=t, status__in=("paid", "posted_to_room"), created_at__date__gte=start, created_at__date__lte=end)
    if prop:
        qs = qs.filter(property_id=prop)
    rows = [[o.number, o.created_at.astimezone().date(), o.get_kind_display(), o.table.name if o.table else "", o.items.count(),
             o.subtotal, o.discount, o.tax_total, o.total, o.get_status_display()] for o in qs.select_related("table").prefetch_related("items")]
    return "Restaurant sales", ["Order", "Date", "Type", "Table", "Items", "Subtotal", "Discount", "GST", "Total", "Status"], rows


def gst(t, prop, start, end, **_):
    qs = Reservation.objects.filter(tenant_id=t, is_deleted=False, status__in=("checked_in", "checked_out"),
                                    check_in_date__gte=start, check_in_date__lte=end)
    if prop:
        qs = qs.filter(property_id=prop)
    rows = []
    for r in qs.select_related("guest").order_by("check_in_date"):
        taxable = r.room_total - r.discount
        rows.append([r.code, r.check_in_date, r.guest.name, taxable, f"{(r.tax_total / taxable * 100) if taxable else 0:.0f}%",
                     money(r.tax_total / 2), money(r.tax_total / 2), r.tax_total])
    return "GST on room revenue (CGST + SGST)", ["Reservation", "Date", "Guest", "Taxable value", "GST rate", "CGST", "SGST", "Total GST"], rows


def expenses(t, prop, start, end, **_):
    qs = Expense.objects.filter(tenant_id=t, is_deleted=False, date__gte=start, date__lte=end)
    if prop:
        qs = qs.filter(property_id=prop)
    return "Expenses", ["Date", "Category", "Description", "Method", "Reference", "Amount"], [
        [e.date, e.get_category_display(), e.description, e.method, e.reference, e.amount] for e in qs]


def stock(t, prop, start, end, **_):
    qs = InventoryItem.objects.filter(tenant_id=t, is_deleted=False)
    if prop:
        qs = qs.filter(property_id=prop)
    return "Stock valuation", ["Item", "Category", "Unit", "In stock", "Minimum", "Cost price", "Value", "Status"], [
        [i.name, i.category, i.unit, i.quantity, i.min_stock, i.cost_price, money(i.quantity * i.cost_price),
         "LOW" if i.quantity <= i.min_stock else "OK"] for i in qs]


def payroll(t, prop, start, end, month=None, **_):
    rows = payroll_rows(t, prop, month or end.strftime("%Y-%m"))
    return f"Payroll {month or end.strftime('%Y-%m')}", ["Employee", "Designation", "Monthly salary", "Days in month", "Paid days", "Absent", "Payable"], [
        [r["name"], r["designation"], r["monthly_salary"], r["days_in_month"], r["paid_days"], r["absent"], r["payable"]] for r in rows]


REPORTS = {"bookings": bookings, "occupancy": occupancy, "revenue": revenue, "restaurant": restaurant, "gst": gst,
           "expenses": expenses, "stock": stock, "payroll": payroll}
MAX_DAYS = 120


@api_view(["GET"])
def run_report(request, name):
    if not user_can(request.user, "reports.view"):
        raise PermissionDenied()
    fn = REPORTS.get(name)
    if not fn:
        raise NotFound("Unknown report.")
    today = timezone.localdate()
    start = parse_date(request.query_params.get("start", "")) or today - timedelta(days=29)
    end = parse_date(request.query_params.get("end", "")) or today
    if end < start or (end - start).days > MAX_DAYS:
        raise ValidationError({"end": f"Choose a range of up to {MAX_DAYS} days."})
    title, cols, rows = fn(request.user.tenant_id, request.query_params.get("property"), start, end, month=request.query_params.get("month"))
    if request.query_params.get("export") == "csv":
        resp = HttpResponse(content_type="text/csv; charset=utf-8")
        resp["Content-Disposition"] = f'attachment; filename="{name}_{start}_{end}.csv"'
        resp.write("﻿")
        w = csv.writer(resp)
        w.writerow(cols)
        w.writerows(rows)
        return resp
    return Response({"name": name, "title": title, "start": start, "end": end, "columns": cols, "rows": rows})
