import { stripGamakamTag } from "./gamakams.js";

const CHROMATIC_NOTES = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"];
const DEFAULT_SWARA_INTERVALS = {
  S: 0,
  R: 2,
  G: 4,
  M: 5,
  P: 7,
  D: 9,
  N: 11,
};
const NUMBERED_SWARA_INTERVALS = {
  R1: 1, R2: 2, R3: 3,
  G1: 2, G2: 3, G3: 4,
  M1: 5, M2: 6,
  D1: 8, D2: 9, D3: 10,
  N1: 9, N2: 10, N3: 11,
};

export const CARNATIC_INSTRUMENTS = [
  { id: "veena", label: "Indian Veena" },
  { id: "flute", label: "Indian Flute (Venu)" },
  { id: "violin", label: "Indian Violin" },
  { id: "nadaswaram", label: "Nadaswaram" },
  { id: "piano", label: "Piano" },
];

export const INST = {
  venu:   { sh: 12, w: "sine",     h2: 0.16, br: 0.045, fs: 2800, fe: 2400, fd: 0.15, q: 1.2, att: 0.055, sus: 0.92, gap: 0.92, vib: 6 },
  veena:  { sh: 0,  w: "sawtooth", h2: 0,    br: 0,     fs: 3200, fe: 650,  fd: 0.35, q: 4.5, att: 0.012, sus: 0.48, gap: 0.96, vib: 0 },
  violin: { sh: 0,  w: "sawtooth", h2: 0,    br: 0,     fs: 1400, fe: 1700, fd: 0.40, q: 2.2, att: 0.110, sus: 0.95, gap: 0.94, vib: 10 },
};

const noiseBufferCache = new WeakMap();

function getBreathNoiseBuffer(ctx) {
  let bBuf = noiseBufferCache.get(ctx);
  if (!bBuf) {
    bBuf = ctx.createBuffer(1, Math.floor(ctx.sampleRate * 1.5), ctx.sampleRate);
    const bDat = bBuf.getChannelData(0);
    for (let i = 0; i < bDat.length; i++) bDat[i] = Math.random() * 2 - 1;
    noiseBufferCache.set(ctx, bBuf);
  }
  return bBuf;
}

export function resolveInstKey(instrument) {
  if (instrument === "flute") return "venu";
  return instrument;
}

export function scheduleHybridGamakam(freqParam, baseFreq, startTime, duration, gamakamCurve) {
  const safeStart = startTime ?? freqParam.context.currentTime;

  // Plain fallback when untagged or note is too short (< 140ms)
  if (!gamakamCurve || !gamakamCurve.length || duration < 0.14) {
    freqParam.setValueAtTime(baseFreq, safeStart);
    return;
  }

  // Tempo-adaptive simplification: collapse multi-wave curves into a single grace touch when < 350ms
  const activeCurve = duration < 0.35 && gamakamCurve.length > 2
    ? [gamakamCurve[0], { offset: 0, timeRatio: 0.35 }]
    : gamakamCurve;

  const toHz = (semitones) => baseFreq * Math.pow(2, semitones / 12);
  const maxGlideSec = Math.min(0.05, duration * 0.12); // Cap slide at 50ms

  let cursor = safeStart;
  let currentHz = toHz(activeCurve[0].offset);
  freqParam.setValueAtTime(currentHz, cursor);

  if (activeCurve[0].holdRatio) {
    cursor += duration * activeCurve[0].holdRatio;
    freqParam.setValueAtTime(currentHz, cursor);
  }

  for (let i = 1; i < activeCurve.length; i += 1) {
    const pt = activeCurve[i];
    const targetHz = toHz(pt.offset);
    const arrivalTime = safeStart + duration * pt.timeRatio;

    // Hold steady until 50ms before arrivalTime so pitch snaps swiftly
    const glideStartTime = Math.max(cursor, arrivalTime - maxGlideSec);
    if (glideStartTime > cursor) {
      freqParam.setValueAtTime(currentHz, glideStartTime);
    }

    const rampEnd = Math.max(glideStartTime + 0.005, arrivalTime);
    freqParam.exponentialRampToValueAtTime(targetHz, rampEnd);
    cursor = rampEnd;
    currentHz = targetHz;

    if (pt.holdRatio) {
      cursor = Math.min(safeStart + duration * 0.95, cursor + duration * pt.holdRatio);
      freqParam.setValueAtTime(currentHz, cursor);
    }
  }
}

