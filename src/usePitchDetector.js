/**
 * usePitchDetector.js
 *
 * Real-time audio pitch detection hook for Web Audio API.
 * Uses YIN / Autocorrelation pitch detection on live microphone input,
 * compares detected frequency against target swara frequency,
 * calculates cents deviation, and provides a 60-second auto-stop timer.
 *
 * Temporal Stability Filter (Majority-Vote Rolling Window):
 * Collects all detected pitches in a rolling 200 ms window, bins each
 * sample by its nearest semitone (relative to the base shruthi frequency),
 * picks the bin that appeared most often (majority vote), and uses the
 * median frequency of that winning bin as the representative pitch.
 * The result updates continuously as long as audio is received.
 *
 * Octave differences are ignored: any octave of the target note
 * (e.g., lower, normal, or higher octave Sa) is accepted as 100% in pitch.
 */

import { useCallback, useEffect, useRef, useState } from "react";

const MIN_FREQUENCY = 60; // 60 Hz (low Carnatic mandra sthayi)
const MAX_FREQUENCY = 1400; // 1400 Hz (tara sthayi high notes)
const SILENCE_RMS_THRESHOLD = 0.012; // Audio gate for ambient room noise
const CONFIDENCE_THRESHOLD = 0.70;
const DEFAULT_TEST_DURATION_SECONDS = 60;

// Rolling window duration for majority-vote pitch determination (200 ms)
export const STABLE_HOLD_MS = 200;
// Pitch tolerance in cents to count as the same continuous note (allows natural vocal vibrato)
export const NOTE_CONTINUITY_CENTS_TOLERANCE = 35;
// Maximum allowed silence gap between frames before resetting the window
export const MAX_SILENCE_GAP_MS = 140;

/**
 * Returns median value of an array of numbers
 */
