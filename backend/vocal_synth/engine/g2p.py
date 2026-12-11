"""Grapheme-to-phoneme (G2P) and duration alignment for CHiAKi (Female) and PJS (Male)."""

from __future__ import annotations

from dataclasses import dataclass
import re
import unicodedata

from .parser import SwaraSpan

SR = 44100
HOP = 512
FRAME_SEC = HOP / SR

START_SILENCE_SEC = 0.18
END_SILENCE_SEC = 0.22
MIN_CONSONANT_SEC = 0.045
MAX_CONSONANT_RATIO = 0.30

_ONSET_RULES: list[tuple[str, tuple[list[str], list[str]]]] = [
    ("ksh", (["es/k", "es/s"], ["k", "sh"])),
    ("shr", (["es/s", "es/r"], ["sh", "r"])),
    ("chh", (["ja/ch"], ["ch"])),
    ("ch", (["ja/ch"], ["ch"])),
    ("sh", (["es/s"], ["sh"])),
    ("th", (["es/t"], ["t"])),
    ("dh", (["es/d"], ["d"])),
    ("bh", (["es/b"], ["b"])),
    ("ph", (["es/p"], ["p"])),
    ("kh", (["es/k"], ["k"])),
    ("gh", (["ja/g"], ["g"])),
    ("jh", (["ja/j"], ["j"])),
    ("ny", (["es/n", "ja/y"], ["n", "y"])),
    ("gn", (["ja/g", "es/n"], ["g", "n"])),
    ("sr", (["es/s", "es/r"], ["s", "r"])),
    ("pr", (["es/p", "es/r"], ["p", "r"])),
    ("kr", (["es/k", "es/r"], ["k", "r"])),
    ("tr", (["es/t", "es/r"], ["t", "r"])),
    ("dr", (["es/d", "es/r"], ["d", "r"])),
    ("br", (["es/b", "es/r"], ["b", "r"])),
    ("gr", (["ja/g", "es/r"], ["g", "r"])),
    ("sw", (["es/s", "ja/w"], ["s", "w"])),
    ("sv", (["es/s", "ja/w"], ["s", "w"])),
    ("k", (["es/k"], ["k"])),
    ("g", (["ja/g"], ["g"])),
    ("c", (["ja/ch"], ["ch"])),
    ("j", (["ja/j"], ["j"])),
    ("t", (["es/t"], ["t"])),
    ("d", (["es/d"], ["d"])),
    ("n", (["es/n"], ["n"])),
    ("p", (["es/p"], ["p"])),
    ("b", (["es/b"], ["b"])),
    ("m", (["es/m"], ["m"])),
    ("y", (["ja/y"], ["y"])),
    ("r", (["es/r"], ["r"])),
    ("l", (["es/l"], ["r"])),
    ("v", (["ja/w"], ["w"])),
    ("w", (["ja/w"], ["w"])),
    ("s", (["es/s"], ["s"])),
    ("h", (["ja/h"], ["h"])),
]

_VOWEL_RULES: list[tuple[str, tuple[list[str], list[str]]]] = [
    ("ai", (["ja/a", "ja/i"], ["a", "i"])),
    ("au", (["ja/a", "ja/u"], ["a", "u"])),
    ("ou", (["ja/o", "ja/u"], ["o", "u"])),
    ("aa", (["ja/a"], ["a"])),
    ("ii", (["ja/i"], ["i"])),
    ("ee", (["ja/e"], ["e"])),
    ("uu", (["ja/u"], ["u"])),
    ("oo", (["ja/o"], ["o"])),
    ("ae", (["ja/e"], ["e"])),
    ("a", (["ja/a"], ["a"])),
    ("i", (["ja/i"], ["i"])),
    ("u", (["ja/u"], ["u"])),
    ("e", (["ja/e"], ["e"])),
    ("o", (["ja/o"], ["o"])),
]


@dataclass(frozen=True)
class PhonemeEvent:
    """Single phoneme token with exact frame duration and span reference."""

    phoneme: str
    lang: str
    frames: int
    span_index: int | None


@dataclass(frozen=True)
class AlignedPhonemeSequence:
    """Frame-aligned phoneme sequence ready for ONNX inference."""

    phonemes: list[str]
    languages: list[str]
    ph_dur_frames: list[int]
    total_frames: int
    span_frame_ranges: list[tuple[int, int]]


def _normalize_syllable(text: str) -> str:
    decomposed = unicodedata.normalize("NFKD", text or "")
    ascii_only = "".join(ch for ch in decomposed if not unicodedata.combining(ch))
    cleaned = re.sub(r"[^a-zA-Z]", "", ascii_only).lower()
    return cleaned or "a"


