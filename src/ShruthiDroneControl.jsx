import { useCallback, useEffect, useId, useRef, useState } from "react";
import { createShruthiBox, SHRUTHI_NOTES } from "./shruthiAudio";

const SHRUTHI_VOLUME_STORAGE_KEY = "carnatic_shruthi_volume";
const DEFAULT_SHRUTHI_VOLUME = 14;

export const SHRUTHI_DRONE_OPTIONS = [
  { value: "pa", label: "Pa (Panchamam)" },
  { value: "ma", label: "Ma (Madhyamam)" },
  { value: "ni", label: "Ni (Nishadham)" },
  { value: "null", label: "Tonic (Sa only)" },
];

export function getShruthiNoteIndex(shruthi) {
  const noteName = String(shruthi || "").split("-").slice(1).join("-");
  return SHRUTHI_NOTES.findIndex((note) => note.name === noteName);
}

function clampVolume(value) {
  const numeric = Number(value);
  if (!Number.isFinite(numeric)) return DEFAULT_SHRUTHI_VOLUME;
  return Math.max(0, Math.min(100, Math.round(numeric)));
}

export function getStoredShruthiVolume() {
  try {
    const raw = localStorage.getItem(SHRUTHI_VOLUME_STORAGE_KEY);
    if (raw === null) return DEFAULT_SHRUTHI_VOLUME;
    return clampVolume(raw);
  } catch {
    return DEFAULT_SHRUTHI_VOLUME;
  }
}

export function useShruthiDrone({
  shruthi,
  getContext,
  initialDrone = "pa",
} = {}) {
  const shruthiBoxRef = useRef(null);
  const getContextRef = useRef(getContext);
  getContextRef.current = getContext;

  const [dronePlaying, setDronePlaying] = useState(false);
  const [droneBusy, setDroneBusy] = useState(false);
  const [droneNote, setDroneNote] = useState(initialDrone);
  const [shruthiVolume, setShruthiVolume] = useState(getStoredShruthiVolume);
  const [droneError, setDroneError] = useState("");

  useEffect(() => {
    const box = createShruthiBox(
      getContextRef.current ? { getContext: () => getContextRef.current?.() } : undefined,
    );
    shruthiBoxRef.current = box;
    box.setVolume(shruthiVolume / 100);
    return () => {
      box.close();
      if (shruthiBoxRef.current === box) {
        shruthiBoxRef.current = null;
      }
    };
    // Initialize once on mount; volume and pitch updates are handled below.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    shruthiBoxRef.current?.setVolume(shruthiVolume / 100);
  }, [shruthiVolume]);

  const startDrone = useCallback(async (nextShruthi = shruthi, nextDrone = droneNote) => {
    const box = shruthiBoxRef.current;
    const index = getShruthiNoteIndex(nextShruthi);
    if (!box || index < 0) {
      throw new Error("Select a valid Shruthi.");
    }
    await box.play(index, nextDrone);
  }, [shruthi, droneNote]);

  useEffect(() => {
    if (!dronePlaying) return;
    let cancelled = false;
    startDrone(shruthi, droneNote).catch((error) => {
      if (!cancelled) {
        setDroneError(error instanceof Error ? error.message : "Could not change the Shruthi drone.");
      }
    });
    return () => {
      cancelled = true;
    };
  }, [shruthi, droneNote, dronePlaying, startDrone]);

  const stopDrone = useCallback(() => {
    shruthiBoxRef.current?.stop();
    setDronePlaying(false);
  }, []);

  const toggleDrone = useCallback(async () => {
    setDroneError("");
    if (dronePlaying) {
      stopDrone();
      return;
    }

    setDroneBusy(true);
    try {
      await startDrone(shruthi, droneNote);
      setDronePlaying(true);
    } catch (error) {
      setDroneError(error instanceof Error ? error.message : "Could not start the Shruthi drone.");
    } finally {
      setDroneBusy(false);
    }
  }, [dronePlaying, stopDrone, startDrone, shruthi, droneNote]);

  const changeDroneNote = useCallback((nextDrone) => {
    setDroneError("");
    setDroneNote(nextDrone);
  }, []);

  const changeVolume = useCallback((nextVolume) => {
    const clamped = clampVolume(nextVolume);
    setShruthiVolume(clamped);
    try {
      localStorage.setItem(SHRUTHI_VOLUME_STORAGE_KEY, String(clamped));
    } catch {
      // Storage may be unavailable in private browsing.
    }
  }, []);

  return {
    shruthiBoxRef,
    dronePlaying,
    droneBusy,
    droneNote,
    shruthiVolume,
    droneError,
    stopDrone,
    toggleDrone,
    changeDroneNote,
    changeVolume,
  };
}

export function ShruthiDroneCard({
  dronePlaying,
  droneBusy = false,
  droneNote,
  shruthiVolume,
  droneError = "",
  onToggleDrone,
  onChangeDroneNote,
  onChangeVolume,
  className = "",
}) {
  const radioName = useId();

  return (
    <section
      className={`tuner-tanpura-card ${className}`.trim()}
      aria-label="Shruthi box drone"
    >
      <div className="tanpura-header">
        <div>
          <h4 className="tanpura-title">Shruthi Drone (Tanpura)</h4>
          <p className="tanpura-desc">
            Play a continuous drone in your selected Shruthi while practicing.
          </p>
        </div>
        <div className="tanpura-actions">
          <label className="tanpura-volume-control">
            <span className="control-label">
              <span>Shruthi Vol</span>
              <span className="slider-value-pill">{shruthiVolume}%</span>
            </span>
            <input
              type="range"
              min="0"
              max="100"
              step="1"
              value={shruthiVolume}
              aria-label="Shruthi volume"
              onChange={(event) => onChangeVolume(Number(event.target.value))}
            />
          </label>
          <button
            type="button"
            className={`tanpura-toggle-button ${dronePlaying ? "playing" : ""}`}
            onClick={onToggleDrone}
            disabled={droneBusy}
          >
            {droneBusy ? "Starting…" : dronePlaying ? "Stop Drone" : "Start Drone"}
          </button>
        </div>
      </div>

      <div className="drone-options-compact">
        {SHRUTHI_DRONE_OPTIONS.map(({ value, label }) => (
          <label
            key={value}
            className={`drone-option-pill ${droneNote === value ? "selected" : ""}`}
          >
            <input
              type="radio"
              name={radioName}
              value={value}
              checked={droneNote === value}
              onChange={() => onChangeDroneNote(value)}
            />
            <span>{label}</span>
          </label>
        ))}
      </div>

      {droneError && (
        <p className="tanpura-error" role="alert">
          {droneError}
        </p>
      )}
    </section>
  );
}
