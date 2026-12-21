from django.db import migrations, models


def copy_legacy_subnotes_to_manual(apps, schema_editor):
    Exercise = apps.get_model("lessons", "Exercise")
    ExerciseSection = apps.get_model("lessons", "ExerciseSection")

    for model in (Exercise, ExerciseSection):
        for obj in model.objects.exclude(subnotes=""):
            if not obj.manual_subnotes:
                obj.manual_subnotes = obj.subnotes
                obj.save(update_fields=["manual_subnotes"])


class Migration(migrations.Migration):

    dependencies = [
        ("lessons", "0045_studentexerciseaccess_previous_lesson_note"),
    ]

    operations = [
        migrations.AddField(
            model_name="exercise",
            name="auto_subnotes",
            field=models.TextField(blank=True, default=""),
        ),
        migrations.AddField(
            model_name="exercise",
            name="manual_subnotes",
            field=models.TextField(blank=True, default=""),
        ),
        migrations.AddField(
            model_name="exercisesection",
            name="auto_subnotes",
            field=models.TextField(blank=True, default=""),
        ),
        migrations.AddField(
            model_name="exercisesection",
            name="manual_subnotes",
            field=models.TextField(blank=True, default=""),
        ),
        migrations.RunPython(copy_legacy_subnotes_to_manual, migrations.RunPython.noop),
        migrations.RemoveField(
            model_name="exercise",
            name="subnotes",
        ),
        migrations.RemoveField(
            model_name="exercisesection",
            name="subnotes",
        ),
    ]
