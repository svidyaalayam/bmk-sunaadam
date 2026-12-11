"""Thread-safe Singleton ONNX Runtime DiffSinger synthesis engine + WAV/MP3 export."""

from __future__ import annotations

import io
import json
import logging
from pathlib import Path
import threading
from typing import Any, Callable

from django.conf import settings
import numpy as np
import onnxruntime as ort
from pydub import AudioSegment
import soundfile as sf

from .g2p import END_SILENCE_SEC, SR, START_SILENCE_SEC, align_section_phonemes
from .gamaka import generate_f0_contour
from .parser import SectionRenderPlan, parse_composition

PART_GAP_SEC = 0.0
EDGE_FADE_SEC = 0.005
PEAK_TARGET = 0.90
logger = logging.getLogger(__name__)


def _load_vocab(path: Path) -> dict[str, int]:
    """Load phoneme or language mapping from JSON (dict or list) or TXT."""
    if path.suffix == ".txt":
        lines = path.read_text(encoding="utf-8").splitlines()
        return {line.strip(): idx for idx, line in enumerate(lines) if line.strip()}

    data = json.loads(path.read_text(encoding="utf-8"))
    if isinstance(data, dict):
        return {str(k): int(v) for k, v in data.items()}
    if isinstance(data, list):
        return {str(tok): idx for idx, tok in enumerate(data)}
    raise ValueError(f"Unsupported vocab format in {path}")


def _load_embed(path: Path) -> np.ndarray:
    """Load raw float32 speaker embedding of shape (384,)."""
    raw = np.fromfile(path, dtype=np.float32)
    if raw.size != 384:
        try:
            loaded = np.load(path, allow_pickle=False)
            raw = np.asarray(loaded, dtype=np.float32).reshape(-1)
        except Exception as exc:
            raise ValueError(f"Expected 384 float32 values in {path}, got {raw.size}") from exc
    return raw.reshape(384)


def _create_session(model_path: Path) -> ort.InferenceSession:
    if not model_path.exists():
        raise FileNotFoundError(f"Missing ONNX model file: {model_path}")
    opts = ort.SessionOptions()
    opts.graph_optimization_level = ort.GraphOptimizationLevel.ORT_ENABLE_ALL
    return ort.InferenceSession(
        str(model_path),
        sess_options=opts,
        providers=["CPUExecutionProvider"],
    )


class VocalModelManager:
    """Thread-safe Singleton manager that loads ONNX sessions once per worker process."""

    _instance: VocalModelManager | None = None
    _init_lock = threading.Lock()

    def __new__(cls) -> VocalModelManager:
        if cls._instance is None:
            with cls._init_lock:
                if cls._instance is None:
                    inst = super().__new__(cls)
                    inst._load_lock = threading.RLock()
                    inst._chiaki: dict[str, Any] | None = None
                    inst._pjs: dict[str, Any] | None = None
                    inst._vocoder: ort.InferenceSession | None = None
                    cls._instance = inst
        return cls._instance

    @property
    def models_dir(self) -> Path:
        return Path(getattr(settings, "VOCAL_MODELS_DIR", "models_weights"))

    def get_vocoder(self) -> ort.InferenceSession:
        if self._vocoder is None:
            with self._load_lock:
                if self._vocoder is None:
                    voc_path = (
                        self.models_dir / "chiaki" / "dsvocoder" / "chiaki_vocoder_2026.12.1.onnx"
                    )
                    self._vocoder = _create_session(voc_path)
        return self._vocoder

    def get_chiaki(self) -> dict[str, Any]:
        if self._chiaki is None:
            with self._load_lock:
                if self._chiaki is None:
                    base = self.models_dir / "chiaki"
                    self._chiaki = {
                        "phonemes": _load_vocab(base / "files" / "phonemes.json"),
                        "phonemes_variance": _load_vocab(base / "files" / "phonemes-variance.json"),
                        "languages": _load_vocab(base / "files" / "languages.json"),
                        "acoustic_embed": _load_embed(base / "embeds" / "chiaki.emb"),
                        "variance_embed": _load_embed(base / "dsvariance" / "embeds" / "chiaki.emb"),
                        "linguistic_sess": _create_session(
                            base / "files" / "linguistic-variance.onnx"
                        ),
                        "variance_sess": _create_session(base / "files" / "variance.onnx"),
                        "acoustic_sess": _create_session(base / "files" / "acoustic.onnx"),
                        "vocoder_sess": self.get_vocoder(),
                    }
        return self._chiaki

    def get_pjs(self) -> dict[str, Any]:
        if self._pjs is None:
            with self._load_lock:
                if self._pjs is None:
                    base = self.models_dir / "pjs"
                    self._pjs = {
                        "phonemes": _load_vocab(base / "phonemes.txt"),
                        "acoustic_sess": _create_session(base / "acoustic.onnx"),
                        "vocoder_sess": self.get_vocoder(),
                    }
        return self._pjs


