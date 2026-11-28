from django.db import models

from apps.core.models import TenantModel


class Invoice(TenantModel):
    STATUSES = [("issued", "Issued"), ("cancelled", "Cancelled")]
    property = models.ForeignKey("properties.Property", on_delete=models.CASCADE, related_name="+")
    number = models.CharField(max_length=30)
    reservation = models.ForeignKey("reservations.Reservation", on_delete=models.PROTECT, related_name="invoices")
    guest_name = models.CharField(max_length=150)
    guest_gstin = models.CharField(max_length=20, blank=True)
    guest_address = models.CharField(max_length=250, blank=True)
    issue_date = models.DateField()
    lines = models.JSONField(default=list)       # [{description, quantity, rate, amount, tax_percent}]
    subtotal = models.DecimalField(max_digits=12, decimal_places=2)
    discount = models.DecimalField(max_digits=12, decimal_places=2, default=0)
    cgst = models.DecimalField(max_digits=12, decimal_places=2, default=0)
    sgst = models.DecimalField(max_digits=12, decimal_places=2, default=0)
    total = models.DecimalField(max_digits=12, decimal_places=2)
    paid = models.DecimalField(max_digits=12, decimal_places=2, default=0)
    status = models.CharField(max_length=12, choices=STATUSES, default="issued")

    class Meta:
        unique_together = ("tenant", "number")
        ordering = ["-issue_date", "-id"]
