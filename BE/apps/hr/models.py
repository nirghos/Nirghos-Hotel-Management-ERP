from django.db import models

from apps.core.models import TenantModel


class Employee(TenantModel):
    property = models.ForeignKey("properties.Property", on_delete=models.CASCADE, related_name="+")
    name = models.CharField(max_length=120)
    phone = models.CharField(max_length=20, blank=True)
    department = models.CharField(max_length=60, blank=True)
    designation = models.CharField(max_length=60, blank=True)
    monthly_salary = models.DecimalField(max_digits=10, decimal_places=2, default=0)
    joined_on = models.DateField(null=True, blank=True)
    is_active = models.BooleanField(default=True)

    class Meta:
        ordering = ["name"]

    def __str__(self):
        return self.name


class Attendance(TenantModel):
    STATUSES = [("present", "Present"), ("absent", "Absent"), ("half_day", "Half day"), ("leave", "Paid leave")]
    employee = models.ForeignKey(Employee, on_delete=models.CASCADE, related_name="attendance")
    date = models.DateField(db_index=True)
    status = models.CharField(max_length=10, choices=STATUSES)

    class Meta:
        unique_together = ("employee", "date")
