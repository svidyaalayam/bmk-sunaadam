import { resolveNoteGamakamCurve, stripGamakamTag } from "./gamakams.js";

export const DEFAULT_EXERCISES = [
  {
    title: "Exercise 1",
    notes: "S R G M P D N S+ S+ N D P M G R S",
    repeatToCompleteTalam: true,
    completeTalamWithEmptyNotes: false,
  },
  {
    title: "Exercise 2",
    notes: "S R S R S R G M S R G M P D N S+ S+ N S+ N S+ N D P S+ N D P M G R S",
    repeatToCompleteTalam: false,
    completeTalamWithEmptyNotes: false,
  },
];

export const TABLE_VARIANTS = [1, 2, 3, 4];

export function resolveExerciseDefaultBpm(value) {
  return Number.isInteger(value) && value >= 20 && value <= 300 ? value : 40;
}

export function parseCarnaticNotes(noteString) {
  return noteString
    .trim()
    .split(/\s+/)
    .filter((note) => note === ";" || isValidCarnaticNote(note));
}

function isValidCarnaticNote(note) {
  const clean = stripGamakamTag(note);
  if (/^;[*_]{0,2}$/.test(clean)) return true;
  const match = clean.match(/^([SRGMPDN])([123])?([*_]*)([+-])?([*_]*)$/);
  if (!match) return false;
  const [, swara, number, leadingMarkers, , trailingMarkers] = match;
  const markers = `${leadingMarkers}${trailingMarkers}`;
  if (markers.length > 2 || new Set(markers).size !== markers.length) return false;
  if (!number) return true;
  return {
    R: ["1", "2", "3"],
    G: ["1", "2", "3"],
    M: ["1", "2"],
    D: ["1", "2", "3"],
    N: ["1", "2", "3"],
  }[swara]?.includes(number) || false;
}

export function parseLyrics(lyricsString = "") {
  return lyricsString.trim().split(/\s+/).filter(Boolean);
}

export function alignLyricsToNotes(notes, lyrics) {
  if (!Array.isArray(lyrics) || !lyrics.length) return [];
  return notes.map((_, index) => String(lyrics[index] ?? "").trim() || "-");
}

export function parseGamakams(gamakamString = "") {
  return String(gamakamString || "").trim().split(/\s+/).filter(Boolean);
}

export function alignGamakamsToNotes(notes, gamakams) {
  if (!Array.isArray(gamakams) || !gamakams.length) return [];
  return notes.map((_, index) => String(gamakams[index] ?? "").trim() || "-");
}

export function parseSubnotes(subnotesString = "") {
  return String(subnotesString || "").trim().split(/\s+/).filter(Boolean);
}

export function alignSubnotesToNotes(notes, subnotes) {
  if (!Array.isArray(subnotes) || !subnotes.length) return [];
  return notes.map((_, index) => String(subnotes[index] ?? "").trim() || "-");
}

export function splitSpaceTokens(value = "") {
  return String(value || "").trim().split(/\s+/).filter(Boolean);
}

export function alignTokensToNotesLength(noteCount, rawValue = "", fallback = "-") {
  const tokens = splitSpaceTokens(rawValue);
  if (!tokens.length || noteCount <= 0) return [];
  return Array.from({ length: noteCount }, (_, index) => tokens[index] ?? fallback);
}

export function buildSectionAlignmentData({
  notes = "",
  lyrics = "",
  gamakam = "",
  subnotes = "",
  autoSubnotes = "",
  manualSubnotes = "",
} = {}) {
  const notesArray = splitSpaceTokens(notes);
  const count = notesArray.length;
  return {
    notes: notesArray,
    lyrics: alignTokensToNotesLength(count, lyrics),
    gamakam: alignTokensToNotesLength(count, gamakam),
    subnotes: alignTokensToNotesLength(count, subnotes),
    autoSubnotes: alignTokensToNotesLength(count, autoSubnotes),
    manualSubnotes: alignTokensToNotesLength(count, manualSubnotes, "."),
  };
}

export function updateManualSubnotesToken({
  rawManualSubnotes = "",
  noteCount = 0,
  colIdx = 0,
  nextToken = "",
} = {}) {
  if (noteCount <= 0 || colIdx < 0 || colIdx >= noteCount) return rawManualSubnotes;
  const cleaned = String(nextToken ?? "").trim().replace(/\s+/g, "_");
  const existing = splitSpaceTokens(rawManualSubnotes);
  if (!existing.length) {
    if (!cleaned) return "";
    const initialized = Array.from({ length: noteCount }, () => ".");
    initialized[colIdx] = cleaned;
    return initialized.join(" ");
  }
  const base = Array.from({ length: noteCount }, (_, index) => existing[index] ?? ".");
  base[colIdx] = cleaned || ".";
  return base.join(" ");
}

export function resolveEffectiveSubnotes({
  notes = [],
  autoSubnotes = "",
  manualSubnotes = "",
  legacySubnotes = "",
} = {}) {
  const notesArray = Array.isArray(notes) ? notes : splitSpaceTokens(notes);
  const noteCount = notesArray.length;
  if (noteCount <= 0) return [];

  const manualTokens = Array.isArray(manualSubnotes)
    ? manualSubnotes
    : splitSpaceTokens(manualSubnotes);
  const autoTokens = Array.isArray(autoSubnotes)
    ? autoSubnotes
    : splitSpaceTokens(autoSubnotes);
  const legacyTokens = Array.isArray(legacySubnotes)
    ? legacySubnotes
    : splitSpaceTokens(legacySubnotes);

  const manualInitialized = manualTokens.length > 0;
  const hasAuto = autoTokens.length > 0;
  const hasLegacy = legacyTokens.length > 0;

  if (!manualInitialized && !hasAuto && !hasLegacy) {
    return [];
  }

  const autoAt = (index) => {
    if (hasAuto) return String(autoTokens[index] ?? "").trim() || "-";
    if (hasLegacy) return String(legacyTokens[index] ?? "").trim() || "-";
    return "-";
  };

  return Array.from({ length: noteCount }, (_, index) => {
    if (!manualInitialized) return autoAt(index);
    const manualToken = String(manualTokens[index] ?? "").trim();
    if (!manualToken || manualToken === ".") return autoAt(index);
    if (manualToken === "-") return "-";
    return manualToken;
  });
}

const DEFAULT_RAGAM_BPM_VALUES = [40, 80, 120, 160];
const DEFAULT_RAGAM_PLAYBACK_PART_KEY = "default-ragam-arohanam-avarohanam";

