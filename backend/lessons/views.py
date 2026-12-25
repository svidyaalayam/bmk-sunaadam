import json
from datetime import date
from decimal import Decimal, InvalidOperation
from uuid import UUID

from django.contrib.auth import get_user_model, logout
from django.core.exceptions import ValidationError
from .authentication import _inactive_account_message, enforce_account_active
from django.db import transaction
from django.db.models import Count, F, Prefetch, Q, Sum
from django.http import FileResponse, JsonResponse
from django.utils import timezone
from django.views.decorators.csrf import csrf_exempt

from .models import (
    CarnaticExamBoard,
    CarnaticExamLevel,
    CarnaticExamPaper,
    CarnaticExamQuestion,
    CarnaticExamTopic,
    ClassHomework,
    Composer,
    Exercise,
    ExercisePlaybackPart,
    ExerciseSection,
    HomeworkCompletion,
    Lesson,
    Melakarta,
    MusicClass,
    PracticeRecording,
    Ragam,
    Session,
    StudentExerciseAccess,
    StudentExercisePartProgress,
    Talam,
    TeacherRecordingComment,
    UserProfile,
)


MAX_PRACTICE_RECORDING_BYTES = 100 * 1024 * 1024
MAX_RECORDING_SETTINGS_BYTES = 4 * 1024 * 1024
PRACTICE_AUDIO_TYPES = {
    "audio/webm": ".webm",
    "audio/ogg": ".ogg",
    "audio/mp4": ".m4a",
    "audio/wav": ".wav",
    "audio/mpeg": ".mp3",
}


def recording_owner_key(request):
    try:
        return UUID(request.headers.get("X-Recording-Owner", ""))
    except (ValueError, AttributeError):
        return None


def claim_legacy_recordings(user, owner_key):
    return PracticeRecording.objects.filter(
        owner_key=owner_key,
        user__isnull=True,
    ).update(user=user, owner_key=None)


def practice_recording_data(recording):
    teacher_comment_count = getattr(recording, "teacher_comment_count", None)
    if teacher_comment_count is None:
        teacher_comment_count = recording.teacher_comments.count()
    return {
        "id": recording.id,
        "exerciseId": recording.exercise_id,
        "exerciseTitle": recording.exercise_title,
        "sessionName": recording.exercise.session.name,
        "settings": recording.settings,
        "createdAt": recording.created_at.isoformat(),
        "listenCount": recording.listen_count,
        "teacherRating": recording.teacher_rating,
        "teacherCommentCount": teacher_comment_count,
        "audioUrl": f"/api/recordings/{recording.id}/audio/",
    }


def user_role(user):
    if user.is_superuser:
        return UserProfile.Role.ADMIN
    return UserProfile.objects.filter(user=user).values_list("role", flat=True).first()


def user_summary(user):
    profile = UserProfile.objects.filter(user=user).first()
    email = (profile.email if profile else "") or user.email
    name = f"{user.first_name} {user.last_name}".strip() or email
    return {"id": user.id, "name": name, "email": email}


def music_class_summary(music_class):
    return {
        "id": music_class.id,
        "name": music_class.name,
        "teacher": user_summary(music_class.teacher),
        "students": [user_summary(student) for student in music_class.students.all()],
    }


def homework_summary(homework, user):
    result = {
        "id": homework.id,
        "classId": homework.music_class_id,
        "className": homework.music_class.name,
        "title": homework.title,
        "description": homework.description,
        "dueDate": homework.due_date.isoformat() if homework.due_date else None,
        "exerciseId": homework.exercise_id,
        "exerciseTitle": homework.exercise.title if homework.exercise else "",
        "sessionName": (
            homework.exercise.session.name
            if homework.exercise and homework.exercise.session
            else ""
        ),
        "partKey": homework.part_key,
        "partLabel": homework.part_label,
        "createdAt": homework.created_at.isoformat(),
    }
    if user_role(user) == UserProfile.Role.TEACHER:
        result["completions"] = [
            {
                "student": user_summary(completion.student),
                "completed": completion.completed_at is not None,
                "completedAt": (
                    completion.completed_at.isoformat() if completion.completed_at else None
                ),
                "note": completion.note,
            }
            for completion in homework.completions.select_related("student").all()
        ]
    else:
        completion = homework.completions.filter(student=user).first()
        result.update({
            "completed": bool(completion and completion.completed_at),
            "completionNote": completion.note if completion else "",
            "completedAt": (
                completion.completed_at.isoformat()
                if completion and completion.completed_at
                else None
            ),
        })
    return result


@csrf_exempt
def lessons(request):
    if request.method == "GET":
        return JsonResponse({"lessons": [lesson.as_dict() for lesson in Lesson.objects.all()]})

    if request.method != "POST":
        return JsonResponse({"error": "Method not allowed"}, status=405)

    try:
        payload = json.loads(request.body)
        incoming = payload.get("lessons", [])
        if not isinstance(incoming, list):
            raise ValueError("lessons must be an array")
    except (json.JSONDecodeError, ValueError) as error:
        return JsonResponse({"error": str(error)}, status=400)

    Lesson.objects.all().delete()
    created = []
    for position, item in enumerate(incoming):
        lesson = Lesson.objects.create(
            title=str(item.get("title", f"Lesson {position + 1}"))[:120],
            notes=str(item.get("notes", "")),
            talam_beats=max(1, min(32, int(item.get("talamBeats", 8)))),
            note_duration_fixed=bool(item.get("noteDurationFixed", False)),
            position=position,
        )
        created.append(lesson.as_dict())

    return JsonResponse({"lessons": created}, status=201)


def redacted_exercise_dict(exercise, access_status="none"):
    return {
        "id": exercise.id,
        "title": exercise.title,
        "description": exercise.description,
        "notes": "",
        "lyrics": "",
        "gamakam": "",
        "autoSubnotes": "",
        "manualSubnotes": "",
        "importedHtml": "",
        "sessionId": exercise.session_id,
        "talamId": exercise.talam_id,
        "talamBeats": exercise.talam.beats,
        "talamName": exercise.talam.name,
        "melakartaId": exercise.melakarta_id or (exercise.ragam.melakarta_id if exercise.ragam else None),
        "melakartaName": exercise.melakarta.name if exercise.melakarta else (
            exercise.ragam.melakarta.name if exercise.ragam else ""
        ),
        "melakartaNumber": (
            exercise.melakarta.number if exercise.melakarta
            else exercise.ragam.melakarta.number if exercise.ragam
            else None
        ),
        "ragamId": exercise.ragam_id,
        "ragamName": exercise.ragam.name if exercise.ragam else "",
        "ragamArohanam": "",
        "ragamAvarohanam": "",
        "ragamDescription": "",
        "swaraIntervals": None,
        "sections": [],
        "playbackSequence": [],
        "noteDurationFixed": exercise.note_duration_fixed,
        "repeatToCompleteTalam": exercise.repeat_to_complete_talam,
        "completeTalamWithEmptyNotes": exercise.complete_talam_with_empty_notes,
        "allowRagamChange": (
            exercise.session.allow_ragam_change or (
                exercise.session.parent.allow_ragam_change if exercise.session.parent else False
            )
        ) if exercise.session else False,
        "hasAccess": False,
        "hasPartialAccess": False,
        "accessStatus": access_status,
    }


def partial_exercise_dict(exercise, access_status="none"):
    full = exercise.as_dict()
    allowed_steps = [
        step for step in full.get("playbackSequence", [])
        if step.get("allowForAllUsers")
    ]
    allowed_section_ids = {
        sec_id
        for step in allowed_steps
        for sec_id in (step.get("sectionIds") or ([step.get("sectionId")] if step.get("sectionId") else []))
    }
    return {
        **full,
        "notes": "",
        "lyrics": "",
        "gamakam": "",
        "autoSubnotes": "",
        "manualSubnotes": "",
        "importedHtml": "",
        "sections": [
            sec for sec in full.get("sections", [])
            if sec.get("id") in allowed_section_ids
        ],
        "playbackSequence": allowed_steps,
        "hasAccess": False,
        "hasPartialAccess": True,
        "accessStatus": access_status,
    }


def curriculum(request):
    if request.method != "GET":
        return JsonResponse({"error": "Method not allowed"}, status=405)

    is_authenticated = request.user.is_authenticated
    if is_authenticated:
        active, _ = enforce_account_active(request.user)
        if not active:
            logout(request)
            is_authenticated = False
    is_student = (
        is_authenticated
        and user_role(request.user) == UserProfile.Role.STUDENT
    )
    access_by_exercise_id = {}
    if is_student:
        access_by_exercise_id = {
            item.exercise_id: item.status
            for item in StudentExerciseAccess.objects.filter(student=request.user)
        }

    exercise_qs = Exercise.objects.select_related(
        "talam",
        "session",
        "session__parent",
        "melakarta",
        "ragam__melakarta",
        "composer",
    ).prefetch_related(
        "sections",
        "sections__ragam__melakarta",
        "playback_sequence",
        "playback_parts",
    )

    exercises_payload = []
    for exercise in exercise_qs:
        if not is_authenticated:
            exercises_payload.append(redacted_exercise_dict(exercise, "none"))
        elif is_student:
            status = access_by_exercise_id.get(exercise.id, "none")
            has_playback_parts = bool(list(exercise.playback_parts.all()))
            has_sections = bool(list(exercise.sections.all()))
            if status == StudentExerciseAccess.Status.APPROVED:
                data = exercise.as_dict()
                data["hasAccess"] = True
                data["hasPartialAccess"] = False
                data["accessStatus"] = status
                exercises_payload.append(data)
            elif not has_playback_parts and not has_sections:
                data = exercise.as_dict()
                data["hasAccess"] = True
                data["hasPartialAccess"] = False
                data["accessStatus"] = StudentExerciseAccess.Status.APPROVED
                exercises_payload.append(data)
            elif any(part.allow_for_all_users for part in exercise.playback_parts.all()):
                exercises_payload.append(partial_exercise_dict(exercise, status))
            else:
                exercises_payload.append(redacted_exercise_dict(exercise, status))
        else:
            data = exercise.as_dict()
            data["hasAccess"] = True
            data["hasPartialAccess"] = False
            data["accessStatus"] = StudentExerciseAccess.Status.APPROVED
            exercises_payload.append(data)

    return JsonResponse(
        {
            "sessions": [session.as_dict() for session in Session.objects.all()],
            "talams": [talam.as_dict() for talam in Talam.objects.all()],
            "melakartas": [melakarta.as_dict() for melakarta in Melakarta.objects.all()],
            "ragams": [
                ragam.as_dict()
                for ragam in Ragam.objects.select_related("melakarta").prefetch_related("subnote_patterns")
            ],
            "exercises": exercises_payload,
        }
    )


