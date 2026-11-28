from rest_framework.routers import DefaultRouter

from . import views

router = DefaultRouter()
router.register("inventory/items", views.ItemViewSet)
router.register("inventory/moves", views.MoveViewSet)
urlpatterns = router.urls