export function buildDefaultRagamPlayback(ragam) {
  if (!ragam) return { sections: [], sequence: [] };
  const sections = [];
  const sequence = [];

  DEFAULT_RAGAM_BPM_VALUES.forEach((bpm) => {
    const stepSectionIds = [];
    [
      { key: "arohanam", title: "Arohanam", notes: ragam.arohanam },
      { key: "avarohanam", title: "Avarohanam", notes: ragam.avarohanam },
    ].forEach((scale) => {
      const notes = parseCarnaticNotes(scale.notes || "");
      if (!notes.length) return;
      const sectionId = `${DEFAULT_RAGAM_PLAYBACK_PART_KEY}-${scale.key}-${bpm}`;
      const manualSubnotes = ragam[`${scale.key}Subnotes${bpm}Bpm`] || "";
      sections.push({
        id: sectionId,
        title: scale.title,
        description: "",
        ragamId: ragam.id,
        ragamName: ragam.name,
        noTalam: true,
        startNotesGap: 0,
        swaraIntervals: ragam.swaraIntervals,
        notes,
        lyrics: [],
        gamakam: "",
        gamakams: [],
        autoSubnotesRaw: "",
        manualSubnotesRaw: manualSubnotes,
        subnotes: resolveEffectiveSubnotes({ notes, manualSubnotes }),
      });
      stepSectionIds.push(sectionId);
    });
    if (stepSectionIds.length) {
      sequence.push({
        id: `${DEFAULT_RAGAM_PLAYBACK_PART_KEY}-${bpm}-step`,
        partKey: DEFAULT_RAGAM_PLAYBACK_PART_KEY,
        name: `${ragam.name} — Arohanam & Avarohanam`,
        sectionIds: stepSectionIds,
        notesPerBeat: 1,
        repeatCount: 1,
        bpm,
        textAboveTable: `Playing in ${bpm} BPM speed`,
        isDefaultRagamPart: true,
      });
    }
  });

  return { sections, sequence };
}

export function reconcileManualSubnotesWithAuto({
  notes = [],
  autoSubnotes = "",
  manualSubnotes = "",
} = {}) {
  const manualTokens = Array.isArray(manualSubnotes)
    ? manualSubnotes
    : splitSpaceTokens(manualSubnotes);
  if (!manualTokens.length) return "";

  const notesArray = Array.isArray(notes) ? notes : splitSpaceTokens(notes);
  const noteCount = notesArray.length || manualTokens.length;
  const autoTokens = Array.isArray(autoSubnotes)
    ? autoSubnotes
    : splitSpaceTokens(autoSubnotes);

  return Array.from({ length: noteCount }, (_, index) => {
    const manualToken = String(manualTokens[index] ?? ".").trim() || ".";
    const autoToken = String(autoTokens[index] ?? "-").trim() || "-";
    return manualToken === autoToken ? "." : manualToken;
  }).join(" ");
}

export function updateAlignedSectionToken({
  rawValue = "",
  noteCount = 0,
  colIdx = 0,
  nextToken = "",
  allowEmpty = true,
} = {}) {
  if (noteCount <= 0 || colIdx < 0 || colIdx >= noteCount) return rawValue;
  const existing = alignTokensToNotesLength(noteCount, rawValue);
  const cleaned = String(nextToken ?? "").trim().replace(/\s+/g, "_");
  if (!existing.length && allowEmpty && !cleaned) {
    return "";
  }
  const base = existing.length ? existing : Array.from({ length: noteCount }, () => "-");
  base[colIdx] = cleaned || (allowEmpty ? "-" : base[colIdx]);
  return base.join(" ");
}

function parseSubnoteToken(rawToken) {
  const match = rawToken.match(/^(.*?)[xX](\d+(?:\.\d+)?)$/);
  if (match && match[1].trim()) {
    const units = Number(match[2]);
    if (Number.isFinite(units) && units > 0) {
      return { note: match[1].trim(), units };
    }
  }
  return { note: rawToken, units: 1 };
}

export function expandSubnotesForNote({
  note,
  subnoteToken = "",
  duration = 0,
  startTime = 0,
  swaraIntervals = null,
  gamakamCurve = null,
} = {}) {
  const trimmed = String(subnoteToken || "").trim();
  if (!trimmed || trimmed === "-") {
    return [{ note, time: startTime, duration, swaraIntervals, gamakamCurve }];
  }

  const parsedTokens = trimmed
    .split(",")
    .map((t) => t.trim())
    .filter(Boolean)
    .map(parseSubnoteToken);

  if (!parsedTokens.length || parsedTokens.every((t) => t.note.startsWith(";"))) {
    return [{ note, time: startTime, duration, swaraIntervals, gamakamCurve }];
  }

  const totalUnits = parsedTokens.reduce((sum, t) => sum + t.units, 0);
  if (!Number.isFinite(totalUnits) || totalUnits <= 0) {
    return [{ note, time: startTime, duration, swaraIntervals, gamakamCurve }];
  }

  const unitDuration = duration / totalUnits;
  const expanded = [];
  let cursorTime = startTime;
  for (const token of parsedTokens) {
    const tokenDuration = unitDuration * token.units;
    if (token.note.startsWith(";")) {
      if (expanded.length > 0) {
        expanded[expanded.length - 1].duration += tokenDuration;
      }
      cursorTime += tokenDuration;
      continue;
    }
    expanded.push({
      note: token.note,
      time: cursorTime,
      duration: tokenDuration,
      swaraIntervals,
      gamakamCurve: expanded.length === 0 ? gamakamCurve : null,
    });
    cursorTime += tokenDuration;
  }

  return expanded.length
    ? expanded
    : [{ note, time: startTime, duration, swaraIntervals, gamakamCurve }];
}

function isPlainSubnoteSlotToken(subnoteToken = "") {
  const trimmed = String(subnoteToken || "").trim();
  if (!trimmed || trimmed === "-") return true;
  const parsedTokens = trimmed
    .split(",")
    .map((t) => t.trim())
    .filter(Boolean)
    .map(parseSubnoteToken);
  return !parsedTokens.length || parsedTokens.every((t) => t.note.startsWith(";"));
}

export function expandSubnotesForNoteSlots({
  note,
  slots = [],
  startTime = 0,
  swaraIntervals = null,
  gamakamCurve = null,
} = {}) {
  if (!Array.isArray(slots) || !slots.length) {
    return [{ note, time: startTime, duration: 0, swaraIntervals, gamakamCurve }];
  }

  const totalDuration = slots.reduce((sum, slot) => sum + (Number(slot?.duration) || 0), 0);
  if (slots.every((slot) => isPlainSubnoteSlotToken(slot?.subnoteToken))) {
    return [{ note, time: startTime, duration: totalDuration, swaraIntervals, gamakamCurve }];
  }

  const result = [];
  let cursorTime = startTime;
  let prevIsPlain = false;

  for (const slot of slots) {
    const slotDuration = Number(slot?.duration) || 0;
    const token = String(slot?.subnoteToken || "").trim();
    if (isPlainSubnoteSlotToken(token)) {
      if (prevIsPlain && result.length > 0) {
        result[result.length - 1].duration += slotDuration;
      } else {
        result.push({
          note,
          time: cursorTime,
          duration: slotDuration,
          swaraIntervals,
          gamakamCurve: result.length === 0 ? gamakamCurve : null,
        });
        prevIsPlain = true;
      }
    } else {
      const slotExpanded = expandSubnotesForNote({
        note,
        subnoteToken: token,
        duration: slotDuration,
        startTime: cursorTime,
        swaraIntervals,
        gamakamCurve: result.length === 0 ? gamakamCurve : null,
      });
      result.push(...slotExpanded);
      prevIsPlain = false;
    }
    cursorTime += slotDuration;
  }

  return result.length
    ? result
    : [{ note, time: startTime, duration: totalDuration, swaraIntervals, gamakamCurve }];
}