def carnatic_exam_catalog(request):
    if request.method != "GET":
        return JsonResponse({"error": "Method not allowed"}, status=405)
    if not request.user.is_authenticated:
        return JsonResponse({"error": "Sign in to access Carnatic exams."}, status=401)

    active_questions = CarnaticExamQuestion.objects.filter(is_active=True)
    topics = CarnaticExamTopic.objects.filter(is_active=True).prefetch_related(
        Prefetch("questions", queryset=active_questions, to_attr="active_questions"),
    )
    papers = CarnaticExamPaper.objects.filter(is_active=True).prefetch_related(
        Prefetch("questions", queryset=active_questions, to_attr="active_questions"),
    )
    levels = CarnaticExamLevel.objects.filter(is_active=True).prefetch_related(
        Prefetch("topics", queryset=topics),
        Prefetch("papers", queryset=papers),
    )
    boards = CarnaticExamBoard.objects.filter(is_active=True).prefetch_related(
        Prefetch("levels", queryset=levels),
    )

    return JsonResponse({
        "boards": [
            {
                "id": board.id,
                "name": board.name,
                "shortName": board.short_name,
                "description": board.description,
                "levels": [
                    {
                        "id": level.id,
                        "name": level.name,
                        "description": level.description,
                        "topics": [
                            {
                                "id": topic.id,
                                "title": topic.title,
                                "description": topic.description,
                                "questionCount": len(topic.active_questions),
                            }
                            for topic in level.topics.all()
                        ],
                        "papers": [
                            {
                                "id": paper.id,
                                "title": paper.title,
                                "year": paper.year,
                                "instructions": paper.instructions,
                                "durationMinutes": paper.duration_minutes,
                                "questionCount": len(paper.active_questions),
                            }
                            for paper in level.papers.all()
                        ],
                    }
                    for level in board.levels.all()
                ],
            }
            for board in boards
        ],
    })


def _active_exam_questions():
    return CarnaticExamQuestion.objects.filter(is_active=True).filter(
        Q(
            topic__is_active=True,
            topic__level__is_active=True,
            topic__level__board__is_active=True,
        )
        | Q(
            paper__is_active=True,
            paper__level__is_active=True,
            paper__level__board__is_active=True,
        )
    )


def carnatic_exam_questions(request):
    if request.method != "GET":
        return JsonResponse({"error": "Method not allowed"}, status=405)
    if not request.user.is_authenticated:
        return JsonResponse({"error": "Sign in to access Carnatic exams."}, status=401)

    topic_id = request.GET.get("topicId")
    paper_id = request.GET.get("paperId")
    if bool(topic_id) == bool(paper_id):
        return JsonResponse({"error": "Specify one syllabus topic or model paper."}, status=400)
    try:
        parent_id = int(topic_id or paper_id)
    except (TypeError, ValueError):
        return JsonResponse({"error": "Invalid topic or paper id."}, status=400)

    questions = _active_exam_questions()
    questions = questions.filter(topic_id=parent_id) if topic_id else questions.filter(paper_id=parent_id)
    question_list = [
        {
            "id": question.id,
            "type": question.question_type,
            "prompt": question.prompt,
            "options": question.options if question.question_type == CarnaticExamQuestion.QuestionType.MULTIPLE_CHOICE else [],
            "position": question.position,
        }
        for question in questions.order_by("position", "id")
    ]
    return JsonResponse({"questions": question_list})


def answer_carnatic_exam_question(request, question_id):
    if request.method != "POST":
        return JsonResponse({"error": "Method not allowed"}, status=405)
    if not request.user.is_authenticated:
        return JsonResponse({"error": "Sign in to access Carnatic exams."}, status=401)

    try:
        payload = json.loads(request.body)
    except (json.JSONDecodeError, UnicodeDecodeError):
        return JsonResponse({"error": "Invalid JSON request."}, status=400)
    if not isinstance(payload, dict) or not isinstance(payload.get("answer"), str):
        return JsonResponse({"error": "Answer must be provided as text."}, status=400)

    question = _active_exam_questions().filter(id=question_id).first()
    if question is None:
        return JsonResponse({"error": "Question not found."}, status=404)
    return JsonResponse({
        "correct": question.answer_is_correct(payload["answer"]),
        "correctAnswer": question.correct_answer,
        "explanation": question.explanation,
    })


def validate_recording_settings(settings_payload):
    if len(settings_payload.encode("utf-8")) > MAX_RECORDING_SETTINGS_BYTES:
        raise ValueError("Recording settings exceed the 4 MB limit.")

    settings = json.loads(settings_payload)
    if not isinstance(settings, dict):
        raise ValueError("Recording settings must be a JSON object.")

    bpm = settings.get("bpm")
    if not isinstance(bpm, int) or isinstance(bpm, bool) or not 20 <= bpm <= 300:
        raise ValueError("Recording BPM must be a whole number between 20 and 300.")
    if not isinstance(settings.get("shruthi"), str) or not settings["shruthi"]:
        raise ValueError("Recording shruthi is required.")
    if not isinstance(settings.get("excludedPartKeys"), list) or not all(
        isinstance(key, str) for key in settings["excludedPartKeys"]
    ):
        raise ValueError("Excluded part keys must be an array of strings.")
    if not isinstance(settings.get("playbackSchedule"), list) or not isinstance(
        settings.get("displaySchedule"), list
    ):
        raise ValueError("The saved exercise playback snapshot is incomplete.")
    if not isinstance(settings.get("exerciseSections"), list) or not isinstance(
        settings.get("exerciseSnapshot"), dict
    ):
        raise ValueError("The saved exercise data is incomplete.")

    beats = settings.get("beats")
    if not isinstance(beats, int) or isinstance(beats, bool) or not 1 <= beats <= 256:
        raise ValueError("The saved Talam beat count is invalid.")
    cycles_per_row = settings.get("cyclesPerRow")
    if not isinstance(cycles_per_row, int) or isinstance(cycles_per_row, bool) or cycles_per_row < 1:
        raise ValueError("The saved Talam cycle count is invalid.")
    if not isinstance(settings.get("beatGroups"), list) or not all(
        isinstance(group, int) and not isinstance(group, bool) and group > 0
        for group in settings["beatGroups"]
    ):
        raise ValueError("The saved Talam beat groups are invalid.")
    if not isinstance(settings.get("beatNumbers"), list) or not all(
        isinstance(number, int) and not isinstance(number, bool)
        for number in settings["beatNumbers"]
    ):
        raise ValueError("The saved Talam beat numbers are invalid.")

    duration = settings.get("totalDuration")
    if (
        not isinstance(duration, (int, float))
        or isinstance(duration, bool)
        or not 0 < duration <= 86400
    ):
        raise ValueError("The saved exercise duration is invalid.")
    if not isinstance(settings["exerciseSnapshot"].get("talamName"), str):
        raise ValueError("The saved Talam name is invalid.")
    if not isinstance(settings.get("swaraIntervals"), (dict, type(None))):
        raise ValueError("The saved Ragam intervals are invalid.")
    return settings


