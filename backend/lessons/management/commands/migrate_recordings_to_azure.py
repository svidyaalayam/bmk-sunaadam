from django.conf import settings
from django.core.files.storage import FileSystemStorage, default_storage
from django.core.management.base import BaseCommand, CommandError

from lessons.models import PracticeRecording


class Command(BaseCommand):
    help = "Copy practice recordings from local media storage to Azure Blob Storage."

    def handle(self, *args, **options):
        if settings.MEDIA_STORAGE_BACKEND != "azure":
            raise CommandError(
                "Set MEDIA_STORAGE_BACKEND=azure before migrating recordings."
            )

        source_storage = FileSystemStorage(location=settings.MEDIA_ROOT)
        copied = 0
        skipped = 0

        recordings = PracticeRecording.objects.exclude(audio="").order_by("pk")
        for recording in recordings.iterator():
            name = recording.audio.name
            if default_storage.exists(name):
                skipped += 1
                continue
            if not source_storage.exists(name):
                raise CommandError(
                    f"Local recording file is missing: {name}. "
                    "No local files have been deleted."
                )

            with source_storage.open(name, "rb") as source_file:
                saved_name = default_storage.save(name, source_file)
            if saved_name != name:
                recording.audio.name = saved_name
                recording.save(update_fields=["audio"])
            copied += 1

        self.stdout.write(
            self.style.SUCCESS(
                f"Copied {copied} recording(s); skipped {skipped} already in Azure."
            )
        )