function parseCarnaticNoteParts(rawNote) {
  const clean = stripGamakamTag(String(rawNote || "").trim());
  if (/^;[*_]{0,2}$/.test(clean)) {
    return {
      base: clean,
      swara: ";",
      number: "",
      leadingMarkers: "",
      trailingMarkers: "",
      octave: null,
      isContinuation: true,
    };
  }
  const match = clean.match(/^([SRGMPDN])([123])?([*_]*)([+-])?([*_]*)$/);
  if (!match) return null;
  const [, swara, number = "", leadingMarkers = "", octaveMark = "", trailingMarkers = ""] = match;
  const octave = octaveMark === "+" ? 1 : octaveMark === "-" ? -1 : 0;
  return {
    base: `${swara}${number}`,
    swara,
    number,
    leadingMarkers,
    trailingMarkers,
    octave,
    isContinuation: false,
  };
}

function shiftSubnoteItemOctave(rawItem, octaveShift) {
  const trimmed = String(rawItem || "").trim();
  if (!trimmed || trimmed.startsWith(";") || octaveShift === 0) return trimmed;
  const match = trimmed.match(/^(.*?)([xX]\d+(?:\.\d+)?)$/);
  const notePart = match && match[1].trim() ? match[1].trim() : trimmed;
  const weightSuffix = match && match[1].trim() ? match[2] : "";
  const parsed = parseCarnaticNoteParts(notePart);
  if (!parsed) return trimmed;
  const nextOctave = Math.max(-1, Math.min(1, parsed.octave + octaveShift));
  const nextMark = nextOctave === 1 ? "+" : nextOctave === -1 ? "-" : "";
  return `${parsed.swara}${parsed.number}${parsed.leadingMarkers}${nextMark}${parsed.trailingMarkers}${weightSuffix}`;
}

export function applyRagamSubnotePatterns({
  notes = "",
  existingSubnotes = "",
  patterns = [],
} = {}) {
  const exerciseNotes = splitSpaceTokens(notes);
  if (!exerciseNotes.length || !Array.isArray(patterns) || !patterns.length) {
    return { subnotes: existingSubnotes, matchCount: 0 };
  }

  const parsedExercise = exerciseNotes.map(parseCarnaticNoteParts);
  const alignedExisting = alignTokensToNotesLength(exerciseNotes.length, existingSubnotes);
  const result = alignedExisting.length
    ? [...alignedExisting]
    : Array.from({ length: exerciseNotes.length }, () => "-");

  let matchCount = 0;
  for (const pattern of patterns) {
    const patternNotes = splitSpaceTokens(pattern?.notes || "");
    if (patternNotes.length < 2) continue;
    const parsedPattern = patternNotes.map(parseCarnaticNoteParts);
    if (parsedPattern.some((item) => !item)) continue;
    const alignedPatternSubnotes = alignTokensToNotesLength(
      patternNotes.length,
      pattern?.subnotes || "",
    );
    if (!alignedPatternSubnotes.length) continue;

    for (let start = 0; start <= parsedExercise.length - parsedPattern.length; start += 1) {
      let shift = null;
      let matched = true;
      for (let j = 0; j < parsedPattern.length; j += 1) {
        const exNote = parsedExercise[start + j];
        const patNote = parsedPattern[j];
        if (!exNote || exNote.base !== patNote.base || exNote.isContinuation !== patNote.isContinuation) {
          matched = false;
          break;
        }
        if (patNote.isContinuation) continue;
        const diff = exNote.octave - patNote.octave;
        if (shift === null) {
          shift = diff;
        } else if (diff !== shift) {
          matched = false;
          break;
        }
      }
      if (!matched) continue;
      const effectiveShift = shift ?? 0;

      matchCount += 1;
      for (let j = 0; j < alignedPatternSubnotes.length; j += 1) {
        const patSub = alignedPatternSubnotes[j];
        if (!patSub || patSub === "-") continue;
        result[start + j] = patSub
          .split(",")
          .map((item) => shiftSubnoteItemOctave(item, effectiveShift))
          .filter(Boolean)
          .join(",");
      }
    }
  }

  if (matchCount === 0 && !alignedExisting.length) {
    return { subnotes: "", matchCount: 0 };
  }
  return {
    subnotes: result.some((item) => item !== "-") ? result.join(" ") : "",
    matchCount,
  };
}

export function buildSectionRows(notes) {
  return notes.length ? [notes.map((note) => [note])] : [];
}

export function formatCarnaticNote(note) {
  const clean = stripGamakamTag(note);
  if (clean === ";*") return ",";
  const match = clean.match(/^([SRGMPDN])([123])?([*_]*)([+-])?([*_]*)$/);
  if (!match) return clean;
  const [, swara, number, leadingMarkers, octave, trailingMarkers] = match;
  const markers = `${leadingMarkers}${trailingMarkers}`;
  const halfNote = markers.includes("*");
  const noteText = `${halfNote ? swara.toLowerCase() : swara}${number || ""}`;
  if (!octave) return noteText;
  return `${noteText}${octave === "+" ? "\u0307" : "\u0323"}`;
}

export function getCarnaticNoteClasses(note) {
  const clean = stripGamakamTag(note);
  if (clean.startsWith(";")) return clean.includes("_") ? ["swar-underlined"] : [];
  const match = clean.match(/^([SRGMPDN])([123])?([*_]*)([+-])?([*_]*)$/);
  if (!match) return [];
  const markers = `${match[3]}${match[5]}`;
  return markers.includes("_") ? ["swar-underlined"] : [];
}

export function noteDurationUnits(note) {
  const clean = stripGamakamTag(note);
  const markerCount = (clean.match(/[*_]/g) || []).length;
  return markerCount === 2 ? 1 : markerCount === 1 ? 2 : 4;
}


function emptyNotesForUnits(units) {
  const result = [];
  let remaining = units;
  while (remaining >= 4) {
    result.push(";");
    remaining -= 4;
  }
  if (remaining === 3) {
    result.push(";*");
    result.push(";**");
    remaining = 0;
  } else if (remaining === 2) {
    result.push(";*");
    remaining = 0;
  } else if (remaining === 1) {
    result.push(";**");
    remaining = 0;
  }
  return result;
}