def _split_syllable(syllable: str, voice: str) -> tuple[list[str], list[str], list[str]]:
    norm = _normalize_syllable(syllable)
    is_chiaki = voice == "female"

    onset: list[str] = []
    idx = 0

    for _ in range(2):
        if idx >= len(norm) or norm[idx] in "aeiou":
            break
        matched = False
        for grapheme, (chiaki_toks, pjs_toks) in _ONSET_RULES:
            if norm.startswith(grapheme, idx):
                onset.extend(chiaki_toks if is_chiaki else pjs_toks)
                idx += len(grapheme)
                matched = True
                break
        if not matched:
            idx += 1

    vowels: list[str] = []
    while idx < len(norm):
        matched_v = False
        for grapheme, (chiaki_v, pjs_v) in _VOWEL_RULES:
            if norm.startswith(grapheme, idx):
                vowels.extend(chiaki_v if is_chiaki else pjs_v)
                idx += len(grapheme)
                matched_v = True
                break
        if not matched_v:
            break

    if not vowels:
        vowels = ["ja/a"] if is_chiaki else ["a"]

    coda: list[str] = []
    rest = norm[idx:]
    if rest and any(ch in rest for ch in ("n", "m")):
        coda.append("ja/N" if is_chiaki else "N")

    return onset, vowels, coda


def _lang_for_phoneme(phoneme: str) -> str:
    if phoneme == "SP":
        return "SP"
    if "/" in phoneme:
        return phoneme.split("/", 1)[0]
    return "ja"


def _sec_to_frames(sec: float) -> int:
    return max(1, int(round(sec / FRAME_SEC)))


def align_section_phonemes(spans: list[SwaraSpan], voice: str) -> AlignedPhonemeSequence:
    """Convert SwaraSpans into a frame-aligned phoneme sequence with SP boundary silence."""
    events: list[PhonemeEvent] = []
    start_sp_frames = _sec_to_frames(START_SILENCE_SEC)
    end_sp_frames = _sec_to_frames(END_SILENCE_SEC)

    events.append(PhonemeEvent(phoneme="SP", lang="SP", frames=start_sp_frames, span_index=None))
    current_frame = start_sp_frames
    span_frame_ranges: list[tuple[int, int]] = []

    last_sustain_phoneme = "ja/a" if voice == "female" else "a"

    for span_idx, span in enumerate(spans):
        total_frames = _sec_to_frames(span.duration_sec)
        span_start = current_frame
        span_end = current_frame + total_frames
        span_frame_ranges.append((span_start, span_end))

        onset, vowels, coda = _split_syllable(span.syllable, voice)
        sustain_tok = coda[-1] if coda else vowels[-1]

        if span.sustain_only:
            events.append(
                PhonemeEvent(
                    phoneme=last_sustain_phoneme,
                    lang=_lang_for_phoneme(last_sustain_phoneme),
                    frames=total_frames,
                    span_index=span_idx,
                )
            )
            current_frame = span_end
            continue

        last_sustain_phoneme = sustain_tok
        tokens: list[tuple[str, int]] = []

        cons_frames_total = 0
        if onset and total_frames > len(onset) + 1:
            min_cons_frames = _sec_to_frames(MIN_CONSONANT_SEC)
            max_cons_frames = max(len(onset), int(total_frames * MAX_CONSONANT_RATIO))
            target_per_cons = min(min_cons_frames, max_cons_frames // len(onset))
            target_per_cons = max(1, target_per_cons)
            for c_tok in onset:
                tokens.append((c_tok, target_per_cons))
                cons_frames_total += target_per_cons

        remaining = max(1, total_frames - cons_frames_total)

        sustain_parts = list(vowels) + list(coda)
        if len(sustain_parts) == 1:
            tokens.append((sustain_parts[0], remaining))
        else:
            base_slice = max(1, remaining // (len(sustain_parts) * 2))
            used = 0
            for idx_s, s_tok in enumerate(sustain_parts):
                if idx_s == len(sustain_parts) - 1:
                    dur = max(1, remaining - used)
                else:
                    dur = min(base_slice, max(1, remaining - used - (len(sustain_parts) - 1 - idx_s)))
                tokens.append((s_tok, dur))
                used += dur

        assigned = sum(d for _, d in tokens)
        if assigned != total_frames and tokens:
            last_tok, last_dur = tokens[-1]
            tokens[-1] = (last_tok, max(1, last_dur + (total_frames - assigned)))

        for tok, dur in tokens:
            events.append(
                PhonemeEvent(
                    phoneme=tok,
                    lang=_lang_for_phoneme(tok),
                    frames=dur,
                    span_index=span_idx,
                )
            )

        current_frame = span_end

    events.append(PhonemeEvent(phoneme="SP", lang="SP", frames=end_sp_frames, span_index=None))
    total_all_frames = sum(ev.frames for ev in events)

    return AlignedPhonemeSequence(
        phonemes=[ev.phoneme for ev in events],
        languages=[ev.lang for ev in events],
        ph_dur_frames=[ev.frames for ev in events],
        total_frames=total_all_frames,
        span_frame_ranges=span_frame_ranges,
    )
