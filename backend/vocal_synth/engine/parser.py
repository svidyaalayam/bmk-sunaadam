"""Composition JSON parser: converts Carnatic notation into aligned swara & syllable spans."""

from __future__ import annotations

from dataclasses import dataclass
import re

EXPLICIT_SWARA_SEMITONES: dict[str, int] = {
    "S": 0,
    "R1": 1,
    "R2": 2,
    "R3": 3,
    "G1": 2,
    "G2": 3,
    "G3": 4,
    "M1": 5,
    "M2": 6,
    "P": 7,
    "D1": 8,
    "D2": 9,
    "D3": 10,
    "N1": 9,
    "N2": 10,
    "N3": 11,
}

SARGAM_SYLLABLES: dict[str, str] = {
    "S": "sa",
    "R": "ri",
    "G": "ga",
    "M": "ma",
    "P": "pa",
    "D": "dha",
    "N": "ni",
}

RAGAM_SWARA_MAPS: dict[str, dict[str, int]] = {
    "kanakangi": {"S": 0, "R": 1, "G": 2, "M": 5, "P": 7, "D": 8, "N": 9},
    "malahari": {"S": 0, "R": 1, "G": 4, "M": 5, "P": 7, "D": 8, "N": 11},
    "mayamalavagowla": {"S": 0, "R": 1, "G": 4, "M": 5, "P": 7, "D": 8, "N": 11},
    "shankarabharanam": {"S": 0, "R": 2, "G": 4, "M": 5, "P": 7, "D": 9, "N": 11},
    "sankarabharanam": {"S": 0, "R": 2, "G": 4, "M": 5, "P": 7, "D": 9, "N": 11},
    "dheerasankarabharanam": {"S": 0, "R": 2, "G": 4, "M": 5, "P": 7, "D": 9, "N": 11},
    "kalyani": {"S": 0, "R": 2, "G": 4, "M": 6, "P": 7, "D": 9, "N": 11},
    "kharaharapriya": {"S": 0, "R": 2, "G": 3, "M": 5, "P": 7, "D": 9, "N": 10},
    "todi": {"S": 0, "R": 1, "G": 3, "M": 5, "P": 7, "D": 8, "N": 10},
    "hanumatodi": {"S": 0, "R": 1, "G": 3, "M": 5, "P": 7, "D": 8, "N": 10},
    "mohanam": {"S": 0, "R": 2, "G": 4, "M": 5, "P": 7, "D": 9, "N": 11},
    "hamsadhwani": {"S": 0, "R": 2, "G": 4, "M": 5, "P": 7, "D": 9, "N": 11},
    "hindolam": {"S": 0, "R": 1, "G": 3, "M": 5, "P": 7, "D": 8, "N": 10},
    "abhogi": {"S": 0, "R": 2, "G": 3, "M": 5, "P": 7, "D": 9, "N": 10},
    "madhyamavati": {"S": 0, "R": 2, "G": 3, "M": 5, "P": 7, "D": 9, "N": 10},
    "kamboji": {"S": 0, "R": 2, "G": 4, "M": 5, "P": 7, "D": 9, "N": 10},
    "harikamboji": {"S": 0, "R": 2, "G": 4, "M": 5, "P": 7, "D": 9, "N": 10},
    "bhairavi": {"S": 0, "R": 2, "G": 3, "M": 5, "P": 7, "D": 9, "N": 10},
    "bilahari": {"S": 0, "R": 2, "G": 4, "M": 5, "P": 7, "D": 9, "N": 11},
    "saveri": {"S": 0, "R": 1, "G": 4, "M": 5, "P": 7, "D": 8, "N": 11},
    "kamas": {"S": 0, "R": 2, "G": 4, "M": 5, "P": 7, "D": 9, "N": 10},
    "charukesi": {"S": 0, "R": 2, "G": 4, "M": 5, "P": 7, "D": 8, "N": 10},
    "keervani": {"S": 0, "R": 2, "G": 3, "M": 5, "P": 7, "D": 8, "N": 11},
    "keeravani": {"S": 0, "R": 2, "G": 3, "M": 5, "P": 7, "D": 8, "N": 11},
    "shanmukhapriya": {"S": 0, "R": 2, "G": 3, "M": 6, "P": 7, "D": 8, "N": 10},
    "shuddha saveri": {"S": 0, "R": 2, "G": 4, "M": 5, "P": 7, "D": 9, "N": 11},
}

DEFAULT_SWARA_MAP: dict[str, int] = RAGAM_SWARA_MAPS["malahari"]

_SWARA_TOKEN_RE = re.compile(r"^([+\-]*)([SRGMPDN])([123]?)([+\-]*)$", re.IGNORECASE)


@dataclass(frozen=True)
class SwaraSpan:
    """Single aligned swara + syllable event."""

    swara: str
    base_swara: str
    semitone_offset: int
    freq_hz: float
    beats: float
    duration_sec: float
    syllable: str
    sustain_only: bool = False


