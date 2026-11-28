from rest_framework.exceptions import ValidationError

from apps.core.viewsets import TenantViewSet
from apps.reservations.models import ReservationRoom

from .models import Room, RoomType
from .serializers import RoomSerializer, RoomTypeSerializer


class RoomTypeViewSet(TenantViewSet):
    queryset = RoomType.objects.all()
    serializer_class = RoomTypeSerializer
    perm_module = "rooms"
    search_fields = ["name"]

    def perform_destroy(self, instance):
        if instance.rooms.filter(is_deleted=False).exists():
            raise ValidationError("Move or delete the rooms of this type first.")
        super().perform_destroy(instance)


class RoomViewSet(TenantViewSet):
    queryset = Room.objects.select_related("room_type", "housekeeper")
    serializer_class = RoomSerializer
    perm_module = "rooms"
    filterset_fields = ["status", "room_type", "floor"]
    search_fields = ["number", "room_type__name"]

    def get_serializer_context(self):
        ctx = super().get_serializer_context()
        if self.request and self.action in ("list", "retrieve"):
            from django.utils import timezone
            today = timezone.localdate()
            rrs = ReservationRoom.objects.filter(
                tenant_id=self.request.user.tenant_id, reservation__status="checked_in").select_related("reservation__guest")
            ctx["occupancy"] = {x.room_id: {
                "reservation": x.reservation_id, "code": x.reservation.code, "guest": x.reservation.guest.name,
                "guests": x.reservation.adults + x.reservation.children,
                "check_in": x.check_in_date, "check_out": x.check_out_date} for x in rrs}
            ctx["today"] = today
        return ctx

    def perform_destroy(self, instance):
        if instance.reservation_rooms.filter(reservation__status__in=("confirmed", "checked_in")).exists():
            raise ValidationError("Room has active reservations.")
        super().perform_destroy(instance)
