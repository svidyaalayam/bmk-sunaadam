import { useEffect, useMemo, useRef, useState } from "react";
import { apiFetch } from "./auth";
import { scheduleToCompositionJson } from "./vocalSynthSchedule";

const TONIC_OPTIONS = [
  { label: "C3 (130.81 Hz)", hz: 130.8128 },
  { label: "D3 (146.83 Hz)", hz: 146.8324 },
  { label: "G3 (196.00 Hz)", hz: 195.9977 },
  { label: "C4 (261.63 Hz)", hz: 261.6256 },
];

const KAARAM_OPTIONS = [
  { id: "aa", label: '"aa" kaaram' },
  { id: "ii", label: '"ii" kaaram' },
  { id: "uu", label: '"uu" kaaram' },
  { id: "ee", label: '"ee" kaaram' },
  { id: "oo", label: '"oo" kaaram' },
];

function buildKaaramLyrics(notesStr, kaaramToken) {
  const tokens = String(notesStr || "").trim().split(/\s+/).filter(Boolean);
  return tokens
    .map((tok) => (tok.replace(/[*_]/g, "") === ";" ? "-" : kaaramToken))
    .join(" ");
}

export const SRI_GANANATHA_SAMPLE = {
  title: "Sri Gananatha (Malahari Geetham)",
  ragam_name: "Malahari",
  sections: [
    {
      title: "Pallavi-1",
      notes: "M P D ; S+ ; S+ R+ S+ D P ;",
      lyrics: "sri ga na - na - tha sin dhu ra -",
    },
    {
      title: "Pallavi-2",
      notes: "M P D ; P M G R S ;",
      lyrics: "var na ka ru na sa ga ra -",
    },
    {
      title: "Sargam-1",
      notes: "S R M P D S+ ; D P M G R S ;",
      lyrics: "",
    },
  ],
  playback_parts: [
    {
      name: "First Speed",
      section_order_titles: ["Pallavi-1", "Pallavi-2"],
      notes_per_beat: 1,
      repeat_count: 2,
    },
    {
      name: "Second Speed",
      section_order_titles: ["Pallavi-1", "Pallavi-2", "Sargam-1"],
      notes_per_beat: 2,
      repeat_count: 1,
    },
  ],
};

function extractAvailableSegments(jsonText) {
  try {
    const parsed = JSON.parse(jsonText);
    if (Array.isArray(parsed?.playback_parts) && parsed.playback_parts.length > 0) {
      return {
        mode: "parts",
        items: parsed.playback_parts.map((part, index) => ({
          index,
          label: part.name || `Segment ${index + 1}`,
          meta: `${part.notes_per_beat || 1}x${part.repeat_count > 1 ? ` · ×${part.repeat_count}` : ""}`,
        })),
      };
    }
    if (Array.isArray(parsed?.sections) && parsed.sections.length > 0) {
      return {
        mode: "sections",
        items: parsed.sections.map((sec, index) => ({
          index,
          label: sec.title || `Section ${index + 1}`,
          meta: "",
        })),
      };
    }
  } catch {
    // Invalid JSON while user is typing
  }
  return { mode: "none", items: [] };
}

