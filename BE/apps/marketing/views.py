from decimal import Decimal

from django.utils import timezone
from rest_framework.decorators import action
from rest_framework.exceptions import ValidationError
from rest_framework.response import Response

from apps.core.crud import make_viewset
from apps.reservations.services import money

from .models import Coupon, CorporateClient, TravelAgent


def coupon_discount(tenant_id, code, amount):
    """Validates a coupon against a room total. Returns (coupon, discount). Raises ValidationError with a clear reason."""
    c = Coupon.objects.filter(tenant_id=tenant_id, code__iexact=code.strip(), is_deleted=False).first()
    today = timezone.localdate()
    if not c or not c.is_active:
        raise ValidationError({"coupon": "Invalid coupon code."})
    if (c.valid_from and today < c.valid_from) or (c.valid_to and today > c.valid_to):
        raise ValidationError({"coupon": "Coupon is not valid today."})
    if c.usage_limit is not None and c.used_count >= c.usage_limit:
        raise ValidationError({"coupon": "Coupon usage limit reached."})
    if amount < c.min_amount:
        raise ValidationError({"coupon": f"Minimum booking amount is {c.min_amount}."})
    disc = amount * c.value / 100 if c.kind == "percent" else c.value
    return c, money(min(disc, amount))


class CouponViewSet(make_viewset(Coupon, "marketing", search=["code", "description"], filters=["is_active"], prop=False, read_only=["used_count"])):
    @action(detail=False, methods=["get"])
    def validate(self, request):
        try:
            amount = Decimal(request.query_params.get("amount", "0"))
        except Exception:
            raise ValidationError({"amount": "Invalid."})
        c, disc = coupon_discount(request.user.tenant_id, request.query_params.get("code", ""), amount)
        return Response({"code": c.code, "discount": disc})


ClientViewSet = make_viewset(CorporateClient, "marketing", search=["name", "contact_person"], prop=False)
AgentViewSet = make_viewset(TravelAgent, "marketing", search=["name"], prop=False)
