from django.conf import settings
from django.db import models

from apps.core.models import TenantModel


class InventoryItem(TenantModel):
    property = models.ForeignKey("properties.Property", on_delete=models.CASCADE, related_name="+")
    name = models.CharField(max_length=100)
    category = models.CharField(max_length=60, blank=True)   # Food, Beverage, Housekeeping, Linen, Maintenance...
    unit = models.CharField(max_length=15, default="pcs")
    quantity = models.DecimalField(max_digits=12, decimal_places=3, default=0)
    min_stock = models.DecimalField(max_digits=12, decimal_places=3, default=0)
    cost_price = models.DecimalField(max_digits=10, decimal_places=2, default=0)

    class Meta:
        unique_together = ("property", "name")
        ordering = ["name"]

    def __str__(self):
        return self.name


class StockMove(TenantModel):
    KINDS = [("in", "Stock in"), ("out", "Stock out"), ("adjust", "Adjustment")]
    item = models.ForeignKey(InventoryItem, on_delete=models.CASCADE, related_name="moves")
    kind = models.CharField(max_length=10, choices=KINDS)
    quantity = models.DecimalField(max_digits=12, decimal_places=3)     # signed delta actually applied
    unit_cost = models.DecimalField(max_digits=10, decimal_places=2, default=0)
    balance_after = models.DecimalField(max_digits=12, decimal_places=3)
    reason = models.CharField(max_length=120, blank=True)
    reference = models.CharField(max_length=40, blank=True)
    created_by = models.ForeignKey(settings.AUTH_USER_MODEL, null=True, on_delete=models.SET_NULL, related_name="+")

    class Meta:
        ordering = ["-created_at", "-id"]
