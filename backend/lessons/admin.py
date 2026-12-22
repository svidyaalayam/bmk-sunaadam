import json

from django.contrib import admin, messages
from django.http import HttpResponse, JsonResponse
from django import forms
from django.contrib.auth import get_user_model
from django.contrib.auth.admin import UserAdmin
from django.contrib.auth.models import User
from django.forms.utils import flatatt
from django.shortcuts import redirect, render
from django.urls import path, reverse
from django.utils.html import format_html, format_html_join

from .models import (
    Composer,
    Exercise,
    ExercisePlaybackPart,
    ExerciseSection,
    ClassHomework,
    CarnaticExamBoard,
    CarnaticExamLevel,
    CarnaticExamPaper,
    CarnaticExamQuestion,
    CarnaticExamTopic,
    HomeworkCompletion,
    Lesson,
    Melakarta,
    MusicClass,
    Ragam,
    RagamSubnotePattern,
    Session,
    Talam,
    TeacherRecordingComment,
    TermsAndCondition,
    UserProfile,
    format_half_step_number,
)


class UserProfileInline(admin.StackedInline):
    model = UserProfile
    can_delete = False
    extra = 1
    max_num = 1
    fields = (
        "email",
        "role",
        "parent_name",
        "music_teacher_name",
        "contact_number",
        "address",
        "learning_mode",
        "instrument_name",
        "default_shruthi",
        "default_instrument",
        "account_expiry_date",
    )


class SunaadamUserAdmin(UserAdmin):
    inlines = [UserProfileInline]
    list_display = (
        "username",
        "email",
        "first_name",
        "last_name",
        "profile_role",
        "profile_expiry_date",
        "is_active",
        "is_staff",
    )
    list_filter = ("profile__role", "is_staff", "is_superuser", "is_active")
    search_fields = ("username", "email", "first_name", "last_name", "profile__email")

    @admin.display(description="Role")
    def profile_role(self, obj):
        return getattr(getattr(obj, "profile", None), "role", "")

    @admin.display(description="Expiry date")
    def profile_expiry_date(self, obj):
        return getattr(getattr(obj, "profile", None), "account_expiry_date", None)


admin.site.unregister(User)
admin.site.register(get_user_model(), SunaadamUserAdmin)


@admin.register(MusicClass)
class MusicClassAdmin(admin.ModelAdmin):
    list_display = ("name", "teacher", "created_at")
    list_filter = ("teacher",)
    search_fields = ("name", "teacher__email", "students__email")
    filter_horizontal = ("students",)
    autocomplete_fields = ("teacher", "created_by")


@admin.register(ClassHomework)
class ClassHomeworkAdmin(admin.ModelAdmin):
    list_display = ("title", "music_class", "due_date", "created_by", "created_at")
    list_filter = ("music_class", "due_date")
    search_fields = ("title", "description", "music_class__name")
    autocomplete_fields = ("music_class", "created_by")


@admin.register(HomeworkCompletion)
class HomeworkCompletionAdmin(admin.ModelAdmin):
    list_display = ("homework", "student", "completed_at", "updated_at")
    list_filter = ("completed_at",)
    search_fields = ("homework__title", "student__email", "note")
    autocomplete_fields = ("homework", "student")


@admin.register(TeacherRecordingComment)
class TeacherRecordingCommentAdmin(admin.ModelAdmin):
    list_display = ("recording", "teacher", "scope", "table_index", "row_index", "note_index", "created_at")
    list_filter = ("scope", "created_at")
    search_fields = ("comment", "teacher__email", "recording__user__email")
    autocomplete_fields = ("teacher",)
    raw_id_fields = ("recording",)


class ExerciseSectionInline(admin.StackedInline):
    model = ExerciseSection
    extra = 1
    ordering = ("position",)
    autocomplete_fields = ("ragam",)
    fields = (
        "title",
        "description",
        "ragam",
        "no_talam",
        "start_notes_gap",
        "notes",
        "lyrics",
        "gamakam",
        "auto_subnotes",
        "manual_subnotes",
        "position",
    )

    def formfield_for_dbfield(self, db_field, request, **kwargs):
        formfield = super().formfield_for_dbfield(db_field, request, **kwargs)
        if db_field.name == "start_notes_gap" and formfield:
            formfield.widget.attrs["step"] = "0.5"
            formfield.widget.attrs["min"] = "0"
        return formfield

    def formfield_for_foreignkey(self, db_field, request, **kwargs):
        if db_field.name == "ragam":
            kwargs["help_text"] = (
                "Used when the Exercise Ragam Name is None; choose the Ragam for this section."
            )
        return super().formfield_for_foreignkey(db_field, request, **kwargs)


