from decimal import Decimal, InvalidOperation
from django.core.exceptions import ValidationError
from django.core.validators import MaxValueValidator, MinValueValidator
from django.db import models
from django.db.models.functions import Lower
from django.conf import settings
from django.utils import timezone
from django.db.models import Q


def validate_half_step_multiple(value):
    """Ensure a numeric field is a non-negative multiple of 0.5."""
    if value is None:
        return
    try:
        dec = Decimal(str(value))
    except (InvalidOperation, ValueError, TypeError) as exc:
        raise ValidationError("Enter a valid number in multiples of 0.5.") from exc
    if dec < 0 or (dec * 2) % 1 != 0:
        raise ValidationError("Value must be a multiple of 0.5 (for example: 0.5, 1, 1.5, 2).")


def format_half_step_number(value):
    """Serialize Decimal/numeric half-step values cleanly as int (when whole) or float."""
    if value is None:
        return 0
    num = float(value)
    return int(num) if num.is_integer() else num


class Session(models.Model):
    name = models.CharField(max_length=120)
    parent = models.ForeignKey(
        "self",
        null=True,
        blank=True,
        related_name="children",
        on_delete=models.CASCADE,
    )
    allow_ragam_change = models.BooleanField(
        default=False,
        help_text="Allow users to select/change the ragam for exercises in this session.",
    )
    position = models.PositiveIntegerField(default=0)

    class Meta:
        ordering = ["position", "id"]

    def __str__(self):
        return self.name

    def as_dict(self):
        return {
            "id": self.id,
            "name": self.name,
            "parentId": self.parent_id,
            "allowRagamChange": self.allow_ragam_change,
        }


class Talam(models.Model):
    name = models.CharField(max_length=120, unique=True)
    beats = models.PositiveIntegerField(default=8)
    cycles_per_row = models.PositiveIntegerField(default=1)
    beat_groups = models.CharField(
        max_length=128,
        default="1,1,1,1,1,1,1,1",
        help_text="Comma-separated beat counts per displayed column. Must add up to the total beats.",
    )
    beat_numbers = models.CharField(
        max_length=128,
        default="0,1,2,3,0,6,0,6",
        help_text="Comma-separated numbers, one per beat. Allowed values: 0 to 6, or -1 to hold the previous beat's image.",
    )

    class Meta:
        ordering = ["name"]

    def __str__(self):
        return f"{self.name} ({self.beats} beats)"

    def beat_number_list(self):
        values = [value.strip() for value in self.beat_numbers.split(",") if value.strip()]
        if len(values) != self.beats:
            raise ValidationError({"beat_numbers": f"Enter exactly {self.beats} comma-separated values."})
        if any(value not in {"-1", "0", "1", "2", "3", "4", "5", "6"} for value in values):
            raise ValidationError({"beat_numbers": "Every beat number must be between 0 and 6, or -1 to hold the previous image."})
        return [int(value) for value in values]

    def beat_group_list(self):
        values = [value.strip() for value in self.beat_groups.split(",") if value.strip()]
        try:
            groups = [int(value) for value in values]
        except ValueError as error:
            raise ValidationError({"beat_groups": "Every beat group must be a whole number."}) from error
        if not groups or any(group < 1 for group in groups) or sum(groups) != self.beats:
            raise ValidationError({"beat_groups": f"Enter positive groups that add up to {self.beats} beats."})
        return groups

    def clean(self):
        super().clean()
        self.beat_number_list()
        self.beat_group_list()

    def as_dict(self):
        return {
            "id": self.id,
            "name": self.name,
            "beats": self.beats,
            "cyclesPerRow": self.cycles_per_row,
            "beatGroups": self.beat_group_list(),
            "beatNumbers": self.beat_number_list(),
        }


class Melakarta(models.Model):
    number = models.PositiveSmallIntegerField(unique=True)
    name = models.CharField(max_length=120, unique=True)
    swara_intervals = models.JSONField(
        default=dict,
        help_text='JSON semitone map, for example {"S":0,"R":2,"G":4,"M":5,"P":7,"D":9,"N":11}.',
    )

    class Meta:
        ordering = ["number"]
        verbose_name = "Melakarta raga"
        verbose_name_plural = "Melakarta ragas"

    def __str__(self):
        return f"{self.number}. {self.name}"

    def clean(self):
        super().clean()
        required = {"S", "R", "G", "M", "P", "D", "N"}
        if set(self.swara_intervals) != required:
            raise ValidationError({"swara_intervals": "Enter exactly S, R, G, M, P, D and N."})
        if any(
            not isinstance(value, int) or value < 0 or value > 11
            for value in self.swara_intervals.values()
        ):
            raise ValidationError({"swara_intervals": "Every interval must be an integer from 0 to 11."})

    def as_dict(self):
        return {
            "id": self.id,
            "number": self.number,
            "name": self.name,
            "swaraIntervals": self.swara_intervals,
        }


