from django.db import migrations, models


class Migration(migrations.Migration):

    dependencies = [
        ("lessons", "0046_exercise_auto_manual_subnotes"),
    ]

    operations = [
        migrations.AddField(
            model_name="exercise",
            name="imported_html",
            field=models.TextField(blank=True, default=""),
        ),
    ]
