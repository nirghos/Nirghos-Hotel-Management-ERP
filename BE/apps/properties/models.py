from django.db import models

from apps.core.models import TenantModel


class Property(TenantModel):
    name = models.CharField(max_length=150)
    code = models.CharField(max_length=10)
    address = models.TextField(blank=True)
    city = models.CharField(max_length=80, blank=True)
    state = models.CharField(max_length=80, blank=True)
    country = models.CharField(max_length=80, default="India")
    phone = models.CharField(max_length=20, blank=True)
    email = models.EmailField(blank=True)
    gst_number = models.CharField(max_length=20, blank=True)
    currency = models.CharField(max_length=5, default="INR")
    check_in_time = models.TimeField(default="12:00")
    check_out_time = models.TimeField(default="11:00")
    policies = models.TextField(blank=True)
    is_active = models.BooleanField(default=True)

    class Meta:
        unique_together = ("tenant", "code")
        verbose_name_plural = "properties"

    def __str__(self):
        return self.name


class TaxRule(TenantModel):
    """Room tariff based GST slab. Never hardcoded: e.g. tariff 0-7500 -> 12%, above -> 18%."""
    property = models.ForeignKey(Property, on_delete=models.CASCADE, related_name="tax_rules")
    name = models.CharField(max_length=60, default="GST")
    min_rate = models.DecimalField(max_digits=10, decimal_places=2, default=0)
    max_rate = models.DecimalField(max_digits=10, decimal_places=2, null=True, blank=True)  # null = no upper bound
    percent = models.DecimalField(max_digits=5, decimal_places=2)

    class Meta:
        ordering = ["min_rate"]
