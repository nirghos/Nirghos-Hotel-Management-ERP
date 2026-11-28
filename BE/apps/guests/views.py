from rest_framework.exceptions import ValidationError

from apps.core.viewsets import TenantViewSet

from .models import Guest
from .serializers import GuestSerializer


class GuestViewSet(TenantViewSet):
    queryset = Guest.objects.all()
    serializer_class = GuestSerializer
    perm_module = "guests"
    property_field = None
    filterset_fields = ["is_vip", "country"]
    search_fields = ["name", "phone", "email", "id_number", "company"]

    def perform_destroy(self, instance):
        if instance.reservations.filter(status__in=("confirmed", "checked_in")).exists():
            raise ValidationError("Guest has active reservations.")
        super().perform_destroy(instance)
