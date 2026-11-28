from django.utils import timezone
from rest_framework.exceptions import ValidationError

from apps.core.crud import make_serializer, make_viewset
from apps.core.models import audit
from apps.reservations.models import ReservationRoom
from apps.rooms.models import Room

from .models import WorkOrder

Base = make_viewset(WorkOrder, "maintenance", search=["title", "assigned_to", "room__number"], filters=["status", "priority", "room"],
                    select=["room"], serializer=make_serializer(WorkOrder, read_only=["completed_at", "room_blocked"]))


class WorkOrderViewSet(Base):
    def _sync_room(self, wo):
        """Block the room while work is open; release it (needs cleaning) when finished or cancelled."""
        room = wo.room
        if not room:
            return
        active = wo.status in ("open", "in_progress")
        if active and wo.block_room and not wo.room_blocked:
            if ReservationRoom.objects.filter(room=room, reservation__status="checked_in").exists():
                raise ValidationError({"block_room": "Room is occupied. Block it after check-out."})
            Room.objects.filter(pk=room.pk).update(status="maintenance", status_note=wo.title[:200])
            wo.room_blocked = True
        elif not active and wo.room_blocked:
            Room.objects.filter(pk=room.pk, status="maintenance").update(status="dirty", status_note="")
            wo.room_blocked = False
        if wo.status == "done" and not wo.completed_at:
            wo.completed_at = timezone.now()
        wo.save(update_fields=["room_blocked", "completed_at"])

    def perform_create(self, serializer):
        wo = serializer.save(tenant=self.request.user.tenant)
        self._sync_room(wo)
        audit(self.request, "create", "WorkOrder", wo.pk)

    def perform_update(self, serializer):
        wo = serializer.save()
        self._sync_room(wo)
        audit(self.request, "update", "WorkOrder", wo.pk, wo.status)