export default function VocalSynthPanel({
  currentExercise = null,
  currentRagamName = "",
  currentSwaraIntervals = null,
  activeSchedule = null,
  activeBpm = null,
  showJsonEditor = true,
}) {
  const derivedComposition = useMemo(() => {
    if (!activeSchedule?.length) return null;
    return scheduleToCompositionJson({
      title: currentExercise?.title || "Carnatic Lesson",
      ragamName: currentRagamName || currentExercise?.ragamName || "Mayamalavagowla",
      swaraIntervals: currentSwaraIntervals || currentExercise?.swaraIntervals || null,
      schedule: activeSchedule,
    });
  }, [
    activeSchedule,
    currentExercise?.title,
    currentExercise?.ragamName,
    currentExercise?.swaraIntervals,
    currentRagamName,
    currentSwaraIntervals,
  ]);

  const [manualOverride, setManualOverride] = useState(false);
  const [jsonText, setJsonText] = useState(() =>
    JSON.stringify(derivedComposition || SRI_GANANATHA_SAMPLE, null, 2),
  );
  const [voice, setVoice] = useState("female");
  const [tonicHz, setTonicHz] = useState(261.6256);
  const [beatDurationSec, setBeatDurationSec] = useState(() =>
    activeBpm ? Number((60 / activeBpm).toFixed(2)) : 0.7,
  );
  const [enableGamakas, setEnableGamakas] = useState(true);
  const [joinSegments, setJoinSegments] = useState(true);
  const [selectedKaarams, setSelectedKaarams] = useState([]);

  const availableSegments = useMemo(() => extractAvailableSegments(jsonText), [jsonText]);
  const segmentSignature = useMemo(
    () => availableSegments.items.map((item) => `${item.index}:${item.label}`).join("|"),
    [availableSegments],
  );
  const [selectedSegmentIndices, setSelectedSegmentIndices] = useState(() =>
    availableSegments.items.map((item) => item.index),
  );

  const [submitting, setSubmitting] = useState(false);
  const [jobId, setJobId] = useState(null);
  const [job, setJob] = useState(null);
  const [error, setError] = useState("");
  const pollTimerRef = useRef(null);

  useEffect(() => {
    setSelectedSegmentIndices(availableSegments.items.map((item) => item.index));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [segmentSignature]);

  useEffect(() => {
    if (!manualOverride && derivedComposition) {
      setJsonText(JSON.stringify(derivedComposition, null, 2));
    }
  }, [derivedComposition, manualOverride]);

  useEffect(() => {
    if (!manualOverride && activeBpm && activeBpm > 0) {
      setBeatDurationSec(Number((60 / activeBpm).toFixed(2)));
    }
  }, [activeBpm, manualOverride]);

  useEffect(() => {
    return () => {
      if (pollTimerRef.current !== null) {
        window.clearInterval(pollTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    if (!jobId) return;

    const poll = async () => {
      try {
        const detail = await apiFetch(`/api/vocal-synth/jobs/${jobId}/`);
        setJob(detail);
        if (detail.status === "COMPLETED" || detail.status === "FAILED") {
          if (pollTimerRef.current !== null) {
            window.clearInterval(pollTimerRef.current);
            pollTimerRef.current = null;
          }
          if (detail.status === "FAILED") {
            setError(detail.error_message || "Vocal synthesis failed.");
          }
        }
      } catch (err) {
        setError(err instanceof Error ? err.message : "Failed to poll job status.");
        if (pollTimerRef.current !== null) {
          window.clearInterval(pollTimerRef.current);
          pollTimerRef.current = null;
        }
      }
    };

    void poll();
    pollTimerRef.current = window.setInterval(() => {
      void poll();
    }, 2000);

    return () => {
      if (pollTimerRef.current !== null) {
        window.clearInterval(pollTimerRef.current);
        pollTimerRef.current = null;
      }
    };
  }, [jobId]);

  const handleLoadActiveTables = () => {
    if (!derivedComposition) {
      setError("No active (non-excluded) lesson tables are available.");
      return;
    }
    setManualOverride(false);
    setJsonText(JSON.stringify(derivedComposition, null, 2));
    if (activeBpm && activeBpm > 0) {
      setBeatDurationSec(Number((60 / activeBpm).toFixed(2)));
    }
    setError("");
  };

  const handleFileUpload = async (event) => {
    const file = event.target.files?.[0];
    if (!file) return;
    try {
      const parsed = JSON.parse(await file.text());
      setManualOverride(true);
      setJsonText(JSON.stringify(parsed, null, 2));
      setError("");
    } catch {
      setError("Uploaded file is not valid JSON.");
    }
  };

  const toggleSegment = (index) => {
    setSelectedSegmentIndices((prev) =>
      prev.includes(index) ? prev.filter((item) => item !== index) : [...prev, index].sort((a, b) => a - b),
    );
  };

  const toggleKaaram = (kaaramId) => {
    setSelectedKaarams((prev) =>
      prev.includes(kaaramId) ? prev.filter((item) => item !== kaaramId) : [...prev, kaaramId],
    );
  };

  const handleSynthesize = async () => {
    setError("");
    setJob(null);
    setJobId(null);

    let parsedJson;
    try {
      parsedJson = JSON.parse(jsonText);
    } catch {
      setError("Composition JSON is invalid. Please fix syntax errors first.");
      return;
    }

    if (availableSegments.items.length > 0 && selectedSegmentIndices.length === 0) {
      setError("Please select at least one segment to synthesize.");
      return;
    }

    let payloadJson = parsedJson;
    if (availableSegments.mode === "parts") {
      const selectedSet = new Set(selectedSegmentIndices);
      const filteredParts = (parsedJson.playback_parts || []).filter((_, idx) =>
        selectedSet.has(idx),
      );
      const usedTitles = new Set(
        filteredParts.flatMap((part) => part.section_order_titles || []),
      );
      const filteredSections = (parsedJson.sections || []).filter((sec) =>
        usedTitles.has(sec.title),
      );
      payloadJson = {
        ...parsedJson,
        sections: filteredSections.length ? filteredSections : parsedJson.sections,
        playback_parts: filteredParts,
      };
    } else if (availableSegments.mode === "sections") {
      const selectedSet = new Set(selectedSegmentIndices);
      payloadJson = {
        ...parsedJson,
        sections: (parsedJson.sections || []).filter((_, idx) => selectedSet.has(idx)),
      };
    }

    if (selectedKaarams.length > 0) {
      const baseSections = [...(payloadJson.sections || [])];
      const baseParts = payloadJson.playback_parts?.length
        ? [...payloadJson.playback_parts]
        : baseSections.map((sec) => ({
            name: sec.title,
            section_order_titles: [sec.title],
            notes_per_beat: 1,
            repeat_count: 1,
          }));
      const sectionByTitle = new Map(baseSections.map((sec) => [sec.title, sec]));

      for (const kaaram of KAARAM_OPTIONS.filter((opt) => selectedKaarams.includes(opt.id))) {
        for (const part of baseParts) {
          const kaaramTitles = [];
          for (const origTitle of part.section_order_titles || []) {
            const origSec = sectionByTitle.get(origTitle);
            if (!origSec) continue;
            const newTitle = `${origTitle} (${kaaram.id} kaaram)`;
            baseSections.push({
              ...origSec,
              title: newTitle,
              lyrics: buildKaaramLyrics(origSec.notes, kaaram.id),
            });
            kaaramTitles.push(newTitle);
          }
          if (kaaramTitles.length) {
            baseParts.push({
              ...part,
              name: `${part.name || "Part"} — ${kaaram.id} kaaram`,
              section_order_titles: kaaramTitles,
            });
          }
        }
      }

      payloadJson = {
        ...payloadJson,
        sections: baseSections,
        playback_parts: baseParts,
      };
    }

    const title =
      typeof payloadJson.title === "string" && payloadJson.title.trim()
        ? payloadJson.title.trim()
        : "Untitled Composition";

    setSubmitting(true);
    try {
      const created = await apiFetch("/api/vocal-synth/render/", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          composition_title: title,
          composition_json: payloadJson,
          voice,
          tonic_hz: tonicHz,
          beat_duration_sec: beatDurationSec,
          enable_gamakas: enableGamakas,
          join_segments: joinSegments,
        }),
      });
      setJobId(created.job_id);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to start vocal synthesis.");
    } finally {
      setSubmitting(false);
    }
  };

  const isWorking =
    submitting || job?.status === "PENDING" || job?.status === "PROCESSING";
  const playableCombinedUrl = job?.mp3_url || job?.wav_url || null;

  return (
    <section
      aria-label="Synthesize Vocal"
      style={{
        marginTop: "1.5rem",
        padding: "1.25rem",
        borderRadius: "12px",
        border: "1px solid rgba(148, 163, 184, 0.35)",
        background: "rgba(255, 255, 255, 0.9)",
      }}
    >
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          flexWrap: "wrap",
          gap: "0.75rem",
          marginBottom: "0.9rem",
        }}
      >
        <div>
          <h2 style={{ margin: 0, fontSize: "1.15rem" }}>Synthesize Vocal (DiffSinger ONNX)</h2>
          <p style={{ margin: "0.25rem 0 0", fontSize: "0.9rem", opacity: 0.8 }}>
            {derivedComposition && !manualOverride
              ? `Synced with active lesson tables: ${derivedComposition.title} (${derivedComposition.ragam_name}, ${derivedComposition.sections.length} segment(s))`
              : "Render Carnatic compositions using CHiAKi (Female) or PJS (Male) voicebanks."}
          </p>
        </div>
      </div>

      <div
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(auto-fit, minmax(185px, 1fr))",
          gap: "0.85rem",
          marginBottom: "1rem",
        }}
      >
        <label style={{ display: "flex", flexDirection: "column", gap: "0.3rem", fontSize: "0.9rem" }}>
          <span>Voice</span>
          <select
            value={voice}
            onChange={(e) => setVoice(e.target.value)}
            style={{ padding: "0.45rem 0.6rem", borderRadius: "6px" }}
          >
            <option value="female">Female - CHiAKi</option>
            <option value="male">Male - PJS</option>
          </select>
        </label>

        <label style={{ display: "flex", flexDirection: "column", gap: "0.3rem", fontSize: "0.9rem" }}>
          <span>Adhara Shadjam Tonic</span>
          <select
            value={tonicHz}
            onChange={(e) => setTonicHz(Number(e.target.value))}
            style={{ padding: "0.45rem 0.6rem", borderRadius: "6px" }}
          >
            {TONIC_OPTIONS.map((opt) => (
              <option key={opt.label} value={opt.hz}>
                {opt.label}
              </option>
            ))}
          </select>
        </label>

        <label style={{ display: "flex", flexDirection: "column", gap: "0.3rem", fontSize: "0.9rem" }}>
          <span>Beat Duration (sec)</span>
          <input
            type="number"
            min={0.2}
            max={2.5}
            step={0.05}
            value={beatDurationSec}
            onChange={(e) => {
              setManualOverride(true);
              setBeatDurationSec(Number(e.target.value) || 0.7);
            }}
            style={{ padding: "0.45rem 0.6rem", borderRadius: "6px" }}
          />
        </label>

        <div style={{ display: "flex", flexDirection: "column", gap: "0.45rem", justifyContent: "center" }}>
          <label style={{ display: "flex", alignItems: "center", gap: "0.5rem", fontSize: "0.9rem", cursor: "pointer" }}>
            <input
              type="checkbox"
              checked={enableGamakas}
              onChange={(e) => setEnableGamakas(e.target.checked)}
            />
            <span>Gamakas (Jaru / Kampita)</span>
          </label>
          <label style={{ display: "flex", alignItems: "center", gap: "0.5rem", fontSize: "0.9rem", cursor: "pointer" }}>
            <input
              type="checkbox"
              checked={joinSegments}
              onChange={(e) => setJoinSegments(e.target.checked)}
            />
            <span>Join selected segments into single audio</span>
          </label>
        </div>
      </div>

      <div
        style={{
          marginBottom: "1rem",
          padding: "0.65rem 0.75rem",
          borderRadius: "8px",
          border: "1px solid #e2e8f0",
          background: "#f8fafc",
          display: "flex",
          alignItems: "center",
          flexWrap: "wrap",
          gap: "0.65rem 1.15rem",
        }}
      >
        <strong style={{ fontSize: "0.9rem" }}>Also sing in kaaram (after swaras):</strong>
        {KAARAM_OPTIONS.map((opt) => (
          <label
            key={opt.id}
            style={{ display: "inline-flex", alignItems: "center", gap: "0.4rem", fontSize: "0.88rem", cursor: "pointer" }}
          >
            <input
              type="checkbox"
              checked={selectedKaarams.includes(opt.id)}
              onChange={() => toggleKaaram(opt.id)}
            />
            <span>{opt.label}</span>
          </label>
        ))}
      </div>

      {availableSegments.items.length > 0 && (
        <div
          style={{
            marginBottom: "1rem",
            padding: "0.75rem",
            borderRadius: "8px",
            border: "1px solid #e2e8f0",
            background: "#f8fafc",
          }}
        >
          <div
            style={{
              display: "flex",
              justifyContent: "space-between",
              alignItems: "center",
              flexWrap: "wrap",
              gap: "0.5rem",
              marginBottom: "0.55rem",
            }}
          >
            <strong style={{ fontSize: "0.9rem" }}>
              Segments to synthesize ({selectedSegmentIndices.length} / {availableSegments.items.length} selected)
            </strong>
            <div style={{ display: "flex", gap: "0.5rem" }}>
              <button
                type="button"
                onClick={() =>
                  setSelectedSegmentIndices(availableSegments.items.map((item) => item.index))
                }
              >
                Select all
              </button>
              <button type="button" onClick={() => setSelectedSegmentIndices([])}>
                Select none
              </button>
            </div>
          </div>

          <div
            style={{
              display: "grid",
              gridTemplateColumns: "repeat(auto-fill, minmax(220px, 1fr))",
              gap: "0.4rem 0.75rem",
              maxHeight: "180px",
              overflowY: "auto",
            }}
          >
            {availableSegments.items.map((item) => (
              <label
                key={item.index}
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: "0.45rem",
                  fontSize: "0.86rem",
                  cursor: "pointer",
                }}
              >
                <input
                  type="checkbox"
                  checked={selectedSegmentIndices.includes(item.index)}
                  onChange={() => toggleSegment(item.index)}
                />
                <span>
                  {item.label}
                  {item.meta ? <span style={{ opacity: 0.7 }}> ({item.meta})</span> : null}
                </span>
              </label>
            ))}
          </div>
        </div>
      )}

      {showJsonEditor && (
        <div style={{ marginBottom: "0.9rem" }}>
          <div
            style={{
              display: "flex",
              justifyContent: "space-between",
              alignItems: "center",
              flexWrap: "wrap",
              gap: "0.5rem",
              marginBottom: "0.45rem",
            }}
          >
            <strong style={{ fontSize: "0.9rem" }}>Composition JSON</strong>
            <div style={{ display: "flex", gap: "0.5rem", flexWrap: "wrap" }}>
              {derivedComposition && (
                <button type="button" onClick={handleLoadActiveTables}>
                  Use Active Lesson Tables
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  setManualOverride(true);
                  setJsonText(JSON.stringify(SRI_GANANATHA_SAMPLE, null, 2));
                  setError("");
                }}
              >
                Load Sri Gananatha Sample
              </button>
              <label style={{ cursor: "pointer", display: "inline-flex", alignItems: "center" }}>
                <span style={{ textDecoration: "underline", fontSize: "0.88rem" }}>Upload JSON</span>
                <input
                  type="file"
                  accept=".json,application/json"
                  onChange={handleFileUpload}
                  style={{ display: "none" }}
                />
              </label>
            </div>
          </div>

          <textarea
            value={jsonText}
            onChange={(e) => {
              setManualOverride(true);
              setJsonText(e.target.value);
            }}
            rows={10}
            spellCheck={false}
            style={{
              width: "100%",
              fontFamily: "monospace",
              fontSize: "0.84rem",
              padding: "0.65rem",
              borderRadius: "6px",
              boxSizing: "border-box",
            }}
          />
        </div>
      )}

      <div style={{ display: "flex", alignItems: "center", gap: "0.85rem", flexWrap: "wrap" }}>
        <button type="button" disabled={isWorking} onClick={handleSynthesize}>
          {isWorking ? `Synthesizing (${job?.status || "PENDING"})…` : "Synthesize Vocal"}
        </button>
        {job && (
          <span style={{ fontSize: "0.88rem" }}>
            Job <code>{job.job_id.slice(0, 8)}</code> — <strong>{job.status}</strong>
            {job.progress_message ? ` (${job.progress_message})` : ""}
          </span>
        )}
      </div>

      {error && (
        <p role="alert" style={{ color: "#b91c1c", marginTop: "0.75rem", marginBottom: 0 }}>
          {error}
        </p>
      )}

      {job?.status === "COMPLETED" && (playableCombinedUrl || (job.segments && job.segments.length > 0)) && (
        <div style={{ marginTop: "1rem", paddingTop: "0.85rem", borderTop: "1px solid #e2e8f0" }}>
          {playableCombinedUrl && (
            <div style={{ marginBottom: "1rem" }}>
              <h3 style={{ margin: "0 0 0.45rem", fontSize: "1rem" }}>Combined Audio</h3>
              <audio controls src={playableCombinedUrl} style={{ width: "100%", marginBottom: "0.5rem" }} />
              <div style={{ display: "flex", gap: "0.85rem", flexWrap: "wrap" }}>
                {job.wav_url && (
                  <a href={job.wav_url} download={`${job.composition_title}.wav`}>
                    Download Combined WAV
                  </a>
                )}
                {job.mp3_url && (
                  <a href={job.mp3_url} download={`${job.composition_title}.mp3`}>
                    Download Combined MP3
                  </a>
                )}
              </div>
            </div>
          )}

          {Array.isArray(job.segments) && job.segments.length > 0 && (
            <div>
              <h3 style={{ margin: "0 0 0.55rem", fontSize: "1rem" }}>
                Individual Segments ({job.segments.length})
              </h3>
              <div style={{ display: "grid", gap: "0.75rem" }}>
                {job.segments.map((seg) => {
                  const segUrl = seg.mp3_url || seg.wav_url;
                  return (
                    <div
                      key={`${seg.index}-${seg.title}`}
                      style={{
                        padding: "0.65rem 0.75rem",
                        borderRadius: "8px",
                        border: "1px solid #e2e8f0",
                        background: "#f8fafc",
                      }}
                    >
                      <div style={{ fontWeight: 600, fontSize: "0.9rem", marginBottom: "0.35rem" }}>
                        {seg.index}. {seg.title} ({seg.notes_per_beat}x speed)
                      </div>
                      {segUrl && (
                        <audio controls src={segUrl} style={{ width: "100%", marginBottom: "0.35rem" }} />
                      )}
                      <div style={{ display: "flex", gap: "0.85rem", flexWrap: "wrap", fontSize: "0.88rem" }}>
                        {seg.wav_url && (
                          <a href={seg.wav_url} download={`${seg.title}.wav`}>
                            Download WAV
                          </a>
                        )}
                        {seg.mp3_url && (
                          <a href={seg.mp3_url} download={`${seg.title}.mp3`}>
                            Download MP3
                          </a>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      )}
    </section>
  );
}