function normalizeTalamPhase(phaseUnits, talamUnits) {
  if (!Number.isFinite(talamUnits) || talamUnits <= 0) return phaseUnits;
  return ((phaseUnits % talamUnits) + talamUnits) % talamUnits;
}

function getTalamRepeatCount(notes, beats, notesPerBeat, cyclesPerRow, repeatToCompleteTalam) {
  if (!repeatToCompleteTalam) return 1;
  const rowUnits = beats * cyclesPerRow * Math.round(notesPerBeat * 4);
  const noteUnits = notes.reduce((total, note) => total + noteDurationUnits(note), 0);
  return leastCommonMultiple(noteUnits, rowUnits) / noteUnits;
}

function repeatTalamValues(values, repeatCount, repeatToCompleteTalam, nonRepeatingNoteIndices) {
  const nonRepeatingIndices = new Set(nonRepeatingNoteIndices);
  if (repeatToCompleteTalam && nonRepeatingIndices.size) {
    return [
      ...values,
      ...Array.from(
        { length: repeatCount - 1 },
        () => values.filter((_, index) => !nonRepeatingIndices.has(index)),
      ).flat(),
    ];
  }
  return repeatToCompleteTalam
    ? Array.from({ length: repeatCount }, () => values).flat()
    : values;
}

export function expandTalamValuesAlongNotes(
  notes,
  values,
  beats,
  notesPerBeat,
  cyclesPerRow = 1,
  repeatToCompleteTalam = true,
  nonRepeatingNoteIndices = [],
) {
  if (!notes.length || beats < 1) return [];
  const repeatCount = getTalamRepeatCount(
    notes,
    beats,
    notesPerBeat,
    cyclesPerRow,
    repeatToCompleteTalam,
  );
  return repeatTalamValues(values, repeatCount, repeatToCompleteTalam, nonRepeatingNoteIndices);
}

export function buildTalamRows(
  notes,
  beats,
  notesPerBeat,
  cyclesPerRow = 1,
  repeatToCompleteTalam = true,
  completeTalamWithEmptyNotes = false,
  nonRepeatingNoteIndices = [],
) {
  if (!notes.length || beats < 1) return [];

  const cellUnitsLimit = Math.round(notesPerBeat * 4);
  const rowUnits = beats * cyclesPerRow * cellUnitsLimit;
  const repeatCount = getTalamRepeatCount(
    notes,
    beats,
    notesPerBeat,
    cyclesPerRow,
    repeatToCompleteTalam,
  );
  const repeatedNotes = repeatTalamValues(
    notes,
    repeatCount,
    repeatToCompleteTalam,
    nonRepeatingNoteIndices,
  );
  const nonRepeatingIndices = new Set(nonRepeatingNoteIndices);

  const rows = [];
  let row = [];
  let cell = [];
  let cellUnits = 0;
  let rowUnitsUsed = 0;

  repeatedNotes.forEach((note) => {
    const units = noteDurationUnits(note);

    if (cellUnits && cellUnits + units > cellUnitsLimit) {
      row.push(cell);
      rowUnitsUsed += cellUnitsLimit - cellUnits;
      cell = [];
      cellUnits = 0;

      if (rowUnitsUsed === rowUnits) {
        rows.push(row);
        row = [];
        rowUnitsUsed = 0;
      }
    }

    cell.push(note);
    cellUnits += units;
    rowUnitsUsed += units;

    if (cellUnits === cellUnitsLimit) {
      row.push(cell);
      cell = [];
      cellUnits = 0;
    }

    if (rowUnitsUsed === rowUnits) {
      if (cell.length) row.push(cell);
      rows.push(row);
      row = [];
      cell = [];
      cellUnits = 0;
      rowUnitsUsed = 0;
    }
  });

  if (repeatToCompleteTalam && nonRepeatingIndices.size && (cell.length || row.length)) {
    if (cell.length) row.push(cell);
    if (row.length) rows.push(row);
  }

  if (!repeatToCompleteTalam) {
    if (completeTalamWithEmptyNotes) {
      if (cell.length) {
        const remainingInCell = cellUnitsLimit - cellUnits;
        if (remainingInCell > 0) {
          cell.push(...emptyNotesForUnits(remainingInCell));
        }
        row.push(cell);
        cell = [];
        cellUnits = 0;
      }
      const totalBeats = beats * cyclesPerRow;
      if (row.length > 0 && row.length < totalBeats) {
        while (row.length < totalBeats) {
          row.push(emptyNotesForUnits(cellUnitsLimit));
        }
      }
      if (row.length) {
        rows.push(row);
        row = [];
      }
    } else {
      if (cell.length) row.push(cell);
      if (row.length) rows.push(row);
    }
  }

  return rows;
}

export function alignLyricsToTalamRows(
  rows,
  notes,
  lyrics,
  beats,
  notesPerBeat,
  cyclesPerRow = 1,
  repeatToCompleteTalam = true,
  nonRepeatingNoteIndices = [],
) {
  const alignedLyrics = alignLyricsToNotes(notes, lyrics);
  const repeatedLyrics = expandTalamValuesAlongNotes(
    notes,
    alignedLyrics,
    beats,
    notesPerBeat,
    cyclesPerRow,
    repeatToCompleteTalam,
    nonRepeatingNoteIndices,
  );
  let lyricIndex = 0;
  return rows.map((row) => row.map((cell) => cell.map(
    () => repeatedLyrics[lyricIndex++] ?? "-",
  )));
}

export function getTableDuration(
  notes,
  beats,
  notesPerBeat,
  bpm,
  cyclesPerRow = 1,
  repeatToCompleteTalam = true,
  completeTalamWithEmptyNotes = false,
  nonRepeatingNoteIndices = [],
) {
  const noteList = Array.isArray(notes) ? notes : parseCarnaticNotes(notes || "");
  if (!noteList.length || beats < 1 || bpm <= 0) return 0;
  const rows = buildTalamRows(
    noteList,
    beats,
    notesPerBeat,
    cyclesPerRow,
    repeatToCompleteTalam,
    completeTalamWithEmptyNotes,
    nonRepeatingNoteIndices,
  );
  if (nonRepeatingNoteIndices.length) {
    const totalUnits = rows.flat(2).reduce(
      (total, note) => total + noteDurationUnits(note),
      0,
    );
    return (totalUnits / (notesPerBeat * 4)) * (60 / bpm);
  }
  if (repeatToCompleteTalam || completeTalamWithEmptyNotes) {
    return rows.length * cyclesPerRow * beats * (60 / bpm);
  }
  const totalUnits = noteList.reduce(
    (total, note) => total + noteDurationUnits(note),
    0,
  );
  return (totalUnits / (notesPerBeat * 4)) * (60 / bpm);
}