def practice_recordings(request):
    if not request.user.is_authenticated:
        return JsonResponse({"error": "Sign in to access practice recordings."}, status=401)

    if request.method == "GET":
        class_id = request.GET.get("class_id")
        selected_class = None
        if class_id:
            if user_role(request.user) != UserProfile.Role.TEACHER:
                return JsonResponse({"error": "Only teachers can view class recordings."}, status=403)
            try:
                selected_class = MusicClass.objects.prefetch_related("students").get(
                    id=int(class_id),
                    teacher=request.user,
                )
            except (MusicClass.DoesNotExist, ValueError):
                return JsonResponse({"error": "Music class not found."}, status=404)
            recordings = PracticeRecording.objects.filter(
                user__in=selected_class.students.all(),
            ).select_related("user", "exercise__session").order_by("-created_at")
        else:
            recordings = PracticeRecording.objects.filter(user=request.user).select_related(
                "exercise__session",
            ).order_by("-created_at")
        exercise_id = request.GET.get("exercise_id")
        if exercise_id:
            try:
                recordings = recordings.filter(exercise_id=int(exercise_id))
            except ValueError:
                return JsonResponse(
                    {"error": "A valid exercise_id query parameter is required."},
                    status=400,
                )

        counts = recordings.values("user_id", "exercise_id").annotate(total=Sum("listen_count"))
        exercise_counts = {
            (item["user_id"], item["exercise_id"]): item["total"] for item in counts
        }
        recordings = recordings.annotate(teacher_comment_count=Count("teacher_comments"))
        data = []
        for recording in recordings:
            item = practice_recording_data(recording)
            item["exerciseListenCount"] = exercise_counts.get(
                (recording.user_id, recording.exercise_id),
                0,
            )
            if selected_class:
                item["studentName"] = user_summary(recording.user)["name"]
            data.append(item)
        return JsonResponse({"recordings": data})

    if request.method != "POST":
        return JsonResponse({"error": "Method not allowed"}, status=405)

    uploaded_audio = request.FILES.get("audio")
    if uploaded_audio is None:
        return JsonResponse({"error": "An audio file is required."}, status=400)
    if uploaded_audio.size <= 0 or uploaded_audio.size > MAX_PRACTICE_RECORDING_BYTES:
        return JsonResponse({"error": "Audio must be between 1 byte and 100 MB."}, status=400)

    audio_type = (uploaded_audio.content_type or "").split(";", 1)[0].strip().lower()
    audio_extension = PRACTICE_AUDIO_TYPES.get(audio_type)
    if audio_extension is None:
        return JsonResponse(
            {"error": f"Unsupported audio type: {audio_type or 'unknown'}."},
            status=415,
        )

    try:
        exercise_id = int(request.POST.get("exercise_id", ""))
        exercise = Exercise.objects.get(id=exercise_id)
        settings = validate_recording_settings(request.POST.get("settings", ""))
    except Exercise.DoesNotExist:
        return JsonResponse(
            {"error": "The selected exercise no longer exists on the backend."},
            status=404,
        )
    except (json.JSONDecodeError, TypeError, ValueError) as error:
        return JsonResponse({"error": str(error) or "Invalid recording metadata."}, status=400)

    uploaded_audio.name = f"practice-recording{audio_extension}"
    owner_key = recording_owner_key(request)
    if owner_key is not None:
        claim_legacy_recordings(request.user, owner_key)
    recording = PracticeRecording.objects.create(
        user=request.user,
        exercise=exercise,
        exercise_title=exercise.title,
        audio=uploaded_audio,
        audio_content_type=audio_type,
        settings=settings,
    )
    return JsonResponse({"recording": practice_recording_data(recording)}, status=201)


def practice_recording_listened(request, recording_id):
    if request.method != "POST":
        return JsonResponse({"error": "Method not allowed"}, status=405)
    if not request.user.is_authenticated:
        return JsonResponse({"error": "Sign in to track practice listens."}, status=401)

    updated = PracticeRecording.objects.filter(
        id=recording_id,
        user=request.user,
    ).update(listen_count=F("listen_count") + 1)
    if not updated:
        return JsonResponse({"error": "Recording not found."}, status=404)

    recording = PracticeRecording.objects.get(id=recording_id, user=request.user)
    exercise_listen_count = PracticeRecording.objects.filter(
        user=request.user,
        exercise_id=recording.exercise_id,
    ).aggregate(total=Sum("listen_count"))["total"] or 0
    return JsonResponse({
        "recordingId": recording.id,
        "listenCount": recording.listen_count,
        "exerciseId": recording.exercise_id,
        "exerciseListenCount": exercise_listen_count,
    })


@csrf_exempt
def practice_recording_rating(request, recording_id):
    if request.method != "PATCH":
        return JsonResponse({"error": "Method not allowed."}, status=405)
    if not request.user.is_authenticated:
        return JsonResponse({"error": "Sign in to rate practice recordings."}, status=401)
    if user_role(request.user) != UserProfile.Role.TEACHER:
        return JsonResponse({"error": "Only teachers can rate practice recordings."}, status=403)

    recording = PracticeRecording.objects.filter(id=recording_id).select_related("user").first()
    if recording is None or not can_access_recording(request.user, recording):
        return JsonResponse({"error": "Recording not found."}, status=404)

    try:
        payload = json.loads(request.body)
        if not isinstance(payload, dict):
            raise ValueError("Request body must be a JSON object.")
        rating = payload.get("rating")
        if rating is not None and (
            not isinstance(rating, int)
            or isinstance(rating, bool)
            or not 0 <= rating <= 100
        ):
            raise ValueError("Rating must be a whole-number percentage from 0 to 100.")
    except (json.JSONDecodeError, TypeError, ValueError) as error:
        return JsonResponse({"error": str(error) or "Invalid rating."}, status=400)

    recording.teacher_rating = rating
    recording.save(update_fields=["teacher_rating"])
    return JsonResponse({"recordingId": recording.id, "teacherRating": rating})


def delete_practice_recording(request, recording_id):
    if request.method != "DELETE":
        return JsonResponse({"error": "Method not allowed"}, status=405)
    if not request.user.is_authenticated:
        return JsonResponse({"error": "Sign in to delete practice recordings."}, status=401)

    try:
        recording = PracticeRecording.objects.get(id=recording_id, user=request.user)
    except PracticeRecording.DoesNotExist:
        return JsonResponse({"error": "Recording not found."}, status=404)

    if recording.audio:
        recording.audio.storage.delete(recording.audio.name)
    recording.delete()
    return JsonResponse({}, status=200)


def claim_practice_recordings(request):
    if not request.user.is_authenticated:
        return JsonResponse({"error": "Sign in to claim practice recordings."}, status=401)
    if request.method != "POST":
        return JsonResponse({"error": "Method not allowed"}, status=405)

    owner_key = recording_owner_key(request)
    if owner_key is None:
        return JsonResponse({"error": "A valid recording owner key is required."}, status=400)
    claimed_count = claim_legacy_recordings(request.user, owner_key)
    return JsonResponse({"claimedCount": claimed_count})


def practice_recording_audio(request, recording_id):
    if request.method != "GET":
        return JsonResponse({"error": "Method not allowed"}, status=405)
    if not request.user.is_authenticated:
        return JsonResponse({"error": "Sign in to access practice recordings."}, status=401)

    recording = PracticeRecording.objects.filter(id=recording_id).select_related("user").first()
    if recording is None or not can_access_recording(request.user, recording):
        return JsonResponse({"error": "Recording not found."}, status=404)

    return FileResponse(
        recording.audio.open("rb"),
        as_attachment=True,
        filename=recording.audio.name.rsplit("/", 1)[-1],
        content_type=recording.audio_content_type,
    )


def can_access_recording(user, recording):
    if recording.user_id == user.id:
        return True
    return (
        user_role(user) == UserProfile.Role.TEACHER
        and recording.user_id is not None
        and MusicClass.objects.filter(
            teacher=user,
            students=recording.user,
        ).exists()
    )


def recording_comment_data(comment, user=None):
    data = {
        "id": comment.id,
        "teacherName": user_summary(comment.teacher)["name"],
        "scope": comment.scope,
        "tableIndex": comment.table_index,
        "rowIndex": comment.row_index,
        "noteIndex": comment.note_index,
        "comment": comment.comment,
        "createdAt": comment.created_at.isoformat(),
    }
    if user is not None:
        data["canEdit"] = (
            user_role(user) == UserProfile.Role.TEACHER
            and comment.teacher_id == user.id
        )
    return data


def practice_recording_comments(request, recording_id, comment_id=None):
    if not request.user.is_authenticated:
        return JsonResponse({"error": "Sign in to access recording comments."}, status=401)

    recording = PracticeRecording.objects.filter(id=recording_id).select_related("user").first()
    if recording is None or not can_access_recording(request.user, recording):
        return JsonResponse({"error": "Recording not found."}, status=404)

    if request.method == "GET":
        if comment_id is not None:
            return JsonResponse({"error": "Method not allowed."}, status=405)
        comments = recording.teacher_comments.select_related("teacher").all()
        return JsonResponse({
            "comments": [recording_comment_data(item, request.user) for item in comments]
        })
    if request.method not in {"POST", "PATCH", "DELETE"}:
        return JsonResponse({"error": "Method not allowed."}, status=405)
    if user_role(request.user) != UserProfile.Role.TEACHER:
        return JsonResponse({"error": "Only teachers can manage recording comments."}, status=403)
    if comment_id is not None:
        try:
            comment = recording.teacher_comments.get(id=comment_id)
        except TeacherRecordingComment.DoesNotExist:
            return JsonResponse({"error": "Comment not found."}, status=404)
        if comment.teacher_id != request.user.id:
            return JsonResponse({"error": "Only the teacher who wrote this comment can edit or delete it."}, status=403)
        if request.method == "DELETE":
            comment.delete()
            return JsonResponse({}, status=200)
        if request.method != "PATCH":
            return JsonResponse({"error": "Method not allowed."}, status=405)
        try:
            payload = json.loads(request.body)
            if not isinstance(payload, dict):
                raise ValueError("Request body must be a JSON object.")
            comment_text = payload.get("comment")
            if not isinstance(comment_text, str) or not comment_text.strip() or len(comment_text) > 2000:
                raise ValueError("Comment must be between 1 and 2,000 characters.")
        except (json.JSONDecodeError, TypeError, ValueError) as error:
            return JsonResponse({"error": str(error) or "Invalid comment details."}, status=400)
        comment.comment = comment_text.strip()
        comment.save(update_fields=["comment"])
        return JsonResponse({"comment": recording_comment_data(comment, request.user)})
    if request.method != "POST":
        return JsonResponse({"error": "Method not allowed."}, status=405)
    try:
        payload = json.loads(request.body)
        if not isinstance(payload, dict):
            raise ValueError("Request body must be a JSON object.")
        scope = payload.get("scope")
        if scope not in TeacherRecordingComment.Scope.values:
            raise ValueError("Choose a table, row, or note comment.")
        table_index = payload.get("tableIndex")
        row_index = payload.get("rowIndex")
        note_index = payload.get("noteIndex")
        comment_text = payload.get("comment")
        if (
            not isinstance(table_index, int)
            or isinstance(table_index, bool)
            or table_index < 0
        ):
            raise ValueError("Choose a valid table.")
        display_schedule = recording.settings.get("displaySchedule")
        if not isinstance(display_schedule, list) or table_index >= len(display_schedule):
            raise ValueError("The selected table is not in this recording.")
        if not isinstance(comment_text, str) or not comment_text.strip() or len(comment_text) > 2000:
            raise ValueError("Comment must be between 1 and 2,000 characters.")
        if scope in {TeacherRecordingComment.Scope.ROW, TeacherRecordingComment.Scope.NOTE}:
            if not isinstance(row_index, int) or isinstance(row_index, bool) or row_index < 0:
                raise ValueError("Choose a valid row.")
        elif row_index is not None or note_index is not None:
            raise ValueError("Table comments cannot include a row or note.")
        if scope == TeacherRecordingComment.Scope.NOTE:
            if not isinstance(note_index, int) or isinstance(note_index, bool) or note_index < 0:
                raise ValueError("Choose a valid note.")
        elif note_index is not None:
            raise ValueError("Only note comments can include a note index.")
    except (json.JSONDecodeError, TypeError, ValueError) as error:
        return JsonResponse({"error": str(error) or "Invalid comment details."}, status=400)

    comment = TeacherRecordingComment.objects.create(
        recording=recording,
        teacher=request.user,
        scope=scope,
        table_index=table_index,
        row_index=row_index,
        note_index=note_index,
        comment=comment_text.strip(),
    )
    return JsonResponse({"comment": recording_comment_data(comment, request.user)}, status=201)


