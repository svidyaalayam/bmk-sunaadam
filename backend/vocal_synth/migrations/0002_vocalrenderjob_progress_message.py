from django.db import migrations, models


class Migration(migrations.Migration):

    dependencies = [
        ("vocal_synth", "0001_initial"),
    ]

    operations = [
        migrations.AddField(
            model_name="vocalrenderjob",
            name="progress_message",
            field=models.CharField(blank=True, default="", max_length=255),
        ),
    ]