def _encode_tokens(tokens: list[str], vocab: dict[str, int], fallback: str = "SP") -> np.ndarray:
    fb_id = vocab.get(fallback, 0)
    ids = [vocab.get(tok, fb_id) for tok in tokens]
    return np.asarray([ids], dtype=np.int64)


def _synthesize_chiaki_section(
    section: SectionRenderPlan,
    enable_gamakas: bool,
    manager: VocalModelManager,
) -> np.ndarray:
    bundle = manager.get_chiaki()
    aligned = align_section_phonemes(section.spans, voice="female")
    f0_1d = generate_f0_contour(
        spans=section.spans,
        span_frame_ranges=aligned.span_frame_ranges,
        total_frames=aligned.total_frames,
        enable_gamakas=enable_gamakas,
    )

    f_len = aligned.total_frames
    ph_dur = np.asarray([aligned.ph_dur_frames], dtype=np.int64)
    lang_ids = _encode_tokens(aligned.languages, bundle["languages"], fallback="SP")
    f0 = f0_1d.reshape(1, f_len).astype(np.float32)

    var_tokens = _encode_tokens(aligned.phonemes, bundle["phonemes_variance"])
    encoder_out = bundle["linguistic_sess"].run(
        ["encoder_out"],
        {
            "tokens": var_tokens,
            "languages": lang_ids,
            "ph_dur": ph_dur,
        },
    )[0]

    pitch = (69.0 + 12.0 * np.log2(np.maximum(f0, 1e-5) / 440.0)).astype(np.float32)
    zeros_1f = np.zeros((1, f_len), dtype=np.float32)
    retake = np.ones((1, f_len, 2), dtype=bool)
    var_spk = np.broadcast_to(bundle["variance_embed"], (1, f_len, 384)).copy()
    breathiness_pred, tension_pred = bundle["variance_sess"].run(
        None,
        {
            "encoder_out": encoder_out,
            "ph_dur": ph_dur,
            "pitch": pitch,
            "breathiness": zeros_1f,
            "tension": zeros_1f,
            "retake": retake,
            "spk_embed": var_spk,
            "steps": np.array(10, dtype=np.int64),
        },
    )

    ac_tokens = _encode_tokens(aligned.phonemes, bundle["phonemes"])
    ones_1f = np.ones((1, f_len), dtype=np.float32)
    ac_spk = np.broadcast_to(bundle["acoustic_embed"], (1, f_len, 384)).copy()
    (mel,) = bundle["acoustic_sess"].run(
        None,
        {
            "tokens": ac_tokens,
            "languages": lang_ids,
            "durations": ph_dur,
            "f0": f0,
            "tension": tension_pred,
            "breathiness": breathiness_pred,
            "gender": zeros_1f,
            "velocity": ones_1f,
            "spk_embed": ac_spk,
            "depth": np.array(0.3, dtype=np.float32),
            "steps": np.array(20, dtype=np.int64),
        },
    )

    (waveform,) = bundle["vocoder_sess"].run(
        None,
        {
            "mel": mel.astype(np.float32),
            "f0": f0,
        },
    )
    return np.asarray(waveform, dtype=np.float32).reshape(-1)


