from django.conf import settings
from django.contrib import admin
from django.contrib.staticfiles.views import serve
from django.urls import include, path, re_path
from django.views.static import serve as media_serve

admin.site.site_header = "BMK Sunaadam Admin"
admin.site.site_title = "BMK Sunaadam"
admin.site.index_title = "BMK Sunaadam Administration"

urlpatterns = [
    path("admin/", admin.site.urls),
    path("api/vocal-synth/", include("vocal_synth.urls")),
    path("api/", include("lessons.urls")),
    re_path(r"^static/(?P<path>.*)$", serve, {"insecure": True}),
    re_path(
        r"^media/(?P<path>.*)$",
        media_serve,
        {"document_root": settings.MEDIA_ROOT},
    ),
]
