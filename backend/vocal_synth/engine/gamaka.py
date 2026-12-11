"""Carnatic pitch contour (f0) generator with Jaru, Kampita, and Anuswaram gamakas."""

from __future__ import annotations

import numpy as np
from scipy.ndimage import gaussian_filter1d

from .g2p import FRAME_SEC
from .parser import SwaraSpan

_KAMPITA_SWARAS = {"R", "G", "M", "D", "N"}


def interpolate_sp_f0(f0: np.ndarray) -> np.ndarray:
    """Linearly interpolate f0 across 0.0 (SP silence) frames for vocoder stability."""
    result = f0.astype(np.float32, copy=True)
    nonzero_idx = np.flatnonzero(result > 0.0)
    if len(nonzero_idx) == 0:
        return np.full_like(result, 261.6256, dtype=np.float32)

    all_idx = np.arange(len(result))
    zero_mask = result <= 0.0
    if np.any(zero_mask):
        result[zero_mask] = np.interp(
            all_idx[zero_mask],
            nonzero_idx,
            result[nonzero_idx],
        ).astype(np.float32)
    return result


def generate_f0_contour(
    spans: list[SwaraSpan],
    span_frame_ranges: list[tuple[int, int]],
    total_frames: int,
    enable_gamakas: bool = True,
) -> np.ndarray:
    """Build a frame-level f0 contour (Hz, float32 [total_frames])."""
    f0 = np.zeros(total_frames, dtype=np.float32)
    if not spans or not span_frame_ranges:
        return interpolate_sp_f0(f0)

    midi = np.zeros(total_frames, dtype=np.float64)
    active_mask = np.zeros(total_frames, dtype=bool)

    for span, (start_f, end_f) in zip(spans, span_frame_ranges):
        if end_f <= start_f:
            continue
        span_midi = 69.0 + 12.0 * np.log2(max(span.freq_hz, 1e-5) / 440.0)
        midi[start_f:end_f] = span_midi
        active_mask[start_f:end_f] = True

    if enable_gamakas:
        for idx in range(len(spans) - 1):
            curr_span = spans[idx]
            next_span = spans[idx + 1]
            curr_start, curr_end = span_frame_ranges[idx]
            next_start, next_end = span_frame_ranges[idx + 1]

            curr_midi = 69.0 + 12.0 * np.log2(max(curr_span.freq_hz, 1e-5) / 440.0)
            next_midi = 69.0 + 12.0 * np.log2(max(next_span.freq_hz, 1e-5) / 440.0)
            diff = next_midi - curr_midi
            if abs(diff) < 0.1:
                continue

            max_glide_frames = int(round(0.070 / FRAME_SEC))
            pre_frames = min(max_glide_frames // 2, max(1, (curr_end - curr_start) // 4))
            post_frames = min(max_glide_frames // 2, max(1, (next_end - next_start) // 4))
            if pre_frames + post_frames >= 2:
                g_start = curr_end - pre_frames
                g_end = next_start + post_frames
                t = np.linspace(0.0, np.pi, g_end - g_start)
                curve = 0.5 * (1.0 - np.cos(t))
                midi[g_start:g_end] = curr_midi + diff * curve

        for span, (start_f, end_f) in zip(spans, span_frame_ranges):
            n_frames = end_f - start_f
            if n_frames < 4:
                continue
            dur_sec = n_frames * FRAME_SEC

            if span.base_swara in _KAMPITA_SWARAS and 0.18 <= dur_sec < 0.35:
                touch_len = max(2, n_frames // 4)
                t_touch = np.linspace(0.0, np.pi, touch_len)
                midi[start_f : start_f + touch_len] += 0.45 * np.sin(t_touch)

            if dur_sec >= 0.28:
                t_sec = np.arange(n_frames, dtype=np.float64) * FRAME_SEC
                depth_semitones = 0.40 if span.base_swara in _KAMPITA_SWARAS else 0.18
                env = np.sin(np.pi * np.clip(t_sec / dur_sec, 0.0, 1.0)) ** 0.7
                vib = depth_semitones * env * np.sin(2.0 * np.pi * 5.2 * t_sec)
                midi[start_f:end_f] += vib

        active_midi = midi[active_mask]
        if len(active_midi) > 3:
            midi[active_mask] = gaussian_filter1d(active_midi, sigma=1.2)
    else:
        active_midi = midi[active_mask]
        if len(active_midi) > 3:
            midi[active_mask] = gaussian_filter1d(active_midi, sigma=0.6)

    f0[active_mask] = (440.0 * (2.0 ** ((midi[active_mask] - 69.0) / 12.0))).astype(np.float32)
    return interpolate_sp_f0(f0)
