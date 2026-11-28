from django.conf import settings
from django.db import models

from apps.core.models import TenantModel


class RestaurantTable(TenantModel):
    property = models.ForeignKey("properties.Property", on_delete=models.CASCADE, related_name="+")
    name = models.CharField(max_length=30)
    seats = models.PositiveSmallIntegerField(default=4)

    class Meta:
        unique_together = ("property", "name")
        ordering = ["name"]

    def __str__(self):
        return self.name


class MenuCategory(TenantModel):
    property = models.ForeignKey("properties.Property", on_delete=models.CASCADE, related_name="+")
    name = models.CharField(max_length=60)
    sort = models.PositiveSmallIntegerField(default=0)

    class Meta:
        unique_together = ("property", "name")
        ordering = ["sort", "name"]
        verbose_name_plural = "menu categories"

    def __str__(self):
        return self.name


class MenuItem(TenantModel):
    property = models.ForeignKey("properties.Property", on_delete=models.CASCADE, related_name="+")
    category = models.ForeignKey(MenuCategory, on_delete=models.PROTECT, related_name="items")
    name = models.CharField(max_length=100)
    price = models.DecimalField(max_digits=10, decimal_places=2)
    tax_percent = models.DecimalField(max_digits=5, decimal_places=2, default=5)
    is_veg = models.BooleanField(default=True)
    is_available = models.BooleanField(default=True)
    description = models.CharField(max_length=200, blank=True)

    class Meta:
        ordering = ["category__sort", "name"]

    def __str__(self):
        return self.name


class Order(TenantModel):
    KINDS = [("dine_in", "Dine-in"), ("takeaway", "Takeaway"), ("room_service", "Room service")]
    STATUSES = [("open", "Open"), ("paid", "Paid"), ("posted_to_room", "Posted to room"), ("cancelled", "Cancelled")]
    KITCHEN = [("new", "New"), ("preparing", "Preparing"), ("ready", "Ready"), ("served", "Served")]
    property = models.ForeignKey("properties.Property", on_delete=models.CASCADE, related_name="+")
    number = models.CharField(max_length=20)
    kind = models.CharField(max_length=20, choices=KINDS, default="dine_in")
    table = models.ForeignKey(RestaurantTable, null=True, blank=True, on_delete=models.SET_NULL, related_name="orders")
    reservation = models.ForeignKey("reservations.Reservation", null=True, blank=True, on_delete=models.SET_NULL, related_name="orders")
    status = models.CharField(max_length=20, choices=STATUSES, default="open", db_index=True)
    kitchen_status = models.CharField(max_length=20, choices=KITCHEN, default="new")
    subtotal = models.DecimalField(max_digits=12, decimal_places=2, default=0)
    discount = models.DecimalField(max_digits=12, decimal_places=2, default=0)
    tax_total = models.DecimalField(max_digits=12, decimal_places=2, default=0)
    total = models.DecimalField(max_digits=12, decimal_places=2, default=0)
    payment_method = models.CharField(max_length=20, blank=True)
    paid_at = models.DateTimeField(null=True, blank=True)
    notes = models.CharField(max_length=200, blank=True)
    created_by = models.ForeignKey(settings.AUTH_USER_MODEL, null=True, on_delete=models.SET_NULL, related_name="+")

    class Meta:
        unique_together = ("tenant", "number")
        ordering = ["-created_at"]


class OrderItem(models.Model):
    order = models.ForeignKey(Order, on_delete=models.CASCADE, related_name="items")
    menu_item = models.ForeignKey(MenuItem, null=True, on_delete=models.SET_NULL, related_name="+")
    name = models.CharField(max_length=100)
    price = models.DecimalField(max_digits=10, decimal_places=2)
    tax_percent = models.DecimalField(max_digits=5, decimal_places=2, default=0)
    quantity = models.PositiveSmallIntegerField(default=1)
    note = models.CharField(max_length=100, blank=True)
