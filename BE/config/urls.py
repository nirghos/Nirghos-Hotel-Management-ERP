from django.contrib import admin
from django.http import JsonResponse
from django.urls import include, path
from drf_spectacular.views import SpectacularAPIView, SpectacularSwaggerView


def health(_request):
    return JsonResponse({"status": "ok", "product": "Nirghos Hotel Management ERP"})


urlpatterns = [
    path("", health),
    path("admin/", admin.site.urls),
    path("api/v1/auth/", include("apps.accounts.urls")),
    path("api/v1/", include("apps.properties.urls")),
    path("api/v1/", include("apps.rooms.urls")),
    path("api/v1/", include("apps.guests.urls")),
    path("api/v1/", include("apps.reservations.urls")),
    path("api/v1/", include("apps.housekeeping.urls")),
    path("api/v1/", include("apps.restaurant.urls")),
    path("api/v1/", include("apps.inventory.urls")),
    path("api/v1/", include("apps.purchase.urls")),
    path("api/v1/", include("apps.accounting.urls")),
    path("api/v1/", include("apps.invoices.urls")),
    path("api/v1/", include("apps.hr.urls")),
    path("api/v1/", include("apps.maintenance.urls")),
    path("api/v1/", include("apps.marketing.urls")),
    path("api/v1/reports/", include("apps.reports.urls")),
    path("api/schema/", SpectacularAPIView.as_view(), name="schema"),
    path("api/docs/", SpectacularSwaggerView.as_view(url_name="schema")),
]