def _ensure_active_authenticated(request):
    if not request.user.is_authenticated:
        return None
    active, expired = enforce_account_active(request.user)
    if not active:
        logout(request)
        return JsonResponse({"error": _inactive_account_message(expired)}, status=403)
    return None


def music_classes(request):
    if not request.user.is_authenticated:
        return JsonResponse({"error": "Sign in to access music classes."}, status=401)
    inactive_resp = _ensure_active_authenticated(request)
    if inactive_resp:
        return inactive_resp

    role = user_role(request.user)
    if request.method == "GET":
        if role == UserProfile.Role.ADMIN:
            classes = MusicClass.objects.select_related("teacher").prefetch_related("students")
            teachers = [
                user_summary(profile.user)
                for profile in UserProfile.objects.filter(
                    role=UserProfile.Role.TEACHER,
                ).select_related("user")
            ]
            students = [
                user_summary(profile.user)
                for profile in UserProfile.objects.filter(
                    role=UserProfile.Role.STUDENT,
                ).select_related("user")
            ]
            return JsonResponse({
                "classes": [music_class_summary(item) for item in classes],
                "teachers": teachers,
                "students": students,
            })
        if role == UserProfile.Role.TEACHER:
            classes = MusicClass.objects.filter(teacher=request.user)
        elif role == UserProfile.Role.STUDENT:
            classes = MusicClass.objects.filter(students=request.user)
        else:
            return JsonResponse({"error": "This account cannot access music classes."}, status=403)
        classes = classes.select_related("teacher").prefetch_related("students")
        return JsonResponse({
            "classes": [music_class_summary(item) for item in classes],
            "teachers": [],
            "students": [],
        })

    if request.method != "POST":
        return JsonResponse({"error": "Method not allowed."}, status=405)
    if role != UserProfile.Role.ADMIN:
        return JsonResponse({"error": "Only admins can create music classes."}, status=403)
    try:
        payload = json.loads(request.body)
        if not isinstance(payload, dict):
            raise ValueError("Request body must be a JSON object.")
        name = str(payload.get("name", "")).strip()
        teacher_id = int(payload.get("teacherId", ""))
        student_ids = payload.get("studentIds")
        if not name or len(name) > 120:
            raise ValueError("Enter a class name of 1 to 120 characters.")
        if not isinstance(student_ids, list) or not student_ids:
            raise ValueError("Select at least one student for the class.")
        student_ids = [int(student_id) for student_id in student_ids]
    except (json.JSONDecodeError, TypeError, ValueError) as error:
        return JsonResponse({"error": str(error) or "Invalid class details."}, status=400)

    teacher_profile = UserProfile.objects.filter(
        user_id=teacher_id,
        role=UserProfile.Role.TEACHER,
    ).select_related("user").first()
    students = list(
        get_user_model().objects.filter(
            id__in=set(student_ids),
            profile__role=UserProfile.Role.STUDENT,
        )
    )
    if teacher_profile is None:
        return JsonResponse({"error": "Choose a valid teacher account."}, status=400)
    if len(students) != len(set(student_ids)):
        return JsonResponse({"error": "Choose valid student accounts."}, status=400)

    with transaction.atomic():
        music_class = MusicClass.objects.create(
            name=name,
            teacher=teacher_profile.user,
            created_by=request.user,
        )
        music_class.students.set(students)
    return JsonResponse({"class": music_class_summary(music_class)}, status=201)


def class_homeworks(request):
    if not request.user.is_authenticated:
        return JsonResponse({"error": "Sign in to access homework."}, status=401)
    inactive_resp = _ensure_active_authenticated(request)
    if inactive_resp:
        return inactive_resp
    role = user_role(request.user)
    if request.method == "GET":
        if role == UserProfile.Role.TEACHER:
            homeworks = ClassHomework.objects.filter(
                music_class__teacher=request.user,
            ).select_related(
                "music_class",
                "exercise",
                "exercise__session",
            ).prefetch_related("completions__student")
        elif role == UserProfile.Role.STUDENT:
            homeworks = ClassHomework.objects.filter(
                music_class__students=request.user,
            ).select_related(
                "music_class",
                "exercise",
                "exercise__session",
            ).distinct()
        else:
            return JsonResponse({"error": "This account cannot access homework."}, status=403)
        return JsonResponse({
            "homeworks": [homework_summary(item, request.user) for item in homeworks]
        })

    if request.method != "POST":
        return JsonResponse({"error": "Method not allowed."}, status=405)
    if role != UserProfile.Role.TEACHER:
        return JsonResponse({"error": "Only teachers can assign homework."}, status=403)
    try:
        payload = json.loads(request.body)
        if not isinstance(payload, dict):
            raise ValueError("Request body must be a JSON object.")
        music_class_id = int(payload.get("classId", ""))
        title = str(payload.get("title", "")).strip()
        description = str(payload.get("description", "")).strip()
        due_date_value = payload.get("dueDate") or ""
        due_date = date.fromisoformat(due_date_value) if due_date_value else None
        raw_exercise_id = payload.get("exerciseId")
        part_key = str(payload.get("partKey") or "").strip()
        if not title or len(title) > 120:
            raise ValueError("Enter a homework title of 1 to 120 characters.")
        if len(description) > 5000:
            raise ValueError("Homework details must be 5,000 characters or fewer.")
        exercise = None
        part_label = ""
        if raw_exercise_id not in (None, ""):
            exercise = Exercise.objects.select_related("session").prefetch_related(
                "sections",
                "playback_sequence",
                "playback_parts",
            ).get(id=int(raw_exercise_id))
            if part_key:
                valid_parts = {item["partKey"]: item["partLabel"] for item in get_exercise_parts(exercise)}
                if part_key not in valid_parts:
                    raise ValueError("Choose a valid playback part for the selected exercise.")
                part_label = valid_parts[part_key]
        elif part_key:
            raise ValueError("Select an exercise before choosing a playback part.")
    except (json.JSONDecodeError, TypeError, ValueError, Exercise.DoesNotExist) as error:
        return JsonResponse({"error": str(error) or "Invalid homework details."}, status=400)

    try:
        music_class = MusicClass.objects.get(id=music_class_id, teacher=request.user)
    except MusicClass.DoesNotExist:
        return JsonResponse({"error": "Music class not found."}, status=404)
    homework = ClassHomework.objects.create(
        music_class=music_class,
        title=title,
        description=description,
        due_date=due_date,
        exercise=exercise,
        part_key=part_key,
        part_label=part_label,
        created_by=request.user,
    )
    return JsonResponse({"homework": homework_summary(homework, request.user)}, status=201)


def complete_homework(request, homework_id):
    if not request.user.is_authenticated:
        return JsonResponse({"error": "Sign in to update homework."}, status=401)
    inactive_resp = _ensure_active_authenticated(request)
    if inactive_resp:
        return inactive_resp
    if request.method != "PATCH":
        return JsonResponse({"error": "Method not allowed."}, status=405)
    if user_role(request.user) != UserProfile.Role.STUDENT:
        return JsonResponse({"error": "Only students can submit homework completion."}, status=403)
    try:
        payload = json.loads(request.body)
        if not isinstance(payload, dict):
            raise ValueError("Request body must be a JSON object.")
        completed = payload.get("completed")
        note = payload.get("note", "")
        if not isinstance(completed, bool):
            raise ValueError("Completion status must be true or false.")
        if not isinstance(note, str) or len(note) > 2000:
            raise ValueError("Completion note must be 2,000 characters or fewer.")
        if completed and not note.strip():
            raise ValueError("Add a note before marking the homework completed.")
    except (json.JSONDecodeError, TypeError, ValueError) as error:
        return JsonResponse({"error": str(error) or "Invalid completion details."}, status=400)

    try:
        homework = ClassHomework.objects.select_related("music_class").get(
            id=homework_id,
            music_class__students=request.user,
        )
    except ClassHomework.DoesNotExist:
        return JsonResponse({"error": "Homework not found."}, status=404)
    completion, _ = HomeworkCompletion.objects.get_or_create(
        homework=homework,
        student=request.user,
    )
    completion.note = note.strip()
    completion.completed_at = timezone.now() if completed else None
    completion.save()
    return JsonResponse({"homework": homework_summary(homework, request.user)})


