import { useEffect, useMemo, useState } from "react";
import AccountMenu from "./AccountMenu";
import { useAuth } from "./auth";
import { buildTableSchedule, parseCarnaticNotes, parseLyrics, resolveEffectiveSubnotes } from "./carnatic";
import { SessionTreeDropdown } from "./SessionTreeDropdown";
import VocalSynthPanel from "./VocalSynthPanel";

function normalizeExerciseSections(exercise) {
  if (!exercise) return [];
  if (Array.isArray(exercise.sections) && exercise.sections.length) {
    return exercise.sections.map((section) => {
      const notes = Array.isArray(section.notes)
        ? section.notes
        : parseCarnaticNotes(section.notes || "");
      return {
        ...section,
        description: section.description || "",
        noTalam: Boolean(section.noTalam),
        notes,
        lyrics: Array.isArray(section.lyrics)
          ? section.lyrics
          : parseLyrics(section.lyrics || ""),
        gamakam: section.gamakam || "",
        subnotes: resolveEffectiveSubnotes({
          notes,
          autoSubnotes: section.autoSubnotes || "",
          manualSubnotes: section.manualSubnotes || "",
        }),
      };
    });
  }
  const exerciseNotes = Array.isArray(exercise.notes)
    ? exercise.notes
    : parseCarnaticNotes(exercise.notes || "");
  return [
    {
      id: "main",
      title: "Main",
      description: "",
      noTalam: false,
      notes: exerciseNotes,
      lyrics: Array.isArray(exercise.lyrics)
        ? exercise.lyrics
        : parseLyrics(exercise.lyrics || ""),
      gamakam: exercise.gamakam || "",
      subnotes: resolveEffectiveSubnotes({
        notes: exerciseNotes,
        autoSubnotes: exercise.autoSubnotes || "",
        manualSubnotes: exercise.manualSubnotes || "",
      }),
    },
  ];
}

