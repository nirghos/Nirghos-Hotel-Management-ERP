from django.shortcuts import get_object_or_404
from rest_framework.decorators import api_view, permission_classes
from rest_framework.exceptions import ValidationError
from rest_framework.response import Response

from apps.accounts.models import User
from apps.core.models import audit
from apps.core.permissions import user_can
from apps.reservations.models import ReservationRoom
from apps.rooms.models import Room

FLOW = {
    "dirty": {"cleaning"},
    "cleaning": {"inspected", "dirty"},
    "inspected": {"available", "dirty"},
    "available": {"dirty", "maintenance", "out_of_order"},
    "maintenance": {"dirty", "available", "out_of_order"},
    "out_of_order": {"dirty", "available", "maintenance"},
}


def _check(request, code):
    from rest_framework.exceptions import PermissionDenied
    if not user_can(request.user, code):
        raise PermissionDenied()


@api_view(["GET"])
def board(request):
    _check(request, "housekeeping.view")
    qs = Room.objects.filter(tenant_id=request.user.tenant_id, is_deleted=False).select_related("room_type", "housekeeper")
    if request.query_params.get("property"):
        qs = qs.filter(property_id=request.query_params["property"])
    occupied = set(ReservationRoom.objects.filter(
        tenant_id=request.user.tenant_id, reservation__status="checked_in").values_list("room_id", flat=True))
    cols = {k: [] for k in ["dirty", "cleaning", "inspected", "available", "maintenance", "out_of_order"]}
    for r in qs:
        cols[r.status].append({
            "id": r.id, "number": r.number, "type": r.room_type.name, "floor": r.floor, "note": r.status_note,
            "occupied": r.id in occupied, "est_minutes": r.est_clean_minutes,
            "housekeeper": (r.housekeeper.get_full_name() or r.housekeeper.username) if r.housekeeper_id else None})
    staff = [{"id": u.id, "name": u.get_full_name() or u.username} for u in
             User.objects.filter(tenant_id=request.user.tenant_id, is_active=True)]
    return Response({"columns": cols, "staff": staff})


@api_view(["POST"])
def set_status(request, pk):
    _check(request, "housekeeping.update")
    room = get_object_or_404(Room, pk=pk, tenant_id=request.user.tenant_id, is_deleted=False)
    new = request.data.get("status")
    if new not in FLOW.get(room.status, set()):
        raise ValidationError(f"Cannot move room from {room.status} to {new}.")
    if new in ("maintenance", "out_of_order") and ReservationRoom.objects.filter(
            room=room, reservation__status="checked_in").exists():
        raise ValidationError("Room is occupied.")
    room.status = new
    room.status_note = str(request.data.get("note", ""))[:200] if new in ("maintenance", "out_of_order") else ""
    if "housekeeper" in request.data:
        hk = request.data["housekeeper"]
        room.housekeeper = get_object_or_404(User, pk=hk, tenant_id=request.user.tenant_id) if hk else None
    if new == "available":
        room.housekeeper = None
    room.save()
    audit(request, "room_status", "Room", room.pk, f"-> {new}")
    return Response({"id": room.id, "status": room.status})
