import { useEffect, useRef, useState } from "react";
import { SHRUTHI_OPTIONS } from "./shruthiOptions";
import { createShruthiBox } from "./shruthiAudio";
import { useAuth } from "./auth";
import AccountMenu from "./AccountMenu";
import {
  ALL_MELAKARTAS,
  getMelakarta,
  getShruthiFrequency,
  getTargetSwaraDetails,
  identifyCarnaticSwara,
  SWARA_ORDER,
} from "./melakartaData";
import { usePitchDetector } from "./usePitchDetector";

export default function ShruthiPage() {
  const { user, loading: authLoading } = useAuth();

  // 1. Shruthi selection (defaults to user profile or "normal-G")
  const [shruthi, setShruthi] = useState(() => {
    try {
      return localStorage.getItem("carnatic_tuner_shruthi") || "normal-G";
    } catch {
      return "normal-G";
    }
  });

  // Update default shruthi when user profile is loaded
  useEffect(() => {
    if (user?.defaultShruthi) {
      setShruthi(user.defaultShruthi);
    }
  }, [user?.defaultShruthi]);

  // Save selected shruthi to localStorage
  const handleShruthiChange = (newShruthi) => {
    setShruthi(newShruthi);
    try {
      localStorage.setItem("carnatic_tuner_shruthi", newShruthi);
    } catch {
      // ignore
    }
  };

  // 2. Melakarta selection (1 to 72, default 15: Mayamalavagowla)
  const [melakartaNumber, setMelakartaNumber] = useState(() => {
    try {
      const saved = Number(localStorage.getItem("carnatic_tuner_melakarta"));
      return saved >= 1 && saved <= 72 ? saved : 15;
    } catch {
      return 15;
    }
  });

  const handleMelakartaChange = (num) => {
    const val = Number(num);
    setMelakartaNumber(val);
    try {
      localStorage.setItem("carnatic_tuner_melakarta", String(val));
    } catch {
      // ignore
    }
  };

  // 3. Selected Swara to test (S, R, G, M, P, D, N, S+)
  const [selectedSwaraKey, setSelectedSwaraKey] = useState("S");

  // Derive target swara details
  const targetDetails = getTargetSwaraDetails(shruthi, melakartaNumber, selectedSwaraKey);
  const currentMelakarta = getMelakarta(melakartaNumber);
  const baseShruthiFreq = getShruthiFrequency(shruthi);

  // 4. Pitch detection hook with 1-minute auto-stop timer
  const {
    isTesting,
    timeLeft,
    detectedPitch,
    error: pitchError,
    hasCompleted,
    startTest,
    stopTest,
  } = usePitchDetector({
    targetFrequency: targetDetails.targetFrequency,
    baseShruthiFrequency: targetDetails.baseShruthiFrequency,
    swaraInterval: targetDetails.interval,
    testDuration: 60,
  });

  // 5. Reference note audio player
  const [isPlayingReference, setIsPlayingReference] = useState(false);
  const refOscRef = useRef(null);

  const playReferenceTone = () => {
    if (isPlayingReference) return;
    try {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      const ctx = new AudioCtx();
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();

      osc.type = "sine";
      osc.frequency.setValueAtTime(targetDetails.targetFrequency, ctx.currentTime);

      gain.gain.setValueAtTime(0, ctx.currentTime);
      gain.gain.linearRampToValueAtTime(0.25, ctx.currentTime + 0.08);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 1.8);

      osc.connect(gain);
      gain.connect(ctx.destination);

      osc.start(ctx.currentTime);
      osc.stop(ctx.currentTime + 1.8);
      setIsPlayingReference(true);

      setTimeout(() => {
        setIsPlayingReference(false);
        try {
          ctx.close();
        } catch {
          // ignore
        }
      }, 1900);
    } catch {
      setIsPlayingReference(false);
    }
  };

  // 6. Optional Shruthi Box (Tanpura Drone)
  const [dronePlaying, setDronePlaying] = useState(false);
  const [droneNote, setDroneNote] = useState("pa");
  const shruthiBoxRef = useRef(null);

  useEffect(() => {
    const box = createShruthiBox();
    shruthiBoxRef.current = box;
    return () => box.close();
  }, []);

  const toggleDrone = async () => {
    if (dronePlaying) {
      shruthiBoxRef.current?.stop();
      setDronePlaying(false);
    } else {
      try {
        const noteName = shruthi.split("-").slice(1).join("-");
        const idx = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"].indexOf(noteName);
        if (idx >= 0) {
          await shruthiBoxRef.current?.play(idx, droneNote);
          setDronePlaying(true);
        }
      } catch {
        // ignore
      }
    }
  };

  // Format pitch status and bar position
  const isLocked = detectedPitch?.isLocked ?? false;
  const isHolding = detectedPitch?.isHolding ?? false;
  const holdProgress = detectedPitch?.holdProgress ?? 0;

  const cents = detectedPitch?.cents ?? null;
  const clampedCents = cents !== null ? Math.max(-300, Math.min(300, cents)) : 0;
  // Convert -300..+300 to 0%..100% (±3 semitones)
  const needlePercent = 50 + (clampedCents / 300) * 50;

  // Build semitone labels: note names at -3, -2, -1, 0, +1, +2, +3 semitones from target
  const CHROMATIC = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"];
  const baseShruthiNote = shruthi.split("-").slice(1).join("-");
  const baseShruthiIndex = CHROMATIC.indexOf(baseShruthiNote);
  const targetSemitone = baseShruthiIndex >= 0 ? (baseShruthiIndex + (targetDetails.interval || 0)) : 0;
  const semitoneLabels = [-3, -2, -1, 0, 1, 2, 3].map((offset) => {
    const idx = ((targetSemitone + offset) % 12 + 12) % 12;
    return CHROMATIC[idx];
  });

  // Identify which Carnatic swara (Sa, Ri, Ga, Ma, Pa, Da, Ni) in the selected Melakarta was played
  const identifiedSwara =
    (isLocked || hasCompleted) && detectedPitch?.frequency
      ? identifyCarnaticSwara(detectedPitch.frequency, baseShruthiFreq, melakartaNumber)
      : null;

  let deviationStatusText = "Sing or play your note into the microphone (sing or play a note)";
  let statusBadgeClass = "tuner-badge-neutral";
  let statusColor = "#8c7762";

  const octaveSuffix =
    detectedPitch?.octaveShift && detectedPitch.octaveShift !== 0
      ? ` (${detectedPitch.octaveLabel})`
      : "";

  if (isTesting || hasCompleted) {
    if (isLocked) {
      if (detectedPitch?.status === "perfect") {
        deviationStatusText = `✓ In Pitch · Perfect! (±${Math.abs(cents).toFixed(1)}¢)${octaveSuffix}`;
        statusBadgeClass = "tuner-badge-perfect";
        statusColor = "#2e7d32";
      } else if (detectedPitch?.status === "sharp") {
        deviationStatusText = `✓ Slightly Sharp (+${Math.abs(cents).toFixed(1)}¢) · Lower pitch slightly${octaveSuffix}`;
        statusBadgeClass = "tuner-badge-warning";
        statusColor = "#e67e22";
      } else if (detectedPitch?.status === "very_sharp") {
        deviationStatusText = `✓ Sharp (+${Math.abs(cents).toFixed(1)}¢) · Pitch is too high${octaveSuffix}`;
        statusBadgeClass = "tuner-badge-danger";
        statusColor = "#d32f2f";
      } else if (detectedPitch?.status === "flat") {
        deviationStatusText = `✓ Slightly Flat (-${Math.abs(cents).toFixed(1)}¢) · Raise pitch slightly${octaveSuffix}`;
        statusBadgeClass = "tuner-badge-warning";
        statusColor = "#e67e22";
      } else if (detectedPitch?.status === "very_flat") {
        deviationStatusText = `✓ Flat (-${Math.abs(cents).toFixed(1)}¢) · Pitch is too low${octaveSuffix}`;
        statusBadgeClass = "tuner-badge-danger";
        statusColor = "#d32f2f";
      } else {
        deviationStatusText = `✓ Note Verified (verified)${octaveSuffix}`;
        statusBadgeClass = "tuner-badge-perfect";
        statusColor = "#2e7d32";
      }
    } else if (isHolding) {
      const pct = Math.round(holdProgress * 100);
      deviationStatusText = `Holding note steady… ${pct}% (detecting… 0.2s window)`;
      statusBadgeClass = "tuner-badge-holding";
      statusColor = "#c4552a";
    } else if (hasCompleted && detectedPitch?.frequency) {
      deviationStatusText = `✓ Final measurement confirmed (verified)${octaveSuffix}`;
      statusBadgeClass = "tuner-badge-perfect";
      statusColor = "#2e7d32";
    } else if (isTesting) {
      deviationStatusText = "Sing or play a note to detect pitch";
      statusBadgeClass = "tuner-badge-listening";
      statusColor = "#8c7762";
    }
  }

  return (
    <main className="page shruthi-tuning-page">
      <nav className="top-nav" aria-label="Main navigation">
        <span aria-current="page">Shruthi tuner</span>
        <a href="/carnatic">Carnatic notes</a>
        {!authLoading && user && <a href="/quiz">Quiz &amp; Exams</a>}
        <a href="/about">About &amp; guide</a>
        <AccountMenu />
      </nav>

      <header className="heading">
        <p className="eyebrow">CARNATIC TUNER & SHRUTHI</p>
        <h1>Shruthi tuning</h1>
        <p className="lede">
          Select your Shruthi and Melakarta raga to tune your instrument or check your singing accuracy.
          The tuning bar will show if your note is flat, sharp, or in perfect pitch.
        </p>
      </header>

      {/* Top Controls: Shruthi and Melakarta Dropdowns */}
      <section className="tuner-top-controls-card" aria-label="Tuner settings">
        <div className="tuner-dropdowns-row">
          <label className="curriculum-select tuner-select">
            <span className="control-label">
              Shruthi (Tonic)
              <span className="slider-value-pill">{baseShruthiFreq.toFixed(1)} Hz</span>
            </span>
            <select
              value={shruthi}
              onChange={(e) => handleShruthiChange(e.target.value)}
              disabled={isTesting}
              aria-label="Shruthi tonic note"
            >
              {SHRUTHI_OPTIONS.map((group) => (
                <optgroup label={group.label} key={group.label}>
                  {group.notes.map((note) => (
                    <option value={note.value} key={note.value}>
                      {note.label}
                    </option>
                  ))}
                </optgroup>
              ))}
            </select>
          </label>

          <label className="curriculum-select tuner-select">
            <span className="control-label">
              Melakarta Raga
              <span className="slider-value-pill">{currentMelakarta.chakra} Chakra</span>
            </span>
            <select
              value={melakartaNumber}
              onChange={(e) => handleMelakartaChange(e.target.value)}
              disabled={isTesting}
              aria-label="Melakarta raga selection"
            >
              {ALL_MELAKARTAS.map((m) => (
                <option value={m.number} key={m.number}>
                  {m.number}. {m.name} ({m.chakra} chakra)
                </option>
              ))}
            </select>
          </label>
        </div>

        <div className="tuner-raga-summary">
          <span className="raga-summary-name">
            <strong>{currentMelakarta.number}. {currentMelakarta.name}</strong>
          </span>
          <span className="raga-summary-scale">
            S · {currentMelakarta.swaras.R} · {currentMelakarta.swaras.G} · {currentMelakarta.swaras.M} · P · {currentMelakarta.swaras.D} · {currentMelakarta.swaras.N} · Ṡ
          </span>
        </div>
      </section>

      {/* Note Selector: Sa, Ri, Ga, Ma, Pa, Da, Ni, Sȧ */}
      <section className="tuner-note-selector-card" aria-label="Select note to test">
        <div className="tuner-section-header">
          <p className="card-label">SELECT NOTE TO TEST</p>
          <span className="target-swara-pill">
            Target: <strong>{targetDetails.variantCode}</strong> ({targetDetails.description}) · {targetDetails.targetFrequency.toFixed(1)} Hz · <span className="octave-subtext-inline">Any octave ok</span>
          </span>
        </div>

        <div className="swara-buttons-grid" role="radiogroup" aria-label="Carnatic swaras">
          {SWARA_ORDER.map(({ key, label }) => {
            const variant = currentMelakarta.swaras[key] || key;
            const isSelected = selectedSwaraKey === key;
            const freq = baseShruthiFreq * Math.pow(2, (currentMelakarta.intervals[key] ?? 0) / 12);

            return (
              <button
                key={key}
                type="button"
                className={`swara-test-button ${isSelected ? "selected" : ""}`}
                onClick={() => setSelectedSwaraKey(key)}
                aria-pressed={isSelected}
              >
                <span className="swara-main-label">{label}</span>
                <span className="swara-variant-badge">{variant}</span>
                <span className="swara-freq-label">{freq.toFixed(1)} Hz</span>
              </button>
            );
          })}
        </div>
      </section>

      {/* Tuner Gauge & Testing Section */}
      <section className="tuner-meter-card" aria-label="Tuning meter">
        <div className="tuner-meter-header">
          <div className="target-note-large-display">
            <span className="target-swara-letter">{targetDetails.label}</span>
            <div className="target-swara-meta">
              <h3>{targetDetails.variantCode} — {targetDetails.description}</h3>
              <p className="target-frequency-text">
                Target Frequency: <strong>{targetDetails.targetFrequency.toFixed(2)} Hz</strong> <span className="octave-subtext-inline">(any octave ok)</span>
              </p>
            </div>
          </div>

          <div className="tuner-actions-row">
            <button
              type="button"
              className="secondary reference-tone-button"
              onClick={playReferenceTone}
              disabled={isPlayingReference}
              title="Hear the exact target pitch"
            >
              {isPlayingReference ? "Playing Tone…" : "🔊 Play Tone"}
            </button>

            {!isTesting ? (
              <button
                type="button"
                className="primary tuner-test-button"
                onClick={startTest}
              >
                🎤 Test Note
              </button>
            ) : (
              <button
                type="button"
                className="stop-test-button"
                onClick={stopTest}
              >
                ⏹ Stop Test ({timeLeft}s)
              </button>
            )}
          </div>
        </div>

        {/* 1-Minute Timer Status Banner */}
        {isTesting && (
          <div className="tuner-timer-banner" role="status" aria-live="polite">
            <div className="timer-pulse-dot" />
            <span>Recording audio & analysing frequency… <strong>{timeLeft} seconds remaining</strong></span>
          </div>
        )}

        {hasCompleted && !isTesting && (
          <div className="tuner-completed-banner" role="status">
            <span>✓ 1-minute test completed. Click <strong>Test Note</strong> to test again.</span>
          </div>
        )}

        {pitchError && (
          <p className="tuner-error-message" role="alert">
            {pitchError}
          </p>
        )}

        {/* The Tuning Meter Bar */}
        <div className="tuning-bar-container" aria-label="Pitch deviation meter">
          <div className="tuning-bar-labels tuning-bar-labels-7">
            <span>{semitoneLabels[0]}</span>
            <span>{semitoneLabels[1]}</span>
            <span>{semitoneLabels[2]}</span>
            <span className="center-label">{semitoneLabels[3]} (Target)</span>
            <span>{semitoneLabels[4]}</span>
            <span>{semitoneLabels[5]}</span>
            <span>{semitoneLabels[6]}</span>
          </div>

          <div className="tuning-track">
            {/* Center target zone highlight */}
            <div className="tuning-sweet-spot" />
            <div className="tuning-center-line" />

            {/* Deviation needle: only show when pitch has been stably locked (verified) or final result */}
            {(isLocked || hasCompleted) && cents !== null && (
              <div
                className="tuning-needle"
                style={{
                  left: `${needlePercent}%`,
                  backgroundColor: statusColor,
                  boxShadow: `0 0 12px ${statusColor}`,
                }}
              >
                <div className="needle-head" style={{ backgroundColor: statusColor }} />
              </div>
            )}
          </div>

          <div className="tuning-ticks tuning-ticks-7">
            <span className="tick tick-edge" />
            <span className="tick tick-mid" />
            <span className="tick tick-mid" />
            <span className="tick tick-center" />
            <span className="tick tick-mid" />
            <span className="tick tick-mid" />
            <span className="tick tick-edge" />
          </div>
        </div>

        {/* Continuous Hold Progress Indicator (0.2s window) */}
        {isTesting && isHolding && !isLocked && (
          <div className="tuner-hold-indicator" aria-label="Note hold progress">
            <div className="tuner-hold-header">
              <span>Sustaining note steady…</span>
              <span>{Math.round(holdProgress * 100)}% (0.2s window)</span>
            </div>
            <div className="tuner-hold-track">
              <div
                className="tuner-hold-fill"
                style={{ width: `${Math.round(holdProgress * 100)}%` }}
              />
            </div>
          </div>
        )}

        {/* Measurement Result Readout */}
        <div className="tuner-readout-card">
          <div className={`tuner-status-pill ${statusBadgeClass}`}>
            {deviationStatusText}
          </div>

          {identifiedSwara && (
            <div className="tuner-identified-note-banner" aria-live="polite">
              Note Identified = <strong>{identifiedSwara.label}</strong>
              {identifiedSwara.variantCode && identifiedSwara.variantCode !== identifiedSwara.key
                ? ` (${identifiedSwara.variantCode} · ${identifiedSwara.description})`
                : ` (${identifiedSwara.description})`}
            </div>
          )}

          <div className="tuner-frequencies-grid">
            <div className="tuner-freq-box">
              <span className="freq-box-label">Note Identified</span>
              <span className="freq-box-value">
                {identifiedSwara
                  ? identifiedSwara.label
                  : isHolding
                  ? "Detecting…"
                  : isTesting
                  ? "Listening…"
                  : "—"}
              </span>
              <span className="freq-box-sub">
                {identifiedSwara
                  ? identifiedSwara.variantCode
                  : "Sa–Ni"}
              </span>
            </div>

            <div className="tuner-freq-box">
              <span className="freq-box-label">Target Pitch</span>
              <span className="freq-box-value">
                {detectedPitch?.effectiveTargetFrequency
                  ? `${detectedPitch.effectiveTargetFrequency.toFixed(1)} Hz`
                  : `${targetDetails.targetFrequency.toFixed(1)} Hz`}
              </span>
              <span className="freq-box-sub">
                {detectedPitch?.octaveShift && detectedPitch.octaveShift !== 0
                  ? detectedPitch.octaveLabel
                  : "Any Octave Ok"}
              </span>
            </div>

            <div className="tuner-freq-box">
              <span className="freq-box-label">Detected Pitch</span>
              <span className="freq-box-value">
                {isLocked && detectedPitch?.frequency
                  ? `${detectedPitch.frequency.toFixed(1)} Hz`
                  : isHolding
                  ? "Sustaining…"
                  : isTesting
                  ? "Listening…"
                  : "—"}
              </span>
              <span className="freq-box-sub">
                {isLocked ? "✓ Detected" : isHolding ? "Holding…" : "Steady Note"}
              </span>
            </div>

            <div className="tuner-freq-box">
              <span className="freq-box-label">Deviation</span>
              <span className="freq-box-value" style={{ color: statusColor }}>
                {isLocked && cents !== null
                  ? `${cents > 0 ? "+" : ""}${cents.toFixed(1)} cents`
                  : isHolding
                  ? "Verifying…"
                  : "—"}
              </span>
              <span className="freq-box-sub">
                {isLocked ? "Confirmed" : "±8¢ Perfect"}
              </span>
            </div>
          </div>
        </div>
      </section>

      {/* Tanpura Drone Drawer */}
      <section className="tuner-tanpura-card" aria-label="Shruthi box drone">
        <div className="tanpura-header">
          <div>
            <h4 className="tanpura-title">Shruthi Drone (Tanpura)</h4>
            <p className="tanpura-desc">Play a continuous drone in your selected Shruthi while practicing.</p>
          </div>
          <button
            type="button"
            className={`tanpura-toggle-button ${dronePlaying ? "playing" : ""}`}
            onClick={toggleDrone}
          >
            {dronePlaying ? "Stop Drone" : "Start Drone"}
          </button>
        </div>

        <div className="drone-options-compact">
          {[
            ["pa", "Pa (Panchamam)"],
            ["ma", "Ma (Madhyamam)"],
            ["ni", "Ni (Nishadham)"],
            ["null", "Tonic (Sa only)"],
          ].map(([val, label]) => (
            <label
              key={val}
              className={`drone-option-pill ${droneNote === val ? "selected" : ""}`}
            >
              <input
                type="radio"
                name="droneNote"
                value={val}
                checked={droneNote === val}
                onChange={() => setDroneNote(val)}
              />
              <span>{label}</span>
            </label>
          ))}
        </div>
      </section>
    </main>
  );
}
