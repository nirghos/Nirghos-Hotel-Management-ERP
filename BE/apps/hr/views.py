import calendar
from datetime import date
from decimal import Decimal

from django.db import transaction
from rest_framework.decorators import api_view
from rest_framework.exceptions import PermissionDenied, ValidationError
from rest_framework.response import Response
from rest_framework import serializers

from apps.core.crud import make_serializer, make_viewset
from apps.core.models import audit
from apps.core.permissions import user_can
from apps.core.viewsets import TenantViewSet, requires
from apps.reservations.services import money
from rest_framework.decorators import action

from .models import Attendance, Employee

EmployeeViewSet = make_viewset(Employee, "hr", search=["name", "phone", "designation", "department"], filters=["department", "is_active"])
PAID_DAYS = {"present": Decimal("1"), "leave": Decimal("1"), "half_day": Decimal("0.5"), "absent": Decimal("0")}


class MarkIn(serializers.Serializer):
    employee = serializers.IntegerField()
    status = serializers.ChoiceField(choices=[k for k, _ in Attendance.STATUSES])


class DayIn(serializers.Serializer):
    date = serializers.DateField()
    entries = MarkIn(many=True)


class AttendanceViewSet(TenantViewSet):
    queryset = Attendance.objects.select_related("employee")
    serializer_class = make_serializer(Attendance)
    perm_module = "hr"
    http_method_names = ["get", "post", "head", "options"]
    filterset_fields = ["date", "employee"]
    property_field = "employee__property_id"

    @action(detail=False, methods=["post"])
    @requires("hr.update")
    @transaction.atomic
    def mark(self, request):
        s = DayIn(data=request.data)
        s.is_valid(raise_exception=True)
        d = s.validated_data
        if d["date"] > date.today():
            raise ValidationError({"date": "Cannot mark attendance for a future date."})
        emps = {e.id: e for e in Employee.objects.filter(tenant=request.user.tenant, is_deleted=False, id__in=[x["employee"] for x in d["entries"]])}
        for x in d["entries"]:
            if x["employee"] not in emps:
                raise ValidationError({"employee": "Not found."})
            Attendance.objects.update_or_create(employee=emps[x["employee"]], date=d["date"],
                                                defaults={"tenant": request.user.tenant, "status": x["status"], "is_deleted": False})
        audit(request, "attendance", "Attendance", "", str(d["date"]))
        return Response({"saved": len(d["entries"])})


def payroll_rows(tenant_id, prop, month):
    y, m = map(int, month.split("-"))
    days_in_month = calendar.monthrange(y, m)[1]
    emps = Employee.objects.filter(tenant_id=tenant_id, is_deleted=False, is_active=True)
    if prop:
        emps = emps.filter(property_id=prop)
    rows = []
    for e in emps:
        recs = list(Attendance.objects.filter(employee=e, date__year=y, date__month=m))
        paid = sum((PAID_DAYS[r.status] for r in recs), Decimal("0"))
        absent = sum(1 for r in recs if r.status == "absent")
        rows.append({"employee": e.id, "name": e.name, "designation": e.designation, "monthly_salary": e.monthly_salary,
                     "days_in_month": days_in_month, "marked_days": len(recs), "paid_days": paid, "absent": absent,
                     "payable": money(e.monthly_salary * paid / days_in_month)})
    return rows


@api_view(["GET"])
def payroll(request):
    if not user_can(request.user, "hr.view"):
        raise PermissionDenied()
    month = request.query_params.get("month") or date.today().strftime("%Y-%m")
    try:
        rows = payroll_rows(request.user.tenant_id, request.query_params.get("property"), month)
    except ValueError:
        raise ValidationError({"month": "Use YYYY-MM."})
    return Response({"month": month, "rows": rows, "total": sum((r["payable"] for r in rows), Decimal("0"))})
