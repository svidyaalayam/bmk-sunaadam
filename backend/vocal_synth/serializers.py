from django.core.files.storage import default_storage
from rest_framework import serializers

from .models import VocalRenderJob


class VocalRenderRequestSerializer(serializers.Serializer):
    """Validates incoming vocal synthesis requests."""

    composition_title = serializers.CharField(
        max_length=255,
        required=False,
        default="Untitled Composition",
    )
    composition_json = serializers.DictField()
    voice = serializers.ChoiceField(
        choices=VocalRenderJob.Voice.choices,
        required=False,
        default=VocalRenderJob.Voice.FEMALE,
    )
    tonic_hz = serializers.FloatField(
        required=False,
        default=261.6256,
        min_value=65.0,
        max_value=1050.0,
    )
    beat_duration_sec = serializers.FloatField(
        required=False,
        default=0.70,
        min_value=0.15,
        max_value=3.0,
    )
    enable_gamakas = serializers.BooleanField(required=False, default=True)
    join_segments = serializers.BooleanField(required=False, default=True)

    def validate_composition_json(self, value: dict) -> dict:
        sections = value.get("sections")
        if not isinstance(sections, list) or len(sections) == 0:
            raise serializers.ValidationError(
                'composition_json must include a non-empty "sections" list.'
            )
        return value


class VocalRenderJobSerializer(serializers.ModelSerializer):
    """Serializes VocalRenderJob status, combined audio, and per-segment media URLs."""

    job_id = serializers.UUIDField(source="id", read_only=True)
    wav_url = serializers.SerializerMethodField()
    mp3_url = serializers.SerializerMethodField()
    segments = serializers.SerializerMethodField()

    class Meta:
        model = VocalRenderJob
        fields = (
            "job_id",
            "composition_title",
            "voice",
            "tonic_hz",
            "beat_duration_sec",
            "enable_gamakas",
            "join_segments",
            "status",
            "progress_message",
            "wav_url",
            "mp3_url",
            "segments",
            "error_message",
            "created_at",
            "updated_at",
        )

    def _normalize_url(self, url: str | None) -> str | None:
        if not url:
            return None
        if url.startswith("http://") or url.startswith("https://"):
            return url
        return url if url.startswith("/") else f"/{url}"

    def _build_file_url(self, file_field) -> str | None:
        if not file_field:
            return None
        try:
            return self._normalize_url(file_field.url)
        except Exception:
            return None

    def get_wav_url(self, obj: VocalRenderJob) -> str | None:
        return self._build_file_url(obj.wav_file)

    def get_mp3_url(self, obj: VocalRenderJob) -> str | None:
        return self._build_file_url(obj.mp3_file)

    def get_segments(self, obj: VocalRenderJob) -> list[dict]:
        results: list[dict] = []
        for item in obj.segment_outputs or []:
            wav_path = item.get("wav_path") or ""
            mp3_path = item.get("mp3_path") or ""
            try:
                wav_url = self._normalize_url(default_storage.url(wav_path)) if wav_path else None
            except Exception:
                wav_url = None
            try:
                mp3_url = self._normalize_url(default_storage.url(mp3_path)) if mp3_path else None
            except Exception:
                mp3_url = None
            results.append(
                {
                    "index": item.get("index"),
                    "title": item.get("title", ""),
                    "notes_per_beat": item.get("notes_per_beat", 1),
                    "wav_url": wav_url,
                    "mp3_url": mp3_url,
                }
            )
        return results
