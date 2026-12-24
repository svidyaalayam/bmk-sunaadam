import { useEffect, useMemo, useRef, useState } from "react";
import AccountMenu from "./AccountMenu";
import { apiFetch, useAuth } from "./auth";
import {
  applyRagamSubnotePatterns,
  buildDraftPlaybackEvents,
  buildSectionAlignmentData,
  reconcileManualSubnotesWithAuto,
  splitSpaceTokens,
  updateAlignedSectionToken,
  updateManualSubnotesToken,
} from "./carnatic";
import { CARNATIC_INSTRUMENTS, createCarnaticAudio } from "./carnaticAudio";
import { formatSelectedRowText, parseHtmlTableRows } from "./htmlImport";
import { SessionTreeDropdown } from "./SessionTreeDropdown";
import { SHRUTHI_OPTIONS } from "./shruthiOptions";

function exerciseToDraft(exercise) {
  if (!exercise) return null;
  return {
    title: exercise.title || "",
    description: exercise.description || "",
    sessionId: exercise.sessionId != null ? String(exercise.sessionId) : "",
    talamId: exercise.talamId != null ? String(exercise.talamId) : "",
    ragamId: exercise.ragamId != null ? String(exercise.ragamId) : "",
    composerName: exercise.composerName || "",
    defaultBpm: exercise.defaultBpm != null ? String(exercise.defaultBpm) : "",
    position: exercise.position != null ? String(exercise.position) : "0",
    noteDurationFixed: Boolean(exercise.noteDurationFixed),
    repeatToCompleteTalam: exercise.repeatToCompleteTalam ?? true,
    completeTalamWithEmptyNotes: Boolean(exercise.completeTalamWithEmptyNotes),
    notes: exercise.notes || "",
    lyrics: exercise.lyrics || "",
    gamakam: exercise.gamakam || "",
    autoSubnotes: exercise.autoSubnotes || "",
    manualSubnotes: exercise.manualSubnotes || "",
  };
}

function sectionToDraft(section) {
  if (!section) return null;
  return {
    title: section.title || "",
    description: section.description || "",
    ragamId: section.ragamId != null ? String(section.ragamId) : "",
    noTalam: Boolean(section.noTalam),
    startNotesGap: section.startNotesGap != null ? String(section.startNotesGap) : "0",
    position: section.position != null ? String(section.position) : "0",
    notes: section.notes || "",
    lyrics: section.lyrics || "",
    gamakam: section.gamakam || "",
    autoSubnotes: section.autoSubnotes || "",
    manualSubnotes: section.manualSubnotes || "",
  };
}

function partToDraft(part) {
  if (!part) return null;
  return {
    name: part.name || "",
    stepNumber: part.stepNumber != null ? String(part.stepNumber) : "1",
    position: part.position != null ? String(part.position) : "0",
    sectionId: part.sectionId != null ? String(part.sectionId) : "",
    sectionOrder: Array.isArray(part.sectionOrder) ? part.sectionOrder.map(String) : [],
    notesPerBeat: part.notesPerBeat != null ? String(part.notesPerBeat) : "1",
    repeatCount: part.repeatCount != null ? String(part.repeatCount) : "1",
    textAboveTable: part.textAboveTable || "",
    textBelowTable: part.textBelowTable || "",
    allowForAllUsers: Boolean(part.allowForAllUsers),
  };
}

const cardStyle = {
  padding: "1rem 1.25rem",
  borderRadius: "12px",
  border: "1px solid rgba(148, 163, 184, 0.35)",
  background: "rgba(255, 255, 255, 0.92)",
  marginBottom: "1.25rem",
};

const gridStyle = {
  display: "grid",
  gridTemplateColumns: "repeat(auto-fit, minmax(210px, 1fr))",
  gap: "0.85rem",
  marginBottom: "0.9rem",
};

const fieldLabelStyle = {
  display: "flex",
  flexDirection: "column",
  gap: "0.3rem",
  fontSize: "0.92rem",
  fontWeight: 500,
};

const inputStyle = {
  padding: "0.45rem 0.6rem",
  borderRadius: "6px",
  border: "1px solid rgba(148, 163, 184, 0.6)",
  font: "inherit",
};

const monoTextareaStyle = {
  ...inputStyle,
  fontFamily: "ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace",
  fontSize: "0.88rem",
  lineHeight: 1.45,
  resize: "vertical",
};