export function resolveNoteFrequency(
  note,
  shruthi,
  swaraIntervals = DEFAULT_SWARA_INTERVALS,
) {
  const cleanNote = stripGamakamTag(note);
  const match = cleanNote.match(/^([SRGMPDN])([123])?([*_]*)([+-])?([*_]*)$/);
  if (!match) return null;
  const [, swara, swaraNumber, , octaveMark] = match;
  const octaveOffset = octaveMark === "+" ? 12 : octaveMark === "-" ? -12 : 0;
  const interval = swaraNumber
    ? NUMBERED_SWARA_INTERVALS[`${swara}${swaraNumber}`]
    : Number((swaraIntervals || DEFAULT_SWARA_INTERVALS)[swara]);
  if (!Number.isFinite(interval)) return null;
  return getShruthiFrequency(shruthi) * 2 ** ((interval + octaveOffset) / 12);
}

export function scheduleLegatoPitchCurve(
  freqParam,
  baseFreq,
  startTime,
  firstDuration,
  gamakamCurve,
  legatoSteps = null,
  harmonicMultiplier = 1,
) {
  const safeStart = startTime ?? freqParam.context.currentTime;
  const scaledBase = baseFreq * harmonicMultiplier;
  scheduleHybridGamakam(freqParam, scaledBase, safeStart, firstDuration, gamakamCurve);

  if (!Array.isArray(legatoSteps) || !legatoSteps.length) return;

  let prevFreq = scaledBase;
  for (const step of legatoSteps) {
    const stepFreq = step.frequency * harmonicMultiplier;
    if (!Number.isFinite(stepFreq) || stepFreq <= 0) continue;
    const stepStart = safeStart + step.offsetSec;
    const stepDur = Math.max(0.02, step.duration || 0.2);
    const glideSec = Math.min(0.035, stepDur * 0.18);
    const glideEnd = stepStart + Math.max(0.008, glideSec);

    if (step.gamakamCurve && step.gamakamCurve.length && stepDur >= 0.14) {
      const startOffsetFreq = stepFreq * Math.pow(2, (step.gamakamCurve[0]?.offset || 0) / 12);
      freqParam.setValueAtTime(prevFreq, stepStart);
      freqParam.exponentialRampToValueAtTime(startOffsetFreq, glideEnd);
      scheduleHybridGamakam(
        freqParam,
        stepFreq,
        glideEnd,
        Math.max(0.01, stepDur - (glideEnd - stepStart)),
        step.gamakamCurve,
      );
    } else {
      freqParam.setValueAtTime(prevFreq, stepStart);
      freqParam.exponentialRampToValueAtTime(stepFreq, glideEnd);
    }
    prevFreq = stepFreq;
  }
}

