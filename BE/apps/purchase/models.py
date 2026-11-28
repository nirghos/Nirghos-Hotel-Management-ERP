import builtins

from django.db import models

from apps.core.models import TenantModel


class Supplier(TenantModel):
    name = models.CharField(max_length=120)
    contact_person = models.CharField(max_length=100, blank=True)
    phone = models.CharField(max_length=20, blank=True)
    email = models.EmailField(blank=True)
    gstin = models.CharField(max_length=20, blank=True)
    address = models.CharField(max_length=250, blank=True)

    class Meta:
        ordering = ["name"]

    def __str__(self):
        return self.name


class PurchaseOrder(TenantModel):
    STATUSES = [("draft", "Pending approval"), ("approved", "Approved"), ("received", "Received"), ("cancelled", "Cancelled")]
    property = models.ForeignKey("properties.Property", on_delete=models.CASCADE, related_name="+")
    number = models.CharField(max_length=20)
    supplier = models.ForeignKey(Supplier, on_delete=models.PROTECT, related_name="orders")
    status = models.CharField(max_length=20, choices=STATUSES, default="draft", db_index=True)
    order_date = models.DateField()
    expected_date = models.DateField(null=True, blank=True)
    total = models.DecimalField(max_digits=12, decimal_places=2, default=0)
    paid_amount = models.DecimalField(max_digits=12, decimal_places=2, default=0)
    notes = models.CharField(max_length=200, blank=True)

    class Meta:
        unique_together = ("tenant", "number")
        ordering = ["-created_at"]

    @builtins.property
    def due(self):
        return self.total - self.paid_amount if self.status == "received" else 0


class PurchaseOrderItem(models.Model):
    order = models.ForeignKey(PurchaseOrder, on_delete=models.CASCADE, related_name="items")
    item = models.ForeignKey("inventory.InventoryItem", on_delete=models.PROTECT, related_name="+")
    quantity = models.DecimalField(max_digits=12, decimal_places=3)
    unit_cost = models.DecimalField(max_digits=10, decimal_places=2)
