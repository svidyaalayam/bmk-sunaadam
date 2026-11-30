import test from "node:test";
import assert from "node:assert/strict";
import {
  ALL_MELAKARTAS,
  getMelakarta,
  getShruthiFrequency,
  getTargetSwaraDetails,
  identifyCarnaticSwara,
} from "../src/melakartaData.js";
import {
  detectPitchYIN,
  getOctaveInvariantCents,
  isSameContinuousNote,
  median,
  STABLE_HOLD_MS,
} from "../src/usePitchDetector.js";

test("Melakarta generator produces 72 ragas", () => {
  assert.equal(ALL_MELAKARTAS.length, 72);
});

test("Melakarta 15 (Mayamalavagowla) has correct intervals and swara names", () => {
  const m15 = getMelakarta(15);
  assert.equal(m15.name, "Mayamalavagowla");
  assert.equal(m15.chakra, "Agni");
  assert.equal(m15.swaras.R, "R1");
  assert.equal(m15.swaras.G, "G3");
  assert.equal(m15.swaras.M, "M1");
  assert.equal(m15.swaras.D, "D1");
  assert.equal(m15.swaras.N, "N3");
  assert.deepEqual(m15.intervals, {
    S: 0,
    R: 1,
    G: 4,
    M: 5,
    P: 7,
    D: 8,
    N: 11,
    "S+": 12,
  });
});

test("Melakarta 29 (Dheerasankarabharanam) has correct intervals and swara names", () => {
  const m29 = getMelakarta(29);
  assert.equal(m29.name, "Dheerasankarabharanam");
  assert.equal(m29.chakra, "Bana");
  assert.equal(m29.swaras.R, "R2");
  assert.equal(m29.swaras.G, "G3");
  assert.equal(m29.swaras.M, "M1");
  assert.equal(m29.swaras.D, "D2");
  assert.equal(m29.swaras.N, "N3");
});

test("Melakarta 65 (Mechakalyani) has M2 (Prati Madhyamam)", () => {
  const m65 = getMelakarta(65);
  assert.equal(m65.name, "Mechakalyani");
  assert.equal(m65.chakra, "Rudra");
  assert.equal(m65.swaras.M, "M2");
  assert.equal(m65.intervals.M, 6);
});

test("getTargetSwaraDetails calculates correct frequencies", () => {
  // At normal-C (261.63 Hz)
  const sa = getTargetSwaraDetails("normal-C", 15, "S");
  assert.equal(Math.round(sa.targetFrequency), 262);
  assert.equal(sa.variantCode, "S");

  // In 15th Melakarta, Ri is R1 (1 semitone higher)
  const ri = getTargetSwaraDetails("normal-C", 15, "R");
  assert.equal(ri.variantCode, "R1");
  assert.equal(Math.round(ri.targetFrequency), 277);

  // In 15th Melakarta, Ga is G3 (4 semitones higher)
  const ga = getTargetSwaraDetails("normal-C", 15, "G");
  assert.equal(ga.variantCode, "G3");
  assert.equal(Math.round(ga.targetFrequency), 330);
});

test("detectPitchYIN correctly detects a pure sine wave frequency", () => {
  const sampleRate = 48000;
  const targetHz = 440; // A4
  const samples = new Float32Array(2048);
  for (let i = 0; i < samples.length; i++) {
    samples[i] = 0.5 * Math.sin((2 * Math.PI * targetHz * i) / sampleRate);
  }

  const result = detectPitchYIN(samples, sampleRate);
  assert.ok(result.frequency !== null);
  assert.ok(Math.abs(result.frequency - 440) < 1.0);
  assert.ok(result.confidence > 0.85);
});

