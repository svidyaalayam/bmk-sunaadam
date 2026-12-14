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
  if (/^;[*_]{0,2}$/.test(note)) return true;
  const match = note.match(/^([SRGMPDN])([123])?([*_]*)([+-])?([*_]*)$/);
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

export function buildSectionRows(notes) {
  return notes.length ? [notes.map((note) => [note])] : [];
}

export function formatCarnaticNote(note) {
  if (note === ";*") return ",";
  const match = note.match(/^([SRGMPDN])([123])?([*_]*)([+-])?([*_]*)$/);
  if (!match) return note;
  const [, swara, number, leadingMarkers, octave, trailingMarkers] = match;
  const markers = `${leadingMarkers}${trailingMarkers}`;
  const halfNote = markers.includes("*");
  const noteText = `${halfNote ? swara.toLowerCase() : swara}${number || ""}`;
  if (!octave) return noteText;
  return `${noteText}${octave === "+" ? "\u0307" : "\u0323"}`;
}

export function getCarnaticNoteClasses(note) {
  if (note.startsWith(";")) return note.includes("_") ? ["swar-underlined"] : [];
  const match = note.match(/^([SRGMPDN])([123])?([*_]*)([+-])?([*_]*)$/);
  if (!match) return [];
  const markers = `${match[3]}${match[5]}`;
  return markers.includes("_") ? ["swar-underlined"] : [];
}

export function noteDurationUnits(note) {
  const markerCount = (note.match(/[*_]/g) || []).length;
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
  notesPerBeat,
  initialPhase,
  applyGaps,
  includeLyrics,
  showGapMarkers = applyGaps,
) {
  const notes = [];
  const displayNotes = [];
  const noteSwaraIntervals = [];
  const lyrics = [];
  const displayLyrics = [];
  const nonRepeatingNoteIndices = [];
  const displayNonRepeatingNoteIndices = [];
  const audioToDisplayNoteIndices = [];
  let phase = initialPhase;
  let insertedGapCount = 0;

  for (const section of sections) {
    const cellUnitsLimit = Math.round(notesPerBeat * 4);
    const phaseUnits = Math.round(phase * cellUnitsLimit);
    const configuredGapUnits = Math.round(Math.max(0, Number(section.startNotesGap || 0)) * 4);
    const gapUnits = applyGaps
      ? Math.max(0, configuredGapUnits - phaseUnits)
      : 0;
    const displayGapStart = displayNotes.length;
    const displayGapUnits = showGapMarkers ? configuredGapUnits : 0;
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
    }
    insertedGapCount += gapUnits / 4;
    phase = (phase + gapUnits / cellUnitsLimit) % 1;
    notes.push(...section.notes);
    displayNotes.push(...section.notes);
    for (let noteIndex = 0; noteIndex < section.notes.length; noteIndex += 1) {
      audioToDisplayNoteIndices.push(displayNotes.length - section.notes.length + noteIndex);
    }
    noteSwaraIntervals.push(...section.notes.map(() => section.swaraIntervals || null));
    if (includeLyrics) {
      const sectionLyrics = section.lyrics?.length
        ? alignLyricsToNotes(section.notes, section.lyrics)
        : Array.from({ length: section.notes.length }, () => "-");
      lyrics.push(...sectionLyrics);
      displayLyrics.push(...sectionLyrics);
    }
    const noteUnits = section.notes.reduce(
      (total, note) => total + noteDurationUnits(note),
      0,
    );
    phase = (phase + noteUnits / (notesPerBeat * 4)) % 1;
  }

  return {
    notes,
    displayNotes,
    noteSwaraIntervals,
    lyrics: includeLyrics ? lyrics : [],
    displayLyrics: includeLyrics ? displayLyrics : [],
    nonRepeatingNoteIndices,
    displayNonRepeatingNoteIndices,
    audioToDisplayNoteIndices,
    insertedGapCount,
    phase,
  };
}