export function median(arr) {
  if (!arr || arr.length === 0) return 0;
  const sorted = [...arr].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 !== 0 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

/**
 * Checks if two frequencies belong to the same continuous musical pitch class
 * within tolerance (modulo 12 semitones, ignoring octaves).
 */
export function isSameContinuousNote(f1, f2, fBase) {
  if (!f1 || !f2 || !fBase) return false;
  const s1 = 12 * Math.log2(f1 / fBase);
  const s2 = 12 * Math.log2(f2 / fBase);
  const diffSemitones = ((s2 - s1 + 6) % 12 + 12) % 12 - 6;
  const cents = Math.abs(diffSemitones * 100);
  return cents <= NOTE_CONTINUITY_CENTS_TOLERANCE;
}

/**
 * Returns the semitone bin index (0-11) for a frequency relative to a base.
 */
function semitoneBin(freq, baseFreq) {
  const semitones = 12 * Math.log2(freq / baseFreq);
  return ((Math.round(semitones) % 12) + 12) % 12;
}

/**
 * Given a rolling window of {time, frequency} samples,
 * returns the majority-vote semitone bin and the median frequency of that bin.
 */
function majorityVotePitch(windowSamples, baseFreq) {
  if (!windowSamples.length) return null;

  // Count samples per semitone bin
  const bins = {}; // bin -> [frequencies]
  for (const s of windowSamples) {
    const bin = semitoneBin(s.frequency, baseFreq);
    if (!bins[bin]) bins[bin] = [];
    bins[bin].push(s.frequency);
  }

  // Find the bin with the most samples
  let bestBin = null;
  let bestCount = 0;
  for (const bin of Object.keys(bins)) {
    if (bins[bin].length > bestCount) {
      bestCount = bins[bin].length;
      bestBin = bin;
    }
  }

  if (bestBin === null) return null;
  return {
    frequency: median(bins[bestBin]),
    sampleCount: bestCount,
    totalSamples: windowSamples.length,
  };
}

/**
 * YIN pitch detection algorithm on float sample buffer
 */
export function detectPitchYIN(samples, sampleRate) {
  const frameSize = samples.length;
  let energy = 0;
  for (let i = 0; i < frameSize; i++) {
    energy += samples[i] * samples[i];
  }
  const rms = Math.sqrt(energy / frameSize);
  if (rms < SILENCE_RMS_THRESHOLD) {
    return { frequency: null, confidence: 0, rms };
  }

  const minLag = Math.floor(sampleRate / MAX_FREQUENCY);
  const maxLag = Math.min(Math.floor(sampleRate / MIN_FREQUENCY), Math.floor(frameSize / 2));

  const difference = new Float64Array(maxLag + 1);
  let cumulativeSum = 0;
  const normalizedDiff = new Float64Array(maxLag + 1);
  normalizedDiff[0] = 1;

  for (let lag = 1; lag <= maxLag; lag++) {
    let sum = 0;
    for (let i = 0; i < frameSize - lag; i++) {
      const delta = samples[i] - samples[i + lag];
      sum += delta * delta;
    }
    difference[lag] = sum;
    cumulativeSum += sum;
    normalizedDiff[lag] = cumulativeSum > 0 ? (sum * lag) / cumulativeSum : 1;
  }

  // Find first local minimum below dip threshold
  let bestLag = 0;
  const dipThreshold = 0.20;
  for (let lag = minLag; lag <= maxLag; lag++) {
    if (normalizedDiff[lag] < dipThreshold) {
      while (lag + 1 <= maxLag && normalizedDiff[lag + 1] < normalizedDiff[lag]) {
        lag++;
      }
      bestLag = lag;
      break;
    }
  }

  // Fallback to absolute minimum if no dip was below threshold
  if (!bestLag) {
    let minVal = Infinity;
    for (let lag = minLag; lag <= maxLag; lag++) {
      if (normalizedDiff[lag] < minVal) {
        minVal = normalizedDiff[lag];
        bestLag = lag;
      }
    }
  }

  const confidence = 1 - normalizedDiff[bestLag];
  if (confidence < CONFIDENCE_THRESHOLD) {
    return { frequency: null, confidence, rms };
  }

  // Parabolic interpolation for fine sub-sample precision
  const prev = normalizedDiff[bestLag - 1] || normalizedDiff[bestLag];
  const curr = normalizedDiff[bestLag];
  const next = normalizedDiff[bestLag + 1] || normalizedDiff[bestLag];
  const denominator = 2 * (2 * curr - prev - next);
  const delta = denominator !== 0 ? (prev - next) / denominator : 0;
  const period = bestLag + Math.max(-0.5, Math.min(0.5, delta));

  const frequency = sampleRate / period;
  return { frequency, confidence, rms };
}

/**
 * Calculates cents difference relative to target swara modulo 12 semitones,
 * ignoring octave differences completely.
 */
export function getOctaveInvariantCents(detectedFreq, baseShruthiFreq, swaraInterval) {
  if (!detectedFreq || !baseShruthiFreq) {
    return {
      cents: 0,
      octaveShift: 0,
      octaveLabel: "Same Octave",
      effectiveTargetFreq: baseShruthiFreq || 261.63,
    };
  }

  const interval = Number.isFinite(Number(swaraInterval)) ? Number(swaraInterval) : 0;
  const semitonesFromBase = 12 * Math.log2(detectedFreq / baseShruthiFreq);

  // Wrap around [-6, +6] semitones (-600 to +600 cents) modulo 12
  const semitoneDiff = ((semitonesFromBase - interval + 6) % 12 + 12) % 12 - 6;
  const cents = semitoneDiff * 100;

  const octaveShift = Math.round((semitonesFromBase - interval) / 12);
  const effectiveTargetFreq = baseShruthiFreq * Math.pow(2, (interval + octaveShift * 12) / 12);

  let octaveLabel = "Same Octave";
  if (octaveShift === 1) octaveLabel = "Higher Octave";
  else if (octaveShift > 1) octaveLabel = `+${octaveShift} Octaves`;
  else if (octaveShift === -1) octaveLabel = "Lower Octave";
  else if (octaveShift < -1) octaveLabel = `${octaveShift} Octaves`;

  return {
    cents,
    octaveShift,
    octaveLabel,
    effectiveTargetFreq,
  };
}

export function usePitchDetector({
  targetFrequency,
  baseShruthiFrequency,
  swaraInterval,
  testDuration = DEFAULT_TEST_DURATION_SECONDS,
}) {
  const [isTesting, setIsTesting] = useState(false);
  const [timeLeft, setTimeLeft] = useState(testDuration);
  const [detectedPitch, setDetectedPitch] = useState(null);
  const [error, setError] = useState("");
  const [hasCompleted, setHasCompleted] = useState(false);

  const audioContextRef = useRef(null);
  const analyserRef = useRef(null);
  const streamRef = useRef(null);
  const rafIdRef = useRef(null);
  const timerIdRef = useRef(null);

  const targetFreqRef = useRef(targetFrequency);
  const baseShruthiFreqRef = useRef(baseShruthiFrequency);
  const swaraIntervalRef = useRef(swaraInterval);
  const testDurationRef = useRef(testDuration);

  // Rolling window of timestamped frequency samples
  const windowSamplesRef = useRef([]); // [{time, frequency}, ...]
  const lastDetectedTimeRef = useRef(null);
  const lockedResultRef = useRef(null);
  // Track when the window first had data (for hold progress bar)
  const windowStartTimeRef = useRef(null);

  useEffect(() => {
    targetFreqRef.current = targetFrequency;
  }, [targetFrequency]);

  useEffect(() => {
    baseShruthiFreqRef.current = baseShruthiFrequency;
  }, [baseShruthiFrequency]);

  useEffect(() => {
    swaraIntervalRef.current = swaraInterval;
  }, [swaraInterval]);

  useEffect(() => {
    testDurationRef.current = testDuration;
  }, [testDuration]);

  const cleanupAudio = useCallback(() => {
    if (rafIdRef.current) {
      cancelAnimationFrame(rafIdRef.current);
      rafIdRef.current = null;
    }
    if (timerIdRef.current) {
      clearInterval(timerIdRef.current);
      timerIdRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => {
        try {
          track.stop();
        } catch {
          // ignore
        }
      });
      streamRef.current = null;
    }
    if (audioContextRef.current && audioContextRef.current.state !== "closed") {
      try {
        audioContextRef.current.close();
      } catch {
        // ignore
      }
      audioContextRef.current = null;
    }
    analyserRef.current = null;
    windowSamplesRef.current = [];
    lastDetectedTimeRef.current = null;
    windowStartTimeRef.current = null;
  }, []);

  useEffect(() => {
    return () => {
      cleanupAudio();
    };
  }, [cleanupAudio]);

  const stopTest = useCallback(() => {
    cleanupAudio();
    setIsTesting(false);
    setHasCompleted(true);
  }, [cleanupAudio]);

  const startTest = useCallback(async () => {
    cleanupAudio();
    setError("");
    setHasCompleted(false);
    const duration = testDurationRef.current || DEFAULT_TEST_DURATION_SECONDS;
    setTimeLeft(duration);

    windowSamplesRef.current = [];
    lastDetectedTimeRef.current = null;
    windowStartTimeRef.current = null;
    lockedResultRef.current = null;
    setDetectedPitch(null);

    try {
      if (!navigator.mediaDevices?.getUserMedia) {
        throw new Error("Microphone input is not supported in this browser.");
      }

      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: false,
          noiseSuppression: false,
          autoGainControl: false,
        },
      });
      streamRef.current = stream;

      const AudioContextClass = window.AudioContext || window.webkitAudioContext;
      if (!AudioContextClass) {
        throw new Error("Web Audio API is not supported.");
      }
      const context = new AudioContextClass();
      audioContextRef.current = context;

      const analyser = context.createAnalyser();
      analyser.fftSize = 2048;
      analyserRef.current = analyser;

      const source = context.createMediaStreamSource(stream);
      source.connect(analyser);

      setIsTesting(true);

      // Start countdown
      let remaining = duration;
      timerIdRef.current = setInterval(() => {
        remaining -= 1;
        setTimeLeft(remaining);
        if (remaining <= 0) {
          stopTest();
        }
      }, 1000);

      const sampleBuffer = new Float32Array(analyser.fftSize);

      const processAudio = () => {
        if (!analyserRef.current || !context) return;
        analyserRef.current.getFloatTimeDomainData(sampleBuffer);

        const now = performance.now();
        const baseShruthiFreq = baseShruthiFreqRef.current || targetFreqRef.current || 261.63;
        const interval = swaraIntervalRef.current ?? 0;
        const result = detectPitchYIN(sampleBuffer, context.sampleRate);

        if (result.frequency && Number.isFinite(result.frequency)) {
          // Add sample to rolling window
          windowSamplesRef.current.push({ time: now, frequency: result.frequency });
          lastDetectedTimeRef.current = now;
          if (windowStartTimeRef.current === null) {
            windowStartTimeRef.current = now;
          }

          // Trim window to last STABLE_HOLD_MS (200 ms)
          const cutoff = now - STABLE_HOLD_MS;
          windowSamplesRef.current = windowSamplesRef.current.filter((s) => s.time >= cutoff);

          // Compute elapsed since first sample in current window burst
          const elapsedMs = now - windowStartTimeRef.current;
          const progress = Math.min(1.0, elapsedMs / STABLE_HOLD_MS);

          if (elapsedMs >= STABLE_HOLD_MS) {
            // Enough data collected — run majority vote
            const winner = majorityVotePitch(windowSamplesRef.current, baseShruthiFreq);
            if (winner) {
              const stableFrequency = winner.frequency;
              const inv = getOctaveInvariantCents(stableFrequency, baseShruthiFreq, interval);

              let status = "perfect";
              const absCents = Math.abs(inv.cents);
              if (absCents <= 8) {
                status = "perfect"; // Green
              } else if (inv.cents > 8 && inv.cents <= 25) {
                status = "sharp"; // Orange (slightly high)
              } else if (inv.cents > 25) {
                status = "very_sharp"; // Red (too high)
              } else if (inv.cents < -8 && inv.cents >= -25) {
                status = "flat"; // Orange (slightly low)
              } else {
                status = "very_flat"; // Red (too low)
              }

              const locked = {
                frequency: stableFrequency,
                cents: inv.cents,
                rawCents: inv.cents,
                status,
                isLocked: true,
                isHolding: true,
                holdProgress: 1.0,
                holdDurationMs: elapsedMs,
                rms: result.rms,
                confidence: result.confidence,
                octaveShift: inv.octaveShift,
                octaveLabel: inv.octaveLabel,
                effectiveTargetFrequency: inv.effectiveTargetFreq,
              };

              lockedResultRef.current = locked;
              setDetectedPitch(locked);
            }
          } else {
            // Under 200 ms: show hold progress bar filling up
            setDetectedPitch({
              frequency: lockedResultRef.current?.frequency ?? null,
              cents: lockedResultRef.current?.cents ?? null,
              status: "holding",
              isLocked: false,
              isHolding: true,
              holdProgress: progress,
              holdDurationMs: elapsedMs,
              rms: result.rms,
              confidence: result.confidence,
              octaveShift: lockedResultRef.current?.octaveShift ?? 0,
              octaveLabel: lockedResultRef.current?.octaveLabel ?? "Same Octave",
              effectiveTargetFrequency: lockedResultRef.current?.effectiveTargetFrequency ?? null,
            });
          }
        } else {
          // Silence or below RMS threshold
          const lastDetected = lastDetectedTimeRef.current;
          if (lastDetected && now - lastDetected > MAX_SILENCE_GAP_MS) {
            // Reset rolling window after silence gap
            windowSamplesRef.current = [];
            windowStartTimeRef.current = null;

            setDetectedPitch({
              frequency: lockedResultRef.current?.frequency ?? null,
              cents: lockedResultRef.current?.cents ?? null,
              status: lockedResultRef.current ? "confirmed" : "listening",
              isLocked: Boolean(lockedResultRef.current),
              isHolding: false,
              holdProgress: 0,
              holdDurationMs: 0,
              rms: result.rms,
              confidence: result.confidence,
              octaveShift: lockedResultRef.current?.octaveShift ?? 0,
              octaveLabel: lockedResultRef.current?.octaveLabel ?? "Same Octave",
              effectiveTargetFrequency: lockedResultRef.current?.effectiveTargetFrequency ?? null,
            });
          }
        }

        rafIdRef.current = requestAnimationFrame(processAudio);
      };

      await context.resume();
      rafIdRef.current = requestAnimationFrame(processAudio);
    } catch (caught) {
      cleanupAudio();
      setIsTesting(false);
      setError(caught instanceof Error ? caught.message : "Could not access microphone.");
    }
  }, [cleanupAudio, stopTest]);

  return {
    isTesting,
    timeLeft,
    detectedPitch,
    error,
    hasCompleted,
    startTest,
    stopTest,
  };
}
