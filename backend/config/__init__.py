"""Ensure Celery app is loaded when Django starts (if Celery is installed)."""

try:
    from .celery import app as celery_app
except ImportError:
    celery_app = None

__all__ = ("celery_app",)
