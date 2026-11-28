from django.urls import path
from rest_framework.routers import DefaultRouter

from . import views

router = DefaultRouter()
router.register("finance/expenses", views.ExpenseViewSet)
urlpatterns = router.urls + [path("finance/summary/", views.summary)]