class Ragam(models.Model):
    name = models.CharField(max_length=120, unique=True)
    melakarta = models.ForeignKey(Melakarta, related_name="ragams", on_delete=models.PROTECT)
    arohanam = models.TextField(default="S R G M P D N S+")
    avarohanam = models.TextField(default="S+ N D P M G R S")
    arohanam_subnotes_40_bpm = models.TextField(blank=True, default="")
    arohanam_subnotes_80_bpm = models.TextField(blank=True, default="")
    arohanam_subnotes_120_bpm = models.TextField(blank=True, default="")
    arohanam_subnotes_160_bpm = models.TextField(blank=True, default="")
    avarohanam_subnotes_40_bpm = models.TextField(blank=True, default="")
    avarohanam_subnotes_80_bpm = models.TextField(blank=True, default="")
    avarohanam_subnotes_120_bpm = models.TextField(blank=True, default="")
    avarohanam_subnotes_160_bpm = models.TextField(blank=True, default="")
    description = models.TextField(blank=True, default="")

    class Meta:
        ordering = ["melakarta__number", "name"]

    def __str__(self):
        return self.name

    def is_melakarta(self):
        return bool(
            self.melakarta and self.name.strip().lower() == self.melakarta.name.strip().lower()
        )

    def as_dict(self):
        return {
            "id": self.id,
            "name": self.name,
            "melakartaId": self.melakarta_id,
            "melakartaName": self.melakarta.name,
            "melakartaNumber": self.melakarta.number,
            "isMelakarta": self.is_melakarta(),
            "arohanam": self.arohanam,
            "avarohanam": self.avarohanam,
            "arohanamSubnotes40Bpm": self.arohanam_subnotes_40_bpm,
            "arohanamSubnotes80Bpm": self.arohanam_subnotes_80_bpm,
            "arohanamSubnotes120Bpm": self.arohanam_subnotes_120_bpm,
            "arohanamSubnotes160Bpm": self.arohanam_subnotes_160_bpm,
            "avarohanamSubnotes40Bpm": self.avarohanam_subnotes_40_bpm,
            "avarohanamSubnotes80Bpm": self.avarohanam_subnotes_80_bpm,
            "avarohanamSubnotes120Bpm": self.avarohanam_subnotes_120_bpm,
            "avarohanamSubnotes160Bpm": self.avarohanam_subnotes_160_bpm,
            "description": self.description,
            "swaraIntervals": self.melakarta.swara_intervals,
            "subnotePatterns": [pattern.as_dict() for pattern in self.subnote_patterns.all()],
        }


class RagamSubnotePattern(models.Model):
    ragam = models.ForeignKey(
        Ragam,
        related_name="subnote_patterns",
        on_delete=models.CASCADE,
    )
    notes = models.TextField(
        help_text="Space-separated pattern notes (2 or more notes), e.g. 'S R G'.",
    )
    subnotes = models.TextField(
        help_text="Space-separated subnotes aligned to the pattern notes, e.g. '- Sx2,G,R -'.",
    )
    position = models.PositiveIntegerField(default=0)

    class Meta:
        ordering = ["position", "id"]

    def __str__(self):
        return f"{self.ragam.name}: {self.notes}"

    def clean(self):
        super().clean()
        note_tokens = str(self.notes or "").trim().split() if hasattr(str, "trim") else str(self.notes or "").split()
        if len(note_tokens) < 2:
            raise ValidationError({"notes": "Enter at least 2 space-separated notes for a pattern."})

    def as_dict(self):
        return {
            "id": self.id,
            "notes": self.notes,
            "subnotes": self.subnotes,
            "position": self.position,
        }


class Composer(models.Model):
    name = models.CharField(max_length=120, unique=True)

    class Meta:
        ordering = ["name"]

    def __str__(self):
        return self.name


