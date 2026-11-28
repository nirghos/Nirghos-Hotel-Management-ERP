from django.urls import path
from rest_framework.routers import DefaultRouter

from . import views

router = DefaultRouter()
router.register("hr/employees", views.EmployeeViewSet)
router.register("hr/attendance", views.AttendanceViewSet)
urlpatterns = router.urls + [path("hr/payroll/", views.payroll)]
