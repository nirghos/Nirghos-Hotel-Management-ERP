from django.db import models

from apps.core.models import TenantModel


class WorkOrder(TenantModel):
    PRIORITIES = [("low", "Low"), ("medium", "Medium"), ("high", "High"), ("urgent", "Urgent")]
    STATUSES = [("open", "Open"), ("in_progress", "In progress"), ("done", "Done"), ("cancelled", "Cancelled")]
    property = models.ForeignKey("properties.Property", on_delete=models.CASCADE, related_name="+")
    title = models.CharField(max_length=150)
    description = models.TextField(blank=True)
    room = models.ForeignKey("rooms.Room", null=True, blank=True, on_delete=models.SET_NULL, related_name="work_orders")
    priority = models.CharField(max_length=10, choices=PRIORITIES, default="medium")
    status = models.CharField(max_length=15, choices=STATUSES, default="open", db_index=True)
    assigned_to = models.CharField(max_length=100, blank=True)
    cost = models.DecimalField(max_digits=10, decimal_places=2, default=0)
    due_date = models.DateField(null=True, blank=True)
    completed_at = models.DateTimeField(null=True, blank=True)
    block_room = models.BooleanField(default=False)     # take the room out of sale while work is open
    room_blocked = models.BooleanField(default=False, editable=False)

    class Meta:
        ordering = ["-created_at"]