class Exercise(models.Model):
    title = models.CharField(max_length=120)
    description = models.TextField(blank=True, default="")
    notes = models.TextField()
    lyrics = models.TextField(blank=True, default="")
    gamakam = models.TextField(blank=True, default="")
    auto_subnotes = models.TextField(blank=True, default="")
    manual_subnotes = models.TextField(blank=True, default="")
    imported_html = models.TextField(blank=True, default="")
    session = models.ForeignKey(Session, related_name="exercises", on_delete=models.CASCADE)
    talam = models.ForeignKey(Talam, related_name="exercises", on_delete=models.PROTECT)
    melakarta = models.ForeignKey(
        Melakarta,
        related_name="exercises",
        null=True,
        blank=True,
        on_delete=models.PROTECT,
    )
    ragam = models.ForeignKey(
        Ragam,
        related_name="exercises",
        null=True,
        blank=True,
        on_delete=models.PROTECT,
    )
    composer = models.ForeignKey(
        Composer,
        related_name="exercises",
        null=True,
        blank=True,
        on_delete=models.SET_NULL,
    )
    default_bpm = models.PositiveSmallIntegerField(
        null=True,
        blank=True,
        validators=[MinValueValidator(20), MaxValueValidator(300)],
        help_text="Optional default tempo. When blank, the Carnatic notes page uses 40 BPM.",
    )
    note_duration_fixed = models.BooleanField(default=False)
    repeat_to_complete_talam = models.BooleanField(
        default=True,
        help_text="Repeat notes until duration aligns with a complete Talam cycle.",
    )
    complete_talam_with_empty_notes = models.BooleanField(
        default=False,
        help_text="When repetition is disabled, fill the uncompleted final Talam row with empty notes (;).",
    )
    position = models.PositiveIntegerField(default=0)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ["position", "id"]

    def __str__(self):
        return f"{self.session} · {self.title}"

    def as_dict(self):
        playback_parts = list(self.playback_parts.all())
        if playback_parts:
            grouped_steps = {}
            for part in playback_parts:
                step = grouped_steps.setdefault(
                    part.step_number,
                    {
                        "id": f"part-step-{part.step_number}",
                        "name": part.name,
                        "sectionIds": [],
                        "notesPerBeat": format_half_step_number(part.notes_per_beat),
                        "repeatCount": part.repeat_count,
                        "position": part.step_number,
                        "textAboveTable": part.text_above_table,
                        "textBelowTable": part.text_below_table,
                        "allowForAllUsers": part.allow_for_all_users,
                    },
                )
                if part.allow_for_all_users:
                    step["allowForAllUsers"] = True
                step["sectionIds"].extend(part.section_order or [part.section_id])
                for key, value in (
                    ("textAboveTable", part.text_above_table),
                    ("textBelowTable", part.text_below_table),
                ):
                    existing_texts = step[key].split("\n\n") if step[key] else []
                    if value and value not in existing_texts:
                        step[key] = "\n\n".join(filter(None, (step[key], value)))
            playback_sequence = list(grouped_steps.values())
        else:
            playback_sequence = [step.as_dict() for step in self.playback_sequence.all()]
        return {
            "id": self.id,
            "title": self.title,
            "description": self.description,
            "notes": self.notes,
            "lyrics": self.lyrics,
            "gamakam": self.gamakam,
            "autoSubnotes": self.auto_subnotes,
            "manualSubnotes": self.manual_subnotes,
            "importedHtml": self.imported_html,
            "sessionId": self.session_id,
            "talamId": self.talam_id,
            "talamBeats": self.talam.beats,
            "talamName": self.talam.name,
            "melakartaId": self.melakarta_id or (self.ragam.melakarta_id if self.ragam else None),
            "melakartaName": self.melakarta.name if self.melakarta else (
                self.ragam.melakarta.name if self.ragam else ""
            ),
            "melakartaNumber": (
                self.melakarta.number if self.melakarta
                else self.ragam.melakarta.number if self.ragam
                else None
            ),
            "ragamId": self.ragam_id,
            "ragamName": self.ragam.name if self.ragam else "",
            "composerName": self.composer.name if self.composer_id else "",
            "defaultBpm": self.default_bpm,
            "position": self.position,
            "ragamArohanam": self.ragam.arohanam if self.ragam else "",
            "ragamAvarohanam": self.ragam.avarohanam if self.ragam else "",
            "ragamDescription": self.ragam.description if self.ragam else "",
            "swaraIntervals": (
                self.ragam.melakarta.swara_intervals if self.ragam
                else self.melakarta.swara_intervals if self.melakarta
                else None
            ),
            "sections": [section.as_dict() for section in self.sections.all()],
            "playbackSequence": playback_sequence,
            "playbackParts": [part.as_dict() for part in self.playback_parts.all()],
            "noteDurationFixed": self.note_duration_fixed,            
            "repeatToCompleteTalam": self.repeat_to_complete_talam,
            "completeTalamWithEmptyNotes": self.complete_talam_with_empty_notes,
            "allowRagamChange": (
                self.session.allow_ragam_change or (
                    self.session.parent.allow_ragam_change if self.session.parent else False
                )
            ) if self.session else False,
        }


