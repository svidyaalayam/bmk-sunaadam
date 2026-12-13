from decimal import Decimal
from django.db import migrations, models
import lessons.models


class Migration(migrations.Migration):

    dependencies = [
        ("lessons", "0037_carnaticexamboard_carnaticexamlevel_and_more"),
    ]

    operations = [
        migrations.AlterField(
            model_name="exercisesection",
            name="start_notes_gap",
            field=models.DecimalField(
                decimal_places=1,
                default=Decimal("0.0"),
                help_text="Number of note counts to wait before this section starts (multiples of 0.5). Repeats omit this gap.",
                max_digits=5,
                validators=[lessons.models.validate_half_step_multiple],
            ),
        ),
        migrations.AlterField(
            model_name="exerciseplaybackstep",
            name="notes_per_beat",
            field=models.DecimalField(
                decimal_places=1,
                default=Decimal("1.0"),
                max_digits=4,
                validators=[lessons.models.validate_half_step_multiple],
            ),
        ),
        migrations.AlterField(
            model_name="exerciseplaybackpart",
            name="notes_per_beat",
            field=models.DecimalField(
                decimal_places=1,
                default=Decimal("1.0"),
                max_digits=4,
                validators=[lessons.models.validate_half_step_multiple],
            ),
        ),
    ]
