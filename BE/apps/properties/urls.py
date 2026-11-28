from rest_framework.routers import DefaultRouter

from . import views

router = DefaultRouter()
router.register("properties", views.PropertyViewSet)
router.register("tax-rules", views.TaxRuleViewSet)
urlpatterns = router.urls