PART_DECLARATION_FIELDS = (
    ("understood", "understood_status"),
    ("memorised", "memorised_status"),
    ("singWithTalam", "sing_with_talam", "sing_with_talam_status"),
    ("playInstrumentWithBeat", "play_instrument_with_beat", "play_instrument_with_beat_status"),
    ("recordedAndSent", "recorded_and_sent", "recorded_and_sent_status"),
)

PART_FIELD_MAP = {
    "understood": ("understood", "understood_status"),
    "memorised": ("memorised", "memorised_status"),
    "singWithTalam": ("sing_with_talam", "sing_with_talam_status"),
    "playInstrumentWithBeat": ("play_instrument_with_beat", "play_instrument_with_beat_status"),
    "recordedAndSent": ("recorded_and_sent", "recorded_and_sent_status"),
}


def get_exercise_parts(exercise):
    parts = []
    seen = set()
    playback_parts = list(exercise.playback_parts.all())
    if playback_parts:
        for part in playback_parts:
            key = f"part-step-{part.step_number}"
            if key in seen:
                continue
            seen.add(key)
            unit = "note/beat" if part.notes_per_beat == 1 else "notes/beat"
            name = part.name.strip() or f"Part {part.step_number}"
            parts.append({"partKey": key, "partLabel": f"{name} ? {part.notes_per_beat} {unit}"})
        return parts

    playback_steps = list(exercise.playback_sequence.all())
    if playback_steps:
        for idx, step in enumerate(playback_steps, start=1):
            key = str(step.id)
            if key in seen:
                continue
            seen.add(key)
            unit = "note/beat" if step.notes_per_beat == 1 else "notes/beat"
            parts.append({"partKey": key, "partLabel": f"Part {idx} ? {step.notes_per_beat} {unit}"})
        return parts

    sections = list(exercise.sections.all())
    has_talam_section = any(not section.no_talam for section in sections) or not sections
    for section in sections:
        if section.no_talam:
            key = f"section-{section.id}-no-talam"
            if key not in seen:
                seen.add(key)
                parts.append({"partKey": key, "partLabel": f"{section.title} (No Talam)"})
    if has_talam_section:
        for idx in range(4):
            notes_per_beat = idx + 1
            unit = "note/beat" if notes_per_beat == 1 else "notes/beat"
            key = f"table-{idx}"
            if key not in seen:
                seen.add(key)
                parts.append({"partKey": key, "partLabel": f"{notes_per_beat} {unit}"})
    return parts


def student_exercise_summary(access):
    parts_meta = get_exercise_parts(access.exercise)
    progress_by_key = {item.part_key: item for item in access.part_progresses.all()}

    parts_payload = []
    agreed_count = 0
    total_count = 1  # full-exercise question
    if access.play_all_sections_with_talam_status == StudentExerciseAccess.VerificationStatus.AGREED:
        agreed_count += 1

    for meta in parts_meta:
        key = meta["partKey"]
        prog = progress_by_key.get(key)
        total_count += 5
        if prog:
            for _, status_attr in PART_FIELD_MAP.values():
                if getattr(prog, status_attr) == StudentExerciseAccess.VerificationStatus.AGREED:
                    agreed_count += 1
        parts_payload.append({
            "partKey": key,
            "partLabel": meta["partLabel"],
            "listenCount": prog.listen_count if prog else 0,
            "understood": prog.understood if prog else False,
            "understoodStatus": prog.understood_status if prog else StudentExerciseAccess.VerificationStatus.PENDING,
            "memorised": prog.memorised if prog else False,
            "memorisedStatus": prog.memorised_status if prog else StudentExerciseAccess.VerificationStatus.PENDING,
            "singWithTalam": prog.sing_with_talam if prog else False,
            "singWithTalamStatus": prog.sing_with_talam_status if prog else StudentExerciseAccess.VerificationStatus.PENDING,
            "playInstrumentWithBeat": prog.play_instrument_with_beat if prog else False,
            "playInstrumentWithBeatStatus": prog.play_instrument_with_beat_status if prog else StudentExerciseAccess.VerificationStatus.PENDING,
            "recordedAndSent": prog.recorded_and_sent if prog else False,
            "recordedAndSentStatus": prog.recorded_and_sent_status if prog else StudentExerciseAccess.VerificationStatus.PENDING,
        })

    progress_percent = round((agreed_count / total_count) * 100) if total_count > 0 else 0
    return {
        "id": access.id,
        "student": user_summary(access.student),
        "exerciseId": access.exercise_id,
        "exerciseTitle": access.exercise.title,
        "sessionId": access.exercise.session_id,
        "sessionName": access.exercise.session.name if access.exercise.session else "",
        "status": access.status,
        "previousLessonNote": access.previous_lesson_note,
        "requestedAt": access.requested_at.isoformat(),
        "reviewedAt": access.reviewed_at.isoformat() if access.reviewed_at else None,
        "playAllSectionsWithTalam": access.play_all_sections_with_talam,
        "playAllSectionsWithTalamStatus": access.play_all_sections_with_talam_status,
        "parts": parts_payload,
        "agreedCount": agreed_count,
        "totalCount": total_count,
        "progressPercent": progress_percent,
    }


def can_manage_student(actor, student_user):
    role = user_role(actor)
    if role == UserProfile.Role.ADMIN:
        return True
    if role == UserProfile.Role.TEACHER:
        return MusicClass.objects.filter(teacher=actor, students=student_user).exists()
    return False


def student_exercises(request):
    if not request.user.is_authenticated:
        return JsonResponse({"error": "Sign in to view student exercises."}, status=401)
    inactive_resp = _ensure_active_authenticated(request)
    if inactive_resp:
        return inactive_resp
    if request.method != "GET":
        return JsonResponse({"error": "Method not allowed."}, status=405)

    role = user_role(request.user)
    base_qs = StudentExerciseAccess.objects.select_related(
        "student",
        "student__profile",
        "exercise",
        "exercise__session",
    ).prefetch_related(
        "part_progresses",
        "exercise__sections",
        "exercise__playback_sequence",
        "exercise__playback_parts",
    )

    if role == UserProfile.Role.STUDENT:
        accesses = base_qs.filter(student=request.user)
        return JsonResponse({
            "accesses": [student_exercise_summary(item) for item in accesses],
            "students": [],
        })

    if role == UserProfile.Role.TEACHER:
        students = list(
            get_user_model().objects.filter(
                music_classes__teacher=request.user,
                profile__role=UserProfile.Role.STUDENT,
            ).select_related("profile").distinct()
        )
        accesses = base_qs.filter(student__in=students)
    elif role == UserProfile.Role.ADMIN:
        students = list(
            get_user_model().objects.filter(
                profile__role=UserProfile.Role.STUDENT,
            ).select_related("profile")
        )
        accesses = base_qs.all()
    else:
        return JsonResponse({"error": "Unsupported user role."}, status=403)

    return JsonResponse({
        "accesses": [student_exercise_summary(item) for item in accesses],
        "students": [user_summary(student) for student in students],
    })


def request_exercise_access(request):
    if not request.user.is_authenticated:
        return JsonResponse({"error": "Sign in to request exercise access."}, status=401)
    inactive_resp = _ensure_active_authenticated(request)
    if inactive_resp:
        return inactive_resp
    if request.method != "POST":
        return JsonResponse({"error": "Method not allowed."}, status=405)
    if user_role(request.user) != UserProfile.Role.STUDENT:
        return JsonResponse({"error": "Only students can request exercise access."}, status=403)

    try:
        payload = json.loads(request.body)
        exercise_id = int(payload.get("exerciseId", ""))
        exercise = Exercise.objects.select_related("session").get(id=exercise_id)
    except (json.JSONDecodeError, TypeError, ValueError, Exercise.DoesNotExist):
        return JsonResponse({"error": "Choose a valid exercise."}, status=400)

    previous_lesson_note = str(payload.get("previousLessonNote", "")).strip()
    if not previous_lesson_note:
        return JsonResponse(
            {"error": "Please enter the lesson you have practiced previously."},
            status=400,
        )

    access, created = StudentExerciseAccess.objects.get_or_create(
        student=request.user,
        exercise=exercise,
        defaults={
            "status": StudentExerciseAccess.Status.PENDING,
            "previous_lesson_note": previous_lesson_note,
        },
    )
    if not created:
        update_fields = ["previous_lesson_note", "updated_at"]
        access.previous_lesson_note = previous_lesson_note
        if access.status == StudentExerciseAccess.Status.REJECTED:
            access.status = StudentExerciseAccess.Status.PENDING
            access.reviewed_by = None
            access.reviewed_at = None
            update_fields.extend(["status", "reviewed_by", "reviewed_at"])
        access.save(update_fields=update_fields)

    return JsonResponse({"access": student_exercise_summary(access)}, status=201 if created else 200)