function buildSectionSequenceContent(
  sections,
  initialPhase,
  talamUnits,
  applyGaps,
  includeLyrics,
  showGapMarkers = applyGaps,
  includeGamakams = false,
  includeSubnotes = false,
) {
  const notes = [];
  const displayNotes = [];
  const noteSwaraIntervals = [];
  const lyrics = [];
  const displayLyrics = [];
  const gamakams = [];
  const subnotes = [];
  const nonRepeatingNoteIndices = [];
  const displayNonRepeatingNoteIndices = [];
  const audioToDisplayNoteIndices = [];
  const sectionSlices = [];
  let phaseUnits = Number.isFinite(talamUnits)
    ? Math.round(initialPhase * talamUnits)
    : initialPhase;
  let insertedGapCount = 0;

  for (const section of sections) {
    const configuredGapUnits = Math.round(Math.max(0, Number(section.startNotesGap || 0)) * 4);
    const gapUnits = applyGaps
      ? Math.max(0, configuredGapUnits - phaseUnits)
      : 0;
    const displayGapStart = displayNotes.length;
    const displayGapUnits = showGapMarkers === "actual"
      ? gapUnits
      : showGapMarkers
        ? configuredGapUnits
        : 0;
    const displayGapTokens = emptyNotesForUnits(displayGapUnits);
    const gapTokens = emptyNotesForUnits(gapUnits);
    for (let gapIndex = 0; gapIndex < displayGapTokens.length; gapIndex += 1) {
      displayNonRepeatingNoteIndices.push(displayNotes.length);
      displayNotes.push(displayGapTokens[gapIndex]);
      if (includeLyrics) displayLyrics.push("");
    }
    for (let gapIndex = 0; gapIndex < gapTokens.length; gapIndex += 1) {
      nonRepeatingNoteIndices.push(notes.length);
      audioToDisplayNoteIndices.push(displayGapStart + gapIndex);
      notes.push(gapTokens[gapIndex]);
      noteSwaraIntervals.push(null);
      if (includeLyrics) lyrics.push("");
      if (includeGamakams) gamakams.push("-");
      if (includeSubnotes) subnotes.push("-");
    }
    insertedGapCount += gapUnits / 4;
    phaseUnits = normalizeTalamPhase(phaseUnits + gapUnits, talamUnits);
    const sliceStartIndex = notes.length;
    const sliceDisplayStartIndex = displayNotes.length;
    notes.push(...section.notes);
    displayNotes.push(...section.notes);
    for (let noteIndex = 0; noteIndex < section.notes.length; noteIndex += 1) {
      audioToDisplayNoteIndices.push(displayNotes.length - section.notes.length + noteIndex);
    }
    noteSwaraIntervals.push(...section.notes.map(() => section.swaraIntervals || null));
    let sliceLyrics = [];
    if (includeLyrics) {
      const sectionLyrics = section.lyrics?.length
        ? alignLyricsToNotes(section.notes, section.lyrics)
        : section.notes.map((note) => formatCarnaticNote(note));
      lyrics.push(...sectionLyrics);
      displayLyrics.push(...sectionLyrics);
      sliceLyrics = sectionLyrics;
    }
    sectionSlices.push({
      id: section.id,
      title: section.title || "",
      noteOffset: sliceStartIndex,
      displayOffset: sliceDisplayStartIndex,
      notes: [...section.notes],
      lyrics: sliceLyrics,
    });
    if (includeGamakams) {
      const sectionGamakams = section.gamakams?.length
        ? alignGamakamsToNotes(section.notes, section.gamakams)
        : Array.from({ length: section.notes.length }, () => "-");
      gamakams.push(...sectionGamakams);
    }
    if (includeSubnotes) {
      const sectionSubnotes = section.subnotes?.length
        ? alignSubnotesToNotes(section.notes, section.subnotes)
        : Array.from({ length: section.notes.length }, () => "-");
      subnotes.push(...sectionSubnotes);
    }
    const noteUnits = section.notes.reduce(
      (total, note) => total + noteDurationUnits(note),
      0,
    );
    phaseUnits = normalizeTalamPhase(phaseUnits + noteUnits, talamUnits);
  }

  return {
    notes,
    displayNotes,
    noteSwaraIntervals,
    lyrics: includeLyrics ? lyrics : [],
    displayLyrics: includeLyrics ? displayLyrics : [],
    gamakams: includeGamakams ? gamakams : [],
    subnotes: includeSubnotes ? subnotes : [],
    nonRepeatingNoteIndices,
    displayNonRepeatingNoteIndices,
    audioToDisplayNoteIndices,
    sectionSlices,
    insertedGapCount,
    phase: Number.isFinite(talamUnits) && talamUnits > 0
      ? phaseUnits / talamUnits
      : phaseUnits,
  };
}

export function getTalamPhaseAfterSchedule(
  schedule,
  beats,
  hasPlaybackSequence,
  initialPhaseState = {},
) {
  let sequencePhase = initialPhaseState.sequence || 0;
  const tablePhases = new Map(
    Object.entries(initialPhaseState.byNotesPerBeat || {})
      .map(([notesPerBeat, phase]) => [Number(notesPerBeat), phase]),
  );

  for (const table of schedule) {
    if (table.noTalam) continue;
    const notesPerBeat = Number(table.notesPerBeat);
    const talamUnits = beats * Math.round(notesPerBeat * 4);
    if (!Number.isFinite(talamUnits) || talamUnits <= 0) continue;

    const phase = hasPlaybackSequence
      ? sequencePhase
      : tablePhases.get(notesPerBeat) || 0;
    const repeatedNotes = table.notes.filter(
      (_, index) => !table.nonRepeatingNoteIndices?.includes(index),
    );
    const firstPassUnits = table.notes.reduce(
      (total, note) => total + noteDurationUnits(note),
      0,
    );
    const repeatedUnits = repeatedNotes.reduce(
      (total, note) => total + noteDurationUnits(note),
      0,
    );
    const phaseUnits = normalizeTalamPhase(
      Math.round(phase * talamUnits)
        + firstPassUnits
        + Math.max(0, (table.repeatCount || 1) - 1) * repeatedUnits,
      talamUnits,
    );
    const nextPhase = phaseUnits / talamUnits;

    if (hasPlaybackSequence) {
      sequencePhase = nextPhase;
    } else {
      tablePhases.set(notesPerBeat, nextPhase);
    }
  }

  return hasPlaybackSequence
    ? { ...initialPhaseState, sequence: sequencePhase }
    : {
      ...initialPhaseState,
      byNotesPerBeat: Object.fromEntries(tablePhases),
    };
}

export function getSourceNoteIndex(noteIndex, notes, nonRepeatingNoteIndices = [], repeats = false) {
  if (!repeats || !nonRepeatingNoteIndices.length || noteIndex < notes.length) {
    return noteIndex;
  }
  const skippedIndices = new Set(nonRepeatingNoteIndices);
  const repeatedSourceIndices = notes
    .map((_, index) => index)
    .filter((index) => !skippedIndices.has(index));
  if (!repeatedSourceIndices.length) return noteIndex;
  const repeatedIndex = (noteIndex - notes.length) % repeatedSourceIndices.length;
  return repeatedSourceIndices[repeatedIndex];
}

