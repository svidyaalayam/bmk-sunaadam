import { buildTalamRows } from "./carnatic";

/**
 * Convert an active CarnaticPage displaySchedule (from buildTableSchedule)
 * into the vocal_synth composition_json format, preserving expanded
 * repeatToCompleteTalam rows, notesPerBeat, and lyrics.
 */
export function scheduleToCompositionJson({
  title = "Carnatic Lesson",
  ragamName = "Mayamalavagowla",
  swaraIntervals = null,
  schedule = [],
}) {
  const activeTables = (schedule || []).filter(
    (table) => table && !table.isExcluded && (table.displayNotes?.length || table.notes?.length),
  );
  if (!activeTables.length) return null;

  const sections = [];
  const playbackParts = [];

  activeTables.forEach((table, idx) => {
    const rawNotes = table.displayNotes?.length ? table.displayNotes : table.notes || [];
    const rawLyrics = table.displayLyrics?.length ? table.displayLyrics : table.lyrics || [];
    const noTalam = Boolean(table.noTalam);
    const notesPerBeat = noTalam ? 1 : Math.max(1, Number(table.notesPerBeat || 1));

    const noteRows = noTalam
      ? [[rawNotes]]
      : buildTalamRows(
          rawNotes,
          table.beats || 8,
          notesPerBeat,
          table.cyclesPerRow || 1,
          table.repeatToCompleteTalam ?? true,
          table.completeTalamWithEmptyNotes ?? false,
          table.displayNonRepeatingNoteIndices || table.nonRepeatingNoteIndices || [],
        );

    const expandedNotes = noteRows
      .flat(2)
      .filter((tok) => tok !== null && tok !== undefined && String(tok).trim() !== "")
      .join(" ");

    let expandedLyrics = "";
    if (rawLyrics.length) {
      const lyricRows = noTalam
        ? [[rawLyrics]]
        : buildTalamRows(
            rawLyrics,
            table.beats || 8,
            notesPerBeat,
            table.cyclesPerRow || 1,
            table.repeatToCompleteTalam ?? true,
            table.completeTalamWithEmptyNotes ?? false,
            table.displayNonRepeatingNoteIndices || table.nonRepeatingNoteIndices || [],
          );
      expandedLyrics = lyricRows
        .flat(2)
        .filter((tok) => tok !== null && tok !== undefined && String(tok).trim() !== "")
        .join(" ");
    }

    if (!expandedNotes.trim()) return;

    const baseTitle = table.section?.title || `Section-${idx + 1}`;
    const uniqueTitle = `${baseTitle} (${notesPerBeat}x #${idx + 1})`;

    const sectionObj = {
      title: uniqueTitle,
      notes: expandedNotes,
      lyrics: expandedLyrics,
    };
    if (table.section?.swaraIntervals) {
      sectionObj.swara_intervals = table.section.swaraIntervals;
    }
    sections.push(sectionObj);

    playbackParts.push({
      name: `${baseTitle} — ${notesPerBeat} note(s)/beat`,
      section_order_titles: [uniqueTitle],
      notes_per_beat: notesPerBeat,
      repeat_count: Math.max(1, Number(table.repeatCount || 1)),
    });
  });

  if (!sections.length) return null;

  return {
    title,
    ragam_name: ragamName || "Mayamalavagowla",
    ...(swaraIntervals ? { swara_intervals: swaraIntervals } : {}),
    sections,
    playback_parts: playbackParts,
  };
}
