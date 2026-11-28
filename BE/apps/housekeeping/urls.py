from django.urls import path

from . import views

urlpatterns = [
    path("housekeeping/board/", views.board),
    path("housekeeping/rooms/<int:pk>/status/", views.set_status),
]