class SectionSequenceWidget(forms.TextInput):
    def __init__(self, choices=(), *args, **kwargs):
        self.section_choices = choices
        super().__init__(*args, **kwargs)

    def render(self, name, value, attrs=None, renderer=None):
        attrs = attrs or {}
        attrs["class"] = f"{attrs.get('class', '')} sequence-input".strip()
        attrs["value"] = value or ""
        options = format_html_join(
            "",
            '<option value="{0}">{0}</option>',
            ((title,) for title in self.section_choices),
        )
        return format_html(
            '<input type="text" name="{0}"{1}>'
            '<select class="section-picker" onchange="'
            "const input=this.parentElement.querySelector('.sequence-input');"
            "if(this.value){{input.value=input.value ? input.value + ', ' + this.value : this.value;}}"
            "this.selectedIndex=0;"
            '"><option value="">Add a section…</option>{2}</select>',
            name,
            flatatt(attrs),
            options,
        )


class ExercisePlaybackPartForm(forms.ModelForm):
    section_order = forms.CharField(
        label="Sections (in order)",
        required=False,
        help_text="Enter section titles separated by commas. Repeated titles are allowed.",
    )

    class Meta:
        model = ExercisePlaybackPart
        fields = (
            "name",
            "step_number",
            "position",
            "section_order",
            "notes_per_beat",
            "repeat_count",
            "text_above_table",
            "text_below_table",
            "allow_for_all_users",
        )
        widgets = {
            "notes_per_beat": forms.NumberInput(attrs={"step": "0.5", "min": "0.5", "max": "8"}),
            "text_above_table": forms.Textarea(attrs={"rows": 2}),
            "text_below_table": forms.Textarea(attrs={"rows": 2}),
        }

    def __init__(self, *args, **kwargs):
        parent_exercise = kwargs.pop("parent_exercise", None)
        super().__init__(*args, **kwargs)
        exercise = (
            Exercise.objects.filter(id=self.instance.exercise_id).first()
            if self.instance.exercise_id
            else parent_exercise
        )
        self.set_parent_exercise(exercise)

    def set_parent_exercise(self, exercise):
        sections = exercise.sections.all() if exercise else ExerciseSection.objects.none()
        self.section_choices = {section.title.strip().lower(): section.id for section in sections}
        self.fields["section_order"].widget = SectionSequenceWidget(
            [section.title for section in sections],
        )
        if self.instance.pk and not self.is_bound:
            ids = self.instance.section_order or ([self.instance.section_id] if self.instance.section_id else [])
            titles = {section.id: section.title for section in sections}
            self.initial["section_order"] = ", ".join(
                titles[section_id] for section_id in ids if section_id in titles
            )

    def clean_section_order(self):
        value = self.cleaned_data.get("section_order", "")
        titles = [title.strip() for title in value.split(",") if title.strip()]
        section_ids = [self.section_choices.get(title.lower()) for title in titles]
        if not titles or any(section_id is None for section_id in section_ids):
            valid = ", ".join(sorted(self.section_choices))
            raise forms.ValidationError(f"Use section titles from this exercise: {valid}.")
        return section_ids

    def save(self, commit=True):
        instance = super().save(commit=False)
        instance.section_order = self.cleaned_data["section_order"]
        instance.section_id = instance.section_order[0]
        if commit:
            instance.save()
        return instance


class ExercisePlaybackPartInline(admin.TabularInline):
    model = ExercisePlaybackPart
    form = ExercisePlaybackPartForm
    extra = 1
    ordering = ("step_number", "position")
    fields = (
        "name",
        "step_number",
        "position",
        "section_order",
        "notes_per_beat",
        "repeat_count",
        "text_above_table",
        "text_below_table",
        "allow_for_all_users",
    )

    def get_formset(self, request, obj=None, **kwargs):
        base_formset = super().get_formset(request, obj, **kwargs)

        class ExercisePlaybackPartFormSet(base_formset):
            def _construct_form(self, index, **form_kwargs):
                form = super()._construct_form(index, **form_kwargs)
                form.set_parent_exercise(obj)
                return form

        return ExercisePlaybackPartFormSet