def grant_exercise_access(request):
    if not request.user.is_authenticated:
        return JsonResponse({"error": "Sign in to manage exercise access."}, status=401)
    inactive_resp = _ensure_active_authenticated(request)
    if inactive_resp:
        return inactive_resp
    if request.method != "POST":
        return JsonResponse({"error": "Method not allowed."}, status=405)

    role = user_role(request.user)
    if role not in {UserProfile.Role.ADMIN, UserProfile.Role.TEACHER}:
        return JsonResponse({"error": "Only teachers and admins can grant exercise access."}, status=403)

    try:
        payload = json.loads(request.body)
        student_id = int(payload.get("studentId", ""))
        exercise_id = int(payload.get("exerciseId", ""))
        new_status = str(payload.get("status", StudentExerciseAccess.Status.APPROVED)).strip().lower()
        if new_status not in {
            StudentExerciseAccess.Status.APPROVED,
            StudentExerciseAccess.Status.REJECTED,
        }:
            raise ValueError("Invalid access status.")
        student = get_user_model().objects.select_related("profile").get(
            id=student_id,
            profile__role=UserProfile.Role.STUDENT,
        )
        exercise = Exercise.objects.select_related("session").get(id=exercise_id)
    except (json.JSONDecodeError, TypeError, ValueError, get_user_model().DoesNotExist, Exercise.DoesNotExist) as error:
        return JsonResponse({"error": str(error) or "Invalid student or exercise."}, status=400)

    if not can_manage_student(request.user, student):
        return JsonResponse(
            {"error": "Teachers can only manage exercise access for their own students."},
            status=403,
        )

    access, _ = StudentExerciseAccess.objects.get_or_create(
        student=student,
        exercise=exercise,
        defaults={"status": new_status},
    )
    access.status = new_status
    access.reviewed_by = request.user
    access.reviewed_at = timezone.now()
    access.save(update_fields=["status", "reviewed_by", "reviewed_at", "updated_at"])

    return JsonResponse({"access": student_exercise_summary(access)})


def record_exercise_part_listen(request, exercise_id):
    if not request.user.is_authenticated:
        return JsonResponse({"error": "Sign in to record listening progress."}, status=401)
    inactive_resp = _ensure_active_authenticated(request)
    if inactive_resp:
        return inactive_resp
    if request.method != "POST":
        return JsonResponse({"error": "Method not allowed."}, status=405)
    if user_role(request.user) != UserProfile.Role.STUDENT:
        return JsonResponse({"error": "Only students record exercise part listens."}, status=403)

    access = StudentExerciseAccess.objects.select_related("exercise").filter(
        student=request.user,
        exercise_id=exercise_id,
        status=StudentExerciseAccess.Status.APPROVED,
    ).first()
    if not access:
        return JsonResponse({"error": "You do not have access to this exercise."}, status=403)

    try:
        payload = json.loads(request.body)
        part_keys = payload.get("partKeys")
        if not isinstance(part_keys, list) or not part_keys:
            raise ValueError("partKeys must be a non-empty list.")
    except (json.JSONDecodeError, TypeError, ValueError) as error:
        return JsonResponse({"error": str(error) or "Invalid part keys."}, status=400)

    valid_parts = {item["partKey"]: item["partLabel"] for item in get_exercise_parts(access.exercise)}
    unique_keys = []
    for raw_key in part_keys:
        key = str(raw_key).strip()
        if key in valid_parts and key not in unique_keys:
            unique_keys.append(key)

    if not unique_keys:
        return JsonResponse({"error": "No valid playback parts were specified."}, status=400)

    with transaction.atomic():
        for key in unique_keys:
            prog, _ = StudentExercisePartProgress.objects.get_or_create(
                access=access,
                part_key=key,
                defaults={"part_label": valid_parts[key]},
            )
            prog.part_label = valid_parts[key]
            prog.listen_count = F("listen_count") + 1
            prog.save(update_fields=["part_label", "listen_count", "updated_at"])

    access.refresh_from_db()
    return JsonResponse({"access": student_exercise_summary(access)})


def update_student_declaration(request, exercise_id):
    if not request.user.is_authenticated:
        return JsonResponse({"error": "Sign in to update declarations."}, status=401)
    inactive_resp = _ensure_active_authenticated(request)
    if inactive_resp:
        return inactive_resp
    if request.method != "PATCH":
        return JsonResponse({"error": "Method not allowed."}, status=405)
    if user_role(request.user) != UserProfile.Role.STUDENT:
        return JsonResponse({"error": "Only students can update self-declarations."}, status=403)

    access = StudentExerciseAccess.objects.select_related("exercise").filter(
        student=request.user,
        exercise_id=exercise_id,
        status=StudentExerciseAccess.Status.APPROVED,
    ).first()
    if not access:
        return JsonResponse({"error": "You do not have access to this exercise."}, status=403)

    try:
        payload = json.loads(request.body)
        if not isinstance(payload, dict):
            raise ValueError("Request body must be a JSON object.")
    except (json.JSONDecodeError, TypeError, ValueError) as error:
        return JsonResponse({"error": str(error) or "Invalid payload."}, status=400)

    if "playAllSectionsWithTalam" in payload:
        val = payload.get("playAllSectionsWithTalam")
        if not isinstance(val, bool):
            return JsonResponse({"error": "playAllSectionsWithTalam must be boolean."}, status=400)
        access.play_all_sections_with_talam = val
        if not val:
            access.play_all_sections_with_talam_status = StudentExerciseAccess.VerificationStatus.PENDING
        access.save(update_fields=[
            "play_all_sections_with_talam",
            "play_all_sections_with_talam_status",
            "updated_at",
        ])

    part_key = payload.get("partKey")
    if part_key is not None:
        key = str(part_key).strip()
        valid_parts = {item["partKey"]: item["partLabel"] for item in get_exercise_parts(access.exercise)}
        if key not in valid_parts:
            return JsonResponse({"error": "Invalid playback part."}, status=400)
        prog, _ = StudentExercisePartProgress.objects.get_or_create(
            access=access,
            part_key=key,
            defaults={"part_label": valid_parts[key]},
        )
        updated_fields = ["part_label", "updated_at"]
        prog.part_label = valid_parts[key]
        for json_key, (bool_attr, status_attr) in PART_FIELD_MAP.items():
            if json_key in payload:
                val = payload[json_key]
                if not isinstance(val, bool):
                    return JsonResponse({"error": f"{json_key} must be boolean."}, status=400)
                setattr(prog, bool_attr, val)
                updated_fields.append(bool_attr)
                if not val:
                    setattr(prog, status_attr, StudentExerciseAccess.VerificationStatus.PENDING)
                    updated_fields.append(status_attr)
        prog.save(update_fields=list(dict.fromkeys(updated_fields)))

    access.refresh_from_db()
    return JsonResponse({"access": student_exercise_summary(access)})


def verify_student_exercise(request, access_id):
    if not request.user.is_authenticated:
        return JsonResponse({"error": "Sign in to verify student progress."}, status=401)
    inactive_resp = _ensure_active_authenticated(request)
    if inactive_resp:
        return inactive_resp
    if request.method != "PATCH":
        return JsonResponse({"error": "Method not allowed."}, status=405)

    role = user_role(request.user)
    if role not in {UserProfile.Role.ADMIN, UserProfile.Role.TEACHER}:
        return JsonResponse({"error": "Only teachers and admins can verify student answers."}, status=403)

    access = StudentExerciseAccess.objects.select_related("student", "exercise").filter(id=access_id).first()
    if not access:
        return JsonResponse({"error": "Student exercise record not found."}, status=404)
    if not can_manage_student(request.user, access.student):
        return JsonResponse({"error": "Teachers can only verify their own students."}, status=403)

    try:
        payload = json.loads(request.body)
        field = str(payload.get("field", "")).strip()
        status_val = str(payload.get("status", "")).strip()
        if status_val not in {
            StudentExerciseAccess.VerificationStatus.PENDING,
            StudentExerciseAccess.VerificationStatus.AGREED,
            StudentExerciseAccess.VerificationStatus.MORE_PRACTICE,
        }:
            raise ValueError("Invalid verification status.")
    except (json.JSONDecodeError, TypeError, ValueError) as error:
        return JsonResponse({"error": str(error) or "Invalid verification payload."}, status=400)

    if field == "playAllSectionsWithTalam":
        access.play_all_sections_with_talam_status = status_val
        access.save(update_fields=["play_all_sections_with_talam_status", "updated_at"])
    elif field in PART_FIELD_MAP:
        part_key = str(payload.get("partKey", "")).strip()
        valid_parts = {item["partKey"]: item["partLabel"] for item in get_exercise_parts(access.exercise)}
        if part_key not in valid_parts:
            return JsonResponse({"error": "Invalid playback part."}, status=400)
        prog, _ = StudentExercisePartProgress.objects.get_or_create(
            access=access,
            part_key=part_key,
            defaults={"part_label": valid_parts[part_key]},
        )
        _, status_attr = PART_FIELD_MAP[field]
        prog.part_label = valid_parts[part_key]
        setattr(prog, status_attr, status_val)
        prog.save(update_fields=["part_label", status_attr, "updated_at"])
    else:
        return JsonResponse({"error": "Invalid verification field."}, status=400)

    access.refresh_from_db()
    return JsonResponse({"access": student_exercise_summary(access)})


def revoke_exercise_access(request, access_id):
    if not request.user.is_authenticated:
        return JsonResponse({"error": "Sign in to manage exercise access."}, status=401)
    inactive_resp = _ensure_active_authenticated(request)
    if inactive_resp:
        return inactive_resp
    if request.method != "DELETE":
        return JsonResponse({"error": "Method not allowed."}, status=405)

    role = user_role(request.user)
    if role not in {UserProfile.Role.ADMIN, UserProfile.Role.TEACHER}:
        return JsonResponse({"error": "Only teachers and admins can remove exercise access."}, status=403)

    access = StudentExerciseAccess.objects.select_related("student", "exercise").filter(id=access_id).first()
    if not access:
        return JsonResponse({"error": "Student exercise access record not found."}, status=404)
    if not can_manage_student(request.user, access.student):
        return JsonResponse(
            {"error": "Teachers can only remove exercise access for their own students."},
            status=403,
        )

    access.delete()
    return JsonResponse({"removed": True, "accessId": access_id})


