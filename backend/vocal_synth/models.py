import uuid

from django.db import models


def vocal_render_upload_to(instance, filename: str) -> str:
    return f"vocal_renders/{instance.id}/{filename}"


class VocalRenderJob(models.Model):
    """Tracks an asynchronous DiffSinger vocal synthesis job."""

    class Voice(models.TextChoices):
        FEMALE = "female", "Female (CHiAKi)"
        MALE = "male", "Male (PJS)"

    class Status(models.TextChoices):
        PENDING = "PENDING", "Pending"
        PROCESSING = "PROCESSING", "Processing"
        COMPLETED = "COMPLETED", "Completed"
        FAILED = "FAILED", "Failed"

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    composition_title = models.CharField(max_length=255, default="Untitled Composition")
    composition_json = models.JSONField()
    voice = models.CharField(
        max_length=16,
        choices=Voice.choices,
        default=Voice.FEMALE,
    )
    tonic_hz = models.FloatField(default=261.6256)
    beat_duration_sec = models.FloatField(default=0.70)
    enable_gamakas = models.BooleanField(default=True)
    join_segments = models.BooleanField(default=True)
    status = models.CharField(
        max_length=16,
        choices=Status.choices,
        default=Status.PENDING,
        db_index=True,
    )
    progress_message = models.CharField(max_length=255, blank=True, default="")
    wav_file = models.FileField(
        upload_to=vocal_render_upload_to,
        blank=True,
        null=True,
    )
    mp3_file = models.FileField(
        upload_to=vocal_render_upload_to,
        blank=True,
        null=True,
    )
    segment_outputs = models.JSONField(default=list, blank=True)
    error_message = models.TextField(blank=True, default="")
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ["-created_at"]

    def __str__(self) -> str:
        return f"{self.composition_title} ({self.voice}, {self.status})"
