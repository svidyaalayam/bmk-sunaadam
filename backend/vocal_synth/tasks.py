"""Celery tasks for asynchronous Carnatic vocal synthesis."""

import logging
import re

from django.core.files.base import ContentFile
from django.core.files.storage import default_storage

try:
    from celery import shared_task
except ImportError:  # pragma: no cover
    def shared_task(*args, **kwargs):
        def decorator(fn):
            fn.delay = lambda *a, **kw: fn(None, *a, **kw)
            return fn
        return decorator

from .models import VocalRenderJob

logger = logging.getLogger(__name__)


def _safe_slug(text: str) -> str:
    cleaned = re.sub(r"[^a-zA-Z0-9_-]+", "_", text or "segment").strip("_")
    return cleaned[:60] or "segment"


@shared_task(bind=True, name="vocal_synth.render_composition_task")
def render_composition_task(self, job_id: str) -> str:
    """Run ONNX vocal synthesis for a VocalRenderJob and save segment + combined outputs."""
    job = VocalRenderJob.objects.get(id=job_id)
    job.status = VocalRenderJob.Status.PROCESSING
    job.progress_message = "Starting synthesis worker…"
    job.error_message = ""
    job.save(update_fields=["status", "progress_message", "error_message", "updated_at"])

    def update_progress(msg: str) -> None:
        job.progress_message = msg[:255]
        job.save(update_fields=["progress_message", "updated_at"])

    try:
        from .engine.synthesizer import synthesize_composition_detailed

        result = synthesize_composition_detailed(
            composition_json=job.composition_json,
            voice=job.voice,
            tonic_hz=job.tonic_hz,
            beat_duration_sec=job.beat_duration_sec,
            enable_gamakas=job.enable_gamakas,
            join_segments=job.join_segments,
            progress_callback=update_progress,
        )

        saved_segments: list[dict] = []
        for seg in result["segments"]:
            slug = _safe_slug(seg["title"])
            prefix = f"vocal_renders/{job.id}/segments/{seg['index']:02d}_{slug}"
            wav_path = default_storage.save(f"{prefix}.wav", ContentFile(seg["wav_bytes"]))
            mp3_path = default_storage.save(f"{prefix}.mp3", ContentFile(seg["mp3_bytes"]))
            saved_segments.append(
                {
                    "index": seg["index"],
                    "title": seg["title"],
                    "notes_per_beat": seg["notes_per_beat"],
                    "wav_path": wav_path,
                    "mp3_path": mp3_path,
                }
            )
        job.segment_outputs = saved_segments

        if result["combined"] is not None:
            wav_bytes, mp3_bytes = result["combined"]
            job.wav_file.save(f"{job.id}.wav", ContentFile(wav_bytes), save=False)
            job.mp3_file.save(f"{job.id}.mp3", ContentFile(mp3_bytes), save=False)

        job.status = VocalRenderJob.Status.COMPLETED
        job.progress_message = "Completed"
        job.save(
            update_fields=[
                "wav_file",
                "mp3_file",
                "segment_outputs",
                "status",
                "progress_message",
                "updated_at",
            ]
        )
        return str(job.id)
    except Exception as exc:
        logger.exception("Vocal synthesis failed for job %s", job_id)
        job.status = VocalRenderJob.Status.FAILED
        job.progress_message = "Failed"
        job.error_message = str(exc)
        job.save(update_fields=["status", "progress_message", "error_message", "updated_at"])
        raise
