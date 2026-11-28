from django.db import models

from apps.core.models import TimeStamped


def default_modules():
    return ["dashboard", "frontdesk", "reservations", "rooms", "guests", "housekeeping", "reports"]


class Tenant(TimeStamped):
    PLANS = [("starter", "Starter"), ("professional", "Professional"), ("business", "Business"), ("enterprise", "Enterprise")]
    name = models.CharField(max_length=150)
    slug = models.SlugField(unique=True)
    plan = models.CharField(max_length=20, choices=PLANS, default="starter")
    is_active = models.BooleanField(default=True)
    trial_ends = models.DateField(null=True, blank=True)
    modules = models.JSONField(default=default_modules)
    currency = models.CharField(max_length=5, default="INR")

    def __str__(self):
        return self.name