export function playSwara(
  ctx,
  output,
  baseFrequency,
  st,
  dur,
  volume,
  instrument,
  gamakamAmount = 0,
  gamakamCurve = null,
  legatoSteps = null,
) {
  const type = resolveInstKey(instrument);
  const cfg = INST[type];
  if (!cfg) return null;

  const shiftMult = 2 ** (cfg.sh / 12);
  const freq = baseFrequency * shiftMult;
  const len = Math.max(0.08, dur * cfg.gap);
  const end = st + len;
  const vol = Math.max(volume, 0.0001);
  const shiftedLegato = Array.isArray(legatoSteps) && legatoSteps.length
    ? legatoSteps.map((step) => ({
      ...step,
      frequency: step.frequency * shiftMult,
    }))
    : null;
  const firstDur = shiftedLegato
    ? Math.max(0.02, shiftedLegato[0].offsetSec)
    : len;

  const osc = ctx.createOscillator();
  const flt = ctx.createBiquadFilter();
  const gn = ctx.createGain();
  const nodes = [osc];

  // 1. Main oscillator & tone-shaping filter
  osc.type = cfg.w;
  scheduleLegatoPitchCurve(osc.frequency, freq, st, firstDur, gamakamCurve, shiftedLegato, 1);
  flt.type = "lowpass";
  flt.Q.value = cfg.q;
  flt.frequency.setValueAtTime(cfg.fs, st);
  flt.frequency.exponentialRampToValueAtTime(cfg.fe, st + Math.min(cfg.fd, len));

  // 2. Second harmonic (adds bamboo edge to Venu)
  let osc2 = null;
  if (cfg.h2 > 0) {
    osc2 = ctx.createOscillator();
    const g2 = ctx.createGain();
    osc2.type = "sine";
    scheduleLegatoPitchCurve(osc2.frequency, freq, st, firstDur, gamakamCurve, shiftedLegato, 2);
    g2.gain.value = cfg.h2;
    osc2.connect(g2);
    g2.connect(flt);
    osc2.start(st);
    osc2.stop(end);
    nodes.push(osc2);
  }

  // 3. Band-pass filtered white noise (blowhole breath puff for Venu)
  let bg = null;
  if (cfg.br > 0) {
    const ns = ctx.createBufferSource();
    const bf = ctx.createBiquadFilter();
    bg = ctx.createGain();
    ns.buffer = getBreathNoiseBuffer(ctx);
    bf.type = "bandpass";
    bf.frequency.value = freq * 2.5;
    bf.Q.value = 3;
    bg.gain.setValueAtTime(0.001, st);
    bg.gain.exponentialRampToValueAtTime(Math.max(0.001, cfg.br * 2.2 * vol), st + Math.min(0.03, len * 0.35));
    if (len > 0.18) {
      bg.gain.exponentialRampToValueAtTime(Math.max(0.001, cfg.br * 0.5 * vol), st + 0.18);
    }
    bg.gain.exponentialRampToValueAtTime(0.001, end);
    ns.connect(bf);
    bf.connect(bg);
    bg.connect(output);
    ns.start(st);
    ns.stop(end);
    nodes.push(ns);
  }

  // 4. LFO pitch modulation (finger/breath vibrato for Violin & Venu)
  const vibDepth = cfg.vib + (gamakamAmount > 0 ? gamakamAmount * 0.6 : 0);
  if (vibDepth > 0) {
    const lfo = ctx.createOscillator();
    const lg = ctx.createGain();
    lfo.frequency.value = 5.8;
    lg.gain.setValueAtTime(0, st);
    lg.gain.linearRampToValueAtTime(vibDepth, st + dur * 0.72);
    lfo.connect(lg);
    lg.connect(osc.detune);
    if (osc2) lg.connect(osc2.detune);
    lfo.start(st);
    lfo.stop(end);
    nodes.push(lfo);
  }

  // 5. Amplitude envelope (pluck vs. breath/bow swell)
  const pk = Math.max(0.001, (type === "venu" ? 0.34 : 0.38) * vol);
  const att = Math.min(cfg.att, len * 0.45);
  const susRatio = shiftedLegato ? Math.max(cfg.sus, 0.72) : cfg.sus;
  const lastStepDur = shiftedLegato
    ? Math.max(0.08, shiftedLegato[shiftedLegato.length - 1].duration || firstDur)
    : len;
  const susAt = shiftedLegato
    ? Math.max(st + att + 0.002, end - Math.min(0.12, lastStepDur * 0.25, len * 0.18))
    : Math.max(st + att + 0.002, st + len * 0.82);
  gn.gain.setValueAtTime(0.001, st);
  gn.gain.exponentialRampToValueAtTime(pk, st + att);
  gn.gain.exponentialRampToValueAtTime(Math.max(0.001, pk * susRatio), susAt);
  gn.gain.exponentialRampToValueAtTime(0.001, end);

  osc.connect(flt);
  flt.connect(gn);
  gn.connect(output);
  osc.start(st);
  osc.stop(end);

  return { gain: gn, extraGain: bg, nodes, end };
}

function getShruthiFrequency(shruthi) {
  const [, octave, noteName] = shruthi.match(/^(lower|normal|higher)-(.+)$/) || [];
  const noteIndex = CHROMATIC_NOTES.indexOf(noteName);
  if (noteIndex < 0) return 392;
  const octaveOffset = octave === "lower" ? -1 : octave === "higher" ? 1 : 0;
  return 261.63 * 2 ** ((noteIndex + octaveOffset * 12) / 12);
}

