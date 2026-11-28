from rest_framework.routers import DefaultRouter

from . import views

router = DefaultRouter()
router.register("reservations", views.ReservationViewSet)
urlpatterns = router.urls
