from django.db import models

from apps.core.models import TenantModel


class Expense(TenantModel):
    CATEGORIES = [("purchase", "Purchases"), ("salary", "Salaries"), ("utilities", "Utilities"), ("maintenance", "Maintenance"),
                  ("marketing", "Marketing"), ("rent", "Rent"), ("tax", "Taxes"), ("other", "Other")]
    property = models.ForeignKey("properties.Property", on_delete=models.CASCADE, related_name="+")
    category = models.CharField(max_length=20, choices=CATEGORIES, default="other")
    description = models.CharField(max_length=200)
    amount = models.DecimalField(max_digits=12, decimal_places=2)
    date = models.DateField()
    method = models.CharField(max_length=20, default="cash")
    reference = models.CharField(max_length=40, blank=True)

    class Meta:
        ordering = ["-date", "-id"]
        constraints = [models.CheckConstraint(check=models.Q(amount__gt=0), name="expense_amount_positive")]
