from rest_framework import serializers

from apps.core.viewsets import TenantSerializer

from .models import FolioEntry, Reservation, ReservationRoom


class FolioEntrySerializer(serializers.ModelSerializer):
    class Meta:
        model = FolioEntry
        fields = ["id", "kind", "category", "description", "amount", "method", "created_at"]


class ReservationRoomSerializer(serializers.ModelSerializer):
    room_number = serializers.CharField(source="room.number", read_only=True)
    room_type = serializers.CharField(source="room.room_type.name", read_only=True)

    class Meta:
        model = ReservationRoom
        fields = ["id", "room", "room_number", "room_type", "rate", "tax_percent"]


class ReservationSerializer(serializers.ModelSerializer):
    guest_name = serializers.CharField(source="guest.name", read_only=True)
    guest_phone = serializers.CharField(source="guest.phone", read_only=True)
    rooms = ReservationRoomSerializer(many=True, read_only=True)
    nights = serializers.IntegerField(read_only=True)
    balance = serializers.DecimalField(max_digits=12, decimal_places=2, read_only=True)

    class Meta:
        model = Reservation
        fields = ["id", "code", "property", "guest", "guest_name", "guest_phone", "source", "status",
                  "check_in_date", "check_out_date", "nights", "adults", "children", "room_total", "discount",
                  "tax_total", "total", "balance", "notes", "cancel_reason", "rooms",
                  "checked_in_at", "checked_out_at", "created_at"]
        read_only_fields = fields


class RoomItem(serializers.Serializer):
    room = serializers.IntegerField()
    rate = serializers.DecimalField(max_digits=10, decimal_places=2, required=False, allow_null=True)


class NewGuest(serializers.Serializer):
    name = serializers.CharField(max_length=150)
    phone = serializers.CharField(max_length=20, required=False, allow_blank=True)
    email = serializers.EmailField(required=False, allow_blank=True)


class ReservationCreateSerializer(serializers.Serializer):
    property = serializers.IntegerField()
    guest = serializers.IntegerField(required=False, allow_null=True)
    new_guest = NewGuest(required=False)
    source = serializers.ChoiceField(choices=[c[0] for c in Reservation.SOURCES], default="walk_in")
    check_in_date = serializers.DateField()
    check_out_date = serializers.DateField()
    adults = serializers.IntegerField(min_value=1, default=1)
    children = serializers.IntegerField(min_value=0, default=0)
    discount = serializers.DecimalField(max_digits=12, decimal_places=2, min_value=0, default=0)
    notes = serializers.CharField(required=False, allow_blank=True)
    rooms = RoomItem(many=True)
    coupon = serializers.CharField(required=False, allow_blank=True, default="")
    advance_amount = serializers.DecimalField(max_digits=12, decimal_places=2, min_value=0, default=0)
    advance_method = serializers.CharField(required=False, default="cash")


class ReservationModifySerializer(serializers.Serializer):
    check_in_date = serializers.DateField(required=False)
    check_out_date = serializers.DateField(required=False)
    adults = serializers.IntegerField(min_value=1, required=False)
    children = serializers.IntegerField(min_value=0, required=False)
    discount = serializers.DecimalField(max_digits=12, decimal_places=2, min_value=0, required=False)
    notes = serializers.CharField(required=False, allow_blank=True)
    source = serializers.ChoiceField(choices=[c[0] for c in Reservation.SOURCES], required=False)


class FolioPostSerializer(serializers.Serializer):
    amount = serializers.DecimalField(max_digits=12, decimal_places=2)
    category = serializers.CharField(required=False, default="other")
    description = serializers.CharField(required=False, allow_blank=True, default="")
    method = serializers.CharField(required=False, allow_blank=True, default="")