@dataclass(frozen=True)
class SectionRenderPlan:
    """Ordered sequence of SwaraSpans for a section at a specific speed."""

    title: str
    notes_per_beat: int
    spans: list[SwaraSpan]


@dataclass(frozen=True)
class PlaybackPartPlan:
    """Playback part referencing section titles and repeat count."""

    name: str
    notes_per_beat: int
    repeat_count: int
    sections: list[SectionRenderPlan]


def _normalize_swara_intervals(swara_intervals: dict | None) -> dict[str, int] | None:
    if not isinstance(swara_intervals, dict) or not swara_intervals:
        return None
    normalized: dict[str, int] = {}
    for k, v in swara_intervals.items():
        key = str(k).strip().upper()
        if key in {"S", "R", "G", "M", "P", "D", "N"}:
            try:
                normalized[key] = int(v)
            except (TypeError, ValueError):
                return None
    if len(normalized) < 7:
        return None
    return normalized


def _lookup_ragam_from_db(ragam_name: str) -> dict[str, int] | None:
    """Look up swara_intervals from lessons.Ragam or lessons.Melakarta when available."""
    key = (ragam_name or "").strip()
    if not key:
        return None
    try:
        from lessons.models import Melakarta, Ragam

        ragam = Ragam.objects.select_related("melakarta").filter(name__iexact=key).first()
        if ragam and ragam.melakarta_id:
            return _normalize_swara_intervals(ragam.melakarta.swara_intervals)
        melakarta = Melakarta.objects.filter(name__iexact=key).first()
        if melakarta:
            return _normalize_swara_intervals(melakarta.swara_intervals)
    except Exception:
        return None
    return None


def resolve_ragam_map(
    ragam_name: str,
    swara_intervals: dict | None = None,
) -> dict[str, int]:
    """Return generic swara -> semitone offset map for the given ragam or explicit intervals."""
    explicit = _normalize_swara_intervals(swara_intervals)
    if explicit is not None:
        return explicit

    db_map = _lookup_ragam_from_db(ragam_name)
    if db_map is not None:
        return db_map

    key = (ragam_name or "").strip().lower()
    if key in RAGAM_SWARA_MAPS:
        return RAGAM_SWARA_MAPS[key]
    for name, mapping in RAGAM_SWARA_MAPS.items():
        if name in key or key in name:
            return mapping
    return DEFAULT_SWARA_MAP


def parse_swara_token(token: str, ragam_map: dict[str, int]) -> tuple[str, int] | None:
    """Parse a swara token like 'S', 'R1', 'S+', '+S', 'N-', '-N' into (base_swara, semitone_offset)."""
    cleaned = token.strip().replace("*", "").replace("_", "")
    if not cleaned:
        return None
    match = _SWARA_TOKEN_RE.match(cleaned)
    if not match:
        return None

    prefix_oct, base_raw, variant, suffix_oct = match.groups()
    base = base_raw.upper()
    oct_markers = prefix_oct + suffix_oct
    octave_shift = (oct_markers.count("+") - oct_markers.count("-")) * 12

    explicit_key = f"{base}{variant}"
    if variant and explicit_key in EXPLICIT_SWARA_SEMITONES:
        semitone = EXPLICIT_SWARA_SEMITONES[explicit_key]
    else:
        semitone = ragam_map.get(base, DEFAULT_SWARA_MAP[base])

    return base, semitone + octave_shift


def _tokenize_notes(notes_str: str) -> list[tuple[str, float]]:
    """Split notes into tokens and duration multipliers, preserving half-note markers."""
    tokens: list[tuple[str, float]] = []
    for raw in (notes_str or "").split():
        marker_count = raw.count("*") + raw.count("_")
        duration_multiplier = 0.5 if marker_count == 1 else 0.25 if marker_count == 2 else 1.0
        cleaned = raw.replace("*", "").replace("_", "")
        if cleaned == ";":
            tokens.append((";", duration_multiplier))
            continue
        stripped = cleaned.rstrip(";")
        semi_count = len(cleaned) - len(stripped)
        if stripped:
            tokens.append((stripped, duration_multiplier))
        for _ in range(semi_count):
            tokens.append((";", 1.0))
    return tokens


