from rest_framework.routers import DefaultRouter

from . import views

router = DefaultRouter()
router.register("marketing/coupons", views.CouponViewSet)
router.register("marketing/clients", views.ClientViewSet)
router.register("marketing/agents", views.AgentViewSet)
urlpatterns = router.urls
