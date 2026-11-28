from django.db import models

from apps.core.models import TenantModel


class RoomType(TenantModel):
    property = models.ForeignKey("properties.Property", on_delete=models.CASCADE, related_name="room_types")
    name = models.CharField(max_length=80)          # Standard, Deluxe King, Suite ... (custom allowed)
    base_rate = models.DecimalField(max_digits=10, decimal_places=2)
    max_adults = models.PositiveSmallIntegerField(default=2)
    max_children = models.PositiveSmallIntegerField(default=1)
    amenities = models.JSONField(default=list, blank=True)
    description = models.TextField(blank=True)

    class Meta:
        unique_together = ("property", "name")
        ordering = ["base_rate"]

    def __str__(self):
        return self.name


class Room(TenantModel):
    STATUSES = [
        ("available", "Available"), ("dirty", "Dirty"), ("cleaning", "Cleaning"), ("inspected", "Inspected"),
        ("maintenance", "Maintenance"), ("out_of_order", "Out of order"),
    ]
    property = models.ForeignKey("properties.Property", on_delete=models.CASCADE, related_name="rooms")
    room_type = models.ForeignKey(RoomType, on_delete=models.PROTECT, related_name="rooms")
    number = models.CharField(max_length=10)
    floor = models.CharField(max_length=10, blank=True)
    status = models.CharField(max_length=20, choices=STATUSES, default="available", db_index=True)
    status_note = models.CharField(max_length=200, blank=True)   # e.g. "AC Repair"
    housekeeper = models.ForeignKey("accounts.User", null=True, blank=True, on_delete=models.SET_NULL, related_name="+")
    est_clean_minutes = models.PositiveSmallIntegerField(default=20)

    class Meta:
        unique_together = ("property", "number")
        ordering = ["number"]

    def __str__(self):
        return self.number
