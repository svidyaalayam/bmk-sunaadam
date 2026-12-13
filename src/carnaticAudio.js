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
  { id: "flute", label: "Indian Flute" },
  { id: "violin", label: "Indian Violin" },
  { id: "nadaswaram", label: "Nadaswaram" },
  { id: "piano", label: "Piano" },
];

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
  ) {
    const audioContext = getContext();
    if (audioContext.state === "suspended") audioContext.resume();
    const start = Number.isFinite(startTime)
      ? Math.max(audioContext.currentTime, startTime)
      : audioContext.currentTime;
    stopVoice(Number.isFinite(startTime) ? start : null);

    const match = note.match(/^([SRGMPDN])([123])?([*_]*)([+-])?([*_]*)$/);
    if (!match) return;
    const [, swara, swaraNumber, , octaveMark] = match;
    const octaveOffset = octaveMark === "+" ? 12 : octaveMark === "-" ? -12 : 0;
    const interval = swaraNumber
      ? NUMBERED_SWARA_INTERVALS[`${swara}${swaraNumber}`]
      : Number((swaraIntervals || DEFAULT_SWARA_INTERVALS)[swara]);
    if (!Number.isFinite(interval)) return;
    const frequency = getShruthiFrequency(shruthi) * 2 ** ((interval + octaveOffset) / 12);
    const isSustained = ["flute", "violin", "nadaswaram"].includes(instrument);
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
      oscillator.frequency.setValueAtTime(frequency * multiplier, start);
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