@admin.register(Session)
class SessionAdmin(admin.ModelAdmin):
    list_display = ("name", "parent", "allow_ragam_change", "position")
    list_filter = ("parent", "allow_ragam_change")
    search_fields = ("name",)
    ordering = ("position", "name")


@admin.register(Talam)
class TalamAdmin(admin.ModelAdmin):
    list_display = ("name", "beats", "cycles_per_row", "beat_groups", "beat_numbers")
    search_fields = ("name",)
    ordering = ("name",)


@admin.register(Melakarta)
class MelakartaAdmin(admin.ModelAdmin):
    list_display = ("number", "name", "swara_summary")
    search_fields = ("name",)
    ordering = ("number",)
    readonly_fields = ("swara_summary",)

    @admin.display(description="Intervals")
    def swara_summary(self, obj):
        return " ".join(f"{key}:{value}" for key, value in obj.swara_intervals.items())


class RagamSubnotePatternInline(admin.TabularInline):
    model = RagamSubnotePattern
    extra = 1
    ordering = ("position", "id")
    fields = ("notes", "subnotes", "position")


@admin.register(Ragam)
class RagamAdmin(admin.ModelAdmin):
    list_display = ("name", "melakarta", "arohanam", "avarohanam")
    list_filter = ("melakarta",)
    search_fields = ("name", "description", "melakarta__name")
    autocomplete_fields = ("melakarta",)
    inlines = (RagamSubnotePatternInline,)
    fields = (
        "name",
        "melakarta",
        "arohanam",
        "avarohanam",
        "arohanam_subnotes_40_bpm",
        "arohanam_subnotes_80_bpm",
        "arohanam_subnotes_120_bpm",
        "arohanam_subnotes_160_bpm",
        "avarohanam_subnotes_40_bpm",
        "avarohanam_subnotes_80_bpm",
        "avarohanam_subnotes_120_bpm",
        "avarohanam_subnotes_160_bpm",
        "description",
    )
    ordering = ("melakarta__number", "name")


def _exercise_to_export_dict(exercise):
    """Serialize an exercise to a portable dict (names instead of IDs for FK refs)."""
    sections = list(exercise.sections.order_by("position", "id"))
    section_id_to_title = {s.id: s.title for s in sections}

    playback_parts = []
    for part in exercise.playback_parts.order_by("step_number", "position"):
        order_titles = [
            section_id_to_title.get(sid, "") for sid in (part.section_order or [part.section_id])
        ]
        playback_parts.append({
            "name": part.name,
            "step_number": part.step_number,
            "position": part.position,
            "section_order_titles": order_titles,
            "notes_per_beat": format_half_step_number(part.notes_per_beat),
            "repeat_count": part.repeat_count,
            "text_above_table": part.text_above_table,
            "text_below_table": part.text_below_table,
            "allow_for_all_users": part.allow_for_all_users,
        })

    return {
        "_export_version": 1,
        "title": exercise.title,
        "description": exercise.description,
        "notes": exercise.notes,
        "lyrics": exercise.lyrics,
        "gamakam": exercise.gamakam,
        "auto_subnotes": exercise.auto_subnotes,
        "manual_subnotes": exercise.manual_subnotes,
        "imported_html": exercise.imported_html,
        "position": exercise.position,
        "note_duration_fixed": exercise.note_duration_fixed,
        "repeat_to_complete_talam": exercise.repeat_to_complete_talam,
        "complete_talam_with_empty_notes": exercise.complete_talam_with_empty_notes,
        "default_bpm": exercise.default_bpm,
        "composer_name": exercise.composer.name if exercise.composer_id else None,
        "session_name": exercise.session.name,
        "talam_name": exercise.talam.name,
        "ragam_name": exercise.ragam.name if exercise.ragam else None,
        "sections": [
            {
                "title": s.title,
                "description": s.description,
                "ragam_name": s.ragam.name if s.ragam_id else None,
                "no_talam": s.no_talam,
                "start_notes_gap": format_half_step_number(s.start_notes_gap),
                "notes": s.notes,
                "lyrics": s.lyrics,
                "gamakam": s.gamakam,
                "auto_subnotes": s.auto_subnotes,
                "manual_subnotes": s.manual_subnotes,
                "position": s.position,
            }
            for s in sections
        ],
        "playback_parts": playback_parts,
    }