class ExerciseSection(models.Model):
    exercise = models.ForeignKey(Exercise, related_name="sections", on_delete=models.CASCADE)
    title = models.CharField(max_length=120)
    description = models.TextField(blank=True, default="")
    ragam = models.ForeignKey(
        Ragam,
        related_name="exercise_sections",
        null=True,
        blank=True,
        on_delete=models.PROTECT,
    )
    no_talam = models.BooleanField(
        default=False,
        help_text="Display each note in its own column and play this section without Talam beats.",
    )
    start_notes_gap = models.DecimalField(
        max_digits=5,
        decimal_places=1,
        default=Decimal("0.0"),
        validators=[validate_half_step_multiple],
        help_text="Number of note counts to wait before this section starts (multiples of 0.5). Repeats omit this gap.",
    )
    notes = models.TextField()
    lyrics = models.TextField(blank=True, default="")
    gamakam = models.TextField(blank=True, default="")
    auto_subnotes = models.TextField(blank=True, default="")
    manual_subnotes = models.TextField(blank=True, default="")
    position = models.PositiveIntegerField(default=0)

    class Meta:
        ordering = ["position", "id"]

    def __str__(self):
        return f"{self.exercise.title} · {self.title}"

    def as_dict(self):
        return {
            "id": self.id,
            "title": self.title,
            "description": self.description,
            "ragamId": self.ragam_id,
            "ragamName": self.ragam.name if self.ragam_id else "",
            "noTalam": self.no_talam,
            "startNotesGap": format_half_step_number(self.start_notes_gap),
            "swaraIntervals": (
                self.ragam.melakarta.swara_intervals if self.ragam_id else None
            ),
            "notes": self.notes,
            "lyrics": self.lyrics,
            "gamakam": self.gamakam,
            "autoSubnotes": self.auto_subnotes,
            "manualSubnotes": self.manual_subnotes,
            "position": self.position,
        }


class ExercisePlaybackStep(models.Model):
    exercise = models.ForeignKey(Exercise, related_name="playback_sequence", on_delete=models.CASCADE)
    section = models.ForeignKey(
        ExerciseSection,
        related_name="legacy_playback_steps",
        null=True,
        blank=True,
        on_delete=models.CASCADE,
    )
    sections = models.ManyToManyField(
        ExerciseSection,
        related_name="playback_steps",
        blank=True,
    )
    notes_per_beat = models.DecimalField(
        max_digits=4,
        decimal_places=1,
        default=Decimal("1.0"),
        validators=[validate_half_step_multiple],
    )
    repeat_count = models.PositiveSmallIntegerField(default=1)
    position = models.PositiveIntegerField(default=0)

    class Meta:
        ordering = ["position", "id"]

    def __str__(self):
        return f"{self.exercise.title} · {self.section.title} · {format_half_step_number(self.notes_per_beat)} per beat"

    def clean(self):
        super().clean()
        validate_half_step_multiple(self.notes_per_beat)
        npb = Decimal(str(self.notes_per_beat))
        if npb < Decimal("0.5") or npb > Decimal("8.0"):
            raise ValidationError({"notes_per_beat": "Choose between 0.5 and 8 notes per beat in multiples of 0.5."})
        if self.repeat_count < 1:
            raise ValidationError({"repeat_count": "Repeat count must be at least 1."})
        if self.section_id and self.exercise_id and self.section.exercise_id != self.exercise_id:
            raise ValidationError({"section": "The section must belong to this exercise."})

    def as_dict(self):
        return {
            "id": self.id,
            "sectionId": self.section_id,
            "sectionIds": list(self.sections.values_list("id", flat=True)) or (
                [self.section_id] if self.section_id else []
            ),
            "notesPerBeat": format_half_step_number(self.notes_per_beat),
            "repeatCount": self.repeat_count,
            "position": self.position,
        }


