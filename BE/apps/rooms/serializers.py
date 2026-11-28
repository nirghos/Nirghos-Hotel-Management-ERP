from rest_framework import serializers

from apps.core.viewsets import TenantSerializer

from .models import Room, RoomType


class RoomTypeSerializer(TenantSerializer):
    room_count = serializers.IntegerField(source="rooms.count", read_only=True)

    class Meta:
        model = RoomType
        exclude = ["tenant", "is_deleted"]


class RoomSerializer(TenantSerializer):
    room_type_name = serializers.CharField(source="room_type.name", read_only=True)
    base_rate = serializers.DecimalField(source="room_type.base_rate", max_digits=10, decimal_places=2, read_only=True)
    occupancy = serializers.SerializerMethodField()
    housekeeper_name = serializers.SerializerMethodField()

    class Meta:
        model = Room
        exclude = ["tenant", "is_deleted"]

    def get_occupancy(self, obj):
        return self.context.get("occupancy", {}).get(obj.id)

    def get_housekeeper_name(self, obj):
        return obj.housekeeper.get_full_name() or obj.housekeeper.username if obj.housekeeper_id else None
