from datetime import timedelta

from django.shortcuts import get_object_or_404
from django.utils import timezone
from django.utils.dateparse import parse_date
from rest_framework import mixins, viewsets
from rest_framework.decorators import action
from rest_framework.exceptions import ValidationError
from rest_framework.response import Response

from apps.core.models import audit
from apps.core.permissions import ModulePermission
from apps.core.viewsets import requires
from apps.properties.models import Property
from apps.rooms.models import Room

from . import services
from .models import ACTIVE_STATUSES, Reservation, ReservationRoom
from .serializers import (FolioEntrySerializer, FolioPostSerializer, ReservationCreateSerializer,
                          ReservationModifySerializer, ReservationSerializer)


def _date(request, name, default=None):
    raw = request.query_params.get(name)
    d = parse_date(raw) if raw else default
    if d is None:
        raise ValidationError({name: "Valid date (YYYY-MM-DD) required."})
    return d


class ReservationViewSet(mixins.ListModelMixin, mixins.RetrieveModelMixin, viewsets.GenericViewSet):
    """No generic create/update/delete: bookings change only through audited, validated actions."""
    permission_classes = [ModulePermission]
    perm_module = "reservations"
    serializer_class = ReservationSerializer
    queryset = Reservation.objects.select_related("guest").prefetch_related("rooms__room__room_type", "folio")
    filterset_fields = ["status", "source", "guest", "property"]
    search_fields = ["code", "guest__name", "guest__phone", "rooms__room__number"]
    ordering_fields = ["check_in_date", "check_out_date", "created_at", "total"]

    def get_queryset(self):
        qs = super().get_queryset().filter(tenant_id=self.request.user.tenant_id, is_deleted=False)
        p = self.request.query_params
        if p.get("arriving"):
            qs = qs.filter(check_in_date=parse_date(p["arriving"]), status="confirmed")
        if p.get("departing"):
            qs = qs.filter(check_out_date=parse_date(p["departing"]), status="checked_in")
        if p.get("in_house"):
            qs = qs.filter(status="checked_in")
        return qs.distinct()

    def _prop(self, request, pk):
        return get_object_or_404(Property, pk=pk, tenant_id=request.user.tenant_id, is_deleted=False)

    def create(self, request):
        s = ReservationCreateSerializer(data=request.data)
        s.is_valid(raise_exception=True)
        data = dict(s.validated_data)
        prop = self._prop(request, data["property"])
        if data.get("guest"):
            from apps.guests.models import Guest
            data["guest"] = get_object_or_404(Guest, pk=data["guest"], tenant_id=request.user.tenant_id, is_deleted=False)
        else:
            data["guest"] = None
        data["rooms"] = [dict(r) for r in data["rooms"]]
        if data.get("new_guest"):
            data["new_guest"] = dict(data["new_guest"])
        res = services.create_reservation(request.user, prop, data)
        audit(request, "create", "Reservation", res.pk, res.code)
        return Response(self.get_serializer(res).data, status=201)

    @action(detail=False, methods=["get"])
    def availability(self, request):
        prop = self._prop(request, request.query_params.get("property"))
        ci, co = _date(request, "check_in"), _date(request, "check_out")
        services.validate_dates(ci, co)
        rooms = services.available_rooms(request.user.tenant_id, prop.id, ci, co, request.query_params.get("room_type"))
        nights = (co - ci).days
        return Response({"nights": nights, "rooms": [
            {"id": r.id, "number": r.number, "floor": r.floor, "room_type": r.room_type.name,
             "room_type_id": r.room_type_id, "rate": r.room_type.base_rate, "status": r.status,
             "total": services.money(r.room_type.base_rate * nights)} for r in rooms]})

    @action(detail=False, methods=["get"])
    def calendar(self, request):
        """Timeline data: rooms (rows) + bookings overlapping [start, start+days)."""
        prop = self._prop(request, request.query_params.get("property"))
        start = _date(request, "start", timezone.localdate())
        days = min(int(request.query_params.get("days", 14)), 62)
        end = start + timedelta(days=days)
        rooms = Room.objects.filter(tenant_id=request.user.tenant_id, property=prop, is_deleted=False).select_related("room_type")
        rrs = ReservationRoom.objects.filter(
            tenant_id=request.user.tenant_id, room__property=prop, reservation__status__in=ACTIVE_STATUSES,
            reservation__is_deleted=False, check_in_date__lt=end, check_out_date__gt=start
        ).select_related("reservation__guest")
        return Response({
            "start": start, "days": days,
            "rooms": [{"id": r.id, "number": r.number, "floor": r.floor, "type": r.room_type.name, "status": r.status} for r in rooms],
            "bookings": [{"id": x.reservation_id, "code": x.reservation.code, "room": x.room_id,
                          "guest": x.reservation.guest.name, "status": x.reservation.status,
                          "source": x.reservation.source, "check_in": x.check_in_date,
                          "check_out": x.check_out_date} for x in rrs]})

    @action(detail=True, methods=["post"])
    @requires("reservations.update")
    def modify(self, request, pk=None):
        res = self.get_object()
        s = ReservationModifySerializer(data=request.data)
        s.is_valid(raise_exception=True)
        services.modify_reservation(res, dict(s.validated_data))
        audit(request, "modify", "Reservation", res.pk, str(request.data))
        return Response(self.get_serializer(self.get_object()).data)

    @action(detail=True, methods=["post"], url_path="check-in")
    @requires("frontdesk.checkin")
    def check_in(self, request, pk=None):
        res = services.check_in(self.get_object(), force=bool(request.data.get("force")))
        audit(request, "check_in", "Reservation", res.pk)
        return Response(self.get_serializer(res).data)

    @action(detail=True, methods=["post"], url_path="check-out")
    @requires("frontdesk.checkout")
    def check_out(self, request, pk=None):
        res = services.check_out(self.get_object(), allow_balance=bool(request.data.get("allow_balance")))
        audit(request, "check_out", "Reservation", res.pk)
        return Response(self.get_serializer(res).data)

    @action(detail=True, methods=["post"])
    @requires("reservations.update")
    def cancel(self, request, pk=None):
        res = self.get_object()
        if res.status != "confirmed":
            raise ValidationError("Only confirmed reservations can be cancelled.")
        res.status, res.cancel_reason = "cancelled", str(request.data.get("reason", ""))[:200]
        res.save(update_fields=["status", "cancel_reason", "updated_at"])
        audit(request, "cancel", "Reservation", res.pk, res.cancel_reason)
        return Response(self.get_serializer(res).data)

    @action(detail=True, methods=["post"], url_path="no-show")
    @requires("reservations.update")
    def no_show(self, request, pk=None):
        res = self.get_object()
        if res.status != "confirmed":
            raise ValidationError("Only confirmed reservations can be marked no-show.")
        res.status = "no_show"
        res.save(update_fields=["status", "updated_at"])
        audit(request, "no_show", "Reservation", res.pk)
        return Response(self.get_serializer(res).data)

    @action(detail=True, methods=["post"], url_path="change-room")
    @requires("frontdesk.checkin")
    def change_room(self, request, pk=None):
        res = services.change_room(self.get_object(), request.data.get("from_room"), request.data.get("to_room"))
        audit(request, "change_room", "Reservation", res.pk, str(request.data))
        return Response(self.get_serializer(self.get_object()).data)

    @action(detail=True, methods=["get"])
    def folio(self, request, pk=None):
        res = self.get_object()
        charges, payments = res.folio_totals()
        return Response({"room_total": res.room_total, "discount": res.discount, "tax_total": res.tax_total,
                         "room_charges": res.total, "extra_charges": charges, "payments": payments,
                         "balance": res.balance, "entries": FolioEntrySerializer(res.folio.all(), many=True).data})

    def _post(self, request, kind):
        res = self.get_object()
        if res.status in ("cancelled", "no_show"):
            raise ValidationError("Reservation is not active.")
        s = FolioPostSerializer(data=request.data)
        s.is_valid(raise_exception=True)
        d = dict(s.validated_data)
        amount = d.pop("amount")
        services.post_folio(request.user, res, kind, amount, **d)
        audit(request, kind, "Reservation", res.pk, str(amount))
        return Response(self.get_serializer(self.get_object()).data, status=201)

    @action(detail=True, methods=["post"], url_path="add-charge")
    @requires("frontdesk.folio")
    def add_charge(self, request, pk=None):
        return self._post(request, "charge")

    @action(detail=True, methods=["post"], url_path="add-payment")
    @requires("frontdesk.folio")
    def add_payment(self, request, pk=None):
        return self._post(request, "payment")

    @action(detail=True, methods=["post"], url_path="refund")
    @requires("frontdesk.folio")
    def refund(self, request, pk=None):
        return self._post(request, "refund")
