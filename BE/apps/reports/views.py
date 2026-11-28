from datetime import timedelta
from decimal import Decimal

from django.db.models import Count, Sum
from django.utils import timezone
from django.utils.dateparse import parse_date
from rest_framework.decorators import api_view
from rest_framework.exceptions import PermissionDenied
from rest_framework.response import Response

from apps.core.permissions import user_can
from apps.reservations.models import FolioEntry, Reservation, ReservationRoom
from apps.rooms.models import Room

SELLABLE_EXCLUDE = ("maintenance", "out_of_order")


def _rooms_sold(tenant_id, prop, day):
    qs = ReservationRoom.objects.filter(
        tenant_id=tenant_id, reservation__status__in=("confirmed", "checked_in", "checked_out"),
        check_in_date__lte=day, check_out_date__gt=day)
    if prop:
        qs = qs.filter(room__property_id=prop)
    return qs


@api_view(["GET"])
def dashboard(request):
    if not user_can(request.user, "dashboard.view"):
        raise PermissionDenied()
    t = request.user.tenant_id
    prop = request.query_params.get("property")
    today = timezone.localdate()
    start = parse_date(request.query_params.get("start", "")) or today - timedelta(days=13)
    end = parse_date(request.query_params.get("end", "")) or today
    if (end - start).days > 92 or end < start:
        start, end = end - timedelta(days=13), end

    rooms = Room.objects.filter(tenant_id=t, is_deleted=False)
    res = Reservation.objects.filter(tenant_id=t, is_deleted=False)
    folio = FolioEntry.objects.filter(tenant_id=t, reservation__is_deleted=False)
    if prop:
        rooms, res, folio = rooms.filter(property_id=prop), res.filter(property_id=prop), folio.filter(reservation__property_id=prop)
    total = rooms.count()
    sellable = rooms.exclude(status__in=SELLABLE_EXCLUDE).count()
    by_status = {r["status"]: r["n"] for r in rooms.values("status").annotate(n=Count("id"))}
    occupied = ReservationRoom.objects.filter(tenant_id=t, reservation__status="checked_in")
    if prop:
        occupied = occupied.filter(room__property_id=prop)
    occupied_n = occupied.values("room").distinct().count()

    def revenue(d1, d2):
        return folio.filter(kind="payment", created_at__date__gte=d1, created_at__date__lte=d2).aggregate(s=Sum("amount"))["s"] or Decimal("0")

    # trend series (revenue = payments received that day; occupancy = rooms sold that night)
    series = []
    d = start
    while d <= end:
        sold = _rooms_sold(t, prop, d)
        sold_n = sold.count()
        room_rev = sum((x.rate for x in sold), Decimal("0"))
        # history is measured against the full room inventory so past days never exceed 100%
        series.append({"date": d, "revenue": revenue(d, d), "rooms_sold": sold_n,
                       "occupancy": min(round(sold_n / total * 100, 1), 100) if total else 0,
                       "adr": round(room_rev / sold_n, 2) if sold_n else 0,
                       "revpar": round(room_rev / total, 2) if total else 0})
        d += timedelta(days=1)
    today_row = next((s for s in series if s["date"] == today), None) or {"adr": 0, "revpar": 0}

    month_start = today.replace(day=1)
    balances = [r.balance for r in res.filter(status="checked_in").prefetch_related("folio")]
    sources = list(res.filter(created_at__date__gte=start, created_at__date__lte=end).values("source").annotate(n=Count("id")))

    def brief(qs):
        return [{"id": r.id, "code": r.code, "guest": r.guest.name, "rooms": [x.room.number for x in r.rooms.all()],
                 "check_in": r.check_in_date, "check_out": r.check_out_date, "status": r.status, "balance": r.balance}
                for r in qs.select_related("guest").prefetch_related("rooms__room", "folio")[:20]]

    return Response({
        "rooms": {"total": total, "occupied": occupied_n, "available": max(by_status.get("available", 0) - occupied_n, 0),
                  "dirty": by_status.get("dirty", 0) + by_status.get("cleaning", 0),
                  "maintenance": by_status.get("maintenance", 0) + by_status.get("out_of_order", 0),
                  "by_status": by_status},
        "occupancy_rate": round(occupied_n / sellable * 100, 1) if sellable else 0,
        "arrivals_today": res.filter(check_in_date=today, status="confirmed").count(),
        "departures_today": res.filter(check_out_date=today, status="checked_in").count(),
        "in_house": res.filter(status="checked_in").count(),
        "revenue_today": revenue(today, today), "revenue_month": revenue(month_start, today),
        "adr": today_row["adr"], "revpar": today_row["revpar"],
        "pending_payments": sum((b for b in balances if b > 0), Decimal("0")),
        "series": series, "sources": sources,
        "arrivals": brief(res.filter(check_in_date=today, status="confirmed")),
        "departures": brief(res.filter(check_out_date=today, status="checked_in")),
        "recent": brief(res.order_by("-created_at")),
    })