export function resolveBeatImageNumber(
  beatNumbers = [],
  beatIndex = null,
  progress = 0,
  fallbackBeatNumber = null,
) {
  if (beatIndex === null || beatIndex < 0 || !Number.isFinite(beatIndex)) {
    if (Number.isFinite(fallbackBeatNumber) && fallbackBeatNumber >= 0) {
      return progress >= 0.9 ? 9 : fallbackBeatNumber;
    }
    return null;
  }
  if (!Array.isArray(beatNumbers) || beatNumbers.length === 0) {
    if (Number.isFinite(fallbackBeatNumber) && fallbackBeatNumber >= 0) {
      return progress >= 0.9 ? 9 : fallbackBeatNumber;
    }
    return null;
  }
  const len = beatNumbers.length;
  const idx = ((Math.floor(beatIndex) % len) + len) % len;
  const nextRaw = Number(beatNumbers[(idx + 1) % len]);
  if (progress >= 0.9 && nextRaw !== -1) {
    return 9;
  }
  for (let offset = 0; offset < len; offset += 1) {
    const candidate = Number(beatNumbers[(idx - offset + len) % len]);
    if (Number.isFinite(candidate) && candidate >= 0) {
      return candidate;
    }
  }
  return 0;
}

export function getTalamBeatPosition(playbackTime, beats, beatNumbers = [], bpm = 60) {
  if (playbackTime < 0 || beats < 1 || bpm <= 0) return null;
  const beatDuration = 60 / bpm;
  const beatIndex = Math.floor((playbackTime + 1e-8) / beatDuration);
  const beatInCycle = beatIndex % beats;
  const rawBeatNumber = beatNumbers.length
    ? beatNumbers[beatInCycle % beatNumbers.length]
    : beatInCycle;
  const parsedBeatNumber = Number(rawBeatNumber);
  return {
    beatIndex,
    beatNumber: Number.isFinite(parsedBeatNumber) ? parsedBeatNumber : null,
    beatCount: beatInCycle + 1,
    progress: (playbackTime % beatDuration) / beatDuration,
  };
}