export default function VocalStudioPage() {
  const { user, loading } = useAuth();
  const [sessions, setSessions] = useState([]);
  const [talams, setTalams] = useState([]);
  const [ragams, setRagams] = useState([]);
  const [exercises, setExercises] = useState([]);
  const [curriculumError, setCurriculumError] = useState("");

  const [selectedSessionId, setSelectedSessionId] = useState("");
  const [selectedExerciseId, setSelectedExerciseId] = useState("");
  const [selectedRagamId, setSelectedRagamId] = useState("");
  const [bpm, setBpm] = useState(85);
  const [keepSpeeds, setKeepSpeeds] = useState({ 1: true, 2: true, 3: true, 4: true });

  useEffect(() => {
    if (loading || user?.role !== "admin") return undefined;

    const controller = new AbortController();
    fetch("/api/curriculum/", { signal: controller.signal, credentials: "include" })
      .then(async (res) => {
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        return res.json();
      })
      .then((data) => {
        const sList = data.sessions || [];
        const tList = data.talams || [];
        const rList = data.ragams || [];
        const eList = data.exercises || [];
        setSessions(sList);
        setTalams(tList);
        setRagams(rList);
        setExercises(eList);

        if (eList.length) {
          const playable = eList.find(
            (ex) => (ex.notes || "").trim() || ex.sections?.some((s) => (s.notes || "").trim()),
          );
          const first = playable || eList[0];
          setSelectedSessionId(String(first.sessionId));
          setSelectedExerciseId(String(first.id));
          setSelectedRagamId(String(first.ragamId || rList[0]?.id || ""));
        }
      })
      .catch((err) => {
        if (err.name === "AbortError") return;
        setCurriculumError(err instanceof Error ? err.message : "Could not load curriculum.");
      });
    return () => controller.abort();
  }, [loading, user?.role]);

  const sessionExercises = useMemo(
    () => exercises.filter((ex) => String(ex.sessionId) === String(selectedSessionId)),
    [exercises, selectedSessionId],
  );

  const currentExercise = useMemo(
    () =>
      exercises.find((ex) => String(ex.id) === String(selectedExerciseId)) ||
      sessionExercises[0] ||
      null,
    [exercises, selectedExerciseId, sessionExercises],
  );

  const selectedRagam = useMemo(
    () =>
      ragams.find((r) => String(r.id) === String(selectedRagamId)) ||
      ragams.find((r) => String(r.id) === String(currentExercise?.ragamId)) ||
      null,
    [ragams, selectedRagamId, currentExercise?.ragamId],
  );

  const selectedTalam = useMemo(
    () =>
      talams.find((t) => String(t.id) === String(currentExercise?.talamId)) ||
      talams[0] ||
      null,
    [talams, currentExercise?.talamId],
  );

  const visibleTables = useMemo(
    () => [keepSpeeds[1], keepSpeeds[2], keepSpeeds[3], keepSpeeds[4]],
    [keepSpeeds],
  );

  const activeSchedule = useMemo(() => {
    if (!currentExercise) return null;
    const sections = normalizeExerciseSections(currentExercise);
    if (!sections.some((sec) => sec.notes.length > 0)) return null;
    const beats = selectedTalam?.beats || currentExercise.talamBeats || 8;
    const schedule = buildTableSchedule(
      sections,
      beats,
      visibleTables,
      bpm,
      currentExercise.playbackSequence || [],
      1,
      false,
      currentExercise.repeatToCompleteTalam ?? true,
      currentExercise.completeTalamWithEmptyNotes ?? false,
      [],
    );
    return schedule.filter((t) => !t.isExcluded);
  }, [currentExercise, selectedTalam, visibleTables, bpm]);

  const handleSelectSession = (nextSessionId) => {
    setSelectedSessionId(String(nextSessionId));
    const firstInSession = exercises.find((ex) => String(ex.sessionId) === String(nextSessionId));
    if (firstInSession) {
      setSelectedExerciseId(String(firstInSession.id));
      if (firstInSession.ragamId) {
        setSelectedRagamId(String(firstInSession.ragamId));
      }
    }
  };

  const handleSelectExercise = (nextExerciseId) => {
    setSelectedExerciseId(String(nextExerciseId));
    const ex = exercises.find((item) => String(item.id) === String(nextExerciseId));
    if (ex?.ragamId) {
      setSelectedRagamId(String(ex.ragamId));
    }
  };

  if (loading || user?.role !== "admin") {
    const checkingAccount = loading;
    return (
      <main className="page">
        <nav className="top-nav" aria-label="Main navigation">
          <a href="/carnatic">Carnatic notes</a>
          <a href="/shruthi">Shruthi tuner</a>
          {!loading && user && <a href="/quiz">Quiz &amp; Exams</a>}
          <a href="/about">About &amp; guide</a>
          <AccountMenu />
        </nav>
        {checkingAccount ? (
          <p className="status" role="status">Checking your account…</p>
        ) : (
          <section className="student-access-gate" role="region" aria-label="Access denied">
            <h2>Access denied</h2>
            <p>Vocal synth is available to admin users only.</p>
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
        <span aria-current="page">Vocal synth</span>
        <a href="/exercise-edit">Exercise edit</a>
        <a href="/about">About &amp; guide</a>
        <AccountMenu />
      </nav>

      <header className="heading">
        <p className="eyebrow">DiffSinger ONNX</p>
        <h1>Carnatic Vocal Synthesis Studio</h1>
      </header>

      {curriculumError && (
        <p className="curriculum-api-error" role="alert">
          Could not load curriculum ({curriculumError}). You can still paste or upload JSON below.
        </p>
      )}

      {exercises.length > 0 && (
        <section
          aria-label="Lesson selector"
          style={{
            padding: "1rem 1.25rem",
            borderRadius: "12px",
            border: "1px solid rgba(148, 163, 184, 0.35)",
            background: "rgba(255, 255, 255, 0.9)",
          }}
        >
          <div
            style={{
              display: "grid",
              gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))",
              gap: "0.85rem",
              marginBottom: "0.85rem",
            }}
          >
            <div>
              <span
                id="vocal-studio-session-label"
                className="control-label"
                style={{ display: "block", marginBottom: "0.3rem" }}
              >
                Session
              </span>
              <SessionTreeDropdown
                labelledBy="vocal-studio-session-label"
                sessions={sessions}
                exercises={exercises}
                selectedSessionId={selectedSessionId}
                onSelectSession={handleSelectSession}
              />
            </div>

            <label style={{ display: "flex", flexDirection: "column", gap: "0.3rem" }}>
              <span>Exercise</span>
              <select
                value={selectedExerciseId}
                onChange={(e) => handleSelectExercise(e.target.value)}
                style={{ padding: "0.45rem 0.6rem", borderRadius: "6px" }}
              >
                {sessionExercises.map((ex) => (
                  <option key={ex.id} value={ex.id}>
                    {ex.title}
                  </option>
                ))}
              </select>
            </label>

            <label style={{ display: "flex", flexDirection: "column", gap: "0.3rem" }}>
              <span>Ragam</span>
              <select
                value={selectedRagam?.id || ""}
                onChange={(e) => setSelectedRagamId(e.target.value)}
                style={{ padding: "0.45rem 0.6rem", borderRadius: "6px" }}
              >
                {ragams.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.name}
                  </option>
                ))}
              </select>
            </label>

            <label style={{ display: "flex", flexDirection: "column", gap: "0.3rem" }}>
              <span>Tempo (BPM)</span>
              <input
                type="number"
                min={30}
                max={200}
                value={bpm}
                onChange={(e) => setBpm(Math.max(30, Number(e.target.value) || 85))}
                style={{ padding: "0.45rem 0.6rem", borderRadius: "6px" }}
              />
            </label>
          </div>

          <div style={{ display: "flex", gap: "1rem", flexWrap: "wrap", alignItems: "center" }}>
            <span style={{ fontSize: "0.9rem", fontWeight: 600 }}>Include speed tables:</span>
            {[1, 2, 3, 4].map((spd) => (
              <label key={spd} style={{ display: "inline-flex", gap: "0.35rem", cursor: "pointer" }}>
                <input
                  type="checkbox"
                  checked={keepSpeeds[spd]}
                  onChange={(e) =>
                    setKeepSpeeds((prev) => ({ ...prev, [spd]: e.target.checked }))
                  }
                />
                <span>{spd} note{spd > 1 ? "s" : ""}/beat</span>
              </label>
            ))}
          </div>
        </section>
      )}

      <VocalSynthPanel
        currentExercise={currentExercise}
        currentRagamName={selectedRagam?.name || currentExercise?.ragamName || ""}
        currentSwaraIntervals={selectedRagam?.swaraIntervals || currentExercise?.swaraIntervals || null}
        activeSchedule={activeSchedule}
        activeBpm={bpm}
        showJsonEditor
      />
    </main>
  );
}
