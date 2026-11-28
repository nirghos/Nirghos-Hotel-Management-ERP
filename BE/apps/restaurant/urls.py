from rest_framework.routers import DefaultRouter

from . import views

router = DefaultRouter()
router.register("restaurant/tables", views.TableViewSet)
router.register("restaurant/categories", views.CategoryViewSet)
router.register("restaurant/menu", views.MenuItemViewSet)
router.register("restaurant/orders", views.OrderViewSet)
urlpatterns = router.urls
