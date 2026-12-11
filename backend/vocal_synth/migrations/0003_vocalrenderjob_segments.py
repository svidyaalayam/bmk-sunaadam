from django.db import migrations, models


class Migration(migrations.Migration):

    dependencies = [
        ("vocal_synth", "0002_vocalrenderjob_progress_message"),
    ]

    operations = [
        migrations.AddField(
            model_name="vocalrenderjob",
            name="join_segments",
            field=models.BooleanField(default=True),
        ),
        migrations.AddField(
            model_name="vocalrenderjob",
            name="segment_outputs",
            field=models.JSONField(blank=True, default=list),
        ),
    ]