def _synthesize_pjs_section(
    section: SectionRenderPlan,
    enable_gamakas: bool,
    manager: VocalModelManager,
) -> np.ndarray:
    bundle = manager.get_pjs()
    aligned = align_section_phonemes(section.spans, voice="male")
    f0_1d = generate_f0_contour(
        spans=section.spans,
        span_frame_ranges=aligned.span_frame_ranges,
        total_frames=aligned.total_frames,
        enable_gamakas=enable_gamakas,
    )

    f_len = aligned.total_frames
    tokens = _encode_tokens(aligned.phonemes, bundle["phonemes"])
    durations = np.asarray([aligned.ph_dur_frames], dtype=np.int64)
    f0 = f0_1d.reshape(1, f_len).astype(np.float32)

    (mel,) = bundle["acoustic_sess"].run(
        None,
        {
            "tokens": tokens,
            "durations": durations,
            "f0": f0,
            "depth": np.array(300, dtype=np.int64),
            "speedup": np.array(10, dtype=np.int64),
        },
    )

    scaled_mel = (mel * np.float32(np.log(10.0))).astype(np.float32)
    (waveform,) = bundle["vocoder_sess"].run(
        None,
        {
            "mel": scaled_mel,
            "f0": f0,
        },
    )
    return np.asarray(waveform, dtype=np.float32).reshape(-1)


