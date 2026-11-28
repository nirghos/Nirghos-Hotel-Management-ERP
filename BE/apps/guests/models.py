from django.db import models

from apps.core.models import TenantModel


class Guest(TenantModel):
    name = models.CharField(max_length=150, db_index=True)
    phone = models.CharField(max_length=20, blank=True, db_index=True)
    email = models.EmailField(blank=True)
    address = models.TextField(blank=True)
    country = models.CharField(max_length=60, default="India")
    id_type = models.CharField(max_length=30, blank=True)   # Aadhaar, Passport, Driving licence...
    id_number = models.CharField(max_length=40, blank=True)
    is_vip = models.BooleanField(default=False)
    company = models.CharField(max_length=150, blank=True)
    preferences = models.TextField(blank=True)
    notes = models.TextField(blank=True)
    loyalty_points = models.PositiveIntegerField(default=0)

    class Meta:
        ordering = ["name"]

    def __str__(self):
        return self.name
