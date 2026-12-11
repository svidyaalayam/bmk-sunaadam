from django.contrib import admin

from .models import VocalRenderJob


@admin.register(VocalRenderJob)
class VocalRenderJobAdmin(admin.ModelAdmin):
    list_display = ("id", "composition_title", "voice", "status", "tonic_hz", "created_at")
    list_filter = ("status", "voice", "enable_gamakas")
    search_fields = ("id", "composition_title")
    readonly_fields = ("id", "created_at", "updated_at")
