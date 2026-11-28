from collections import defaultdict
from datetime import timedelta
from decimal import Decimal

from django.db.models import Sum
from django.utils import timezone
from django.utils.dateparse import parse_date
from rest_framework.decorators import api_view
from rest_framework.exceptions import PermissionDenied
from rest_framework.response import Response

from apps.core.crud import make_viewset
from apps.core.permissions import user_can
from apps.purchase.models import PurchaseOrder
from apps.reservations.models import FolioEntry, Reservation
from apps.restaurant.models import Order

from .models import Expense

ExpenseViewSet = make_viewset(Expense, "finance", search=["description", "reference"], filters=["category", "method"])


def period(request):
    today = timezone.localdate()
    start = parse_date(request.query_params.get("start", "")) or today.replace(day=1)
    end = parse_date(request.query_params.get("end", "")) or today
    return start, end


def money_in(tenant_id, prop, start, end):
    """Cash received: guest payments minus refunds, plus restaurant bills paid at the counter."""
    f = FolioEntry.objects.filter(tenant_id=tenant_id, kind__in=("payment", "refund"), created_at__date__gte=start,
                                  created_at__date__lte=end)
    o = Order.objects.filter(tenant_id=tenant_id, status="paid", paid_at__date__gte=start, paid_at__date__lte=end)
    if prop:
        f, o = f.filter(reservation__property_id=prop), o.filter(property_id=prop)
    return f, o


@api_view(["GET"])
def summary(request):
    if not user_can(request.user, "finance.view"):
        raise PermissionDenied()
    t = request.user.tenant_id
    prop = request.query_params.get("property")
    start, end = period(request)
    f, o = money_in(t, prop, start, end)
    exp = Expense.objects.filter(tenant_id=t, is_deleted=False, date__gte=start, date__lte=end)
    stays = Reservation.objects.filter(tenant_id=t, is_deleted=False, status__in=("checked_in", "checked_out"),
                                       check_in_date__gte=start, check_in_date__lte=end)
    owed = Reservation.objects.filter(tenant_id=t, is_deleted=False, status__in=("checked_in", "checked_out"))
    pos = Order.objects.filter(tenant_id=t, status="paid", paid_at__date__gte=start, paid_at__date__lte=end)
    pos_all = Order.objects.filter(tenant_id=t, status__in=("paid", "posted_to_room"), created_at__date__gte=start, created_at__date__lte=end)
    pos_due = PurchaseOrder.objects.filter(tenant_id=t, status="received", is_deleted=False)
    if prop:
        exp, stays, owed, pos, pos_all, pos_due = (x.filter(property_id=prop) for x in (exp, stays, owed, pos, pos_all, pos_due))

    guest_in = (f.filter(kind="payment").aggregate(s=Sum("amount"))["s"] or 0) - (f.filter(kind="refund").aggregate(s=Sum("amount"))["s"] or 0)
    pos_in = o.aggregate(s=Sum("total"))["s"] or 0
    income = Decimal(guest_in) + Decimal(pos_in)
    spent = exp.aggregate(s=Sum("amount"))["s"] or Decimal("0")
    room_gst = stays.aggregate(s=Sum("tax_total"))["s"] or Decimal("0")
    pos_gst = pos_all.aggregate(s=Sum("tax_total"))["s"] or Decimal("0")
    receivable = sum((r.balance for r in owed.prefetch_related("folio") if r.balance > 0), Decimal("0"))
    payable = sum((p.total - p.paid_amount for p in pos_due), Decimal("0"))

    days = defaultdict(lambda: {"income": Decimal("0"), "expense": Decimal("0")})
    for e in f:
        days[e.created_at.astimezone().date()]["income"] += e.amount if e.kind == "payment" else -e.amount
    for x in o:
        days[x.paid_at.astimezone().date()]["income"] += x.total
    for x in exp:
        days[x.date]["expense"] += x.amount
    series, d = [], start
    while d <= end and (end - start).days <= 92:
        series.append({"date": d, **days[d]})
        d += timedelta(days=1)
    by_cat = {}
    for r in exp.values("category").annotate(s=Sum("amount")):
        by_cat[r["category"]] = r["s"]
    return Response({
        "start": start, "end": end, "income": income, "guest_income": guest_in, "restaurant_income": pos_in,
        "expenses": spent, "profit": income - spent, "expense_by_category": by_cat,
        "gst_collected": {"rooms": room_gst, "restaurant": pos_gst, "cgst": (room_gst + pos_gst) / 2, "sgst": (room_gst + pos_gst) / 2},
        "receivable": receivable, "payable": payable, "series": series,
    })
