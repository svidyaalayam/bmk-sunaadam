import uuid

from django.db import migrations, models
import vocal_synth.models


class Migration(migrations.Migration):

    initial = True

    dependencies = []

    operations = [
        migrations.CreateModel(
            name="VocalRenderJob",
            fields=[
                ("id", models.UUIDField(default=uuid.uuid4, editable=False, primary_key=True, serialize=False)),
                ("composition_title", models.CharField(default="Untitled Composition", max_length=255)),
                ("composition_json", models.JSONField()),
                ("voice", models.CharField(choices=[("female", "Female (CHiAKi)"), ("male", "Male (PJS)")], default="female", max_length=16)),
                ("tonic_hz", models.FloatField(default=261.6256)),
                ("beat_duration_sec", models.FloatField(default=0.7)),
                ("enable_gamakas", models.BooleanField(default=True)),
                ("status", models.CharField(choices=[("PENDING", "Pending"), ("PROCESSING", "Processing"), ("COMPLETED", "Completed"), ("FAILED", "Failed")], db_index=True, default="PENDING", max_length=16)),
                ("wav_file", models.FileField(blank=True, null=True, upload_to=vocal_synth.models.vocal_render_upload_to)),
                ("mp3_file", models.FileField(blank=True, null=True, upload_to=vocal_synth.models.vocal_render_upload_to)),
                ("error_message", models.TextField(blank=True, default="")),
                ("created_at", models.DateTimeField(auto_now_add=True)),
                ("updated_at", models.DateTimeField(auto_now=True)),
            ],
            options={
                "ordering": ["-created_at"],
            },
        ),
    ]
