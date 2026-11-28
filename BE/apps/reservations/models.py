import builtins
from decimal import Decimal

from django.conf import settings
from django.db import models

from apps.core.models import TenantModel

ACTIVE_STATUSES = ("confirmed", "checked_in")


class Reservation(TenantModel):
    STATUSES = [("confirmed", "Confirmed"), ("checked_in", "Checked in"), ("checked_out", "Checked out"),
                ("cancelled", "Cancelled"), ("no_show", "No show")]
    SOURCES = [("walk_in", "Walk-in"), ("phone", "Phone"), ("website", "Website"), ("corporate", "Corporate"),
               ("travel_agent", "Travel agent"), ("booking_com", "Booking.com"), ("agoda", "Agoda"),
               ("expedia", "Expedia"), ("other", "Other")]
    property = models.ForeignKey("properties.Property", on_delete=models.CASCADE, related_name="reservations")
    code = models.CharField(max_length=30)
    guest = models.ForeignKey("guests.Guest", on_delete=models.PROTECT, related_name="reservations")
    source = models.CharField(max_length=20, choices=SOURCES, default="walk_in")
    status = models.CharField(max_length=20, choices=STATUSES, default="confirmed", db_index=True)
    check_in_date = models.DateField(db_index=True)
    check_out_date = models.DateField(db_index=True)
    adults = models.PositiveSmallIntegerField(default=1)
    children = models.PositiveSmallIntegerField(default=0)
    room_total = models.DecimalField(max_digits=12, decimal_places=2, default=0)
    discount = models.DecimalField(max_digits=12, decimal_places=2, default=0)
    tax_total = models.DecimalField(max_digits=12, decimal_places=2, default=0)
    total = models.DecimalField(max_digits=12, decimal_places=2, default=0)
    notes = models.TextField(blank=True)
    cancel_reason = models.CharField(max_length=200, blank=True)
    checked_in_at = models.DateTimeField(null=True, blank=True)
    checked_out_at = models.DateTimeField(null=True, blank=True)
    created_by = models.ForeignKey(settings.AUTH_USER_MODEL, null=True, on_delete=models.SET_NULL, related_name="+")

    class Meta:
        unique_together = ("tenant", "code")
        ordering = ["-created_at"]
        constraints = [models.CheckConstraint(check=models.Q(check_out_date__gt=models.F("check_in_date")),
                                              name="res_checkout_after_checkin")]

    def __str__(self):
        return self.code

    @builtins.property
    def nights(self):
        return (self.check_out_date - self.check_in_date).days

    def folio_totals(self):
        charges = payments = Decimal("0")
        for e in self.folio.all():
            if e.kind == "charge":
                charges += e.amount
            elif e.kind == "payment":
                payments += e.amount
            elif e.kind == "refund":
                payments -= e.amount
        return charges, payments

    @builtins.property
    def balance(self):
        charges, payments = self.folio_totals()
        if self.status in ("cancelled", "no_show"):
            return Decimal("0") + charges - payments
        return self.total + charges - payments


class ReservationRoom(TenantModel):
    reservation = models.ForeignKey(Reservation, on_delete=models.CASCADE, related_name="rooms")
    room = models.ForeignKey("rooms.Room", on_delete=models.PROTECT, related_name="reservation_rooms")
    rate = models.DecimalField(max_digits=10, decimal_places=2)
    tax_percent = models.DecimalField(max_digits=5, decimal_places=2, default=0)
    # denormalised from reservation so overlap queries are a single indexed filter
    check_in_date = models.DateField()
    check_out_date = models.DateField()

    class Meta:
        indexes = [models.Index(fields=["room", "check_in_date", "check_out_date"])]


class FolioEntry(TenantModel):
    KINDS = [("charge", "Charge"), ("payment", "Payment"), ("refund", "Refund")]
    reservation = models.ForeignKey(Reservation, on_delete=models.CASCADE, related_name="folio")
    kind = models.CharField(max_length=10, choices=KINDS)
    category = models.CharField(max_length=30, default="other")  # room, food, laundry, advance, other
    description = models.CharField(max_length=200, blank=True)
    amount = models.DecimalField(max_digits=12, decimal_places=2)
    method = models.CharField(max_length=20, blank=True)  # cash, upi, card, bank
    posted_by = models.ForeignKey(settings.AUTH_USER_MODEL, null=True, on_delete=models.SET_NULL, related_name="+")

    class Meta:
        ordering = ["created_at"]
        constraints = [models.CheckConstraint(check=models.Q(amount__gt=0), name="folio_amount_positive")]