export function createCarnaticAudio() {
  let context = null;
  let masterGain = null;   // all audio → masterGain → context.destination
  let activeVoices = [];
  let activeBellNodes = [];

  function getContext() {
    if (!context || context.state === "closed") {
      const AudioContextClass = window.AudioContext || window.webkitAudioContext;
      if (!AudioContextClass) throw new Error("Web Audio is not supported.");
      context = new AudioContextClass();
      masterGain = context.createGain();
      masterGain.gain.value = 1;
      masterGain.connect(context.destination);
    }
    return context;
  }

  /** Returns the master gain node (creates context+gain if needed). */
  function getMasterGain() {
    getContext(); // ensures masterGain is set up
    return masterGain;
  }

  function stopVoice(atTime = null) {
    if (!activeVoices.length || !context || context.state === "closed") return;
    const now = context.currentTime;
    const fadeStart = Number.isFinite(atTime) ? Math.max(now, atTime) : now;
    const stopAt = fadeStart + 0.04;
    const remainingVoices = [];
    for (const voice of activeVoices) {
      if (voice.end <= fadeStart) {
        if (voice.end > now) remainingVoices.push(voice);
        continue;
      }
      voice.gain.gain.cancelScheduledValues(fadeStart);
      if (Number.isFinite(atTime)) {
        voice.gain.gain.setTargetAtTime(0.0001, fadeStart, 0.008);
      } else {
        voice.gain.gain.setValueAtTime(voice.gain.gain.value, fadeStart);
        voice.gain.gain.linearRampToValueAtTime(0.0001, stopAt);
      }
      if (voice.extraGain) {
        voice.extraGain.gain.cancelScheduledValues(fadeStart);
        voice.extraGain.gain.setTargetAtTime(0.0001, fadeStart, 0.008);
      }
      voice.nodes.forEach((node) => {
        try {
          node.stop(stopAt);
        } catch {
          // The node may already have ended.
        }
      });
    }
    activeVoices = remainingVoices;
  }

  function stopBell() {
    activeBellNodes.forEach((node) => {
      try {
        node.stop();
      } catch {
        // The bell may already have ended.
      }
    });
    activeBellNodes = [];
  }

  function stop() {
    stopVoice();
    stopBell();
  }

  function playNote(
    note,
    shruthi,
    volume,
    swaraIntervals = DEFAULT_SWARA_INTERVALS,
    instrument = "veena",
    duration = 0.8,
    gamakamAmount = 0,
    startTime = null,
    gamakamCurve = null,
    legatoNotes = null,
  ) {
    const audioContext = getContext();
    if (audioContext.state === "suspended") audioContext.resume();
    const start = Number.isFinite(startTime)
      ? Math.max(audioContext.currentTime, startTime)
      : audioContext.currentTime;
    stopVoice(Number.isFinite(startTime) ? start : null);

    const frequency = resolveNoteFrequency(note, shruthi, swaraIntervals);
    if (!Number.isFinite(frequency)) return;

    const legatoSteps = Array.isArray(legatoNotes) && legatoNotes.length
      ? legatoNotes
        .map((step) => {
          const stepFreq = resolveNoteFrequency(
            step.note,
            shruthi,
            step.swaraIntervals || swaraIntervals,
          );
          return Number.isFinite(stepFreq)
            ? {
              offsetSec: step.offsetSec,
              frequency: stepFreq,
              duration: step.duration,
              gamakamCurve: step.gamakamCurve || null,
            }
            : null;
        })
        .filter(Boolean)
      : null;

    const swaraVoice = playSwara(
      audioContext,
      getMasterGain(),
      frequency,
      start,
      duration,
      volume,
      instrument,
      gamakamAmount,
      gamakamCurve,
      legatoSteps,
    );
    if (swaraVoice) {
      activeVoices.push(swaraVoice);
      return;
    }

    const isSustained = ["nadaswaram"].includes(instrument);
    const end = start + Math.max(duration, isSustained ? 0.2 : 0.12);
    const attack = isSustained ? Math.min(0.06, (end - start) * 0.25) : 0.015;
    const release = isSustained ? Math.min(0.1, (end - start) * 0.3) : 0.06;
    const releaseStart = Math.max(start + attack, end - release);
    const peakVolume = Math.max(volume, 0.0001);
    const gain = audioContext.createGain();
    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.exponentialRampToValueAtTime(peakVolume, start + attack);
    gain.gain.setValueAtTime(peakVolume, releaseStart);
    gain.gain.exponentialRampToValueAtTime(0.0001, end);
    gain.connect(getMasterGain());

    const oscillators = [];
    const addOscillator = (type, multiplier, level = 1) => {
      const oscillator = audioContext.createOscillator();
      const overtoneGain = audioContext.createGain();
      oscillator.type = type;
      const firstDur = legatoSteps?.length ? Math.max(0.02, legatoSteps[0].offsetSec) : end - start;
      scheduleLegatoPitchCurve(
        oscillator.frequency,
        frequency,
        start,
        firstDur,
        gamakamCurve,
        legatoSteps,
        multiplier,
      );
      overtoneGain.gain.value = level;
      oscillator.connect(overtoneGain);
      overtoneGain.connect(gain);
      oscillator.start(start);
      oscillator.stop(end);
      oscillators.push(oscillator);
      if (gamakamAmount > 0) {
        const lfo = audioContext.createOscillator();
        const lfoGain = audioContext.createGain();
        lfo.frequency.value = 5.5;
        lfoGain.gain.value = gamakamAmount * 0.6;
        lfo.connect(lfoGain);
        lfoGain.connect(oscillator.detune);
        lfo.start(start);
        lfo.stop(end);
        oscillators.push(lfo);
      }
    };

    if (instrument === "flute") {
      addOscillator("sine", 1);
      addOscillator("triangle", 2, 0.12);
    } else if (instrument === "violin") {
      addOscillator("sawtooth", 1, 0.35);
      addOscillator("triangle", 1.01, 0.7);
    } else if (instrument === "nadaswaram") {
      addOscillator("sawtooth", 1, 0.55);
      addOscillator("square", 2, 0.2);
      addOscillator("sine", 3, 0.1);
    } else if (instrument === "piano") {
      addOscillator("triangle", 1);
      addOscillator("sine", 2, 0.18);
    } else {
      addOscillator("triangle", 1);
      addOscillator("sawtooth", 2, 0.14);
      addOscillator("sine", 3, 0.07);
    }
    activeVoices.push({ gain, nodes: oscillators, end });
  }

  function playBell(shruthi, volume = 0.14, startTime = null) {
    const audioContext = getContext();
    if (audioContext.state === "suspended") audioContext.resume();
    const start = Number.isFinite(startTime)
      ? Math.max(audioContext.currentTime, startTime)
      : audioContext.currentTime;
    const end = start + 0.42;
    const gain = audioContext.createGain();
    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.exponentialRampToValueAtTime(volume, start + 0.008);
    gain.gain.exponentialRampToValueAtTime(0.0001, end);
    gain.connect(getMasterGain());

    const nodes = [1, 2.01, 2.99].map((partial, index) => {
      const oscillator = audioContext.createOscillator();
      const partialGain = audioContext.createGain();
      oscillator.type = index === 0 ? "sine" : "triangle";
      oscillator.frequency.setValueAtTime(getShruthiFrequency(shruthi) * partial, start);
      partialGain.gain.value = index === 0 ? 1 : index === 1 ? 0.35 : 0.16;
      oscillator.connect(partialGain);
      partialGain.connect(gain);
      oscillator.start(start);
      oscillator.stop(end);
      return oscillator;
    });
    activeBellNodes.push(...nodes);
  }

  return {
    playNote,
    playBell,
    stop,
    /** Returns the underlying AudioContext (creates one if needed). */
    getAudioContext: getContext,
    /**
     * Creates a MediaStream that captures all audio output (notes, bell, drone).
     * Connects masterGain (and optional extraGainNodes like shruthi drone)
     * → MediaStreamDestination so the recording hears everything that goes to speakers.
     * Returns { stream, disconnect } — call disconnect() when done.
     */
    createAudioRecordingStream(extraGainNodes = []) {
      const ctx = getContext();
      const dest = ctx.createMediaStreamDestination();
      getMasterGain().connect(dest);
      const connectedExtras = [];
      for (const node of extraGainNodes) {
        if (node && typeof node.connect === "function") {
          try {
            node.connect(dest);
            connectedExtras.push(node);
          } catch {
            // Context mismatch or already connected
          }
        }
      }
      return {
        stream: dest.stream,
        disconnect() {
          try {
            getMasterGain().disconnect(dest);
          } catch {
            /* already disconnected */
          }
          for (const node of connectedExtras) {
            try {
              node.disconnect(dest);
            } catch {
              /* ignore */
            }
          }
        },
      };
    },
    async resume() {
      const ctx = getContext();
      if (ctx.state === "suspended") {
        await ctx.resume();
      }
    },
    close() {
      stop();
      if (context && context.state !== "closed") context.close();
      context = null;
      masterGain = null;
    },
  };
}
