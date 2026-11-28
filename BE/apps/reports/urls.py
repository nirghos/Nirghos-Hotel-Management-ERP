from django.urls import path

from . import reports, views

urlpatterns = [
    path("dashboard/", views.dashboard),
    path("run/<str:name>/", reports.run_report),
]
