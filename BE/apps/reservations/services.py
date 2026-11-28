"""Booking business logic. All money/overlap rules live here, never in the frontend."""
from datetime import date
from decimal import ROUND_HALF_UP, Decimal

from django.db import transaction
from django.db.models import F, Q
from django.utils import timezone
from rest_framework.exceptions import ValidationError

from apps.guests.models import Guest
from apps.properties.models import TaxRule
from apps.rooms.models import Room

from .models import ACTIVE_STATUSES, FolioEntry, Reservation, ReservationRoom

BLOCKED_ROOM_STATUSES = ("maintenance", "out_of_order")
Q2 = Decimal("0.01")


def money(v):
    return Decimal(v).quantize(Q2, rounding=ROUND_HALF_UP)


def tax_percent_for(property_id, rate):
    rule = (TaxRule.objects.filter(property_id=property_id, is_deleted=False, min_rate__lte=rate)
            .filter(Q(max_rate__isnull=True) | Q(max_rate__gte=rate)).order_by("-min_rate").first())
    return rule.percent if rule else Decimal("0")


def conflicting_room_ids(tenant_id, check_in, check_out, exclude_reservation_id=None):
    qs = ReservationRoom.objects.filter(
        tenant_id=tenant_id, reservation__status__in=ACTIVE_STATUSES, reservation__is_deleted=False,
        check_in_date__lt=check_out, check_out_date__gt=check_in)
    if exclude_reservation_id:
        qs = qs.exclude(reservation_id=exclude_reservation_id)
    return set(qs.values_list("room_id", flat=True))


def available_rooms(tenant_id, property_id, check_in, check_out, room_type=None):
    qs = Room.objects.filter(tenant_id=tenant_id, property_id=property_id, is_deleted=False).exclude(
        status__in=BLOCKED_ROOM_STATUSES).select_related("room_type")
    if room_type:
        qs = qs.filter(room_type_id=room_type)
    return qs.exclude(id__in=conflicting_room_ids(tenant_id, check_in, check_out))


def validate_dates(check_in, check_out):
    if check_out <= check_in:
        raise ValidationError({"check_out_date": "Check-out must be after check-in."})


def recompute(res):
    rooms = list(res.rooms.all())
    nights = res.nights
    room_total = sum((r.rate * nights for r in rooms), Decimal("0"))
    tax = sum((r.rate * nights * r.tax_percent / 100 for r in rooms), Decimal("0"))
    if res.discount > room_total:
        raise ValidationError({"discount": "Discount cannot exceed the room total."})
    if room_total:
        tax = tax * (room_total - res.discount) / room_total
    res.room_total = money(room_total)
    res.tax_total = money(tax)
    res.total = money(room_total - res.discount + tax)
    res.save(update_fields=["room_total", "tax_total", "total", "discount", "updated_at"])


def next_code(tenant_id, property):
    n = Reservation.objects.filter(tenant_id=tenant_id).count() + 1
    while True:
        code = f"{property.code}-{timezone.localdate():%y%m%d}-{n:04d}"
        if not Reservation.objects.filter(tenant_id=tenant_id, code=code).exists():
            return code
        n += 1


@transaction.atomic
def create_reservation(user, prop, data):
    tenant = user.tenant
    ci, co = data["check_in_date"], data["check_out_date"]
    validate_dates(ci, co)
    if ci < timezone.localdate() and not data.get("allow_past"):  # allow_past: internal use (seed/import) only
        raise ValidationError({"check_in_date": "Check-in date is in the past."})
    items = data["rooms"]
    if not items:
        raise ValidationError({"rooms": "Select at least one room."})
    room_ids = [i["room"] for i in items]
    if len(set(room_ids)) != len(room_ids):
        raise ValidationError({"rooms": "Duplicate room."})
    # row locks serialize concurrent bookings of the same rooms
    rooms = {r.id: r for r in Room.objects.select_for_update().select_related("room_type")
             .filter(tenant=tenant, property=prop, id__in=room_ids, is_deleted=False)}
    if len(rooms) != len(room_ids):
        raise ValidationError({"rooms": "Room not found."})
    for r in rooms.values():
        if r.status in BLOCKED_ROOM_STATUSES:
            raise ValidationError({"rooms": f"Room {r.number} is {r.get_status_display().lower()}."})
    clash = conflicting_room_ids(tenant.id, ci, co) & set(room_ids)
    if clash:
        nums = ", ".join(rooms[i].number for i in clash)
        raise ValidationError({"rooms": f"Room {nums} already booked for these dates."})

    guest = data.get("guest")
    if guest is None:
        g = data.get("new_guest") or {}
        if not g.get("name"):
            raise ValidationError({"guest": "Select a guest or enter a name."})
        guest = Guest.objects.create(tenant=tenant, name=g["name"], phone=g.get("phone", ""), email=g.get("email", ""))
    elif guest.tenant_id != tenant.id:
        raise ValidationError({"guest": "Not found."})

    res = Reservation.objects.create(
        tenant=tenant, property=prop, code=next_code(tenant.id, prop), guest=guest,
        source=data.get("source", "walk_in"), check_in_date=ci, check_out_date=co,
        adults=data.get("adults", 1), children=data.get("children", 0),
        discount=money(data.get("discount", 0)), notes=data.get("notes", ""), created_by=user)
    for i in items:
        room = rooms[i["room"]]
        rate = money(i.get("rate") or room.room_type.base_rate)
        if rate <= 0:
            raise ValidationError({"rooms": "Rate must be positive."})
        ReservationRoom.objects.create(
            tenant=tenant, reservation=res, room=room, rate=rate, check_in_date=ci, check_out_date=co,
            tax_percent=tax_percent_for(prop.id, rate))
    recompute(res)
    if data.get("coupon"):
        from apps.marketing.models import Coupon
        from apps.marketing.views import coupon_discount
        coupon, disc = coupon_discount(tenant.id, data["coupon"], res.room_total - res.discount)
        res.discount = min(res.discount + disc, res.room_total)
        recompute(res)
        Coupon.objects.filter(pk=coupon.pk).update(used_count=F("used_count") + 1)
        res.notes = (res.notes + f" Coupon {coupon.code}").strip()
        res.save(update_fields=["notes"])
    adv = money(data.get("advance_amount", 0))
    if adv > 0:
        FolioEntry.objects.create(tenant=tenant, reservation=res, kind="payment", category="advance",
                                  description="Advance payment", amount=adv,
                                  method=data.get("advance_method", "cash"), posted_by=user)
    return res