def parse_section_spans(
    section: dict,
    ragam_map: dict[str, int],
    tonic_hz: float,
    beat_duration_sec: float,
    notes_per_beat: int,
) -> list[SwaraSpan]:
    """
    Parse a single section dict into aligned SwaraSpans.
    When lyrics are present, note tokens (including ';' extensions) align 1:1
    with lyric tokens so ';' with '-' extends the preceding span without
    misaligning subsequent syllables.
    """
    note_tokens = _tokenize_notes(section.get("notes", ""))
    lyrics_raw = (section.get("lyrics") or "").strip()
    lyric_tokens = lyrics_raw.split() if lyrics_raw else []
    use_sargam = len(lyric_tokens) == 0
    if not use_sargam:
        lyric_tokens = lyric_tokens[:len(note_tokens)]
        lyric_tokens.extend(["-"] * (len(note_tokens) - len(lyric_tokens)))

    speed = max(1, int(notes_per_beat or 1))
    unit_sec = float(beat_duration_sec) / float(speed)

    spans: list[SwaraSpan] = []
    last_syllable = "sa"
    last_note_info: tuple[str, str, int] | None = None  # (raw_swara, base, semitone)

    for idx, (tok, duration_multiplier) in enumerate(note_tokens):
        raw_lyric = "-" if use_sargam else lyric_tokens[idx]

        if tok == ";":
            if spans and (use_sargam or raw_lyric == "-"):
                prev = spans[-1]
                spans[-1] = SwaraSpan(
                    swara=prev.swara,
                    base_swara=prev.base_swara,
                    semitone_offset=prev.semitone_offset,
                    freq_hz=prev.freq_hz,
                    beats=prev.beats + duration_multiplier,
                    duration_sec=(prev.beats + duration_multiplier) * unit_sec,
                    syllable=prev.syllable,
                    sustain_only=prev.sustain_only,
                )
            elif last_note_info is not None:
                raw_swara, base, semitone = last_note_info
                last_syllable = raw_lyric
                freq_hz = float(tonic_hz) * (2.0 ** (semitone / 12.0))
                spans.append(
                    SwaraSpan(
                        swara=raw_swara,
                        base_swara=base,
                        semitone_offset=semitone,
                        freq_hz=freq_hz,
                        beats=duration_multiplier,
                        duration_sec=duration_multiplier * unit_sec,
                        syllable=raw_lyric,
                        sustain_only=False,
                    )
                )
            continue

        parsed = parse_swara_token(tok, ragam_map)
        if parsed is None:
            continue
        base, semitone = parsed
        last_note_info = (tok, base, semitone)

        if use_sargam:
            syllable = SARGAM_SYLLABLES[base]
            last_syllable = syllable
            sustain_only = False
        elif raw_lyric == "-":
            syllable = last_syllable
            sustain_only = True
        else:
            syllable = raw_lyric
            last_syllable = raw_lyric
            sustain_only = False

        freq_hz = float(tonic_hz) * (2.0 ** (semitone / 12.0))
        spans.append(
            SwaraSpan(
                swara=tok,
                base_swara=base,
                semitone_offset=semitone,
                freq_hz=freq_hz,
                beats=duration_multiplier,
                duration_sec=duration_multiplier * unit_sec,
                syllable=syllable,
                sustain_only=sustain_only,
            )
        )

    return spans


def parse_composition(
    composition_json: dict,
    tonic_hz: float = 261.6256,
    beat_duration_sec: float = 0.70,
) -> list[PlaybackPartPlan]:
    """Parse full composition JSON into an ordered list of PlaybackPartPlans."""
    comp_ragam_name = composition_json.get("ragam_name", "")
    comp_ragam_map = resolve_ragam_map(
        comp_ragam_name,
        swara_intervals=composition_json.get("swara_intervals"),
    )
    sections_list = composition_json.get("sections") or []
    sections_by_title: dict[str, dict] = {
        sec["title"]: sec for sec in sections_list if isinstance(sec, dict) and sec.get("title")
    }

    playback_parts = composition_json.get("playback_parts") or []
    if not playback_parts:
        playback_parts = [
            {
                "name": "Default",
                "section_order_titles": [s.get("title") for s in sections_list if s.get("title")],
                "notes_per_beat": 1,
                "repeat_count": 1,
            }
        ]

    plans: list[PlaybackPartPlan] = []
    for part in playback_parts:
        name = part.get("name") or "Part"
        speed = max(1, int(part.get("notes_per_beat") or 1))
        repeat_count = max(1, int(part.get("repeat_count") or 1))
        order_titles = part.get("section_order_titles") or []

        section_plans: list[SectionRenderPlan] = []
        for title in order_titles:
            sec = sections_by_title.get(title)
            if not sec:
                continue
            sec_ragam_name = sec.get("ragam_name") or comp_ragam_name
            sec_intervals = sec.get("swara_intervals")
            sec_ragam_map = (
                resolve_ragam_map(sec_ragam_name, swara_intervals=sec_intervals)
                if (sec.get("ragam_name") or sec_intervals)
                else comp_ragam_map
            )
            spans = parse_section_spans(
                section=sec,
                ragam_map=sec_ragam_map,
                tonic_hz=tonic_hz,
                beat_duration_sec=beat_duration_sec,
                notes_per_beat=speed,
            )
            if spans:
                section_plans.append(
                    SectionRenderPlan(title=title, notes_per_beat=speed, spans=spans)
                )

        if section_plans:
            plans.append(
                PlaybackPartPlan(
                    name=name,
                    notes_per_beat=speed,
                    repeat_count=repeat_count,
                    sections=section_plans,
                )
            )

    return plans