export default function ExerciseEditPage() {
  const { user, loading } = useAuth();
  const [sessions, setSessions] = useState([]);
  const [talams, setTalams] = useState([]);
  const [ragams, setRagams] = useState([]);
  const [exercises, setExercises] = useState([]);
  const [curriculumLoading, setCurriculumLoading] = useState(true);
  const [curriculumError, setCurriculumError] = useState("");

  const [selectedSessionId, setSelectedSessionId] = useState("");
  const [selectedExerciseId, setSelectedExerciseId] = useState("");
  const [selectedSectionId, setSelectedSectionId] = useState("");

  const [exerciseDraft, setExerciseDraft] = useState(null);
  const [sectionDraft, setSectionDraft] = useState(null);

  const [savingExercise, setSavingExercise] = useState(false);
  const [cloningExercise, setCloningExercise] = useState(false);
  const [exerciseStatus, setExerciseStatus] = useState("");
  const [exerciseError, setExerciseError] = useState("");

  const [savingSection, setSavingSection] = useState(false);
  const [creatingSection, setCreatingSection] = useState(false);
  const [cloningSection, setCloningSection] = useState(false);
  const [applyingAllPatterns, setApplyingAllPatterns] = useState(false);
  const [sectionStatus, setSectionStatus] = useState("");
  const [sectionError, setSectionError] = useState("");

  const [selectedPartId, setSelectedPartId] = useState("");
  const [partDraft, setPartDraft] = useState(null);
  const [savingPart, setSavingPart] = useState(false);
  const [creatingPart, setCreatingPart] = useState(false);
  const [cloningPart, setCloningPart] = useState(false);
  const [deletingPart, setDeletingPart] = useState(false);
  const [partStatus, setPartStatus] = useState("");
  const [partError, setPartError] = useState("");
  const [editingCell, setEditingCell] = useState(null);
  const [importedHtmlInput, setImportedHtmlInput] = useState("");
  const [parsedHtmlRows, setParsedHtmlRows] = useState([]);
  const [selectedHtmlRowIndex, setSelectedHtmlRowIndex] = useState(null);
  const [htmlImportStatus, setHtmlImportStatus] = useState("");
  const [htmlImportError, setHtmlImportError] = useState("");
  const [savingImportedHtml, setSavingImportedHtml] = useState(false);

  const audioRef = useRef(null);
  const playbackTimersRef = useRef([]);
  const [playingTarget, setPlayingTarget] = useState(null);
  const [playingNoteIndex, setPlayingNoteIndex] = useState(null);
  const [previewBpm, setPreviewBpm] = useState("60");
  const [previewInstrument, setPreviewInstrument] = useState("veena");
  const [previewShruthi, setPreviewShruthi] = useState("normal-C");
  const [previewStartCol, setPreviewStartCol] = useState("1");
  const [previewEndCol, setPreviewEndCol] = useState("");

  useEffect(() => {
    if (loading || user?.role !== "admin") return;
    let cancelled = false;
    setCurriculumLoading(true);
    fetch("/api/curriculum/", { credentials: "same-origin" })
      .then((res) => {
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        return res.json();
      })
      .then((data) => {
        if (cancelled) return;
        const nextSessions = data.sessions || [];
        const nextExercises = data.exercises || [];
        setSessions(nextSessions);
        setTalams(data.talams || []);
        setRagams(data.ragams || []);
        setExercises(nextExercises);
        setCurriculumError("");
        if (nextExercises.length) {
          const firstEx = nextExercises[0];
          setSelectedSessionId(String(firstEx.sessionId));
          setSelectedExerciseId(String(firstEx.id));
        } else if (nextSessions.length) {
          setSelectedSessionId(String(nextSessions[0].id));
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setCurriculumError(err?.message || "Failed to load curriculum.");
        }
      })
      .finally(() => {
        if (!cancelled) setCurriculumLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [loading, user]);

  const sessionExercises = useMemo(() => {
    if (!selectedSessionId) return exercises;
    return exercises.filter((ex) => String(ex.sessionId) === String(selectedSessionId));
  }, [exercises, selectedSessionId]);

  const currentExercise = useMemo(
    () => exercises.find((ex) => String(ex.id) === String(selectedExerciseId)) || null,
    [exercises, selectedExerciseId],
  );

  const sections = useMemo(() => currentExercise?.sections || [], [currentExercise]);

  const currentSection = useMemo(
    () => sections.find((sec) => String(sec.id) === String(selectedSectionId)) || null,
    [sections, selectedSectionId],
  );

  const playbackParts = useMemo(() => currentExercise?.playbackParts || [], [currentExercise]);

  const currentPart = useMemo(
    () => playbackParts.find((p) => String(p.id) === String(selectedPartId)) || null,
    [playbackParts, selectedPartId],
  );

  const effectiveSectionRagam = useMemo(() => {
    const targetRagamId = sectionDraft?.ragamId || exerciseDraft?.ragamId || currentExercise?.ragamId;
    if (!targetRagamId) return null;
    return ragams.find((r) => String(r.id) === String(targetRagamId)) || null;
  }, [ragams, sectionDraft?.ragamId, exerciseDraft?.ragamId, currentExercise?.ragamId]);

  const currentExerciseRagam = useMemo(() => {
    const targetRagamId = exerciseDraft?.ragamId || currentExercise?.ragamId;
    if (!targetRagamId) return null;
    return ragams.find((r) => String(r.id) === String(targetRagamId)) || null;
  }, [ragams, exerciseDraft?.ragamId, currentExercise?.ragamId]);

  const stopPreviewPlayback = () => {
    playbackTimersRef.current.forEach((timerId) => window.clearTimeout(timerId));
    playbackTimersRef.current = [];
    audioRef.current?.stop();
    setPlayingTarget(null);
    setPlayingNoteIndex(null);
  };

  useEffect(() => {
    return () => {
      playbackTimersRef.current.forEach((timerId) => window.clearTimeout(timerId));
      playbackTimersRef.current = [];
      audioRef.current?.close();
    };
  }, []);

  const playDraftNotes = async (target) => {
    if (playingTarget === target) {
      stopPreviewPlayback();
      return;
    }
    stopPreviewPlayback();

    const draft = target === "section" ? sectionDraft : exerciseDraft;
    const ragam = target === "section" ? effectiveSectionRagam : currentExerciseRagam;
    if (!draft?.notes?.trim()) return;

    const startCol = Math.max(1, Math.floor(Number(previewStartCol) || 1));
    const endCol = previewEndCol.trim()
      ? Math.max(startCol, Math.floor(Number(previewEndCol)))
      : null;

    const { events, highlightSlots, totalDuration } = buildDraftPlaybackEvents({
      notes: draft.notes,
      lyrics: draft.lyrics,
      gamakam: draft.gamakam,
      autoSubnotes: draft.autoSubnotes,
      manualSubnotes: draft.manualSubnotes,
      swaraIntervals: ragam?.swaraIntervals || null,
      bpm: Number(previewBpm) || 60,
      startNoteIndex: startCol - 1,
      endNoteIndex: endCol !== null ? endCol - 1 : null,
      gayakiStyle: true,
    });
    if (!events.length) return;

    if (!audioRef.current) {
      audioRef.current = createCarnaticAudio();
    }
    await audioRef.current.resume();
    const audioCtx = audioRef.current.getAudioContext();
    const baseTime = audioCtx.currentTime + 0.05;

    setPlayingTarget(target);
    const timers = [];
    for (const ev of events) {
      audioRef.current.playNote(
        ev.note,
        previewShruthi,
        0.22,
        ev.swaraIntervals || undefined,
        previewInstrument,
        ev.duration,
        0,
        baseTime + ev.time,
        ev.gamakamCurve,
        ev.legatoNotes?.length ? ev.legatoNotes : null,
      );
    }
    if (target === "section") {
      for (const slot of highlightSlots) {
        timers.push(
          window.setTimeout(() => {
            setPlayingNoteIndex(slot.sourceNoteIndex);
          }, Math.max(0, (slot.time + 0.05) * 1000)),
        );
      }
    }
    timers.push(
      window.setTimeout(() => {
        stopPreviewPlayback();
      }, Math.max(100, (totalDuration + 0.1) * 1000)),
    );
    playbackTimersRef.current = timers;
  };

  const sectionAlignment = useMemo(
    () => buildSectionAlignmentData(sectionDraft || {}),
    [sectionDraft],
  );

  const sectionExtraWarnings = useMemo(() => {
    if (!sectionDraft) return [];
    const noteCount = sectionAlignment.notes.length;
    const warnings = [];
    for (const [label, raw] of [
      ["Lyrics", sectionDraft.lyrics],
      ["Gamakam", sectionDraft.gamakam],
      ["Auto Subnotes", sectionDraft.autoSubnotes],
      ["Manual Subnotes", sectionDraft.manualSubnotes],
    ]) {
      const count = splitSpaceTokens(raw).length;
      if (count > noteCount) {
        warnings.push(`${label} has ${count} items; ${count - noteCount} extra item(s) beyond ${noteCount} notes will be ignored.`);
      }
    }
    return warnings;
  }, [sectionDraft, sectionAlignment.notes.length]);

  useEffect(() => {
    setExerciseDraft(exerciseToDraft(currentExercise));
    setExerciseStatus("");
    setExerciseError("");
    setPreviewBpm(
      currentExercise?.defaultBpm != null ? String(currentExercise.defaultBpm) : "60",
    );
    stopPreviewPlayback();
  }, [currentExercise]);

  useEffect(() => {
    const savedHtml = currentExercise?.importedHtml || "";
    setImportedHtmlInput(savedHtml);
    setSelectedHtmlRowIndex(null);
    setHtmlImportStatus("");
    if (savedHtml.trim()) {
      const { rows, error } = parseHtmlTableRows(savedHtml);
      setParsedHtmlRows(rows);
      setHtmlImportError(error);
    } else {
      setParsedHtmlRows([]);
      setHtmlImportError("");
    }
  }, [currentExercise?.id, currentExercise?.importedHtml]);

  useEffect(() => {
    if (!sections.length) {
      setSelectedSectionId("");
      setSectionDraft(null);
      return;
    }
    const exists = sections.some((sec) => String(sec.id) === String(selectedSectionId));
    if (!exists) {
      setSelectedSectionId(String(sections[0].id));
    }
  }, [sections, selectedSectionId]);

  useEffect(() => {
    setSectionDraft(sectionToDraft(currentSection));
    setSectionStatus("");
    setSectionError("");
    setEditingCell(null);
    stopPreviewPlayback();
  }, [currentSection]);

  useEffect(() => {
    if (!playbackParts.length) {
      setSelectedPartId("");
      setPartDraft(null);
      return;
    }
    const exists = playbackParts.some((p) => String(p.id) === String(selectedPartId));
    if (!exists) {
      setSelectedPartId(String(playbackParts[0].id));
    }
  }, [playbackParts, selectedPartId]);

  useEffect(() => {
    setPartDraft(partToDraft(currentPart));
    setPartStatus("");
    setPartError("");
  }, [currentPart]);

  const commitEditingCell = (cell = editingCell) => {
    if (!cell || !sectionDraft) return;
    const { rowKey, colIdx, value } = cell;
    if (rowKey === "autoSubnotes") {
      setEditingCell(null);
      return;
    }
    const updatedField = rowKey === "manualSubnotes"
      ? updateManualSubnotesToken({
        rawManualSubnotes: sectionDraft.manualSubnotes,
        noteCount: sectionAlignment.notes.length,
        colIdx,
        nextToken: value,
      })
      : updateAlignedSectionToken({
        rawValue: sectionDraft[rowKey],
        noteCount: sectionAlignment.notes.length,
        colIdx,
        nextToken: value,
        allowEmpty: rowKey !== "notes",
      });
    setSectionDraft((prev) => (prev ? { ...prev, [rowKey]: updatedField } : prev));
    setEditingCell(null);
  };

  const handleSelectSession = (nextSessionId) => {
    setSelectedSessionId(String(nextSessionId));
    const firstInSession = exercises.find((ex) => String(ex.sessionId) === String(nextSessionId));
    setSelectedExerciseId(firstInSession ? String(firstInSession.id) : "");
    setSelectedSectionId("");
    setSelectedPartId("");
  };

  const handleSelectExercise = (nextExerciseId) => {
    setSelectedExerciseId(String(nextExerciseId));
    setSelectedSectionId("");
    setSelectedPartId("");
  };

  const replaceExerciseInState = (updatedExercise) => {
    setExercises((prev) =>
      prev.map((item) => (String(item.id) === String(updatedExercise.id) ? updatedExercise : item)),
    );
    if (String(updatedExercise.sessionId) !== String(selectedSessionId)) {
      setSelectedSessionId(String(updatedExercise.sessionId));
    }
  };

  const handleHtmlFileUpload = async (event) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    setHtmlImportStatus("");
    setHtmlImportError("");
    try {
      const text = await file.text();
      setImportedHtmlInput(text);
    } catch (err) {
      setHtmlImportError(err?.message || "Could not read the uploaded HTML file.");
    }
  };

  const handleImportParseHtml = async () => {
    if (!currentExercise) return;
    setHtmlImportStatus("");
    setHtmlImportError("");
    setSelectedHtmlRowIndex(null);

    const { rows, error } = parseHtmlTableRows(importedHtmlInput);
    setParsedHtmlRows(rows);
    if (error) {
      setHtmlImportError(error);
      if (!importedHtmlInput.trim()) return;
    }

    setSavingImportedHtml(true);
    try {
      const data = await apiFetch(`/api/admin/exercises/${currentExercise.id}/`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ importedHtml: importedHtmlInput }),
      });
      replaceExerciseInState(data.exercise);
      setHtmlImportStatus(
        rows.length
          ? `Saved original HTML and extracted ${rows.length} table row${rows.length === 1 ? "" : "s"}.`
          : "Saved original HTML.",
      );
    } catch (err) {
      setHtmlImportError(err?.message || "Could not save imported HTML.");
    } finally {
      setSavingImportedHtml(false);
    }
  };

  const selectedHtmlRow = useMemo(
    () => (
      selectedHtmlRowIndex !== null
        ? parsedHtmlRows.find((row) => row.rowIndex === selectedHtmlRowIndex) || null
        : null
    ),
    [parsedHtmlRows, selectedHtmlRowIndex],
  );

  const handleSaveExercise = async (event) => {
    event.preventDefault();
    if (!currentExercise || !exerciseDraft) return;
    setSavingExercise(true);
    setExerciseStatus("");
    setExerciseError("");
    try {
      const data = await apiFetch(`/api/admin/exercises/${currentExercise.id}/`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: exerciseDraft.title,
          description: exerciseDraft.description,
          sessionId: exerciseDraft.sessionId ? Number(exerciseDraft.sessionId) : undefined,
          talamId: exerciseDraft.talamId ? Number(exerciseDraft.talamId) : undefined,
          ragamId: exerciseDraft.ragamId ? Number(exerciseDraft.ragamId) : null,
          composerName: exerciseDraft.composerName,
          defaultBpm: exerciseDraft.defaultBpm.trim() === "" ? null : Number(exerciseDraft.defaultBpm),
          position: exerciseDraft.position === "" ? 0 : Number(exerciseDraft.position),
          noteDurationFixed: exerciseDraft.noteDurationFixed,
          repeatToCompleteTalam: exerciseDraft.repeatToCompleteTalam,
          completeTalamWithEmptyNotes: exerciseDraft.completeTalamWithEmptyNotes,
          notes: exerciseDraft.notes,
          lyrics: exerciseDraft.lyrics,
          gamakam: exerciseDraft.gamakam,
          autoSubnotes: exerciseDraft.autoSubnotes,
          manualSubnotes: exerciseDraft.manualSubnotes,
        }),
      });
      replaceExerciseInState(data.exercise);
      setExerciseStatus("Exercise saved.");
    } catch (err) {
      setExerciseError(err?.message || "Could not save exercise.");
    } finally {
      setSavingExercise(false);
    }
  };

  const handleApplyRagamPatterns = () => {
    if (!sectionDraft) return;
    setSectionStatus("");
    setSectionError("");
    if (!effectiveSectionRagam) {
      setSectionError("Select a Ragam on this section or exercise first.");
      return;
    }
    const patterns = effectiveSectionRagam.subnotePatterns || [];
    if (!patterns.length) {
      setSectionError(`No subnote patterns defined for ${effectiveSectionRagam.name}.`);
      return;
    }
    const { subnotes, matchCount } = applyRagamSubnotePatterns({
      notes: sectionDraft.notes,
      existingSubnotes: sectionDraft.autoSubnotes,
      patterns,
    });
    const reconciledManual = reconcileManualSubnotesWithAuto({
      notes: sectionDraft.notes,
      autoSubnotes: subnotes,
      manualSubnotes: sectionDraft.manualSubnotes,
    });
    setSectionDraft((prev) => (prev ? { ...prev, autoSubnotes: subnotes, manualSubnotes: reconciledManual } : prev));
    setEditingCell(null);
    setSectionStatus(
      matchCount > 0
        ? `Applied ${matchCount} pattern match${matchCount === 1 ? "" : "es"} from ${effectiveSectionRagam.name}. Click Save Section to persist.`
        : `No matching patterns found in ${effectiveSectionRagam.name}.`,
    );
  };

  const handleApplyRagamPatternsToAllSections = async () => {
    if (!currentExercise || !sections.length) return;
    setApplyingAllPatterns(true);
    setSectionStatus("");
    setSectionError("");
    let updatedSectionsCount = 0;
    let totalMatches = 0;
    let latestExercise = currentExercise;

    try {
      for (const sec of sections) {
        const ragamId = sec.ragamId || currentExercise.ragamId;
        const secRagam = ragamId
          ? ragams.find((r) => String(r.id) === String(ragamId))
          : null;
        const patterns = secRagam?.subnotePatterns || [];
        if (!patterns.length) continue;

        const { subnotes, matchCount } = applyRagamSubnotePatterns({
          notes: sec.notes || "",
          existingSubnotes: sec.autoSubnotes || "",
          patterns,
        });
        if (matchCount <= 0) continue;

        totalMatches += matchCount;
        const currentManual = sec.manualSubnotes || "";
        const reconciledManual = reconcileManualSubnotesWithAuto({
          notes: sec.notes || "",
          autoSubnotes: subnotes,
          manualSubnotes: currentManual,
        });
        if (subnotes !== (sec.autoSubnotes || "") || reconciledManual !== (sec.manualSubnotes || "")) {
          const data = await apiFetch(
            `/api/admin/exercises/${currentExercise.id}/sections/${sec.id}/`,
            {
              method: "PATCH",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ autoSubnotes: subnotes, manualSubnotes: reconciledManual }),
            },
          );
          latestExercise = data.exercise;
          updatedSectionsCount += 1;
        }
      }

      if (latestExercise !== currentExercise) {
        replaceExerciseInState(latestExercise);
      }
      if (totalMatches === 0) {
        setSectionStatus("No matching Ragam subnote patterns found across sections.");
      } else if (updatedSectionsCount === 0) {
        setSectionStatus(`Matched ${totalMatches} pattern occurrence(s); all sections already up to date.`);
      } else {
        setSectionStatus(
          `Applied ${totalMatches} pattern match(es) across ${updatedSectionsCount} section(s) and saved.`,
        );
      }
    } catch (err) {
      setSectionError(err?.message || "Could not apply Ragam patterns to all sections.");
    } finally {
      setApplyingAllPatterns(false);
    }
  };

  const handleSaveSection = async (event) => {
    event.preventDefault();
    if (!currentExercise || !currentSection || !sectionDraft) return;
    setSavingSection(true);
    setSectionStatus("");
    setSectionError("");
    try {
      const data = await apiFetch(
        `/api/admin/exercises/${currentExercise.id}/sections/${currentSection.id}/`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            title: sectionDraft.title,
            description: sectionDraft.description,
            ragamId: sectionDraft.ragamId ? Number(sectionDraft.ragamId) : null,
            noTalam: sectionDraft.noTalam,
            startNotesGap: sectionDraft.startNotesGap === "" ? "0" : sectionDraft.startNotesGap,
            position: sectionDraft.position === "" ? 0 : Number(sectionDraft.position),
            notes: sectionAlignment.notes.join(" "),
            lyrics: sectionAlignment.lyrics.join(" "),
            gamakam: sectionAlignment.gamakam.join(" "),
            autoSubnotes: sectionDraft.autoSubnotes.trim()
              ? sectionAlignment.autoSubnotes.join(" ")
              : "",
            manualSubnotes: sectionDraft.manualSubnotes.trim()
              ? sectionAlignment.manualSubnotes.join(" ")
              : "",
          }),
        },
      );
      replaceExerciseInState(data.exercise);
      setSectionStatus("Section saved.");
    } catch (err) {
      setSectionError(err?.message || "Could not save section.");
    } finally {
      setSavingSection(false);
    }
  };

  const handleAddSection = async () => {
    if (!currentExercise) return;
    setCreatingSection(true);
    setSectionStatus("");
    setSectionError("");
    try {
      const data = await apiFetch(`/api/admin/exercises/${currentExercise.id}/sections/`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: `Section ${sections.length + 1}`,
          notes: "S",
        }),
      });
      replaceExerciseInState(data.exercise);
      setSelectedSectionId(String(data.section.id));
      setSectionStatus("New section added.");
    } catch (err) {
      setSectionError(err?.message || "Could not add section.");
    } finally {
      setCreatingSection(false);
    }
  };

  const handleCloneExercise = async () => {
    if (!currentExercise) return;
    setCloningExercise(true);
    setExerciseStatus("");
    setExerciseError("");
    try {
      const data = await apiFetch(`/api/admin/exercises/${currentExercise.id}/clone/`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({}),
      });
      const cloned = data.exercise;
      setExercises((prev) => [...prev, cloned]);
      setSelectedSessionId(String(cloned.sessionId));
      setSelectedExerciseId(String(cloned.id));
      setSelectedSectionId(cloned.sections?.[0] ? String(cloned.sections[0].id) : "");
      setSelectedPartId(cloned.playbackParts?.[0] ? String(cloned.playbackParts[0].id) : "");
      setExerciseStatus(`Cloned as "${cloned.title}".`);
    } catch (err) {
      setExerciseError(err?.message || "Could not clone exercise.");
    } finally {
      setCloningExercise(false);
    }
  };

  const handleCloneSection = async () => {
    if (!currentExercise || !currentSection) return;
    setCloningSection(true);
    setSectionStatus("");
    setSectionError("");
    try {
      const data = await apiFetch(
        `/api/admin/exercises/${currentExercise.id}/sections/${currentSection.id}/clone/`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({}),
        },
      );
      replaceExerciseInState(data.exercise);
      setSelectedSectionId(String(data.section.id));
      setSectionStatus(`Section cloned after "${currentSection.title}".`);
    } catch (err) {
      setSectionError(err?.message || "Could not clone section.");
    } finally {
      setCloningSection(false);
    }
  };

  const handleAddPlaybackPart = async () => {
    if (!currentExercise) return;
    setCreatingPart(true);
    setPartStatus("");
    setPartError("");
    try {
      const defaultSectionId = currentSection?.id || sections[0]?.id;
      const data = await apiFetch(`/api/admin/exercises/${currentExercise.id}/playback-parts/`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          sectionId: defaultSectionId,
        }),
      });
      replaceExerciseInState(data.exercise);
      setSelectedPartId(String(data.playbackPart.id));
      setPartStatus("New playback part added.");
    } catch (err) {
      setPartError(err?.message || "Could not add playback part.");
    } finally {
      setCreatingPart(false);
    }
  };

  const handleClonePlaybackPart = async () => {
    if (!currentExercise || !currentPart) return;
    setCloningPart(true);
    setPartStatus("");
    setPartError("");
    try {
      const data = await apiFetch(
        `/api/admin/exercises/${currentExercise.id}/playback-parts/${currentPart.id}/clone/`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({}),
        },
      );
      replaceExerciseInState(data.exercise);
      setSelectedPartId(String(data.playbackPart.id));
      setPartStatus("Playback part cloned.");
    } catch (err) {
      setPartError(err?.message || "Could not clone playback part.");
    } finally {
      setCloningPart(false);
    }
  };

  const handleSavePlaybackPart = async (event) => {
    event.preventDefault();
    if (!currentExercise || !currentPart || !partDraft) return;
    setSavingPart(true);
    setPartStatus("");
    setPartError("");
    try {
      const data = await apiFetch(
        `/api/admin/exercises/${currentExercise.id}/playback-parts/${currentPart.id}/`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            name: partDraft.name,
            stepNumber: Number(partDraft.stepNumber || 1),
            position: Number(partDraft.position || 0),
            sectionId: Number(partDraft.sectionId),
            sectionOrder: partDraft.sectionOrder.map(Number),
            notesPerBeat: partDraft.notesPerBeat || "1",
            repeatCount: Number(partDraft.repeatCount || 1),
            textAboveTable: partDraft.textAboveTable,
            textBelowTable: partDraft.textBelowTable,
            allowForAllUsers: Boolean(partDraft.allowForAllUsers),
          }),
        },
      );
      replaceExerciseInState(data.exercise);
      setPartStatus("Playback part saved.");
    } catch (err) {
      setPartError(err?.message || "Could not save playback part.");
    } finally {
      setSavingPart(false);
    }
  };

  const handleDeletePlaybackPart = async () => {
    if (!currentExercise || !currentPart) return;
    setDeletingPart(true);
    setPartStatus("");
    setPartError("");
    try {
      const data = await apiFetch(
        `/api/admin/exercises/${currentExercise.id}/playback-parts/${currentPart.id}/`,
        {
          method: "DELETE",
        },
      );
      replaceExerciseInState(data.exercise);
      setSelectedPartId("");
      setPartStatus("Playback part deleted.");
    } catch (err) {
      setPartError(err?.message || "Could not delete playback part.");
    } finally {
      setDeletingPart(false);
    }
  };

  const renderPreviewControls = (target, hasNotes) => {
    const isPlayingThis = playingTarget === target;
    return (
      <div
        style={{
          display: "flex",
          flexWrap: "wrap",
          alignItems: "flex-end",
          gap: "0.7rem",
          padding: "0.65rem 0.85rem",
          marginBottom: "0.9rem",
          borderRadius: "8px",
          border: "1px solid rgba(148, 163, 184, 0.4)",
          background: "#f8fafc",
        }}
      >
        <button
          type="button"
          className="secondary-btn"
          onClick={() => playDraftNotes(target)}
          disabled={!hasNotes}
          style={{
            background: isPlayingThis ? "#fee2e2" : undefined,
            borderColor: isPlayingThis ? "#ef4444" : undefined,
            color: isPlayingThis ? "#b91c1c" : undefined,
            fontWeight: 600,
          }}
        >
          {isPlayingThis ? "Stop" : "Play Notes"}
        </button>

        <label style={{ ...fieldLabelStyle, fontSize: "0.8rem" }}>
          <span>Start Col</span>
          <input
            type="number"
            min={1}
            value={previewStartCol}
            onChange={(e) => setPreviewStartCol(e.target.value)}
            style={{ ...inputStyle, width: "4.5rem", padding: "0.3rem 0.45rem" }}
            aria-label="Preview start column"
          />
        </label>

        <label style={{ ...fieldLabelStyle, fontSize: "0.8rem" }}>
          <span>End Col</span>
          <input
            type="number"
            min={1}
            placeholder="End"
            value={previewEndCol}
            onChange={(e) => setPreviewEndCol(e.target.value)}
            style={{ ...inputStyle, width: "4.5rem", padding: "0.3rem 0.45rem" }}
            aria-label="Preview end column"
          />
        </label>

        <label style={{ ...fieldLabelStyle, fontSize: "0.8rem" }}>
          <span>BPM</span>
          <input
            type="number"
            min={20}
            max={300}
            value={previewBpm}
            onChange={(e) => setPreviewBpm(e.target.value)}
            style={{ ...inputStyle, width: "4.5rem", padding: "0.3rem 0.45rem" }}
            aria-label="Preview BPM"
          />
        </label>

        <label style={{ ...fieldLabelStyle, fontSize: "0.8rem" }}>
          <span>Instrument</span>
          <select
            value={previewInstrument}
            onChange={(e) => setPreviewInstrument(e.target.value)}
            style={{ ...inputStyle, padding: "0.3rem 0.45rem" }}
            aria-label="Preview instrument"
          >
            {CARNATIC_INSTRUMENTS.map((inst) => (
              <option key={inst.id} value={inst.id}>
                {inst.label}
              </option>
            ))}
          </select>
        </label>

        <label style={{ ...fieldLabelStyle, fontSize: "0.8rem" }}>
          <span>Shruthi</span>
          <select
            value={previewShruthi}
            onChange={(e) => setPreviewShruthi(e.target.value)}
            style={{ ...inputStyle, padding: "0.3rem 0.45rem" }}
            aria-label="Preview shruthi"
          >
            {SHRUTHI_OPTIONS.map((group) => (
              <optgroup key={group.label} label={group.label}>
                {group.notes.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {group.label === "Normal" ? opt.label : `${opt.label} (${group.label})`}
                  </option>
                ))}
              </optgroup>
            ))}
          </select>
        </label>
      </div>
    );
  };

  if (loading || user?.role !== "admin") {
    return (
      <main className="page">
        <nav className="top-nav" aria-label="Main navigation">
          <a href="/carnatic">Carnatic notes</a>
          <a href="/shruthi">Shruthi tuner</a>
          {!loading && user && <a href="/quiz">Quiz &amp; Exams</a>}
          <a href="/about">About &amp; guide</a>
          <AccountMenu />
        </nav>
        {loading ? (
          <p className="status" role="status">Checking your account…</p>
        ) : (
          <section className="student-access-gate" role="region" aria-label="Access denied">
            <h2>Access denied</h2>
            <p>Exercise edit is available to admin users only.</p>
          </section>
        )}
      </main>
    );
  }

  return (
    <main className="page">
      <nav className="top-nav" aria-label="Main navigation">
        <a href="/carnatic">Carnatic notes</a>
        <a href="/shruthi">Shruthi tuner</a>
        {!loading && user && <a href="/quiz">Quiz &amp; Exams</a>}
        <a href="/vocal-studio">Vocal synth</a>
        <span aria-current="page">Exercise edit</span>
        <a href="/about">About &amp; guide</a>
        <AccountMenu />
      </nav>

      <header className="heading">
        <p className="eyebrow">Admin Editor</p>
        <h1>Edit Exercises &amp; Sections</h1>
      </header>

      {curriculumError && (
        <p className="curriculum-api-error" role="alert">
          Could not load curriculum ({curriculumError}).
        </p>
      )}

      {curriculumLoading ? (
        <p className="status" role="status">Loading exercises…</p>
      ) : (
        <section aria-label="Curriculum selection" style={cardStyle}>
          <div style={gridStyle}>
            <div>
              <span
                id="exercise-edit-session-label"
                className="control-label"
                style={{ display: "block", marginBottom: "0.3rem" }}
              >
                Session
              </span>
              <SessionTreeDropdown
                labelledBy="exercise-edit-session-label"
                sessions={sessions}
                exercises={exercises}
                selectedSessionId={selectedSessionId}
                onSelectSession={handleSelectSession}
              />
            </div>

            <label style={fieldLabelStyle}>
              <span>Exercise</span>
              <div style={{ display: "flex", gap: "0.5rem", alignItems: "center" }}>
                <select
                  value={selectedExerciseId}
                  onChange={(e) => handleSelectExercise(e.target.value)}
                  style={{ ...inputStyle, flex: 1 }}
                >
                  {!sessionExercises.length && <option value="">No exercises in session</option>}
                  {sessionExercises.map((ex) => (
                    <option key={ex.id} value={ex.id}>
                      {ex.title}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  className="secondary-btn"
                  onClick={handleCloneExercise}
                  disabled={!currentExercise || cloningExercise}
                  title="Create a copy of the selected exercise (including sections and playback parts)"
                >
                  {cloningExercise ? "Cloning…" : "Clone Exercise"}
                </button>
              </div>
            </label>
          </div>
        </section>
      )}

      {currentExercise && (
        <>
          <section aria-label="Exercise sections editor" style={cardStyle}>
            <div
              style={{
                display: "flex",
                flexWrap: "wrap",
                alignItems: "flex-end",
                justifyContent: "space-between",
                gap: "0.75rem",
                marginBottom: "1rem",
              }}
            >
              <label style={{ ...fieldLabelStyle, flex: "1 1 260px" }}>
                <span>Exercise Section</span>
                <select
                  value={selectedSectionId}
                  onChange={(e) => setSelectedSectionId(e.target.value)}
                  style={inputStyle}
                  disabled={!sections.length}
                >
                  {!sections.length && <option value="">No sections for this exercise</option>}
                  {sections.map((sec, idx) => (
                    <option key={sec.id} value={sec.id}>
                      {idx + 1}. {sec.title}
                    </option>
                  ))}
                </select>
              </label>

              <div style={{ display: "flex", gap: "0.5rem", flexWrap: "wrap" }}>
                <button
                  type="button"
                  className="secondary-btn"
                  onClick={handleApplyRagamPatternsToAllSections}
                  disabled={applyingAllPatterns || !sections.length}
                  title="Apply Ragam subnote patterns to all sections in this exercise and save"
                >
                  {applyingAllPatterns
                    ? "Applying to All Sections…"
                    : "Apply Ragam Patterns to All Sections"}
                </button>
                <button
                  type="button"
                  className="secondary-btn"
                  onClick={handleAddSection}
                  disabled={creatingSection || cloningSection || applyingAllPatterns}
                >
                  {creatingSection ? "Adding…" : "+ Add Section"}
                </button>
                <button
                  type="button"
                  className="secondary-btn"
                  onClick={handleCloneSection}
                  disabled={!currentSection || cloningSection || creatingSection || applyingAllPatterns}
                  title="Clone the selected section and insert it immediately after this section"
                >
                  {cloningSection ? "Cloning…" : "Clone Section"}
                </button>
              </div>
            </div>

            {sectionDraft ? (
              <form onSubmit={handleSaveSection}>
                <div style={gridStyle}>
                  <label style={fieldLabelStyle}>
                    <span>Section Title</span>
                    <input
                      type="text"
                      required
                      maxLength={120}
                      value={sectionDraft.title}
                      onChange={(e) => setSectionDraft({ ...sectionDraft, title: e.target.value })}
                      style={inputStyle}
                    />
                  </label>

                  <label style={fieldLabelStyle}>
                    <span>Section Ragam</span>
                    <select
                      value={sectionDraft.ragamId}
                      onChange={(e) => setSectionDraft({ ...sectionDraft, ragamId: e.target.value })}
                      style={inputStyle}
                    >
                      <option value="">None (inherit from exercise)</option>
                      {ragams.map((r) => (
                        <option key={r.id} value={r.id}>
                          {r.name}
                        </option>
                      ))}
                    </select>
                  </label>

                  <label style={fieldLabelStyle}>
                    <span>Position</span>
                    <input
                      type="number"
                      min={0}
                      value={sectionDraft.position}
                      onChange={(e) => setSectionDraft({ ...sectionDraft, position: e.target.value })}
                      style={inputStyle}
                    />
                  </label>

                  <label style={fieldLabelStyle}>
                    <span>Start Notes Gap</span>
                    <input
                      type="number"
                      min={0}
                      step="0.5"
                      value={sectionDraft.startNotesGap}
                      onChange={(e) =>
                        setSectionDraft({ ...sectionDraft, startNotesGap: e.target.value })
                      }
                      style={inputStyle}
                    />
                  </label>
                </div>

                <label
                  style={{
                    display: "inline-flex",
                    alignItems: "center",
                    gap: "0.45rem",
                    marginBottom: "0.9rem",
                    fontWeight: 500,
                  }}
                >
                  <input
                    type="checkbox"
                    checked={sectionDraft.noTalam}
                    onChange={(e) =>
                      setSectionDraft({ ...sectionDraft, noTalam: e.target.checked })
                    }
                  />
                  <span>No Talam</span>
                </label>

                <div style={{ display: "grid", gap: "0.85rem", marginBottom: "1rem" }}>
                  <label style={fieldLabelStyle}>
                    <span>Description</span>
                    <textarea
                      rows={2}
                      value={sectionDraft.description}
                      onChange={(e) =>
                        setSectionDraft({ ...sectionDraft, description: e.target.value })
                      }
                      style={inputStyle}
                    />
                  </label>

                  <label style={fieldLabelStyle}>
                    <span>Notes</span>
                    <textarea
                      rows={3}
                      required
                      value={sectionDraft.notes}
                      onChange={(e) => setSectionDraft({ ...sectionDraft, notes: e.target.value })}
                      style={monoTextareaStyle}
                    />
                  </label>

                  <label style={fieldLabelStyle}>
                    <span>Lyrics</span>
                    <textarea
                      rows={3}
                      value={sectionDraft.lyrics}
                      onChange={(e) => setSectionDraft({ ...sectionDraft, lyrics: e.target.value })}
                      style={monoTextareaStyle}
                    />
                  </label>

                  <label style={fieldLabelStyle}>
                    <span>Gamakam</span>
                    <textarea
                      rows={2}
                      value={sectionDraft.gamakam}
                      onChange={(e) => setSectionDraft({ ...sectionDraft, gamakam: e.target.value })}
                      style={monoTextareaStyle}
                    />
                  </label>

                  <div style={fieldLabelStyle}>
                    <div
                      style={{
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "space-between",
                        flexWrap: "wrap",
                        gap: "0.5rem",
                      }}
                    >
                      <span>Auto Subnotes (Read-only)</span>
                      <button
                        type="button"
                        className="secondary-btn"
                        onClick={handleApplyRagamPatterns}
                        disabled={!sectionDraft.notes.trim()}
                        title={
                          effectiveSectionRagam
                            ? `Apply subnote patterns from ${effectiveSectionRagam.name}`
                            : "Select a Ragam to apply subnote patterns"
                        }
                      >
                        Apply Ragam Subnote Patterns
                        {effectiveSectionRagam ? ` (${effectiveSectionRagam.name})` : ""}
                      </button>
                    </div>
                    <textarea
                      aria-label="Auto Subnotes"
                      rows={2}
                      readOnly
                      value={sectionDraft.autoSubnotes}
                      placeholder="Calculated from Ragam subnote patterns"
                      style={{ ...monoTextareaStyle, background: "#f8fafc", color: "#475569" }}
                    />
                  </div>

                  <div style={fieldLabelStyle}>
                    <span>Manual Subnotes</span>
                    <span style={{ fontSize: "0.8rem", color: "#475569", fontWeight: 400 }}>
                      Use <code>.</code> to use Auto Subnotes, <code>-</code> to disable subnotes for that note, or enter custom subnotes.
                    </span>
                    <textarea
                      aria-label="Manual Subnotes"
                      rows={2}
                      value={sectionDraft.manualSubnotes}
                      placeholder="Leave empty to use Auto Subnotes, or enter overrides (e.g. Sx1,Rx1 . -)"
                      onChange={(e) => setSectionDraft({ ...sectionDraft, manualSubnotes: e.target.value })}
                      style={monoTextareaStyle}
                    />
                  </div>
                </div>

                <div style={{ marginBottom: "1rem" }}>
                  <div
                    style={{
                      display: "flex",
                      justifyContent: "space-between",
                      alignItems: "center",
                      flexWrap: "wrap",
                      gap: "0.5rem",
                      marginBottom: "0.4rem",
                    }}
                  >
                    <strong style={{ fontSize: "0.92rem" }}>
                      Aligned Section Array ({sectionAlignment.notes.length} columns)
                    </strong>
                    <span style={{ fontSize: "0.82rem", color: "#475569" }}>
                      Click any cell to edit. Empty fields stay blank; shorter fields pad with &quot;-&quot;; extra items are ignored.
                    </span>
                  </div>

                  {sectionExtraWarnings.length > 0 && (
                    <div
                      role="status"
                      style={{
                        fontSize: "0.84rem",
                        color: "#b45309",
                        marginBottom: "0.45rem",
                      }}
                    >
                      {sectionExtraWarnings.join(" ")}
                    </div>
                  )}

                  {sectionAlignment.notes.length > 0 ? (
                    <div
                      style={{
                        overflowX: "auto",
                        border: "1px solid rgba(148, 163, 184, 0.45)",
                        borderRadius: "8px",
                        background: "#fff",
                      }}
                    >
                      <table
                        aria-label="Aligned section notes, lyrics, gamakam, and subnotes"
                        style={{
                          width: "max-content",
                          minWidth: "100%",
                          borderCollapse: "collapse",
                          fontFamily: "ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace",
                          fontSize: "0.84rem",
                        }}
                      >
                        <thead>
                          <tr>
                            <th
                              scope="col"
                              style={{
                                position: "sticky",
                                left: 0,
                                background: "#f1f5f9",
                                textAlign: "left",
                                padding: "0.28rem 0.65rem",
                                borderBottom: "1px solid rgba(203, 213, 225, 0.9)",
                                borderRight: "1px solid rgba(203, 213, 225, 0.9)",
                                fontFamily: "inherit",
                                fontWeight: 600,
                                fontSize: "0.75rem",
                                color: "#475569",
                              }}
                            >
                              Col #
                            </th>
                            {sectionAlignment.notes.map((_, colIdx) => {
                              const colNumber = colIdx + 1;
                              const startCol = Math.max(1, Math.floor(Number(previewStartCol) || 1));
                              const endCol = previewEndCol.trim()
                                ? Math.max(startCol, Math.floor(Number(previewEndCol)))
                                : sectionAlignment.notes.length;
                              const inSelectedRange =
                                (previewEndCol.trim() || startCol > 1)
                                && colNumber >= startCol
                                && colNumber <= endCol;
                              return (
                                <th
                                  key={colIdx}
                                  scope="col"
                                  onClick={(e) => {
                                    if (e.shiftKey) {
                                      setPreviewEndCol(String(colNumber));
                                    } else {
                                      setPreviewStartCol(String(colNumber));
                                    }
                                  }}
                                  title={`Column ${colNumber} (click to set Start Col, Shift+click to set End Col)`}
                                  style={{
                                    padding: "0.28rem 0.55rem",
                                    textAlign: "center",
                                    borderBottom: "1px solid rgba(203, 213, 225, 0.9)",
                                    borderRight: "1px solid rgba(226, 232, 240, 0.8)",
                                    fontSize: "0.75rem",
                                    fontWeight: inSelectedRange ? 700 : 500,
                                    color: inSelectedRange ? "#1d4ed8" : "#64748b",
                                    background: inSelectedRange ? "#dbeafe" : "#f8fafc",
                                    cursor: "pointer",
                                    userSelect: "none",
                                  }}
                                >
                                  {colNumber}
                                </th>
                              );
                            })}
                          </tr>
                        </thead>
                        <tbody>
                          {[
                            { key: "notes", label: "Notes", values: sectionAlignment.notes },
                            { key: "lyrics", label: "Lyrics", values: sectionAlignment.lyrics },
                            { key: "gamakam", label: "Gamakam", values: sectionAlignment.gamakam },
                            { key: "autoSubnotes", label: "Auto Subnotes", values: sectionAlignment.autoSubnotes, readOnly: true },
                            { key: "manualSubnotes", label: "Manual Subnotes", values: sectionAlignment.manualSubnotes },
                          ].map((row) => (
                            <tr key={row.key}>
                              <th
                                scope="row"
                                style={{
                                  position: "sticky",
                                  left: 0,
                                  background: "#f8fafc",
                                  textAlign: "left",
                                  padding: "0.4rem 0.65rem",
                                  borderBottom: "1px solid rgba(203, 213, 225, 0.7)",
                                  borderRight: "1px solid rgba(203, 213, 225, 0.9)",
                                  fontFamily: "inherit",
                                  fontWeight: 600,
                                  whiteSpace: "nowrap",
                                }}
                              >
                                {row.label}
                              </th>
                              {sectionAlignment.notes.map((_, colIdx) => {
                                const cellText = row.values.length ? row.values[colIdx] : "";
                                const isEditing =
                                  !row.readOnly && editingCell?.rowKey === row.key && editingCell?.colIdx === colIdx;
                                const isPlayingCol =
                                  playingTarget === "section" && playingNoteIndex === colIdx;
                                return (
                                  <td
                                    key={colIdx}
                                    onClick={() => {
                                      if (!row.readOnly && !isEditing) {
                                        setEditingCell({
                                          rowKey: row.key,
                                          colIdx,
                                          value: cellText,
                                        });
                                      }
                                    }}
                                    title={
                                      row.readOnly
                                        ? `${row.label} (read-only)`
                                        : `Click to edit ${row.label} column ${colIdx + 1}`
                                    }
                                    style={{
                                      padding: isEditing ? "0.2rem 0.25rem" : "0.4rem 0.55rem",
                                      textAlign: "center",
                                      borderBottom: "1px solid rgba(203, 213, 225, 0.7)",
                                      borderRight: "1px solid rgba(226, 232, 240, 0.8)",
                                      whiteSpace: "nowrap",
                                      cursor: "pointer",
                                      minWidth: "2.6rem",
                                      background: isEditing
                                        ? "#eff6ff"
                                        : isPlayingCol
                                          ? "#fef08a"
                                          : "transparent",
                                    }}
                                  >
                                    {isEditing ? (
                                      <input
                                        type="text"
                                        autoFocus
                                        aria-label={`Edit ${row.label} column ${colIdx + 1}`}
                                        value={editingCell.value}
                                        onChange={(e) =>
                                          setEditingCell((prev) =>
                                            prev ? { ...prev, value: e.target.value } : prev,
                                          )
                                        }
                                        onBlur={() => commitEditingCell()}
                                        onKeyDown={(e) => {
                                          if (e.key === "Enter") {
                                            e.preventDefault();
                                            commitEditingCell();
                                          } else if (e.key === "Escape") {
                                            e.preventDefault();
                                            setEditingCell(null);
                                          }
                                        }}
                                        style={{
                                          width: `${Math.max(4, editingCell.value.length + 2)}ch`,
                                          minWidth: "3.2rem",
                                          padding: "0.2rem 0.35rem",
                                          textAlign: "center",
                                          font: "inherit",
                                          border: "1px solid #2563eb",
                                          borderRadius: "4px",
                                          outline: "none",
                                        }}
                                      />
                                    ) : (
                                      cellText
                                    )}
                                  </td>
                                );
                              })}
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  ) : (
                    <p style={{ fontSize: "0.86rem", color: "#64748b", margin: 0 }}>
                      Enter space-separated notes above to preview the 4-row table.
                    </p>
                  )}
                </div>

                {renderPreviewControls("section", Boolean(sectionDraft.notes.trim()))}

                <div style={{ display: "flex", alignItems: "center", gap: "0.85rem", flexWrap: "wrap" }}>
                  <button type="submit" className="primary-btn" disabled={savingSection}>
                    {savingSection ? "Saving Section…" : "Save Section"}
                  </button>
                  {sectionStatus && (
                    <span role="status" style={{ color: "#15803d", fontWeight: 500 }}>
                      {sectionStatus}
                    </span>
                  )}
                  {sectionError && (
                    <span role="alert" style={{ color: "#b91c1c", fontWeight: 500 }}>
                      {sectionError}
                    </span>
                  )}
                </div>
              </form>
            ) : (
              <p>This exercise has no sections yet. Click "+ Add Section" to create one.</p>
            )}
          </section>

          {exerciseDraft && (
            <section aria-label="Exercise variables editor" style={cardStyle}>
              <h2 style={{ marginTop: 0, marginBottom: "0.9rem", fontSize: "1.15rem" }}>
                Exercise Details
              </h2>
              <form onSubmit={handleSaveExercise}>
                <div style={gridStyle}>
                  <label style={fieldLabelStyle}>
                    <span>Title</span>
                    <input
                      type="text"
                      required
                      maxLength={120}
                      value={exerciseDraft.title}
                      onChange={(e) =>
                        setExerciseDraft({ ...exerciseDraft, title: e.target.value })
                      }
                      style={inputStyle}
                    />
                  </label>

                  <label style={fieldLabelStyle}>
                    <span>Session</span>
                    <select
                      value={exerciseDraft.sessionId}
                      onChange={(e) =>
                        setExerciseDraft({ ...exerciseDraft, sessionId: e.target.value })
                      }
                      style={inputStyle}
                    >
                      {sessions.map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.name}
                        </option>
                      ))}
                    </select>
                  </label>

                  <label style={fieldLabelStyle}>
                    <span>Talam</span>
                    <select
                      value={exerciseDraft.talamId}
                      onChange={(e) =>
                        setExerciseDraft({ ...exerciseDraft, talamId: e.target.value })
                      }
                      style={inputStyle}
                    >
                      {talams.map((t) => (
                        <option key={t.id} value={t.id}>
                          {t.name} ({t.beats} beats)
                        </option>
                      ))}
                    </select>
                  </label>

                  <label style={fieldLabelStyle}>
                    <span>Ragam</span>
                    <select
                      value={exerciseDraft.ragamId}
                      onChange={(e) =>
                        setExerciseDraft({ ...exerciseDraft, ragamId: e.target.value })
                      }
                      style={inputStyle}
                    >
                      <option value="">None (Ragamalika)</option>
                      {ragams.map((r) => (
                        <option key={r.id} value={r.id}>
                          {r.name}
                        </option>
                      ))}
                    </select>
                  </label>

                  <label style={fieldLabelStyle}>
                    <span>Composer</span>
                    <input
                      type="text"
                      maxLength={120}
                      value={exerciseDraft.composerName}
                      onChange={(e) =>
                        setExerciseDraft({ ...exerciseDraft, composerName: e.target.value })
                      }
                      style={inputStyle}
                    />
                  </label>

                  <label style={fieldLabelStyle}>
                    <span>Default BPM (20–300)</span>
                    <input
                      type="number"
                      min={20}
                      max={300}
                      placeholder="Blank = 40"
                      value={exerciseDraft.defaultBpm}
                      onChange={(e) =>
                        setExerciseDraft({ ...exerciseDraft, defaultBpm: e.target.value })
                      }
                      style={inputStyle}
                    />
                  </label>

                  <label style={fieldLabelStyle}>
                    <span>Position</span>
                    <input
                      type="number"
                      min={0}
                      value={exerciseDraft.position}
                      onChange={(e) =>
                        setExerciseDraft({ ...exerciseDraft, position: e.target.value })
                      }
                      style={inputStyle}
                    />
                  </label>
                </div>

                <div
                  style={{
                    display: "flex",
                    flexWrap: "wrap",
                    gap: "1rem",
                    marginBottom: "0.9rem",
                  }}
                >
                  <label style={{ display: "inline-flex", alignItems: "center", gap: "0.45rem" }}>
                    <input
                      type="checkbox"
                      checked={exerciseDraft.noteDurationFixed}
                      onChange={(e) =>
                        setExerciseDraft({ ...exerciseDraft, noteDurationFixed: e.target.checked })
                      }
                    />
                    <span>Note duration fixed</span>
                  </label>

                  <label style={{ display: "inline-flex", alignItems: "center", gap: "0.45rem" }}>
                    <input
                      type="checkbox"
                      checked={exerciseDraft.repeatToCompleteTalam}
                      onChange={(e) =>
                        setExerciseDraft({
                          ...exerciseDraft,
                          repeatToCompleteTalam: e.target.checked,
                        })
                      }
                    />
                    <span>Repeat to complete Talam</span>
                  </label>

                  <label style={{ display: "inline-flex", alignItems: "center", gap: "0.45rem" }}>
                    <input
                      type="checkbox"
                      checked={exerciseDraft.completeTalamWithEmptyNotes}
                      onChange={(e) =>
                        setExerciseDraft({
                          ...exerciseDraft,
                          completeTalamWithEmptyNotes: e.target.checked,
                        })
                      }
                    />
                    <span>Complete Talam with empty notes (;)</span>
                  </label>
                </div>

                <div style={{ display: "grid", gap: "0.85rem", marginBottom: "1rem" }}>
                  <label style={fieldLabelStyle}>
                    <span>Description</span>
                    <textarea
                      rows={2}
                      value={exerciseDraft.description}
                      onChange={(e) =>
                        setExerciseDraft({ ...exerciseDraft, description: e.target.value })
                      }
                      style={inputStyle}
                    />
                  </label>

                  <label style={fieldLabelStyle}>
                    <span>Notes</span>
                    <textarea
                      rows={3}
                      value={exerciseDraft.notes}
                      onChange={(e) =>
                        setExerciseDraft({ ...exerciseDraft, notes: e.target.value })
                      }
                      style={monoTextareaStyle}
                    />
                  </label>

                  <label style={fieldLabelStyle}>
                    <span>Lyrics</span>
                    <textarea
                      rows={3}
                      value={exerciseDraft.lyrics}
                      onChange={(e) =>
                        setExerciseDraft({ ...exerciseDraft, lyrics: e.target.value })
                      }
                      style={monoTextareaStyle}
                    />
                  </label>

                  <label style={fieldLabelStyle}>
                    <span>Gamakam</span>
                    <textarea
                      rows={2}
                      value={exerciseDraft.gamakam}
                      onChange={(e) =>
                        setExerciseDraft({ ...exerciseDraft, gamakam: e.target.value })
                      }
                      style={monoTextareaStyle}
                    />
                  </label>

                  <label style={fieldLabelStyle}>
                    <span>Auto Subnotes (Read-only)</span>
                    <textarea
                      rows={2}
                      readOnly
                      value={exerciseDraft.autoSubnotes}
                      placeholder="Calculated from Ragam subnote patterns"
                      style={{ ...monoTextareaStyle, background: "#f8fafc", color: "#475569" }}
                    />
                  </label>

                  <label style={fieldLabelStyle}>
                    <span>Manual Subnotes</span>
                    <span style={{ fontSize: "0.78rem", color: "#475569", fontWeight: 400 }}>
                      <code>.</code> = use Auto Subnotes, <code>-</code> = disable subnotes
                    </span>
                    <textarea
                      rows={2}
                      value={exerciseDraft.manualSubnotes}
                      placeholder="Leave empty to use Auto Subnotes, or enter overrides"
                      onChange={(e) =>
                        setExerciseDraft({ ...exerciseDraft, manualSubnotes: e.target.value })
                      }
                      style={monoTextareaStyle}
                    />
                  </label>
                </div>

                {renderPreviewControls("exercise", Boolean(exerciseDraft.notes.trim()))}

                <div style={{ display: "flex", alignItems: "center", gap: "0.85rem", flexWrap: "wrap" }}>
                  <button type="submit" className="primary-btn" disabled={savingExercise}>
                    {savingExercise ? "Saving Exercise…" : "Save Exercise"}
                  </button>
                  {exerciseStatus && (
                    <span role="status" style={{ color: "#15803d", fontWeight: 500 }}>
                      {exerciseStatus}
                    </span>
                  )}
                  {exerciseError && (
                    <span role="alert" style={{ color: "#b91c1c", fontWeight: 500 }}>
                      {exerciseError}
                    </span>
                  )}
                </div>
              </form>
            </section>
          )}

          {currentExercise && (
            <section aria-label="Exercise playback parts editor" style={cardStyle}>
              <div
                style={{
                  display: "flex",
                  flexWrap: "wrap",
                  alignItems: "flex-end",
                  justifyContent: "space-between",
                  gap: "0.75rem",
                  marginBottom: "1rem",
                }}
              >
                <label style={{ ...fieldLabelStyle, flex: "1 1 260px" }}>
                  <span>Exercise Playback Parts</span>
                  <select
                    value={selectedPartId}
                    onChange={(e) => setSelectedPartId(e.target.value)}
                    style={inputStyle}
                    disabled={!playbackParts.length}
                  >
                    {!playbackParts.length && <option value="">No playback parts yet</option>}
                    {playbackParts.map((part) => (
                      <option key={part.id} value={part.id}>
                        Step {part.stepNumber}
                        {part.name ? ` · ${part.name}` : ""}
                        {part.sectionTitle ? ` · ${part.sectionTitle}` : ""}
                        {` (${part.notesPerBeat} npb × ${part.repeatCount})`}
                      </option>
                    ))}
                  </select>
                </label>

                <div style={{ display: "flex", gap: "0.5rem", flexWrap: "wrap" }}>
                  <button
                    type="button"
                    className="secondary-btn"
                    onClick={handleAddPlaybackPart}
                    disabled={creatingPart || !sections.length}
                  >
                    {creatingPart ? "Adding…" : "+ Add Playback Part"}
                  </button>
                  <button
                    type="button"
                    className="secondary-btn"
                    onClick={handleClonePlaybackPart}
                    disabled={!currentPart || cloningPart}
                  >
                    {cloningPart ? "Cloning…" : "Clone Part"}
                  </button>
                  <button
                    type="button"
                    className="secondary-btn"
                    onClick={handleDeletePlaybackPart}
                    disabled={!currentPart || deletingPart}
                    style={{ color: currentPart ? "#b91c1c" : undefined }}
                  >
                    {deletingPart ? "Deleting…" : "Delete Part"}
                  </button>
                </div>
              </div>

              {partDraft ? (
                <form onSubmit={handleSavePlaybackPart}>
                  <div style={gridStyle}>
                    <label style={fieldLabelStyle}>
                      <span>Part Name (optional)</span>
                      <input
                        type="text"
                        maxLength={120}
                        value={partDraft.name}
                        onChange={(e) => setPartDraft({ ...partDraft, name: e.target.value })}
                        placeholder="e.g. Pallavi Speed 1"
                        style={inputStyle}
                      />
                    </label>

                    <label style={fieldLabelStyle}>
                      <span>Step Number</span>
                      <input
                        type="number"
                        min={1}
                        required
                        value={partDraft.stepNumber}
                        onChange={(e) => setPartDraft({ ...partDraft, stepNumber: e.target.value })}
                        style={inputStyle}
                      />
                    </label>

                    <label style={fieldLabelStyle}>
                      <span>Position</span>
                      <input
                        type="number"
                        min={0}
                        value={partDraft.position}
                        onChange={(e) => setPartDraft({ ...partDraft, position: e.target.value })}
                        style={inputStyle}
                      />
                    </label>

                    <label style={fieldLabelStyle}>
                      <span>Section</span>
                      <select
                        required
                        value={partDraft.sectionId}
                        onChange={(e) => setPartDraft({ ...partDraft, sectionId: e.target.value })}
                        style={inputStyle}
                      >
                        {sections.map((sec, idx) => (
                          <option key={sec.id} value={sec.id}>
                            {idx + 1}. {sec.title}
                          </option>
                        ))}
                      </select>
                    </label>

                    <label style={fieldLabelStyle}>
                      <span>Notes per Beat</span>
                      <input
                        type="number"
                        min={0.5}
                        max={8}
                        step="0.5"
                        required
                        value={partDraft.notesPerBeat}
                        onChange={(e) =>
                          setPartDraft({ ...partDraft, notesPerBeat: e.target.value })
                        }
                        style={inputStyle}
                      />
                    </label>

                    <label style={fieldLabelStyle}>
                      <span>Repeat Count</span>
                      <input
                        type="number"
                        min={1}
                        required
                        value={partDraft.repeatCount}
                        onChange={(e) =>
                          setPartDraft({ ...partDraft, repeatCount: e.target.value })
                        }
                        style={inputStyle}
                      />
                    </label>
                  </div>

                  {sections.length > 1 && (
                    <div style={{ marginBottom: "0.9rem" }}>
                      <span style={{ display: "block", fontSize: "0.86rem", fontWeight: 500, marginBottom: "0.35rem" }}>
                        Combined Sections Order (optional — leave empty to use only the primary Section above)
                      </span>
                      <div style={{ display: "flex", flexWrap: "wrap", gap: "0.45rem", alignItems: "center" }}>
                        {partDraft.sectionOrder.map((sid, idx) => {
                          const sec = sections.find((s) => String(s.id) === String(sid));
                          return (
                            <span
                              key={`${sid}-${idx}`}
                              style={{
                                display: "inline-flex",
                                alignItems: "center",
                                gap: "0.35rem",
                                padding: "0.25rem 0.55rem",
                                borderRadius: "999px",
                                background: "#eff6ff",
                                border: "1px solid #bfdbfe",
                                fontSize: "0.82rem",
                              }}
                            >
                              {idx + 1}. {sec ? sec.title : `Section #${sid}`}
                              <button
                                type="button"
                                onClick={() =>
                                  setPartDraft({
                                    ...partDraft,
                                    sectionOrder: partDraft.sectionOrder.filter((_, i) => i !== idx),
                                  })
                                }
                                aria-label="Remove section from order"
                                style={{
                                  border: "none",
                                  background: "transparent",
                                  cursor: "pointer",
                                  color: "#b91c1c",
                                  fontWeight: 700,
                                  padding: 0,
                                }}
                              >
                                ×
                              </button>
                            </span>
                          );
                        })}
                        <select
                          value=""
                          onChange={(e) => {
                            if (!e.target.value) return;
                            setPartDraft({
                              ...partDraft,
                              sectionOrder: [...partDraft.sectionOrder, e.target.value],
                            });
                          }}
                          style={{ ...inputStyle, padding: "0.25rem 0.45rem", fontSize: "0.84rem" }}
                          aria-label="Add section to combined order"
                        >
                          <option value="">+ Add section to order…</option>
                          {sections.map((sec, idx) => (
                            <option key={sec.id} value={sec.id}>
                              {idx + 1}. {sec.title}
                            </option>
                          ))}
                        </select>
                      </div>
                    </div>
                  )}

                  <label
                    style={{
                      display: "inline-flex",
                      alignItems: "center",
                      gap: "0.45rem",
                      marginBottom: "0.9rem",
                      fontWeight: 500,
                    }}
                  >
                    <input
                      type="checkbox"
                      checked={partDraft.allowForAllUsers}
                      onChange={(e) =>
                        setPartDraft({ ...partDraft, allowForAllUsers: e.target.checked })
                      }
                    />
                    <span>Allow for all users</span>
                  </label>

                  <div style={{ display: "grid", gap: "0.85rem", marginBottom: "1rem" }}>
                    <label style={fieldLabelStyle}>
                      <span>Text above table</span>
                      <textarea
                        rows={2}
                        value={partDraft.textAboveTable}
                        onChange={(e) =>
                          setPartDraft({ ...partDraft, textAboveTable: e.target.value })
                        }
                        style={inputStyle}
                      />
                    </label>

                    <label style={fieldLabelStyle}>
                      <span>Text below table</span>
                      <textarea
                        rows={2}
                        value={partDraft.textBelowTable}
                        onChange={(e) =>
                          setPartDraft({ ...partDraft, textBelowTable: e.target.value })
                        }
                        style={inputStyle}
                      />
                    </label>
                  </div>

                  <div style={{ display: "flex", alignItems: "center", gap: "0.85rem", flexWrap: "wrap" }}>
                    <button type="submit" className="primary-btn" disabled={savingPart}>
                      {savingPart ? "Saving Part…" : "Save Playback Part"}
                    </button>
                    {partStatus && (
                      <span role="status" style={{ color: "#15803d", fontWeight: 500 }}>
                        {partStatus}
                      </span>
                    )}
                    {partError && (
                      <span role="alert" style={{ color: "#b91c1c", fontWeight: 500 }}>
                        {partError}
                      </span>
                    )}
                  </div>
                </form>
              ) : (
                <div style={{ display: "flex", alignItems: "center", gap: "0.85rem", flexWrap: "wrap" }}>
                  <p style={{ margin: 0, color: "#64748b", fontSize: "0.9rem" }}>
                    No playback parts defined for this exercise. Click <strong>+ Add Playback Part</strong> to create one.
                  </p>
                  {partStatus && (
                    <span role="status" style={{ color: "#15803d", fontWeight: 500 }}>
                      {partStatus}
                    </span>
                  )}
                  {partError && (
                    <span role="alert" style={{ color: "#b91c1c", fontWeight: 500 }}>
                      {partError}
                    </span>
                  )}
                </div>
              )}
            </section>
          )}

          {currentExercise && (
            <section aria-label="HTML Import" style={cardStyle}>
              <h2 style={{ marginTop: 0, marginBottom: "0.4rem" }}>HTML Import</h2>
              <p style={{ marginTop: 0, marginBottom: "0.9rem", fontSize: "0.86rem", color: "#475569" }}>
                Upload an HTML file or paste HTML table markup below. Importing saves the original HTML on this exercise and extracts its table rows and cells without modifying existing exercise notes.
              </p>

              <div style={{ display: "flex", alignItems: "center", gap: "0.75rem", flexWrap: "wrap", marginBottom: "0.75rem" }}>
                <label className="secondary-btn" style={{ cursor: "pointer", display: "inline-flex", alignItems: "center" }}>
                  <span>Upload HTML File</span>
                  <input
                    type="file"
                    accept=".html,.htm,.txt,text/html,text/plain"
                    onChange={handleHtmlFileUpload}
                    style={{ display: "none" }}
                  />
                </label>
                <button
                  type="button"
                  className="primary-btn"
                  onClick={handleImportParseHtml}
                  disabled={savingImportedHtml}
                >
                  {savingImportedHtml ? "Importing & Parsing…" : "Import / Parse HTML"}
                </button>
                {htmlImportStatus && (
                  <span role="status" style={{ color: "#15803d", fontWeight: 500 }}>
                    {htmlImportStatus}
                  </span>
                )}
                {htmlImportError && (
                  <span role="alert" style={{ color: "#b91c1c", fontWeight: 500 }}>
                    {htmlImportError}
                  </span>
                )}
              </div>

              <label style={{ ...fieldLabelStyle, marginBottom: "1rem" }}>
                <span>Original HTML</span>
                <textarea
                  aria-label="Original HTML"
                  rows={6}
                  value={importedHtmlInput}
                  onChange={(e) => setImportedHtmlInput(e.target.value)}
                  placeholder="Paste HTML table content here..."
                  spellCheck={false}
                  style={monoTextareaStyle}
                />
              </label>

              {parsedHtmlRows.length > 0 && (
                <div style={{ marginBottom: "1rem" }}>
                  <strong style={{ display: "block", marginBottom: "0.45rem", fontSize: "0.92rem" }}>
                    Extracted Source Rows ({parsedHtmlRows.length})
                  </strong>
                  <div
                    style={{
                      overflowX: "auto",
                      border: "1px solid rgba(148, 163, 184, 0.45)",
                      borderRadius: "8px",
                      background: "#fff",
                    }}
                  >
                    <table
                      aria-label="Extracted HTML table rows"
                      style={{
                        width: "100%",
                        borderCollapse: "collapse",
                        fontFamily: "ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace",
                        fontSize: "0.84rem",
                      }}
                    >
                      <tbody>
                        {parsedHtmlRows.map((row) => {
                          const isSelected = selectedHtmlRowIndex === row.rowIndex;
                          return (
                            <tr
                              key={row.rowIndex}
                              onClick={() => setSelectedHtmlRowIndex(row.rowIndex)}
                              style={{
                                cursor: "pointer",
                                background: isSelected ? "#eff6ff" : "transparent",
                              }}
                            >
                              <th
                                scope="row"
                                style={{
                                  textAlign: "left",
                                  padding: "0.45rem 0.65rem",
                                  borderBottom: "1px solid rgba(203, 213, 225, 0.7)",
                                  borderRight: "1px solid rgba(203, 213, 225, 0.9)",
                                  background: isSelected ? "#dbeafe" : "#f8fafc",
                                  whiteSpace: "nowrap",
                                  fontFamily: "inherit",
                                  fontWeight: 600,
                                }}
                              >
                                <label style={{ display: "inline-flex", alignItems: "center", gap: "0.4rem", cursor: "pointer" }}>
                                  <input
                                    type="radio"
                                    name="selected-html-row"
                                    checked={isSelected}
                                    onChange={() => setSelectedHtmlRowIndex(row.rowIndex)}
                                  />
                                  <span>
                                    Row {row.rowIndex + 1}
                                    {row.kind === "notes" ? " (Notes)" : row.kind === "lyrics" ? " (Lyrics)" : row.kind === "header" ? " (Header)" : ""}
                                  </span>
                                </label>
                              </th>
                              {row.cells.length === 0 ? (
                                <td
                                  style={{
                                    padding: "0.45rem 0.65rem",
                                    borderBottom: "1px solid rgba(203, 213, 225, 0.7)",
                                    color: "#94a3b8",
                                    fontStyle: "italic",
                                  }}
                                >
                                  (No cells)
                                </td>
                              ) : (
                                row.cells.map((cell) => (
                                  <td
                                    key={cell.cellIndex}
                                    colSpan={cell.colspan > 1 ? cell.colspan : undefined}
                                    rowSpan={cell.rowspan > 1 ? cell.rowspan : undefined}
                                    title={
                                      cell.colspan > 1 || cell.rowspan > 1
                                        ? `Cell ${cell.cellIndex + 1} (colspan=${cell.colspan}, rowspan=${cell.rowspan})`
                                        : `Cell ${cell.cellIndex + 1}`
                                    }
                                    style={{
                                      padding: "0.45rem 0.65rem",
                                      borderBottom: "1px solid rgba(203, 213, 225, 0.7)",
                                      borderRight: "1px solid rgba(226, 232, 240, 0.8)",
                                      whiteSpace: "pre-wrap",
                                      verticalAlign: "top",
                                    }}
                                  >
                                    {cell.text === "" ? (
                                      <span style={{ color: "#94a3b8", fontStyle: "italic" }}>(empty)</span>
                                    ) : (
                                      cell.text
                                    )}
                                  </td>
                                ))
                              )}
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

              {selectedHtmlRow && (
                <div>
                  <strong style={{ display: "block", marginBottom: "0.35rem", fontSize: "0.92rem" }}>
                    Selected Row Display (Row {selectedHtmlRow.rowIndex + 1})
                  </strong>
                  <div
                    aria-label="Selected row cells joined by spaces"
                    style={{
                      padding: "0.65rem 0.8rem",
                      borderRadius: "8px",
                      border: "1px solid rgba(148, 163, 184, 0.5)",
                      background: "#f8fafc",
                      fontFamily: "ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace",
                      fontSize: "0.86rem",
                      whiteSpace: "pre-wrap",
                      overflowX: "auto",
                    }}
                  >
                    {formatSelectedRowText(selectedHtmlRow)}
                  </div>
                </div>
              )}
            </section>
          )}
        </>
      )}
    </main>
  );
}