test("getOctaveInvariantCents ignores octave differences for any swara", () => {
  const baseC = 261.63; // Middle C (Sa)

  // 1. Sa in normal octave (261.63 Hz)
  const saNormal = getOctaveInvariantCents(261.63, baseC, 0);
  assert.ok(Math.abs(saNormal.cents) < 0.1);
  assert.equal(saNormal.octaveShift, 0);
  assert.equal(saNormal.octaveLabel, "Same Octave");

  // 2. Sa in higher octave (523.26 Hz) -> 0 cents deviation, accepted as Sa
  const saHigher = getOctaveInvariantCents(523.26, baseC, 0);
  assert.ok(Math.abs(saHigher.cents) < 0.1);
  assert.equal(saHigher.octaveShift, 1);
  assert.equal(saHigher.octaveLabel, "Higher Octave");
  assert.equal(Math.round(saHigher.effectiveTargetFreq), 523);

  // 3. Sa in lower octave (130.81 Hz) -> 0 cents deviation, accepted as Sa
  const saLower = getOctaveInvariantCents(130.815, baseC, 0);
  assert.ok(Math.abs(saLower.cents) < 0.1);
  assert.equal(saLower.octaveShift, -1);
  assert.equal(saLower.octaveLabel, "Lower Octave");
  assert.equal(Math.round(saLower.effectiveTargetFreq), 131);

  // 4. Sa in 2nd higher octave (1046.52 Hz) -> 0 cents deviation
  const sa2Higher = getOctaveInvariantCents(1046.52, baseC, 0);
  assert.ok(Math.abs(sa2Higher.cents) < 0.1);
  assert.equal(sa2Higher.octaveShift, 2);

  // 5. Higher octave Sa with +15 cents deviation
  const saHigherSharp = getOctaveInvariantCents(523.26 * Math.pow(2, 15 / 1200), baseC, 0);
  assert.ok(Math.abs(saHigherSharp.cents - 15) < 0.1);
  assert.equal(saHigherSharp.octaveShift, 1);

  // 6. R1 (interval 1) in higher octave (554.37 Hz) -> 0 cents deviation
  const r1Base = baseC * Math.pow(2, 1 / 12); // ~277.18
  const r1Higher = getOctaveInvariantCents(r1Base * 2, baseC, 1);
  assert.ok(Math.abs(r1Higher.cents) < 0.1);
  assert.equal(r1Higher.octaveShift, 1);

  // 7. G3 (interval 4) in lower octave -> 0 cents deviation
  const g3Base = baseC * Math.pow(2, 4 / 12); // ~329.63
  const g3Lower = getOctaveInvariantCents(g3Base / 2, baseC, 4);
  assert.ok(Math.abs(g3Lower.cents) < 0.1);
  assert.equal(g3Lower.octaveShift, -1);
});

test("median calculates accurate midpoint eliminating outliers", () => {
  assert.equal(median([440]), 440);
  assert.equal(median([440, 442, 441]), 441);
  // Rejects transient outlier spike 500
  assert.equal(median([440, 440.5, 441, 500]), 440.75);
});

test("isSameContinuousNote checks continuous note continuity within tolerance", () => {
  const fBase = 261.63; // C
  // Slight vibrato (~8 cents) is recognized as the same continuous note
  assert.equal(isSameContinuousNote(440, 442, fBase), true);
  // Large jump (different note, > 35 cents) is recognized as a different note
  assert.equal(isSameContinuousNote(440, 452, fBase), false);
  // Higher octave continuation (e.g. vocal register switch) is recognized as the same swara
  assert.equal(isSameContinuousNote(261.63, 523.5, fBase), true);
  // Completely different swara is not continuous
  assert.equal(isSameContinuousNote(261.63, 277.18, fBase), false);
});

test("STABLE_HOLD_MS uses a 200 ms rolling window", () => {
  assert.ok(STABLE_HOLD_MS >= 200);
});

test("identifyCarnaticSwara identifies Sa, Ri, Ga, Ma, Pa, Da, Ni in the selected Melakarta", () => {
  const baseC = 261.63;
  // Melakarta 29 (Dheerasankarabharanam: S, R2, G3, M1, P, D2, N3)
  const paFreq = baseC * Math.pow(2, 7 / 12); // G (~392 Hz)
  const paMatch = identifyCarnaticSwara(paFreq, baseC, 29);
  assert.equal(paMatch?.label, "Pa");
  assert.equal(paMatch?.variantCode, "P");

  // Higher octave Sa (523.26 Hz) still identifies as Sa
  const highSaMatch = identifyCarnaticSwara(baseC * 2, baseC, 29);
  assert.equal(highSaMatch?.label, "Sa");

  // Melakarta 15 (Mayamalavagowla: R1 = 1 semitone, G3 = 4 semitones)
  const r1Freq = baseC * Math.pow(2, 1 / 12);
  const r1Match = identifyCarnaticSwara(r1Freq, baseC, 15);
  assert.equal(r1Match?.label, "Ri");
  assert.equal(r1Match?.variantCode, "R1");

  // Note not in Melakarta 29 (e.g. R1 = 1 semitone) should return null
  const nonScaleMatch = identifyCarnaticSwara(r1Freq, baseC, 29);
  assert.equal(nonScaleMatch, null);
});