def _import_exercise_from_dict(data):
    """
    Create a new Exercise (plus sections & playback parts) from an exported dict.
    Raises ValueError with a descriptive message if anything cannot be resolved.
    """
    version = data.get("_export_version", 0)
    if version != 1:
        raise ValueError(f"Unsupported export version: {version!r}. Expected 1.")

    # Resolve FK relations by name
    session_name = data.get("session_name", "")
    talam_name = data.get("talam_name", "")
    ragam_name = data.get("ragam_name")
    composer_name = str(data.get("composer_name") or "").strip()

    try:
        session = Session.objects.get(name=session_name)
    except Session.DoesNotExist:
        raise ValueError(f"Session '{session_name}' not found. Create it first.")
    except Session.MultipleObjectsReturned:
        raise ValueError(f"Multiple sessions named '{session_name}'. Cannot resolve automatically.")

    try:
        talam = Talam.objects.get(name=talam_name)
    except Talam.DoesNotExist:
        raise ValueError(f"Talam '{talam_name}' not found. Create it first.")

    ragam = None
    if ragam_name:
        try:
            ragam = Ragam.objects.get(name=ragam_name)
        except Ragam.DoesNotExist:
            raise ValueError(f"Ragam '{ragam_name}' not found. Create it first.")

    composer = Composer.objects.filter(name=composer_name).first() if composer_name else None

    exercise = Exercise.objects.create(
        title=data.get("title", "Imported Exercise"),
        description=data.get("description", ""),
        notes=data.get("notes", ""),
        lyrics=data.get("lyrics", ""),
        gamakam=data.get("gamakam", ""),
        auto_subnotes=data.get("auto_subnotes", ""),
        manual_subnotes=data.get("manual_subnotes") or data.get("subnotes", ""),
        imported_html=data.get("imported_html", ""),
        position=data.get("position", 0),
        note_duration_fixed=data.get("note_duration_fixed", False),
        repeat_to_complete_talam=data.get("repeat_to_complete_talam", True),
        complete_talam_with_empty_notes=data.get("complete_talam_with_empty_notes", False),
        default_bpm=data.get("default_bpm"),
        session=session,
        talam=talam,
        ragam=ragam,
        composer=composer,
    )

    # Create sections and build title→id map for playback parts
    section_title_to_id = {}
    for sec_data in data.get("sections", []):
        section_ragam_name = sec_data.get("ragam_name")
        section_ragam = None
        if section_ragam_name:
            try:
                section_ragam = Ragam.objects.get(name=section_ragam_name)
            except Ragam.DoesNotExist:
                raise ValueError(f"Ragam '{section_ragam_name}' not found. Create it first.")
        sec = ExerciseSection.objects.create(
            exercise=exercise,
            title=sec_data.get("title", ""),
            description=sec_data.get("description", ""),
            ragam=section_ragam,
            no_talam=sec_data.get("no_talam", False),
            start_notes_gap=sec_data.get("start_notes_gap", 0),
            notes=sec_data.get("notes", ""),
            lyrics=sec_data.get("lyrics", ""),
            gamakam=sec_data.get("gamakam", ""),
            auto_subnotes=sec_data.get("auto_subnotes", ""),
            manual_subnotes=sec_data.get("manual_subnotes") or sec_data.get("subnotes", ""),
            position=sec_data.get("position", 0),
        )
        section_title_to_id[sec.title.strip().lower()] = sec.id

    # Create playback parts
    for part_data in data.get("playback_parts", []):
        order_titles = part_data.get("section_order_titles", [])
        order_ids = []
        for title in order_titles:
            sid = section_title_to_id.get(title.strip().lower())
            if sid is None:
                raise ValueError(
                    f"Playback part references section '{title}' which does not exist in this exercise."
                )
            order_ids.append(sid)

        first_section_id = order_ids[0] if order_ids else None
        if first_section_id is None:
            continue  # skip parts with no valid section reference

        ExercisePlaybackPart.objects.create(
            exercise=exercise,
            name=part_data.get("name", ""),
            step_number=part_data.get("step_number", 1),
            position=part_data.get("position", 0),
            section_id=first_section_id,
            section_order=order_ids,
            notes_per_beat=part_data.get("notes_per_beat", 1),
            repeat_count=part_data.get("repeat_count", 1),
            text_above_table=part_data.get("text_above_table", ""),
            text_below_table=part_data.get("text_below_table", ""),
            allow_for_all_users=bool(part_data.get("allow_for_all_users", False)),
        )

    return exercise


