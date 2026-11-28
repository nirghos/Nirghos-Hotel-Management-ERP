from django.db.models import Count, Sum
from rest_framework import serializers

from apps.core.viewsets import TenantSerializer

from .models import Guest


class GuestSerializer(TenantSerializer):
    total_visits = serializers.SerializerMethodField()
    total_spent = serializers.SerializerMethodField()

    class Meta:
        model = Guest
        exclude = ["tenant", "is_deleted"]

    def _agg(self, obj):
        if not hasattr(obj, "_agg"):
            obj._agg = obj.reservations.filter(status="checked_out").aggregate(n=Count("id"), t=Sum("total"))
        return obj._agg

    def get_total_visits(self, obj):
        return self._agg(obj)["n"]

    def get_total_spent(self, obj):
        return self._agg(obj)["t"] or 0