def _require_admin_json(request):
    if not request.user.is_authenticated:
        return None, JsonResponse({"error": "Sign in to edit exercises."}, status=401)
    inactive_resp = _ensure_active_authenticated(request)
    if inactive_resp:
        return None, inactive_resp
    if user_role(request.user) != UserProfile.Role.ADMIN:
        return None, JsonResponse({"error": "Only admin users can edit exercises."}, status=403)
    try:
        payload = json.loads(request.body.decode("utf-8") or "{}")
    except (UnicodeDecodeError, json.JSONDecodeError):
        return None, JsonResponse({"error": "Invalid JSON body."}, status=400)
    if not isinstance(payload, dict):
        return None, JsonResponse({"error": "JSON body must be an object."}, status=400)
    return payload, None


def _parse_optional_ragam(raw_ragam_id):
    if raw_ragam_id in (None, "", "none"):
        return None, None
    try:
        ragam = Ragam.objects.get(id=int(raw_ragam_id))
    except (ValueError, TypeError, Ragam.DoesNotExist):
        return None, JsonResponse({"error": "Selected ragam was not found."}, status=400)
    return ragam, None


def _parse_non_negative_int(value, field_name):
    try:
        parsed = int(value)
    except (ValueError, TypeError):
        return None, JsonResponse({"error": f"{field_name} must be an integer."}, status=400)
    if parsed < 0:
        return None, JsonResponse({"error": f"{field_name} must be 0 or greater."}, status=400)
    return parsed, None


def _parse_optional_int(value, field_name, min_val=0):
    if value in (None, ""):
        return None, None
    try:
        parsed = int(value)
    except (ValueError, TypeError):
        return None, JsonResponse({"error": f"{field_name} must be an integer."}, status=400)
    if min_val is not None and parsed < min_val:
        return None, JsonResponse({"error": f"{field_name} must be {min_val} or greater."}, status=400)
    return parsed, None


def admin_update_exercise(request, exercise_id):
    if request.method not in {"PATCH", "PUT"}:
        return JsonResponse({"error": "Method not allowed."}, status=405)
    payload, error_resp = _require_admin_json(request)
    if error_resp:
        return error_resp

    exercise = Exercise.objects.filter(id=exercise_id).first()
    if not exercise:
        return JsonResponse({"error": "Exercise not found."}, status=404)

    if "title" in payload:
        title = str(payload.get("title") or "").strip()
        if not title:
            return JsonResponse({"error": "Exercise title is required."}, status=400)
        exercise.title = title[:120]
    if "description" in payload:
        exercise.description = str(payload.get("description") or "")
    if "notes" in payload:
        exercise.notes = str(payload.get("notes") or "")
    if "lyrics" in payload:
        exercise.lyrics = str(payload.get("lyrics") or "")
    if "gamakam" in payload:
        exercise.gamakam = str(payload.get("gamakam") or "")
    if "autoSubnotes" in payload:
        exercise.auto_subnotes = str(payload.get("autoSubnotes") or "")
    if "manualSubnotes" in payload:
        exercise.manual_subnotes = str(payload.get("manualSubnotes") or "")
    if "importedHtml" in payload:
        exercise.imported_html = str(payload.get("importedHtml") or "")

    if "sessionId" in payload:
        try:
            exercise.session = Session.objects.get(id=int(payload["sessionId"]))
        except (ValueError, TypeError, Session.DoesNotExist):
            return JsonResponse({"error": "Selected session was not found."}, status=400)
    if "talamId" in payload:
        try:
            exercise.talam = Talam.objects.get(id=int(payload["talamId"]))
        except (ValueError, TypeError, Talam.DoesNotExist):
            return JsonResponse({"error": "Selected talam was not found."}, status=400)
    if "ragamId" in payload:
        ragam, ragam_err = _parse_optional_ragam(payload.get("ragamId"))
        if ragam_err:
            return ragam_err
        exercise.ragam = ragam
        exercise.melakarta = ragam.melakarta if ragam else None
    if "composerName" in payload:
        composer_name = str(payload.get("composerName") or "").strip()[:120]
        exercise.composer = (
            Composer.objects.get_or_create(name=composer_name)[0]
            if composer_name
            else None
        )
    if "defaultBpm" in payload:
        raw_bpm = payload.get("defaultBpm")
        if raw_bpm in (None, ""):
            exercise.default_bpm = None
        else:
            try:
                bpm = int(raw_bpm)
            except (ValueError, TypeError):
                return JsonResponse({"error": "Default BPM must be a whole number."}, status=400)
            if bpm < 20 or bpm > 300:
                return JsonResponse({"error": "Default BPM must be between 20 and 300."}, status=400)
            exercise.default_bpm = bpm
    if "position" in payload:
        pos, pos_err = _parse_non_negative_int(payload.get("position"), "Position")
        if pos_err:
            return pos_err
        exercise.position = pos
    if "noteDurationFixed" in payload:
        exercise.note_duration_fixed = bool(payload.get("noteDurationFixed"))
    if "repeatToCompleteTalam" in payload:
        exercise.repeat_to_complete_talam = bool(payload.get("repeatToCompleteTalam"))
    if "completeTalamWithEmptyNotes" in payload:
        exercise.complete_talam_with_empty_notes = bool(payload.get("completeTalamWithEmptyNotes"))

    exercise.save()
    return JsonResponse({"exercise": exercise.as_dict()})


def _apply_section_payload(section, payload):
    if "title" in payload:
        title = str(payload.get("title") or "").strip()
        if not title:
            return JsonResponse({"error": "Section title is required."}, status=400)
        section.title = title[:120]
    if "description" in payload:
        section.description = str(payload.get("description") or "")
    if "ragamId" in payload:
        ragam, ragam_err = _parse_optional_ragam(payload.get("ragamId"))
        if ragam_err:
            return ragam_err
        section.ragam = ragam
    if "noTalam" in payload:
        section.no_talam = bool(payload.get("noTalam"))
    if "startNotesGap" in payload:
        raw_gap = payload.get("startNotesGap")
        try:
            gap = Decimal(str(raw_gap if raw_gap not in (None, "") else "0"))
        except InvalidOperation:
            return JsonResponse({"error": "Start notes gap must be a number."}, status=400)
        if gap < 0 or (gap * 2) % 1 != 0:
            return JsonResponse({"error": "Start notes gap must be 0 or a multiple of 0.5."}, status=400)
        section.start_notes_gap = gap
    if "notes" in payload:
        notes = str(payload.get("notes") or "")
        if not notes.strip():
            return JsonResponse({"error": "Section notes cannot be empty."}, status=400)
        section.notes = notes
    if "lyrics" in payload:
        section.lyrics = str(payload.get("lyrics") or "")
    if "gamakam" in payload:
        section.gamakam = str(payload.get("gamakam") or "")
    if "autoSubnotes" in payload:
        section.auto_subnotes = str(payload.get("autoSubnotes") or "")
    if "manualSubnotes" in payload:
        section.manual_subnotes = str(payload.get("manualSubnotes") or "")
    if "position" in payload:
        pos, pos_err = _parse_non_negative_int(payload.get("position"), "Position")
        if pos_err:
            return pos_err
        section.position = pos
    return None


def admin_create_exercise_section(request, exercise_id):
    if request.method != "POST":
        return JsonResponse({"error": "Method not allowed."}, status=405)
    payload, error_resp = _require_admin_json(request)
    if error_resp:
        return error_resp

    exercise = Exercise.objects.filter(id=exercise_id).first()
    if not exercise:
        return JsonResponse({"error": "Exercise not found."}, status=404)

    next_position = (
        exercise.sections.order_by("-position").values_list("position", flat=True).first() or 0
    ) + 1
    section = ExerciseSection(
        exercise=exercise,
        title="New Section",
        notes="S",
        position=next_position,
    )
    err = _apply_section_payload(section, payload)
    if err:
        return err
    section.save()
    return JsonResponse({"section": section.as_dict(), "exercise": exercise.as_dict()}, status=201)


def admin_update_exercise_section(request, exercise_id, section_id):
    if request.method not in {"PATCH", "PUT"}:
        return JsonResponse({"error": "Method not allowed."}, status=405)
    payload, error_resp = _require_admin_json(request)
    if error_resp:
        return error_resp

    section = ExerciseSection.objects.select_related("exercise").filter(
        id=section_id,
        exercise_id=exercise_id,
    ).first()
    if not section:
        return JsonResponse({"error": "Exercise section not found."}, status=404)

    err = _apply_section_payload(section, payload)
    if err:
        return err
    section.save()
    return JsonResponse({"section": section.as_dict(), "exercise": section.exercise.as_dict()})