@admin.register(Exercise)
class ExerciseAdmin(admin.ModelAdmin):
    list_display = ("title", "session", "talam", "ragam", "composer", "default_bpm", "repeat_to_complete_talam", "complete_talam_with_empty_notes", "note_duration_fixed", "position")
    list_filter = ("session", "talam", "ragam", "composer", "repeat_to_complete_talam", "complete_talam_with_empty_notes", "note_duration_fixed")
    search_fields = ("title", "description", "notes", "session__name")
    autocomplete_fields = ("session", "talam", "composer")
    exclude = ("melakarta",)
    inlines = (ExerciseSectionInline, ExercisePlaybackPartInline)
    ordering = ("session", "position", "title")

    def formfield_for_dbfield(self, db_field, request, **kwargs):
        formfield = super().formfield_for_dbfield(db_field, request, **kwargs)
        if db_field.name == "start_notes_gap" and formfield:
            formfield.widget.attrs["step"] = "0.5"
            formfield.widget.attrs["min"] = "0"
        elif db_field.name == "default_bpm" and formfield:
            formfield.widget.attrs["min"] = "20"
            formfield.widget.attrs["max"] = "300"
        return formfield

    def formfield_for_foreignkey(self, db_field, request, **kwargs):
        if db_field.name == "ragam":
            kwargs["empty_label"] = "None"
            kwargs["label"] = "Ragam Name"
            kwargs["help_text"] = (
                "Choose None for a Ragamalika; users can select a different Ragam for each session."
            )
        return super().formfield_for_foreignkey(db_field, request, **kwargs)

    # ------------------------------------------------------------------ #
    # Custom URLs                                                          #
    # ------------------------------------------------------------------ #
    def get_urls(self):
        custom = [
            path(
                "<int:pk>/export/",
                self.admin_site.admin_view(self.export_view),
                name="exercise-export",
            ),
            path(
                "import/",
                self.admin_site.admin_view(self.import_view),
                name="exercise-import",
            ),
        ]
        return custom + super().get_urls()

    # ------------------------------------------------------------------ #
    # Export view                                                          #
    # ------------------------------------------------------------------ #
    def export_view(self, request, pk):
        try:
            exercise = Exercise.objects.get(pk=pk)
        except Exercise.DoesNotExist:
            messages.error(request, "Exercise not found.")
            return redirect(reverse("admin:lessons_exercise_changelist"))

        payload = _exercise_to_export_dict(exercise)
        filename = f"exercise_{pk}_{exercise.title[:40].replace(' ', '_')}.json"
        response = HttpResponse(
            json.dumps(payload, indent=2, ensure_ascii=False),
            content_type="application/json",
        )
        response["Content-Disposition"] = f'attachment; filename="{filename}"'
        return response

    # ------------------------------------------------------------------ #
    # Import view                                                          #
    # ------------------------------------------------------------------ #
    def import_view(self, request):
        context = {
            **self.admin_site.each_context(request),
            "title": "Import Exercise",
            "error": None,
        }

        if request.method == "POST":
            uploaded = request.FILES.get("json_file")
            if not uploaded:
                context["error"] = "No file was uploaded."
                return render(request, "admin/lessons/exercise/import_exercise.html", context)

            try:
                raw = uploaded.read().decode("utf-8")
                data = json.loads(raw)
            except (UnicodeDecodeError, json.JSONDecodeError) as exc:
                context["error"] = f"Could not parse JSON file: {exc}"
                return render(request, "admin/lessons/exercise/import_exercise.html", context)

            try:
                exercise = _import_exercise_from_dict(data)
            except ValueError as exc:
                context["error"] = str(exc)
                return render(request, "admin/lessons/exercise/import_exercise.html", context)

            messages.success(
                request,
                f"Exercise '{exercise.title}' imported successfully (ID {exercise.pk}).",
            )
            return redirect(reverse("admin:lessons_exercise_change", args=[exercise.pk]))

        return render(request, "admin/lessons/exercise/import_exercise.html", context)