export function buildTableSchedule(
  sections,
  beats,
  visibleTables,
  bpm,
  playbackSequence = [],
  cyclesPerRow = 1,
  expandRepeats = false,
  repeatToCompleteTalam = true,
  completeTalamWithEmptyNotes = false,
  excludedPartKeys = [],
  initialPhaseState = {},
  showActualGapMarkers = false,
) {
  let tableStartTime = 0;
  let talamStartTime = 0;
  const sequencePhaseByNotesPerBeat = new Map(
    Object.entries(initialPhaseState.byNotesPerBeat || {})
      .map(([notesPerBeat, phase]) => [Number(notesPerBeat), phase]),
  );
  const entries = playbackSequence?.length
    ? (() => {
      let phase = initialPhaseState.sequence || 0;
      return playbackSequence.flatMap((step, stepIndex) => {
        const sectionIds = step.sectionIds?.length
          ? step.sectionIds
          : (step.sectionId ? [step.sectionId] : []);
        const selectedSections = sectionIds
          .map((sectionId) => (
            (sections || []).find((section) => String(section.id) === String(sectionId))
          ))
          .filter(Boolean);
        const hasLyrics = selectedSections.some((section) => section.lyrics?.length);
        const hasGamakams = selectedSections.some((section) => section.gamakams?.length);
        const hasSubnotes = selectedSections.some((section) => section.subnotes?.length);
        const noTalam = selectedSections.length > 0
          && selectedSections.every((section) => section.noTalam);
        const repeatCount = Math.max(1, step.repeatCount || 1);
        const notesPerBeat = noTalam ? 1 : Math.max(0.5, Number(step.notesPerBeat || 1));
        const talamUnits = noTalam ? null : beats * Math.round(notesPerBeat * 4);
        const partKey = String(step.partKey ?? step.id ?? `step-${stepIndex}`);
        const stepBpm = Number(step.bpm) > 0 ? Number(step.bpm) : bpm;
        const repetitions = expandRepeats ? repeatCount : 1;
        const generatedEntries = [];

        for (let repeatIndex = 0; repeatIndex < repetitions; repeatIndex += 1) {
          const entryStartPhaseUnits = noTalam ? 0 : Math.round(phase * talamUnits);
          const content = buildSectionSequenceContent(
            selectedSections,
            noTalam ? 0 : phase,
            talamUnits,
            true,
            hasLyrics,
            showActualGapMarkers ? "actual" : true,
            hasGamakams,
            hasSubnotes,
          );
          if (!noTalam && !excludedPartKeys.includes(partKey)) {
            phase = content.phase;
          }
          generatedEntries.push({
            sectionIndex: selectedSections.length
              ? sections.indexOf(selectedSections[0])
              : -1,
            section: {
              title: step.name?.trim()
                || selectedSections.map((section) => section.title).join(" + "),
              description: selectedSections
                .map((section) => section.description?.trim())
                .filter(Boolean)
                .join("\n\n"),
              swaraIntervals: selectedSections.length === 1
                ? selectedSections[0].swaraIntervals
                : null,
              noTalam,
            },
            textAboveTable: step.textAboveTable || "",
            textBelowTable: step.textBelowTable || "",
            notes: content.notes,
            displayNotes: content.displayNotes,
            noteSwaraIntervals: content.noteSwaraIntervals,
            lyrics: content.lyrics,
            displayLyrics: content.displayLyrics,
            gamakams: content.gamakams,
            subnotes: content.subnotes,
            nonRepeatingNoteIndices: content.nonRepeatingNoteIndices,
            displayNonRepeatingNoteIndices: content.displayNonRepeatingNoteIndices,
            audioToDisplayNoteIndices: content.audioToDisplayNoteIndices,
            sectionKey: `sequence-${step.id || stepIndex}-${expandRepeats ? repeatIndex : "display"}`,
            partKey,
            bpm: stepBpm,
            isDefaultRagamPart: Boolean(step.isDefaultRagamPart),
            notesPerBeat,
            repeatCount: expandRepeats ? 1 : repeatCount,
            noTalam,
            startPhaseUnits: entryStartPhaseUnits,
            displaySections: noTalam && selectedSections.length > 1
              ? content.sectionSlices
              : null,
          });
        }

        if (
          !noTalam
          && !expandRepeats
          && repeatCount > 1
          && !excludedPartKeys.includes(partKey)
        ) {
          for (let repeatIndex = 1; repeatIndex < repeatCount; repeatIndex += 1) {
            phase = buildSectionSequenceContent(
              selectedSections,
              phase,
              talamUnits,
              true,
              hasLyrics,
              false,
            ).phase;
          }
        }
        return generatedEntries;
      }).filter((entry) => entry.sectionIndex >= 0 && entry.notes.length);
    })()
    : (sections || []).flatMap((section, sectionIndex) => {
      const variants = section.noTalam
        ? [{ notesPerBeat: 1, tableIndex: null }]
        : TABLE_VARIANTS.flatMap((notesPerBeat, tableIndex) => (
          visibleTables?.[tableIndex] ?? true
            ? [{ notesPerBeat, tableIndex }]
            : []
        ));
      return variants.map(({ notesPerBeat, tableIndex }) => {
        const phaseKey = notesPerBeat;
        const phase = sequencePhaseByNotesPerBeat.get(phaseKey) || 0;
        const talamUnits = section.noTalam
          ? null
          : beats * Math.round(notesPerBeat * 4);
        const entryStartPhaseUnits = section.noTalam ? 0 : Math.round(phase * talamUnits);
        const content = buildSectionSequenceContent(
          [section],
          section.noTalam ? 0 : phase,
          talamUnits,
          true,
          Boolean(section.lyrics?.length),
          showActualGapMarkers ? "actual" : true,
          Boolean(section.gamakams?.length),
          Boolean(section.subnotes?.length),
        );
        const partKey = section.noTalam
          ? `section-${section.id ?? sectionIndex}-no-talam`
          : `table-${tableIndex}`;
        if (!section.noTalam && !excludedPartKeys.includes(partKey)) {
          sequencePhaseByNotesPerBeat.set(phaseKey, content.phase);
        }
        return {
          sectionIndex,
          section,
          notes: content.notes,
          displayNotes: content.displayNotes,
          noteSwaraIntervals: content.noteSwaraIntervals,
          lyrics: content.lyrics,
          displayLyrics: content.displayLyrics,
          gamakams: content.gamakams,
          subnotes: content.subnotes,
          nonRepeatingNoteIndices: content.nonRepeatingNoteIndices,
          displayNonRepeatingNoteIndices: content.displayNonRepeatingNoteIndices,
          audioToDisplayNoteIndices: content.audioToDisplayNoteIndices,
          notesPerBeat,
          tableIndex,
          partKey,
          noTalam: Boolean(section.noTalam),
          startPhaseUnits: entryStartPhaseUnits,
        };
      });
    });

  return entries.flatMap((entry) => {
    const isExcluded = excludedPartKeys.includes(entry.partKey);
    if (expandRepeats && isExcluded) {
      return [];
    }

    const section = entry.section || sections[entry.sectionIndex];
    const notes = entry.notes || section?.notes || [];
    const lyrics = entry.lyrics || section?.lyrics || [];
    const gamakams = entry.gamakams || section?.gamakams || [];
    const subnotes = entry.subnotes || section?.subnotes || [];
    const noTalam = Boolean(entry.noTalam ?? section?.noTalam);
    if (!section || !notes.length) return [];
    const duration = getTableDuration(
      notes,
      noTalam ? 1 : beats,
      entry.notesPerBeat,
      entry.bpm || bpm,
      noTalam ? 1 : cyclesPerRow,
      noTalam ? false : repeatToCompleteTalam,
      noTalam ? false : completeTalamWithEmptyNotes,
      entry.nonRepeatingNoteIndices,
    );
    const repeatNotes = entry.nonRepeatingNoteIndices?.length
      ? notes.filter((_, index) => !entry.nonRepeatingNoteIndices.includes(index))
      : notes;
    const repeatDuration = entry.repeatCount > 1 && entry.nonRepeatingNoteIndices?.length
      ? getTableDuration(
        repeatNotes,
        noTalam ? 1 : beats,
        entry.notesPerBeat,
        entry.bpm || bpm,
        noTalam ? 1 : cyclesPerRow,
        noTalam ? false : repeatToCompleteTalam,
        noTalam ? false : completeTalamWithEmptyNotes,
      )
      : duration;
    const table = {
      sectionIndex: entry.sectionIndex,
      sectionKey: entry.sectionKey || entry.sectionIndex,
      partKey: entry.partKey,
      textAboveTable: entry.textAboveTable || "",
      textBelowTable: entry.textBelowTable || "",
      isExcluded,
      section,
      notes,
      displayNotes: entry.displayNotes || notes,
      noteSwaraIntervals: entry.noteSwaraIntervals,
      nonRepeatingNoteIndices: entry.nonRepeatingNoteIndices || [],
      displayNonRepeatingNoteIndices:
        entry.displayNonRepeatingNoteIndices || entry.nonRepeatingNoteIndices || [],
      audioToDisplayNoteIndices:
        entry.audioToDisplayNoteIndices || notes.map((_, index) => index),
      lyrics,
      displayLyrics: entry.displayLyrics || lyrics,
      gamakams,
      subnotes,
      beats,
      cyclesPerRow,
      notesPerBeat: entry.notesPerBeat,
      noTalam,
      repeatCount: entry.repeatCount || 1,
      tableStartTime: isExcluded ? 0 : tableStartTime,
      duration,
      repeatDuration,
      bpm: entry.bpm || bpm,
      isDefaultRagamPart: Boolean(entry.isDefaultRagamPart),
      repeatToCompleteTalam: noTalam ? false : repeatToCompleteTalam,
      completeTalamWithEmptyNotes: noTalam ? false : completeTalamWithEmptyNotes,
      talamStartTime,
      startPhaseUnits: entry.startPhaseUnits || 0,
      displaySections: entry.displaySections || null,
    };
    if (!isExcluded) {
      const scheduledDuration = duration
        + repeatDuration * Math.max(0, (entry.repeatCount || 1) - 1);
      tableStartTime += scheduledDuration;
      if (!noTalam) talamStartTime += scheduledDuration;
    }
    return [table];
  });
}


function leastCommonMultiple(first, second) {
  return (first * second) / greatestCommonDivisor(first, second);
}

function greatestCommonDivisor(first, second) {
  let a = first;
  let b = second;
  while (b) {
    [a, b] = [b, a % b];
  }
  return a;
}

/**
 * Builds Web Audio playback events for an unsaved exercise/section draft.
 */
