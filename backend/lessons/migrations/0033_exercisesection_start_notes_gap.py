from django.db import migrations, models


class Migration(migrations.Migration):

    dependencies = [
        ("lessons", "0032_exercisesection_no_talam"),
    ]

    operations = [
        migrations.AddField(
            model_name="exercisesection",
            name="start_notes_gap",
            field=models.PositiveSmallIntegerField(
                default=0,
                help_text="Number of note counts to wait before this section starts. Repeats omit this gap.",
            ),
        ),
    ]