class ExercisePlaybackPart(models.Model):
    exercise = models.ForeignKey(Exercise, related_name="playback_parts", on_delete=models.CASCADE)
    name = models.CharField(max_length=120, blank=True, default="")
    step_number = models.PositiveIntegerField(default=1)
    position = models.PositiveIntegerField(default=0)
    section = models.ForeignKey(ExerciseSection, on_delete=models.CASCADE)
    section_order = models.JSONField(default=list, blank=True)
    notes_per_beat = models.DecimalField(
        max_digits=4,
        decimal_places=1,
        default=Decimal("1.0"),
        validators=[validate_half_step_multiple],
    )
    repeat_count = models.PositiveSmallIntegerField(default=1)
    text_above_table = models.TextField(
        blank=True,
        default="",
        help_text="Displayed immediately above this playback part's table.",
    )
    text_below_table = models.TextField(
        blank=True,
        default="",
        help_text="Displayed immediately below this playback part's table.",
    )
    allow_for_all_users = models.BooleanField(
        default=False,
        help_text="Allow all users to view and play this playback part without separate exercise access.",
    )

    class Meta:
        ordering = ["step_number", "position", "id"]

    def __str__(self):
        return f"{self.exercise.title} · Step {self.step_number} · {self.section.title}"

    def as_dict(self):
        return {
            "id": self.id,
            "name": self.name,
            "stepNumber": self.step_number,
            "position": self.position,
            "sectionId": self.section_id,
            "sectionTitle": self.section.title if self.section_id else "",
            "sectionOrder": list(self.section_order or []),
            "notesPerBeat": format_half_step_number(self.notes_per_beat),
            "repeatCount": self.repeat_count,
            "textAboveTable": self.text_above_table,
            "textBelowTable": self.text_below_table,
            "allowForAllUsers": self.allow_for_all_users,
        }

    def clean(self):
        super().clean()
        validate_half_step_multiple(self.notes_per_beat)
        npb = Decimal(str(self.notes_per_beat))
        if npb < Decimal("0.5") or npb > Decimal("8.0"):
            raise ValidationError({"notes_per_beat": "Choose between 0.5 and 8 notes per beat in multiples of 0.5."})
        if self.repeat_count < 1:
            raise ValidationError({"repeat_count": "Repeat count must be at least 1."})
        if self.section_id and self.exercise_id and self.section.exercise_id != self.exercise_id:
            raise ValidationError({"section": "The section must belong to this exercise."})


class Lesson(models.Model):
    """Legacy table retained so existing installations can migrate safely."""

    title = models.CharField(max_length=120)
    notes = models.TextField()
    talam_beats = models.PositiveIntegerField(default=8)
    note_duration_fixed = models.BooleanField(default=False)
    position = models.PositiveIntegerField(default=0)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ["position", "id"]

    def as_dict(self):
        return {
            "id": self.id,
            "title": self.title,
            "notes": self.notes,
            "talamBeats": self.talam_beats,
            "noteDurationFixed": self.note_duration_fixed,
        }


class PracticeRecording(models.Model):
    user = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        related_name="practice_recordings",
        null=True,
        blank=True,
        on_delete=models.CASCADE,
    )
    owner_key = models.UUIDField(null=True, blank=True)
    exercise = models.ForeignKey(
        Exercise,
        related_name="practice_recordings",
        on_delete=models.PROTECT,
    )
    exercise_title = models.CharField(max_length=120)
    audio = models.FileField(upload_to="practice-recordings/%Y/%m/")
    audio_content_type = models.CharField(max_length=100)
    settings = models.JSONField()
    listen_count = models.PositiveIntegerField(default=0)
    teacher_rating = models.PositiveSmallIntegerField(null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["-created_at", "-id"]
        indexes = [
            models.Index(
                fields=["owner_key", "exercise", "-created_at"],
                name="lessons_pr_owner__037a03_idx",
            ),
            models.Index(
                fields=["user", "exercise", "-created_at"],
                name="lessons_pr_user_ex_9a8d1c_idx",
            ),
        ]


class TeacherRecordingComment(models.Model):
    class Scope(models.TextChoices):
        TABLE = "table", "Table"
        ROW = "row", "Row"
        NOTE = "note", "Note"

    recording = models.ForeignKey(
        PracticeRecording,
        related_name="teacher_comments",
        on_delete=models.CASCADE,
    )
    teacher = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        related_name="recording_comments",
        on_delete=models.PROTECT,
    )
    scope = models.CharField(max_length=8, choices=Scope.choices)
    table_index = models.PositiveIntegerField()
    row_index = models.PositiveIntegerField(null=True, blank=True)
    note_index = models.PositiveIntegerField(null=True, blank=True)
    comment = models.TextField()
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["table_index", "row_index", "note_index", "created_at", "id"]

    def __str__(self):
        return f"{self.recording_id}: {self.scope} comment by {self.teacher_id}"