export function buildDraftPlaybackEvents({
  notes: notesString = "",
  lyrics: lyricsString = "",
  gamakam: gamakamString = "",
  autoSubnotes = "",
  manualSubnotes = "",
  swaraIntervals = null,
  bpm = 60,
  notesPerBeat = 1,
  startNoteIndex = 0,
  endNoteIndex = null,
  noteCount = null,
  gayakiStyle = true,
} = {}) {
  const parsedNotes = parseCarnaticNotes(notesString);
  if (!parsedNotes.length) {
    return {
      events: [],
      highlightSlots: [],
      totalDuration: 0,
      parsedNoteCount: 0,
      startNoteIndex: 0,
      endNoteIndex: 0,
    };
  }

  const safeBpm = Math.min(300, Math.max(20, Number(bpm) || 60));
  const safeNotesPerBeat = Math.max(0.5, Number(notesPerBeat) || 1);
  const secondsPerUnit = 60 / safeBpm / safeNotesPerBeat / 4;

  const parsedLyrics = parseLyrics(lyricsString);
  const hasLyrics = parsedLyrics.length > 0;
  const lyrics = hasLyrics ? alignLyricsToNotes(parsedNotes, parsedLyrics) : [];
  const gamakams = alignGamakamsToNotes(parsedNotes, parseGamakams(gamakamString));
  const subnotes = resolveEffectiveSubnotes({
    notes: parsedNotes,
    autoSubnotes,
    manualSubnotes,
  });

  const safeStart = Math.max(
    0,
    Math.min(parsedNotes.length - 1, Math.floor(Number(startNoteIndex) || 0)),
  );
  const parsedEnd = endNoteIndex !== null && endNoteIndex !== "" ? Number(endNoteIndex) : NaN;
  const parsedCount = Number(noteCount);
  const safeEnd = Number.isFinite(parsedEnd)
    ? Math.min(parsedNotes.length, Math.max(safeStart + 1, Math.floor(parsedEnd) + 1))
    : Number.isFinite(parsedCount) && parsedCount > 0
      ? Math.min(parsedNotes.length, safeStart + Math.floor(parsedCount))
      : parsedNotes.length;

  let elapsedTime = 0;
  const scheduledSlots = [];
  const highlightSlots = [];
  for (let i = safeStart; i < safeEnd; i += 1) {
    const note = parsedNotes[i];
    const duration = noteDurationUnits(note) * secondsPerUnit;
    scheduledSlots.push({
      note,
      index: i,
      time: elapsedTime,
      duration,
      lyricToken: hasLyrics ? (lyrics[i] || "") : "",
      gamakamToken: gamakams[i] || "",
      subnoteToken: subnotes[i] || "",
    });
    highlightSlots.push({
      sourceNoteIndex: i,
      time: elapsedTime,
    });
    elapsedTime += duration;
  }

  let continuationDuration = 0;
  let continuationSlots = [];
  const rawNoteEvents = [];
  for (let idx = scheduledSlots.length - 1; idx >= 0; idx -= 1) {
    const current = scheduledSlots[idx];
    if (current.note.startsWith(";")) {
      continuationDuration += current.duration;
      continuationSlots.unshift({
        duration: current.duration,
        subnoteToken: current.subnoteToken || "",
      });
      continue;
    }

    if (current.note === "," || current.note === "-") {
      continuationDuration = 0;
      continuationSlots = [];
      rawNoteEvents.push({ isRest: true });
      continue;
    }

    const totalNoteDuration = current.duration + continuationDuration;
    const gamakamCurve = resolveNoteGamakamCurve(current.note, current.gamakamToken, true);
    const expandedSubnotes = expandSubnotesForNoteSlots({
      note: current.note,
      slots: [
        { duration: current.duration, subnoteToken: current.subnoteToken || "" },
        ...continuationSlots,
      ],
      startTime: current.time,
      swaraIntervals,
      gamakamCurve,
    });

    rawNoteEvents.push({
      isRest: false,
      note: expandedSubnotes[0].note,
      time: current.time,
      duration: totalNoteDuration,
      sourceNoteIndex: current.index,
      lyricToken: current.lyricToken,
      swaraIntervals,
      gamakamCurve: expandedSubnotes[0].gamakamCurve,
      expandedSubnotes,
      legatoNotes: expandedSubnotes.slice(1).map((sub) => ({
        offsetSec: sub.time - current.time,
        note: sub.note,
        duration: sub.duration,
        swaraIntervals: sub.swaraIntervals,
        gamakamCurve: sub.gamakamCurve,
      })),
    });

    continuationDuration = 0;
    continuationSlots = [];
  }

  rawNoteEvents.reverse();
  const events = [];
  let activePhraseEvent = null;
  for (const noteEvent of rawNoteEvents) {
    if (noteEvent.isRest) {
      activePhraseEvent = null;
      continue;
    }
    if (gayakiStyle && hasLyrics && noteEvent.lyricToken === "-" && activePhraseEvent) {
      for (const sub of noteEvent.expandedSubnotes) {
        activePhraseEvent.legatoNotes.push({
          offsetSec: sub.time - activePhraseEvent.time,
          note: sub.note,
          duration: sub.duration,
          swaraIntervals: sub.swaraIntervals,
          gamakamCurve: sub.gamakamCurve,
        });
      }
      activePhraseEvent.duration = (noteEvent.time + noteEvent.duration) - activePhraseEvent.time;
    } else {
      const phraseEvent = {
        note: noteEvent.note,
        time: noteEvent.time,
        duration: noteEvent.duration,
        sourceNoteIndex: noteEvent.sourceNoteIndex,
        swaraIntervals: noteEvent.swaraIntervals,
        gamakamCurve: noteEvent.gamakamCurve,
        legatoNotes: [...noteEvent.legatoNotes],
      };
      events.push(phraseEvent);
      activePhraseEvent = phraseEvent;
    }
  }

  return {
    events,
    highlightSlots,
    totalDuration: elapsedTime,
    parsedNoteCount: parsedNotes.length,
    startNoteIndex: safeStart,
    endNoteIndex: safeEnd,
  };
}

/**
 * Maps an audio note index from a repeat pass back to the displayed table's
 * note index so the table keeps its initial start-notes gap across repeats.
 */
export function resolveRepeatDisplayNoteIndex({
  noteIndex,
  notes = [],
  nonRepeatingNoteIndices = [],
  activePlaybackNotes = [],
  activePlaybackNonRepeatingNoteIndices = [],
  audioToDisplayNoteIndices = [],
  useOriginalDisplayTable = false,
} = {}) {
  if (noteIndex < 0) return -1;
  if (noteIndex >= activePlaybackNotes.length) {
    return notes.length + noteIndex - activePlaybackNotes.length;
  }
  if (!useOriginalDisplayTable) {
    return audioToDisplayNoteIndices[noteIndex] ?? noteIndex;
  }
  if (activePlaybackNonRepeatingNoteIndices.includes(noteIndex)) {
    return nonRepeatingNoteIndices[noteIndex] ?? noteIndex;
  }
  let nonGapOffset = 0;
  for (let i = 0; i < noteIndex; i += 1) {
    if (!activePlaybackNonRepeatingNoteIndices.includes(i)) {
      nonGapOffset += 1;
    }
  }
  const displayNonGapIndices = notes
    .map((_, index) => index)
    .filter((index) => !nonRepeatingNoteIndices.includes(index));
  return displayNonGapIndices[nonGapOffset] ?? noteIndex;
}
