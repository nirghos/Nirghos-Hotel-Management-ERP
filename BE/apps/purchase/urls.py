from rest_framework.routers import DefaultRouter

from . import views

router = DefaultRouter()
router.register("purchase/suppliers", views.SupplierViewSet)
router.register("purchase/orders", views.PurchaseOrderViewSet)
urlpatterns = router.urls