class UserProfile(models.Model):
    class Role(models.TextChoices):
        ADMIN = "admin", "Admin"
        TEACHER = "teacher", "Teacher"
        STUDENT = "student", "Student"

    class LearningMode(models.TextChoices):
        VOCAL = "vocal", "Vocal"
        INSTRUMENT = "instrument", "Instrument"

    user = models.OneToOneField(
        settings.AUTH_USER_MODEL,
        related_name="profile",
        on_delete=models.CASCADE,
    )
    email = models.EmailField(null=True, blank=True)
    role = models.CharField(max_length=10, choices=Role.choices, default=Role.STUDENT)
    parent_name = models.CharField(max_length=150, blank=True, default="")
    music_teacher_name = models.CharField(max_length=150, blank=True, default="")
    contact_number = models.CharField(max_length=40, blank=True, default="")
    address = models.TextField(blank=True, default="")
    instrument_name = models.CharField(max_length=120, blank=True, default="")
    default_shruthi = models.CharField(max_length=16, default="normal-G")
    default_instrument = models.CharField(max_length=24, default="veena")
    learning_mode = models.CharField(
        max_length=12,
        choices=LearningMode.choices,
        blank=True,
        default="",
    )
    account_expiry_date = models.DateField(
        null=True,
        blank=True,
        help_text="Account becomes inactive on or after this date (applies to students and teachers).",
    )

    def is_expired(self, today=None):
        if self.role == self.Role.ADMIN or not self.account_expiry_date:
            return False
        return (today or timezone.localdate()) >= self.account_expiry_date

    class Meta:
        constraints = [
            models.UniqueConstraint(
                Lower("email"),
                condition=Q(email__isnull=False),
                name="lessons_profile_email_ci_unique",
            ),
        ]
        ordering = ["user__email", "user__id"]

    def __str__(self):
        return self.email or self.user.get_username()

    def save(self, *args, **kwargs):
        self.email = self.email.strip().lower() if self.email else None
        if self.user_id and self.user.email != (self.email or ""):
            self.user.email = self.email or ""
            self.user.save(update_fields=["email"])
        super().save(*args, **kwargs)


class MusicClass(models.Model):
    name = models.CharField(max_length=120)
    teacher = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        related_name="teaching_music_classes",
        on_delete=models.PROTECT,
    )
    students = models.ManyToManyField(
        settings.AUTH_USER_MODEL,
        related_name="music_classes",
        blank=True,
    )
    created_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        related_name="created_music_classes",
        on_delete=models.PROTECT,
    )
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["name", "id"]

    def __str__(self):
        return self.name


class ClassHomework(models.Model):
    music_class = models.ForeignKey(
        MusicClass,
        related_name="homeworks",
        on_delete=models.CASCADE,
    )
    title = models.CharField(max_length=120)
    description = models.TextField(blank=True, default="")
    due_date = models.DateField(null=True, blank=True)
    exercise = models.ForeignKey(
        Exercise,
        related_name="class_homeworks",
        null=True,
        blank=True,
        on_delete=models.SET_NULL,
    )
    part_key = models.CharField(max_length=64, blank=True, default="")
    part_label = models.CharField(max_length=180, blank=True, default="")
    created_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        related_name="created_class_homeworks",
        on_delete=models.PROTECT,
    )
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["due_date", "-created_at", "id"]

    def __str__(self):
        return f"{self.music_class}: {self.title}"


class HomeworkCompletion(models.Model):
    homework = models.ForeignKey(
        ClassHomework,
        related_name="completions",
        on_delete=models.CASCADE,
    )
    student = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        related_name="homework_completions",
        on_delete=models.CASCADE,
    )
    completed_at = models.DateTimeField(null=True, blank=True)
    note = models.TextField(blank=True, default="")
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ["student__email", "student__id"]
        constraints = [
            models.UniqueConstraint(
                fields=["homework", "student"],
                name="lessons_homework_student_unique",
            ),
        ]


