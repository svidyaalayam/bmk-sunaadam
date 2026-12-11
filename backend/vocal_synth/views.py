from django.shortcuts import get_object_or_404
from rest_framework import permissions, status
from rest_framework.response import Response
from rest_framework.views import APIView

from .models import VocalRenderJob
from .serializers import VocalRenderJobSerializer, VocalRenderRequestSerializer
from .tasks import render_composition_task


class VocalRenderCreateView(APIView):
    """
    POST /api/vocal-synth/render/
    Validates composition JSON, creates VocalRenderJob, and enqueues Celery task.
    """

    permission_classes = [permissions.AllowAny]

    def post(self, request):
        serializer = VocalRenderRequestSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        data = serializer.validated_data

        title = (
            data.get("composition_title")
            or data["composition_json"].get("title")
            or "Untitled Composition"
        )
        job = VocalRenderJob.objects.create(
            composition_title=title[:255],
            composition_json=data["composition_json"],
            voice=data["voice"],
            tonic_hz=data["tonic_hz"],
            beat_duration_sec=data["beat_duration_sec"],
            enable_gamakas=data["enable_gamakas"],
            join_segments=data["join_segments"],
            status=VocalRenderJob.Status.PENDING,
        )

        render_composition_task.delay(str(job.id))
        return Response(
            {
                "job_id": str(job.id),
                "status": job.status,
            },
            status=status.HTTP_202_ACCEPTED,
        )


class VocalRenderJobDetailView(APIView):
    """
    GET /api/vocal-synth/jobs/<uuid:job_id>/
    Returns current job status, wav_url, mp3_url, and error_message.
    """

    permission_classes = [permissions.AllowAny]

    def get(self, request, job_id):
        job = get_object_or_404(VocalRenderJob, id=job_id)
        serializer = VocalRenderJobSerializer(job, context={"request": request})
        return Response(serializer.data, status=status.HTTP_200_OK)