function getScheduledDurationBeats(
  notes,
  notesPerBeat,
  beats,
  cyclesPerRow,
  repeatToCompleteTalam,
  completeTalamWithEmptyNotes,
  nonRepeatingNoteIndices = [],
) {
  const rows = buildTalamRows(
    notes,
    beats,
    notesPerBeat,
    cyclesPerRow,
    repeatToCompleteTalam,
    completeTalamWithEmptyNotes,
    nonRepeatingNoteIndices,
  );
  const durationUnits = rows.flat(2).reduce(
    (total, note) => total + noteDurationUnits(note),
    0,
  );
  return durationUnits / (notesPerBeat * 4);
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
) {
  let tableStartTime = 0;
  let talamStartTime = 0;
  const sequencePhaseByNotesPerBeat = new Map();
  const entries = playbackSequence?.length
    ? (() => {
      let phase = 0;
      let hasPreviousPlayableStep = false;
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
        const noTalam = selectedSections.length > 0
          && selectedSections.every((section) => section.noTalam);
        const repeatCount = Math.max(1, step.repeatCount || 1);
        const notesPerBeat = noTalam ? 1 : Math.max(0.5, Number(step.notesPerBeat || 1));
        const partKey = String(step.id ?? `step-${stepIndex}`);
        const repetitions = expandRepeats ? repeatCount : 1;
        const startPhase = phase;
        const generatedEntries = [];

        for (let repeatIndex = 0; repeatIndex < repetitions; repeatIndex += 1) {
          const iterationStartPhase = phase;
          const content = buildSectionSequenceContent(
            selectedSections,
            notesPerBeat,
            noTalam ? 0 : phase,
            repeatIndex === 0 && !hasPreviousPlayableStep,
            hasLyrics,
            true,
          );
          if (!noTalam && !excludedPartKeys.includes(partKey)) {
            phase = (
              iterationStartPhase + getScheduledDurationBeats(
                content.notes,
                notesPerBeat,
                beats,
                cyclesPerRow,
                repeatToCompleteTalam,
                completeTalamWithEmptyNotes,
                content.nonRepeatingNoteIndices,
              )
            ) % 1;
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
            nonRepeatingNoteIndices: content.nonRepeatingNoteIndices,
            displayNonRepeatingNoteIndices: content.displayNonRepeatingNoteIndices,
            audioToDisplayNoteIndices: content.audioToDisplayNoteIndices,
            sectionKey: `sequence-${step.id || stepIndex}-${expandRepeats ? repeatIndex : "display"}`,
            partKey,
            notesPerBeat,
            repeatCount: expandRepeats ? 1 : repeatCount,
            noTalam,
          });
        }

        if (
          !excludedPartKeys.includes(partKey)
          && selectedSections.some((section) => section.notes?.length)
        ) {
          hasPreviousPlayableStep = true;
        }

        if (
          !noTalam
          && !expandRepeats
          && repeatCount > 1
          && !excludedPartKeys.includes(partKey)
        ) {
          const firstEntry = generatedEntries[0];
          const repeatNotes = firstEntry.notes.filter(
            (_, index) => !firstEntry.nonRepeatingNoteIndices.includes(index),
          );
          const talamBeats = noTalam ? 1 : beats;
          const talamCycles = noTalam ? 1 : cyclesPerRow;
          const repeatTalam = noTalam ? false : repeatToCompleteTalam;
          const completeTalam = noTalam ? false : completeTalamWithEmptyNotes;
          const firstDuration = getScheduledDurationBeats(
            firstEntry.notes,
            notesPerBeat,
            talamBeats,
            talamCycles,
            repeatTalam,
            completeTalam,
            firstEntry.nonRepeatingNoteIndices,
          );
          const repeatDuration = getScheduledDurationBeats(
            repeatNotes,
            notesPerBeat,
            talamBeats,
            talamCycles,
            repeatTalam,
            completeTalam,
          );
          phase = (startPhase + firstDuration + (repeatCount - 1) * repeatDuration) % 1;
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
        const content = buildSectionSequenceContent(
          [section],
          notesPerBeat,
          section.noTalam ? 0 : phase,
          true,
          Boolean(section.lyrics?.length),
        );
        const partKey = section.noTalam
          ? `section-${section.id ?? sectionIndex}-no-talam`
          : `table-${tableIndex}`;
        if (!section.noTalam && !excludedPartKeys.includes(partKey)) {
          sequencePhaseByNotesPerBeat.set(
            phaseKey,
            (phase + getScheduledDurationBeats(
              content.notes,
              notesPerBeat,
              beats,
              cyclesPerRow,
              repeatToCompleteTalam,
              completeTalamWithEmptyNotes,
              content.nonRepeatingNoteIndices,
            )) % 1,
          );
        }
        return {
          sectionIndex,
          section,
          notes: content.notes,
          displayNotes: content.displayNotes,
          noteSwaraIntervals: content.noteSwaraIntervals,
          lyrics: content.lyrics,
          displayLyrics: content.displayLyrics,
          nonRepeatingNoteIndices: content.nonRepeatingNoteIndices,
          displayNonRepeatingNoteIndices: content.displayNonRepeatingNoteIndices,
          audioToDisplayNoteIndices: content.audioToDisplayNoteIndices,
          notesPerBeat,
          tableIndex,
          partKey,
          noTalam: Boolean(section.noTalam),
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
    const noTalam = Boolean(entry.noTalam ?? section?.noTalam);
    if (!section || !notes.length) return [];
    const duration = getTableDuration(
      notes,
      noTalam ? 1 : beats,
      entry.notesPerBeat,
      bpm,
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
        bpm,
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
      beats,
      cyclesPerRow,
      notesPerBeat: entry.notesPerBeat,
      noTalam,
      repeatCount: entry.repeatCount || 1,
      tableStartTime: isExcluded ? 0 : tableStartTime,
      duration,
      repeatDuration,
      bpm,
      repeatToCompleteTalam: noTalam ? false : repeatToCompleteTalam,
      completeTalamWithEmptyNotes: noTalam ? false : completeTalamWithEmptyNotes,
      talamStartTime,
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