class StudentExerciseAccess(models.Model):
    class Status(models.TextChoices):
        PENDING = "pending", "Pending"
        APPROVED = "approved", "Approved"
        REJECTED = "rejected", "Rejected"

    class VerificationStatus(models.TextChoices):
        PENDING = "pending", "Pending"
        AGREED = "agreed", "Agreed"
        MORE_PRACTICE = "more_practice", "More practice required"

    student = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        related_name="exercise_accesses",
        on_delete=models.CASCADE,
    )
    exercise = models.ForeignKey(
        Exercise,
        related_name="student_accesses",
        on_delete=models.CASCADE,
    )
    status = models.CharField(
        max_length=16,
        choices=Status.choices,
        default=Status.PENDING,
    )
    requested_at = models.DateTimeField(auto_now_add=True)
    previous_lesson_note = models.TextField(blank=True, default="")
    reviewed_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        related_name="reviewed_exercise_accesses",
        null=True,
        blank=True,
        on_delete=models.SET_NULL,
    )
    reviewed_at = models.DateTimeField(null=True, blank=True)
    play_all_sections_with_talam = models.BooleanField(default=False)
    play_all_sections_with_talam_status = models.CharField(
        max_length=16,
        choices=VerificationStatus.choices,
        default=VerificationStatus.PENDING,
    )
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ["exercise__position", "exercise__id", "student__id"]
        constraints = [
            models.UniqueConstraint(
                fields=["student", "exercise"],
                name="lessons_student_exercise_unique",
            ),
        ]

    def __str__(self):
        return f"{self.student_id} ? {self.exercise_id} ({self.status})"


class StudentExercisePartProgress(models.Model):
    access = models.ForeignKey(
        StudentExerciseAccess,
        related_name="part_progresses",
        on_delete=models.CASCADE,
    )
    part_key = models.CharField(max_length=64)
    part_label = models.CharField(max_length=180, blank=True, default="")
    listen_count = models.PositiveIntegerField(default=0)
    understood = models.BooleanField(default=False)
    understood_status = models.CharField(
        max_length=16,
        choices=StudentExerciseAccess.VerificationStatus.choices,
        default=StudentExerciseAccess.VerificationStatus.PENDING,
    )
    memorised = models.BooleanField(default=False)
    memorised_status = models.CharField(
        max_length=16,
        choices=StudentExerciseAccess.VerificationStatus.choices,
        default=StudentExerciseAccess.VerificationStatus.PENDING,
    )
    sing_with_talam = models.BooleanField(default=False)
    sing_with_talam_status = models.CharField(
        max_length=16,
        choices=StudentExerciseAccess.VerificationStatus.choices,
        default=StudentExerciseAccess.VerificationStatus.PENDING,
    )
    play_instrument_with_beat = models.BooleanField(default=False)
    play_instrument_with_beat_status = models.CharField(
        max_length=16,
        choices=StudentExerciseAccess.VerificationStatus.choices,
        default=StudentExerciseAccess.VerificationStatus.PENDING,
    )
    recorded_and_sent = models.BooleanField(default=False)
    recorded_and_sent_status = models.CharField(
        max_length=16,
        choices=StudentExerciseAccess.VerificationStatus.choices,
        default=StudentExerciseAccess.VerificationStatus.PENDING,
    )
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ["id"]
        constraints = [
            models.UniqueConstraint(
                fields=["access", "part_key"],
                name="lessons_student_exercise_part_unique",
            ),
        ]

    def __str__(self):
        return f"{self.access_id} ? {self.part_key}"


class TermsAndCondition(models.Model):
    title = models.CharField(max_length=200)
    content = models.TextField(blank=True, default="")
    is_active = models.BooleanField(default=True)
    position = models.PositiveIntegerField(default=0)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ["position", "id"]
        verbose_name = "Terms and condition"
        verbose_name_plural = "Terms and conditions"

    def __str__(self):
        return self.title

    def as_dict(self):
        return {
            "id": self.id,
            "title": self.title,
            "content": self.content,
        }


class CarnaticExamBoard(models.Model):
    name = models.CharField(max_length=150, unique=True)
    short_name = models.CharField(max_length=40, blank=True, default="")
    description = models.TextField(blank=True, default="")
    position = models.PositiveIntegerField(default=0)
    is_active = models.BooleanField(default=True)

    class Meta:
        ordering = ["position", "name", "id"]
        verbose_name = "Carnatic exam board"
        verbose_name_plural = "Carnatic exam boards"

    def __str__(self):
        return self.short_name or self.name