def _trim_sp_padding(wav: np.ndarray) -> np.ndarray:
    """Trim SP boundary silence padding after vocoder inference and apply 5ms edge fade."""
    start_trim = int(round(START_SILENCE_SEC * SR))
    end_trim = int(round(END_SILENCE_SEC * SR))
    if wav.size > start_trim + end_trim + int(0.05 * SR):
        trimmed = wav[start_trim : wav.size - end_trim].copy()
    else:
        trimmed = wav.copy()

    fade_samples = min(int(round(EDGE_FADE_SEC * SR)), trimmed.size // 4)
    if fade_samples > 1:
        ramp = np.linspace(0.0, 1.0, fade_samples, dtype=np.float32)
        trimmed[:fade_samples] *= ramp
        trimmed[-fade_samples:] *= ramp[::-1]
    return trimmed


def _encode_audio_bytes(wav: np.ndarray) -> tuple[bytes, bytes]:
    """Peak-normalize waveform to 0.90 and encode as (wav_bytes, mp3_bytes)."""
    peak = float(np.max(np.abs(wav))) if wav.size else 0.0
    normalized = (wav / (peak + 1e-7) * PEAK_TARGET).astype(np.float32)

    wav_buf = io.BytesIO()
    sf.write(wav_buf, normalized, SR, subtype="PCM_16", format="WAV")
    wav_bytes = wav_buf.getvalue()

    wav_buf.seek(0)
    audio_seg = AudioSegment.from_wav(wav_buf)
    mp3_buf = io.BytesIO()
    audio_seg.export(mp3_buf, format="mp3", bitrate="192k")
    mp3_bytes = mp3_buf.getvalue()
    return wav_bytes, mp3_bytes


def synthesize_composition_detailed(
    composition_json: dict,
    voice: str = "female",
    tonic_hz: float = 261.6256,
    beat_duration_sec: float = 0.70,
    enable_gamakas: bool = True,
    join_segments: bool = True,
    progress_callback: Callable[[str], None] | None = None,
) -> dict[str, Any]:
    """
    Synthesize selected parts/sections into per-segment WAV/MP3 bytes and,
    when join_segments=True, a gapless combined WAV/MP3.
    """
    def report(msg: str) -> None:
        logger.info(msg)
        if progress_callback:
            progress_callback(msg)

    parts = parse_composition(
        composition_json=composition_json,
        tonic_hz=tonic_hz,
        beat_duration_sec=beat_duration_sec,
    )
    if not parts:
        raise ValueError("No valid sections or notes found in composition_json.")

    voice_label = "PJS (Male)" if voice == "male" else "CHiAKi (Female)"
    report(f"Loading {voice_label} ONNX voicebank…")
    manager = VocalModelManager()
    if voice == "male":
        manager.get_pjs()
    else:
        manager.get_chiaki()

    unique_keys: list[tuple[str, int, str, float]] = []
    for part in parts:
        for sec in part.sections:
            k = (sec.title, sec.notes_per_beat, voice, float(tonic_hz))
            if k not in unique_keys:
                unique_keys.append(k)
    total_unique = len(unique_keys)

    section_cache: dict[tuple[str, int, str, float], np.ndarray] = {}
    rendered_parts: list[np.ndarray] = []
    segment_exports: list[dict[str, Any]] = []

    for part in parts:
        part_chunks: list[np.ndarray] = []
        for sec in part.sections:
            cache_key = (sec.title, sec.notes_per_beat, voice, float(tonic_hz))
            if cache_key not in section_cache:
                idx_num = len(section_cache) + 1
                report(
                    f"Synthesizing {sec.title} ({sec.notes_per_beat}x speed) — {idx_num}/{total_unique}…"
                )
                if voice == "male":
                    raw_wav = _synthesize_pjs_section(sec, enable_gamakas, manager)
                else:
                    raw_wav = _synthesize_chiaki_section(sec, enable_gamakas, manager)
                trimmed_wav = _trim_sp_padding(raw_wav)
                section_cache[cache_key] = trimmed_wav

                seg_wav_bytes, seg_mp3_bytes = _encode_audio_bytes(trimmed_wav)
                segment_exports.append(
                    {
                        "index": idx_num,
                        "title": sec.title,
                        "notes_per_beat": sec.notes_per_beat,
                        "wav_bytes": seg_wav_bytes,
                        "mp3_bytes": seg_mp3_bytes,
                    }
                )
            part_chunks.append(section_cache[cache_key])

        part_wav = np.concatenate(part_chunks) if len(part_chunks) > 1 else part_chunks[0]
        for _ in range(part.repeat_count):
            rendered_parts.append(part_wav)

    combined_bytes: tuple[bytes, bytes] | None = None
    if join_segments and rendered_parts:
        report("Joining segments and exporting WAV & MP3…")
        if PART_GAP_SEC > 0.0 and len(rendered_parts) > 1:
            gap_samples = np.zeros(int(round(PART_GAP_SEC * SR)), dtype=np.float32)
            final_segments: list[np.ndarray] = []
            for idx, seg in enumerate(rendered_parts):
                if idx > 0:
                    final_segments.append(gap_samples)
                final_segments.append(seg)
            full_wav = np.concatenate(final_segments)
        else:
            full_wav = (
                np.concatenate(rendered_parts)
                if len(rendered_parts) > 1
                else rendered_parts[0]
            )
        combined_bytes = _encode_audio_bytes(full_wav)

    return {
        "combined": combined_bytes,
        "segments": segment_exports,
    }


def synthesize_composition(
    composition_json: dict,
    voice: str = "female",
    tonic_hz: float = 261.6256,
    beat_duration_sec: float = 0.70,
    enable_gamakas: bool = True,
    progress_callback: Callable[[str], None] | None = None,
) -> tuple[bytes, bytes]:
    """Synthesize a full composition JSON into combined (wav_bytes, mp3_bytes)."""
    result = synthesize_composition_detailed(
        composition_json=composition_json,
        voice=voice,
        tonic_hz=tonic_hz,
        beat_duration_sec=beat_duration_sec,
        enable_gamakas=enable_gamakas,
        join_segments=True,
        progress_callback=progress_callback,
    )
    assert result["combined"] is not None
    return result["combined"]