@admin.register(Composer)
class ComposerAdmin(admin.ModelAdmin):
    list_display = ("name",)
    search_fields = ("name",)
    ordering = ("name",)


@admin.register(Lesson)
class LegacyLessonAdmin(admin.ModelAdmin):
    list_display = ("title", "talam_beats", "note_duration_fixed")
    search_fields = ("title", "notes")


@admin.register(TermsAndCondition)
class TermsAndConditionAdmin(admin.ModelAdmin):
    list_display = ("title", "is_active", "position", "updated_at")
    list_editable = ("is_active", "position")
    list_filter = ("is_active",)
    search_fields = ("title", "content")


class CarnaticExamLevelInline(admin.TabularInline):
    model = CarnaticExamLevel
    extra = 0
    show_change_link = True


class CarnaticExamTopicInline(admin.TabularInline):
    model = CarnaticExamTopic
    extra = 0
    show_change_link = True


class CarnaticExamPaperInline(admin.TabularInline):
    model = CarnaticExamPaper
    extra = 0
    show_change_link = True


class CarnaticExamQuestionInline(admin.TabularInline):
    model = CarnaticExamQuestion
    fields = (
        "question_type",
        "prompt",
        "options",
        "correct_answer",
        "explanation",
        "position",
        "is_active",
    )
    extra = 0


class CarnaticExamTopicQuestionInline(CarnaticExamQuestionInline):
    fk_name = "topic"


class CarnaticExamPaperQuestionInline(CarnaticExamQuestionInline):
    fk_name = "paper"


@admin.register(CarnaticExamBoard)
class CarnaticExamBoardAdmin(admin.ModelAdmin):
    list_display = ("name", "short_name", "position", "is_active")
    list_editable = ("position", "is_active")
    list_filter = ("is_active",)
    search_fields = ("name", "short_name", "description")
    inlines = (CarnaticExamLevelInline,)
    ordering = ("position", "name")


@admin.register(CarnaticExamLevel)
class CarnaticExamLevelAdmin(admin.ModelAdmin):
    list_display = ("name", "board", "position", "is_active")
    list_filter = ("board", "is_active")
    search_fields = ("name", "board__name", "board__short_name")
    autocomplete_fields = ("board",)
    inlines = (CarnaticExamTopicInline, CarnaticExamPaperInline)
    ordering = ("board", "position", "name")


@admin.register(CarnaticExamTopic)
class CarnaticExamTopicAdmin(admin.ModelAdmin):
    list_display = ("title", "level", "position", "is_active")
    list_filter = ("level__board", "level", "is_active")
    search_fields = ("title", "level__name", "level__board__name")
    autocomplete_fields = ("level",)
    inlines = (CarnaticExamTopicQuestionInline,)
    ordering = ("level", "position", "title")


@admin.register(CarnaticExamPaper)
class CarnaticExamPaperAdmin(admin.ModelAdmin):
    list_display = ("title", "level", "year", "duration_minutes", "position", "is_active")
    list_filter = ("level__board", "level", "is_active")
    search_fields = ("title", "year", "level__name", "level__board__name")
    autocomplete_fields = ("level",)
    inlines = (CarnaticExamPaperQuestionInline,)
    ordering = ("level", "position", "title")


@admin.register(CarnaticExamQuestion)
class CarnaticExamQuestionAdmin(admin.ModelAdmin):
    list_display = ("prompt", "question_type", "topic", "paper", "position", "is_active")
    list_filter = ("question_type", "is_active", "topic__level__board", "paper__level__board")
    search_fields = ("prompt", "correct_answer", "topic__title", "paper__title")
    autocomplete_fields = ("topic", "paper")