def admin_clone_exercise(request, exercise_id):
    if request.method != "POST":
        return JsonResponse({"error": "Method not allowed."}, status=405)
    _, error_resp = _require_admin_json(request)
    if error_resp:
        return error_resp

    source = Exercise.objects.filter(id=exercise_id).prefetch_related(
        "sections",
        "playback_parts",
    ).first()
    if not source:
        return JsonResponse({"error": "Exercise not found."}, status=404)

    with transaction.atomic():
        cloned = Exercise.objects.create(
            title=f"Copy of {source.title}"[:120],
            description=source.description,
            notes=source.notes,
            lyrics=source.lyrics,
            gamakam=source.gamakam,
            auto_subnotes=source.auto_subnotes,
            manual_subnotes=source.manual_subnotes,
            imported_html=source.imported_html,
            session=source.session,
            talam=source.talam,
            melakarta=source.melakarta,
            ragam=source.ragam,
            composer=source.composer,
            default_bpm=source.default_bpm,
            note_duration_fixed=source.note_duration_fixed,
            repeat_to_complete_talam=source.repeat_to_complete_talam,
            complete_talam_with_empty_notes=source.complete_talam_with_empty_notes,
            position=source.position + 1,
        )

        section_id_map = {}
        for sec in source.sections.order_by("position", "id"):
            new_sec = ExerciseSection.objects.create(
                exercise=cloned,
                title=sec.title,
                description=sec.description,
                ragam=sec.ragam,
                no_talam=sec.no_talam,
                start_notes_gap=sec.start_notes_gap,
                notes=sec.notes,
                lyrics=sec.lyrics,
                gamakam=sec.gamakam,
                auto_subnotes=sec.auto_subnotes,
                manual_subnotes=sec.manual_subnotes,
                position=sec.position,
            )
            section_id_map[sec.id] = new_sec.id

        for part in source.playback_parts.order_by("step_number", "position", "id"):
            mapped_section_id = section_id_map.get(part.section_id)
            if not mapped_section_id:
                continue
            mapped_order = [
                section_id_map[sid]
                for sid in (part.section_order or [])
                if sid in section_id_map
            ]
            ExercisePlaybackPart.objects.create(
                exercise=cloned,
                name=part.name,
                step_number=part.step_number,
                position=part.position,
                section_id=mapped_section_id,
                section_order=mapped_order,
                notes_per_beat=part.notes_per_beat,
                repeat_count=part.repeat_count,
                text_above_table=part.text_above_table,
                text_below_table=part.text_below_table,
                allow_for_all_users=part.allow_for_all_users,
            )

    return JsonResponse({"exercise": cloned.as_dict()}, status=201)


def admin_clone_exercise_section(request, exercise_id, section_id):
    if request.method != "POST":
        return JsonResponse({"error": "Method not allowed."}, status=405)
    _, error_resp = _require_admin_json(request)
    if error_resp:
        return error_resp

    source = ExerciseSection.objects.select_related("exercise").filter(
        id=section_id,
        exercise_id=exercise_id,
    ).first()
    if not source:
        return JsonResponse({"error": "Exercise section not found."}, status=404)

    exercise = source.exercise
    with transaction.atomic():
        ordered = list(exercise.sections.order_by("position", "id"))
        source_index = next((idx for idx, s in enumerate(ordered) if s.id == source.id), len(ordered) - 1)
        insert_position = source.position + 1

        prev_pos = insert_position
        for trailing in ordered[source_index + 1:]:
            next_pos = max(trailing.position + 1, prev_pos + 1)
            if trailing.position != next_pos:
                trailing.position = next_pos
                trailing.save(update_fields=["position"])
            prev_pos = next_pos

        cloned = ExerciseSection.objects.create(
            exercise=exercise,
            title=f"Copy of {source.title}"[:120],
            description=source.description,
            ragam=source.ragam,
            no_talam=source.no_talam,
            start_notes_gap=source.start_notes_gap,
            notes=source.notes,
            lyrics=source.lyrics,
            gamakam=source.gamakam,
            auto_subnotes=source.auto_subnotes,
            manual_subnotes=source.manual_subnotes,
            position=insert_position,
        )

    return JsonResponse({"section": cloned.as_dict(), "exercise": exercise.as_dict()}, status=201)


def _apply_playback_part_payload(part, exercise, payload):
    if "name" in payload:
        part.name = str(payload.get("name") or "").strip()
    if "stepNumber" in payload:
        step_num, err = _parse_optional_int(payload.get("stepNumber"), "Step number", min_val=1)
        if err:
            return err
        if step_num is None:
            return JsonResponse({"error": "Step number is required."}, status=400)
        part.step_number = step_num
    if "position" in payload:
        pos, err = _parse_optional_int(payload.get("position"), "Position", min_val=0)
        if err:
            return err
        if pos is not None:
            part.position = pos
    if "sectionId" in payload:
        sec_id = payload.get("sectionId")
        section = exercise.sections.filter(id=sec_id).first() if sec_id else None
        if not section:
            return JsonResponse({"error": "Selected section does not belong to this exercise."}, status=400)
        part.section = section
    if "sectionOrder" in payload:
        raw_order = payload.get("sectionOrder") or []
        if not isinstance(raw_order, list):
            return JsonResponse({"error": "sectionOrder must be a list of section IDs."}, status=400)
        valid_ids = set(exercise.sections.values_list("id", flat=True))
        cleaned_order = []
        for sid in raw_order:
            try:
                int_id = int(sid)
            except (TypeError, ValueError):
                return JsonResponse({"error": "Invalid section ID in sectionOrder."}, status=400)
            if int_id not in valid_ids:
                return JsonResponse({"error": "All sections in sectionOrder must belong to this exercise."}, status=400)
            cleaned_order.append(int_id)
        part.section_order = cleaned_order
    if "notesPerBeat" in payload:
        raw_npb = payload.get("notesPerBeat")
        try:
            npb = Decimal(str(raw_npb))
        except (InvalidOperation, TypeError, ValueError):
            return JsonResponse({"error": "Notes per beat must be a number."}, status=400)
        part.notes_per_beat = npb
    if "repeatCount" in payload:
        rep, err = _parse_optional_int(payload.get("repeatCount"), "Repeat count", min_val=1)
        if err:
            return err
        if rep is None:
            return JsonResponse({"error": "Repeat count must be at least 1."}, status=400)
        part.repeat_count = rep
    if "textAboveTable" in payload:
        part.text_above_table = str(payload.get("textAboveTable") or "")
    if "textBelowTable" in payload:
        part.text_below_table = str(payload.get("textBelowTable") or "")
    if "allowForAllUsers" in payload:
        part.allow_for_all_users = bool(payload.get("allowForAllUsers"))

    try:
        part.full_clean()
    except ValidationError as exc:
        msg = "; ".join(
            f"{field}: {', '.join(msgs)}" for field, msgs in exc.message_dict.items()
        )
        return JsonResponse({"error": msg}, status=400)
    return None


def admin_create_playback_part(request, exercise_id):
    if request.method != "POST":
        return JsonResponse({"error": "Method not allowed."}, status=405)
    payload, error_resp = _require_admin_json(request)
    if error_resp:
        return error_resp

    exercise = Exercise.objects.filter(id=exercise_id).first()
    if not exercise:
        return JsonResponse({"error": "Exercise not found."}, status=404)

    first_section = exercise.sections.order_by("position", "id").first()
    if not first_section and "sectionId" not in payload:
        return JsonResponse({"error": "Add at least one section before creating a playback part."}, status=400)

    next_step = (
        exercise.playback_parts.order_by("-step_number").values_list("step_number", flat=True).first() or 0
    ) + 1
    part = ExercisePlaybackPart(
        exercise=exercise,
        step_number=next_step,
        position=0,
        section=first_section,
        notes_per_beat=Decimal("1.0"),
        repeat_count=1,
    )
    err = _apply_playback_part_payload(part, exercise, payload)
    if err:
        return err
    part.save()
    return JsonResponse({"playbackPart": part.as_dict(), "exercise": exercise.as_dict()}, status=201)


def admin_update_playback_part(request, exercise_id, part_id):
    if request.method not in {"PATCH", "PUT", "DELETE"}:
        return JsonResponse({"error": "Method not allowed."}, status=405)

    if request.method == "DELETE":
        if not request.user.is_authenticated:
            return JsonResponse({"error": "Sign in to edit exercises."}, status=401)
        inactive_resp = _ensure_active_authenticated(request)
        if inactive_resp:
            return inactive_resp
        if user_role(request.user) != UserProfile.Role.ADMIN:
            return JsonResponse({"error": "Only admin users can edit exercises."}, status=403)
        part = ExercisePlaybackPart.objects.select_related("exercise").filter(
            id=part_id,
            exercise_id=exercise_id,
        ).first()
        if not part:
            return JsonResponse({"error": "Playback part not found."}, status=404)
        exercise = part.exercise
        part.delete()
        return JsonResponse({"exercise": exercise.as_dict()})

    payload, error_resp = _require_admin_json(request)
    if error_resp:
        return error_resp

    part = ExercisePlaybackPart.objects.select_related("exercise").filter(
        id=part_id,
        exercise_id=exercise_id,
    ).first()
    if not part:
        return JsonResponse({"error": "Playback part not found."}, status=404)

    err = _apply_playback_part_payload(part, part.exercise, payload)
    if err:
        return err
    part.save()
    return JsonResponse({"playbackPart": part.as_dict(), "exercise": part.exercise.as_dict()})


def admin_clone_playback_part(request, exercise_id, part_id):
    if request.method != "POST":
        return JsonResponse({"error": "Method not allowed."}, status=405)
    _, error_resp = _require_admin_json(request)
    if error_resp:
        return error_resp

    source = ExercisePlaybackPart.objects.select_related("exercise").filter(
        id=part_id,
        exercise_id=exercise_id,
    ).first()
    if not source:
        return JsonResponse({"error": "Playback part not found."}, status=404)

    exercise = source.exercise
    with transaction.atomic():
        next_step = (
            exercise.playback_parts.order_by("-step_number").values_list("step_number", flat=True).first() or 0
        ) + 1
        cloned = ExercisePlaybackPart.objects.create(
            exercise=exercise,
            name=f"Copy of {source.name}"[:120] if source.name else "",
            step_number=next_step,
            position=source.position,
            section=source.section,
            section_order=list(source.section_order or []),
            notes_per_beat=source.notes_per_beat,
            repeat_count=source.repeat_count,
            text_above_table=source.text_above_table,
            text_below_table=source.text_below_table,
            allow_for_all_users=source.allow_for_all_users,
        )

    return JsonResponse({"playbackPart": cloned.as_dict(), "exercise": exercise.as_dict()}, status=201)
