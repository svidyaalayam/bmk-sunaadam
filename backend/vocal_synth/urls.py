from django.urls import path

from .views import VocalRenderCreateView, VocalRenderJobDetailView

urlpatterns = [
    path("render/", VocalRenderCreateView.as_view(), name="vocal-synth-render"),
    path("jobs/<uuid:job_id>/", VocalRenderJobDetailView.as_view(), name="vocal-synth-job-detail"),
]