@transaction.atomic
def modify_reservation(res, data):
    if res.status not in ACTIVE_STATUSES:
        raise ValidationError("Only active reservations can be modified.")
    ci = data.get("check_in_date", res.check_in_date)
    co = data.get("check_out_date", res.check_out_date)
    validate_dates(ci, co)
    if res.status == "checked_in" and ci != res.check_in_date:
        raise ValidationError({"check_in_date": "Cannot change arrival of a checked-in stay."})
    room_ids = list(res.rooms.values_list("room_id", flat=True))
    list(Room.objects.select_for_update().filter(id__in=room_ids))
    if conflicting_room_ids(res.tenant_id, ci, co, exclude_reservation_id=res.id) & set(room_ids):
        raise ValidationError("A room is not available for the new dates.")
    res.check_in_date, res.check_out_date = ci, co
    for f in ("adults", "children", "notes", "source"):
        if f in data:
            setattr(res, f, data[f])
    if "discount" in data:
        res.discount = money(data["discount"])
    res.save()
    res.rooms.update(check_in_date=ci, check_out_date=co)
    recompute(res)
    return res


@transaction.atomic
def check_in(res, force=False):
    if res.status != "confirmed":
        raise ValidationError("Only confirmed reservations can be checked in.")
    for rr in res.rooms.select_related("room"):
        st = rr.room.status
        if st in BLOCKED_ROOM_STATUSES or (st in ("dirty", "cleaning") and not force):
            raise ValidationError(f"Room {rr.room.number} is not ready ({rr.room.get_status_display()}).")
    res.status, res.checked_in_at = "checked_in", timezone.now()
    res.save(update_fields=["status", "checked_in_at", "updated_at"])
    return res


@transaction.atomic
def check_out(res, allow_balance=False):
    if res.status != "checked_in":
        raise ValidationError("Only checked-in reservations can be checked out.")
    if res.balance > 0 and not allow_balance:
        raise ValidationError(f"Outstanding balance {res.balance}. Collect payment first.")
    res.status, res.checked_out_at = "checked_out", timezone.now()
    res.save(update_fields=["status", "checked_out_at", "updated_at"])
    Room.objects.filter(id__in=res.rooms.values_list("room_id", flat=True)).update(status="dirty")
    return res


@transaction.atomic
def change_room(res, from_room_id, to_room_id):
    if res.status not in ACTIVE_STATUSES:
        raise ValidationError("Reservation is not active.")
    rr = res.rooms.select_for_update().filter(room_id=from_room_id).first()
    if not rr:
        raise ValidationError({"from_room": "Room is not part of this reservation."})
    new = Room.objects.select_for_update().select_related("room_type").filter(
        tenant_id=res.tenant_id, property_id=res.property_id, id=to_room_id, is_deleted=False).first()
    if not new or new.status in BLOCKED_ROOM_STATUSES:
        raise ValidationError({"to_room": "Room is not available."})
    if res.status == "checked_in" and new.status in ("dirty", "cleaning"):
        raise ValidationError({"to_room": "Room is not clean yet."})
    if new.id in conflicting_room_ids(res.tenant_id, res.check_in_date, res.check_out_date, res.id):
        raise ValidationError({"to_room": "Room is booked for these dates."})
    old = rr.room
    rr.room = new
    rr.rate = money(new.room_type.base_rate)
    rr.tax_percent = tax_percent_for(res.property_id, rr.rate)
    rr.save()
    if res.status == "checked_in":
        Room.objects.filter(id=old.id).update(status="dirty")
    recompute(res)
    return res


def post_folio(user, res, kind, amount, **kw):
    amount = money(amount)
    if amount <= 0:
        raise ValidationError({"amount": "Amount must be greater than zero."})
    if kind == "payment" and not kw.get("method"):
        raise ValidationError({"method": "Payment method required."})
    if kind == "refund":
        _, paid = res.folio_totals()
        if amount > paid:
            raise ValidationError({"amount": "Refund exceeds amount paid."})
    return FolioEntry.objects.create(tenant=res.tenant, reservation=res, kind=kind, amount=amount, posted_by=user, **kw)