class CarnaticExamLevel(models.Model):
    board = models.ForeignKey(
        CarnaticExamBoard,
        related_name="levels",
        on_delete=models.CASCADE,
    )
    name = models.CharField(max_length=120)
    description = models.TextField(blank=True, default="")
    position = models.PositiveIntegerField(default=0)
    is_active = models.BooleanField(default=True)

    class Meta:
        ordering = ["position", "name", "id"]
        constraints = [
            models.UniqueConstraint(
                fields=["board", "name"],
                name="les_exam_lvl_board_name_uniq",
            ),
        ]

    def __str__(self):
        return f"{self.board.short_name or self.board.name} · {self.name}"


class CarnaticExamTopic(models.Model):
    level = models.ForeignKey(
        CarnaticExamLevel,
        related_name="topics",
        on_delete=models.CASCADE,
    )
    title = models.CharField(max_length=160)
    description = models.TextField(blank=True, default="")
    position = models.PositiveIntegerField(default=0)
    is_active = models.BooleanField(default=True)

    class Meta:
        ordering = ["position", "title", "id"]
        constraints = [
            models.UniqueConstraint(
                fields=["level", "title"],
                name="les_exam_topic_lvl_title_uniq",
            ),
        ]

    def __str__(self):
        return f"{self.level} · {self.title}"


class CarnaticExamPaper(models.Model):
    level = models.ForeignKey(
        CarnaticExamLevel,
        related_name="papers",
        on_delete=models.CASCADE,
    )
    title = models.CharField(max_length=160)
    year = models.CharField(max_length=20, blank=True, default="")
    instructions = models.TextField(blank=True, default="")
    duration_minutes = models.PositiveSmallIntegerField(default=0)
    position = models.PositiveIntegerField(default=0)
    is_active = models.BooleanField(default=True)

    class Meta:
        ordering = ["position", "title", "id"]
        constraints = [
            models.UniqueConstraint(
                fields=["level", "title"],
                name="les_exam_paper_lvl_title_uniq",
            ),
        ]

    def __str__(self):
        return f"{self.level} · {self.title}"


class CarnaticExamQuestion(models.Model):
    class QuestionType(models.TextChoices):
        MULTIPLE_CHOICE = "multiple_choice", "Multiple choice"
        TRUE_FALSE = "true_false", "True or false"
        SHORT_ANSWER = "short_answer", "Short answer"

    topic = models.ForeignKey(
        CarnaticExamTopic,
        related_name="questions",
        null=True,
        blank=True,
        on_delete=models.CASCADE,
    )
    paper = models.ForeignKey(
        CarnaticExamPaper,
        related_name="questions",
        null=True,
        blank=True,
        on_delete=models.CASCADE,
    )
    question_type = models.CharField(max_length=24, choices=QuestionType.choices)
    prompt = models.TextField()
    options = models.JSONField(
        default=list,
        blank=True,
        help_text='For multiple choice, enter at least two choices as a JSON list, e.g. ["Sa", "Ri"].',
    )
    correct_answer = models.TextField()
    explanation = models.TextField(blank=True, default="")
    position = models.PositiveIntegerField(default=0)
    is_active = models.BooleanField(default=True)

    class Meta:
        ordering = ["position", "id"]

    def __str__(self):
        return self.prompt[:80]

    def clean(self):
        super().clean()
        if not self.topic_id and not self.paper_id:
            raise ValidationError("A question must belong to a syllabus topic or model paper.")
        if self.topic_id and self.paper_id and self.topic.level_id != self.paper.level_id:
            raise ValidationError({"paper": "The topic and paper must belong to the same exam level."})

        answer = self.correct_answer.strip().casefold()
        if not answer:
            raise ValidationError({"correct_answer": "Enter the correct answer."})
        if self.question_type == self.QuestionType.MULTIPLE_CHOICE:
            if not isinstance(self.options, list) or len(self.options) < 2:
                raise ValidationError({"options": "Enter at least two answer choices as a JSON list."})
            choices = [str(option).strip() for option in self.options]
            if any(not choice for choice in choices):
                raise ValidationError({"options": "Answer choices cannot be blank."})
            if answer not in {choice.casefold() for choice in choices}:
                raise ValidationError({"correct_answer": "The correct answer must match one of the choices."})
        elif self.question_type == self.QuestionType.TRUE_FALSE:
            if answer not in {"true", "false"}:
                raise ValidationError({"correct_answer": "Enter True or False."})

    def answer_is_correct(self, answer):
        normalize = lambda value: " ".join(str(value).strip().casefold().split())
        return normalize(answer) == normalize(self.correct_answer)
