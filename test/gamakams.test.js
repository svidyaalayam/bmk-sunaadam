import test from "node:test";
import assert from "node:assert/strict";
import {
  buildTableSchedule,
  formatCarnaticNote,
  getCarnaticNoteClasses,
  noteDurationUnits,
  parseCarnaticNotes,
  parseGamakams,
  parseSubnotes,
  buildSectionAlignmentData,
  updateAlignedSectionToken,
  expandSubnotesForNote,
  expandSubnotesForNoteSlots,
  resolveEffectiveSubnotes,
  updateManualSubnotesToken,
  reconcileManualSubnotesWithAuto,
  applyRagamSubnotePatterns,
} from "../src/carnatic.js";
import { scheduleHybridGamakam, scheduleLegatoPitchCurve } from "../src/carnaticAudio.js";
import { buildExpectedNoteTimeline } from "../src/frequencyAnalysis.js";
import {
  getGamakamFromNoteTag,
  resolveNoteGamakamCurve,
  stripGamakamTag,
} from "../src/gamakams.js";

test("parseCarnaticNotes preserves bracketed gamakam tags on valid swaras", () => {
  const input = "S R2[kampitaAsc:-2,2] G3 P D2[kampitaAsc:-2,3] S+ S+ D2[kampitaDesc:3] P G3 R2[kampitaDesc:2] S";
  const parsed = parseCarnaticNotes(input);
  assert.equal(parsed.length, 12);
  assert.equal(parsed[1], "R2[kampitaAsc:-2,2]");
  assert.equal(parsed[7], "D2[kampitaDesc:3]");
});

test("formatCarnaticNote, getCarnaticNoteClasses, and noteDurationUnits strip gamakam tags", () => {
  assert.equal(stripGamakamTag("R2[kampitaAsc:-2,2]"), "R2");
  assert.equal(formatCarnaticNote("R2[kampitaAsc:-2,2]"), "R2");
  assert.equal(formatCarnaticNote("S+[jaru:-2]"), "S\u0307");
  assert.deepEqual(getCarnaticNoteClasses("G3_[nokku:2]"), ["swar-underlined"]);
  assert.equal(noteDurationUnits("R2*[kampitaAsc:-2,2]"), 2);
});

test("getGamakamFromNoteTag resolves presets, respects enabled flag, and ignores continuations", () => {
  const asc = getGamakamFromNoteTag("D2[kampitaAsc:-2,3]");
  assert.equal(asc.length, 3);
  assert.equal(asc[0].offset, -2);
  assert.equal(asc[1].offset, 3);
  assert.equal(asc[2].offset, 0);

  const desc = getGamakamFromNoteTag("D2[kampitaDesc:3]");
  assert.equal(desc.length, 4);
  assert.equal(desc[0].offset, 3);
  assert.equal(desc[3].offset, 0);

  assert.equal(getGamakamFromNoteTag("D2[kampitaAsc:-2,3]", false), null);
  assert.equal(getGamakamFromNoteTag(";[kampitaAsc:-2,2]"), null);
  assert.equal(getGamakamFromNoteTag("R2[unknownPreset:1]"), null);
});

test("scheduleHybridGamakam falls back on short notes and caps slides at 50ms", () => {
  const calls = [];
  const fakeFreqParam = {
    context: { currentTime: 0 },
    setValueAtTime: (val, time) => calls.push({ fn: "set", val, time }),
    exponentialRampToValueAtTime: (val, time) => calls.push({ fn: "ramp", val, time }),
  };

  // Short note (< 140ms) falls back to plain pitch
  scheduleHybridGamakam(fakeFreqParam, 440, 1.0, 0.1, getGamakamFromNoteTag("R2[kampitaAsc:-2,2]"));
  assert.deepEqual(calls, [{ fn: "set", val: 440, time: 1.0 }]);

  // Normal 1.0s note caps each slide at <= 50ms
  calls.length = 0;
  scheduleHybridGamakam(fakeFreqParam, 440, 2.0, 1.0, getGamakamFromNoteTag("R2[kampitaAsc:-2,2]"));
  const ramps = calls.filter((c) => c.fn === "ramp");
  assert.equal(ramps.length, 2);
  // First ramp starts at 2.32 - 0.05 = 2.27 and ends at 2.32
  const firstRampStart = calls.find((c) => c.fn === "set" && Math.abs(c.time - 2.27) < 1e-6);
  assert.ok(firstRampStart, "expected slide to start 50ms before arrivalTime");
});

test("buildExpectedNoteTimeline evaluates tagged swaras at their clean target frequency", () => {
  const schedule = [{
    beats: 4,
    notesPerBeat: 1,
    bpm: 60,
    tableStartTime: 0,
    repeatToCompleteTalam: false,
    notes: ["S", "R2[kampitaAsc:-2,2]"],
  }];
  const cleanSchedule = [{
    ...schedule[0],
    notes: ["S", "R2"],
  }];
  const taggedTimeline = buildExpectedNoteTimeline(schedule);
  const cleanTimeline = buildExpectedNoteTimeline(cleanSchedule);
  assert.equal(taggedTimeline.length, 2);
  assert.equal(taggedTimeline[1].expectedFrequency, cleanTimeline[1].expectedFrequency);
});

test("separate gamakam field aligns with notes and treats '-' as plain note", () => {
  const notes = parseCarnaticNotes("S R G P D S+ S+ D P G R S");
  const gamakams = parseGamakams("- R2[kampitaAsc:-2,2] - - D2[kampitaAsc:-2,3] - - D2[kampitaDesc:3] - - R2[kampitaDesc:2] -");
  const schedule = buildTableSchedule(
    [{ id: 1, title: "Main", notes, lyrics: [], gamakams }],
    4,
    [true, false, false, false],
    60,
  );

  assert.equal(schedule.length, 1);
  assert.deepEqual(schedule[0].gamakams, gamakams);
  assert.equal(resolveNoteGamakamCurve(notes[0], schedule[0].gamakams[0], true), null);
  assert.equal(resolveNoteGamakamCurve(notes[1], schedule[0].gamakams[1], true)?.length, 3);
  assert.equal(resolveNoteGamakamCurve(notes[4], schedule[0].gamakams[4], true)?.[1]?.offset, 3);
  assert.equal(resolveNoteGamakamCurve(notes[7], schedule[0].gamakams[7], true)?.length, 4);
  assert.equal(resolveNoteGamakamCurve(notes[1], schedule[0].gamakams[1], false), null);
});

test("scheduleLegatoPitchCurve transitions smoothly across '-' lyric continuations without re-plucking", () => {
  const calls = [];
  const fakeFreqParam = {
    context: { currentTime: 0 },
    setValueAtTime: (val, time) => calls.push({ fn: "set", val, time }),
    exponentialRampToValueAtTime: (val, time) => calls.push({ fn: "ramp", val, time }),
  };

  // M G R S with lyrics "a - - -" (4 notes, 0.5s each)
  scheduleLegatoPitchCurve(
    fakeFreqParam,
    349.23, // M
    0,
    0.5,
    null,
    [
      { offsetSec: 0.5, frequency: 329.63, duration: 0.5, gamakamCurve: null }, // G
      { offsetSec: 1.0, frequency: 293.66, duration: 0.5, gamakamCurve: null }, // R
      { offsetSec: 1.5, frequency: 261.63, duration: 0.5, gamakamCurve: null }, // S
    ],
  );

  const ramps = calls.filter((c) => c.fn === "ramp");
  assert.equal(ramps.length, 3);
  assert.equal(ramps[0].val, 329.63);
  assert.equal(ramps[1].val, 293.66);
  assert.equal(ramps[2].val, 261.63);
});

test("combined playback part uses notes as lyric tokens for sections without lyrics", () => {
  const sections = [
    { id: 1, title: "Pallavi-01", notes: parseCarnaticNotes("S R G M"), lyrics: ["sa", "-", "ga", "ma"] },
    { id: 2, title: "Mukthayi Swaram-01", notes: parseCarnaticNotes("P D N S+"), lyrics: [] },
  ];
  const schedule = buildTableSchedule(
    sections,
    4,
    [true, false, false, false],
    60,
    [{ id: "step-1", name: "Combined", sectionIds: [1, 2], notesPerBeat: 1, repeatCount: 1 }],
  );

  assert.equal(schedule.length, 1);
  assert.deepEqual(schedule[0].lyrics, ["sa", "-", "ga", "ma", "P", "D", "N", "S\u0307"]);
  assert.deepEqual(schedule[0].displayLyrics, ["sa", "-", "ga", "ma", "P", "D", "N", "S\u0307"]);
});

test("separate subnotes field aligns with notes and defaults missing entries to '-'", () => {
  const notes = parseCarnaticNotes("S R G M");
  const subnotes = parseSubnotes("- R1,G1 -");
  const schedule = buildTableSchedule(
    [{ id: 1, title: "Main", notes, lyrics: [], gamakams: [], subnotes }],
    4,
    [true, false, false, false],
    60,
  );

  assert.equal(schedule.length, 1);
  assert.deepEqual(schedule[0].subnotes, ["-", "R1,G1", "-", "-"]);
});

test("buildSectionAlignmentData matches notes length, pads with '-', truncates extras, and preserves empty fields", () => {
  const aligned = buildSectionAlignmentData({
    notes: "S R G M",
    lyrics: "sa ri",
    gamakam: "",
    subnotes: "- R1,G1 - - extra1 extra2",
  });

  assert.deepEqual(aligned.notes, ["S", "R", "G", "M"]);
  assert.deepEqual(aligned.lyrics, ["sa", "ri", "-", "-"]);
  assert.deepEqual(aligned.gamakam, []);
  assert.deepEqual(aligned.subnotes, ["-", "R1,G1", "-", "-"]);
});

test("updateAlignedSectionToken updates a single cell and pads empty rows when initialized", () => {
  assert.equal(
    updateAlignedSectionToken({
      rawValue: "",
      noteCount: 4,
      colIdx: 1,
      nextToken: "R1,G1",
      allowEmpty: true,
    }),
    "- R1,G1 - -",
  );
  assert.equal(
    updateAlignedSectionToken({
      rawValue: "",
      noteCount: 4,
      colIdx: 1,
      nextToken: "",
      allowEmpty: true,
    }),
    "",
  );
  assert.equal(
    updateAlignedSectionToken({
      rawValue: "S R G M",
      noteCount: 4,
      colIdx: 2,
      nextToken: "G3",
      allowEmpty: false,
    }),
    "S R G3 M",
  );
});

test("expandSubnotesForNote ignores empty/'-' and splits comma-separated subnotes with ';' continuations", () => {
  const plainEmpty = expandSubnotesForNote({
    note: "P",
    subnoteToken: "",
    duration: 0.8,
    startTime: 1.0,
  });
  assert.equal(plainEmpty.length, 1);
  assert.equal(plainEmpty[0].note, "P");
  assert.equal(plainEmpty[0].duration, 0.8);

  const plainDash = expandSubnotesForNote({
    note: "P",
    subnoteToken: "-",
    duration: 0.8,
    startTime: 1.0,
  });
  assert.equal(plainDash.length, 1);
  assert.equal(plainDash[0].note, "P");

  const expanded = expandSubnotesForNote({
    note: "P",
    subnoteToken: "N,S+,P,;",
    duration: 0.8,
    startTime: 1.0,
  });
  assert.equal(expanded.length, 3);
  assert.equal(expanded[0].note, "N");
  assert.ok(Math.abs(expanded[0].time - 1.0) < 1e-9);
  assert.ok(Math.abs(expanded[0].duration - 0.2) < 1e-9);

  assert.equal(expanded[1].note, "S+");
  assert.ok(Math.abs(expanded[1].time - 1.2) < 1e-9);
  assert.ok(Math.abs(expanded[1].duration - 0.2) < 1e-9);

  assert.equal(expanded[2].note, "P");
  assert.ok(Math.abs(expanded[2].time - 1.4) < 1e-9);
  assert.ok(Math.abs(expanded[2].duration - 0.4) < 1e-9);
});

test("expandSubnotesForNote supports x<ratio> multiplier syntax alongside ';' continuations", () => {
  const semicolon = expandSubnotesForNote({
    note: "G",
    subnoteToken: "R,G,;,;,;,;,;,;",
    duration: 0.8,
    startTime: 0,
  });
  const ratio = expandSubnotesForNote({
    note: "G",
    subnoteToken: "Rx1,Gx7",
    duration: 0.8,
    startTime: 0,
  });
  assert.equal(semicolon.length, 2);
  assert.equal(ratio.length, 2);
  assert.equal(ratio[0].note, "R");
  assert.equal(ratio[1].note, "G");
  assert.ok(Math.abs(ratio[0].duration - 0.1) < 1e-9);
  assert.ok(Math.abs(ratio[1].duration - 0.7) < 1e-9);
  assert.ok(Math.abs(ratio[0].duration - semicolon[0].duration) < 1e-9);
  assert.ok(Math.abs(ratio[1].duration - semicolon[1].duration) < 1e-9);

  const threeNotes = expandSubnotesForNote({
    note: "G",
    subnoteToken: "R,Gx4,R",
    duration: 0.6,
    startTime: 2.0,
  });
  assert.equal(threeNotes.length, 3);
  assert.deepEqual(threeNotes.map((n) => n.note), ["R", "G", "R"]);
  assert.ok(Math.abs(threeNotes[0].duration - 0.1) < 1e-9);
  assert.ok(Math.abs(threeNotes[1].duration - 0.4) < 1e-9);
  assert.ok(Math.abs(threeNotes[2].duration - 0.1) < 1e-9);
  assert.ok(Math.abs(threeNotes[1].time - 2.1) < 1e-9);
  assert.ok(Math.abs(threeNotes[2].time - 2.5) < 1e-9);

  const fourNotes = expandSubnotesForNote({
    note: "R",
    subnoteToken: "G,Rx2,G,Rx4",
    duration: 0.8,
    startTime: 0,
  });
  assert.deepEqual(fourNotes.map((n) => n.note), ["G", "R", "G", "R"]);
  assert.ok(Math.abs(fourNotes[0].duration - 0.1) < 1e-9);
  assert.ok(Math.abs(fourNotes[1].duration - 0.2) < 1e-9);
  assert.ok(Math.abs(fourNotes[2].duration - 0.1) < 1e-9);
  assert.ok(Math.abs(fourNotes[3].duration - 0.4) < 1e-9);
});

test("applyRagamSubnotePatterns matches patterns across octaves and shifts subnote octaves", () => {
  const { subnotes, matchCount } = applyRagamSubnotePatterns({
    notes: "D- S R G P S R G R G P G P D S+ R+ G+ R+ S+",
    existingSubnotes: "",
    patterns: [
      { notes: "S R G", subnotes: "- Sx2,G,R -" },
    ],
  });

  assert.equal(matchCount, 3);
  assert.deepEqual(subnotes.split(" "), [
    "-",        // D-
    "-",        // S
    "Sx2,G,R",  // R
    "-",        // G
    "-",        // P
    "-",        // S
    "Sx2,G,R",  // R
    "-",        // G
    "-",        // R
    "-",        // G
    "-",        // P
    "-",        // G
    "-",        // P
    "-",        // D
    "-",        // S+
    "S+x2,G+,R+", // R+
    "-",        // G+
    "-",        // R+
    "-",        // S+
  ]);

  const withContinuation = applyRagamSubnotePatterns({
    notes: "R+ S+ G+ R+ ; S+ D",
    existingSubnotes: "",
    patterns: [
      { notes: "G R ; S", subnotes: "- Gx2,Rx2,G,Rx3 - -" },
    ],
  });
  assert.equal(withContinuation.matchCount, 1);
  assert.equal(withContinuation.subnotes, "- - - G+x2,R+x2,G+,R+x3 - - -");
});

test("expandSubnotesForNoteSlots aligns subnotes to individual main-note and ';' duration slots", () => {
  // 1. Main note S, subnotes Sx1,Rx1 -> subnote plays for 1 second (0.5s S + 0.5s R)
  const test1 = expandSubnotesForNoteSlots({
    note: "S",
    slots: [{ duration: 1, subnoteToken: "Sx1,Rx1" }],
    startTime: 0,
  });
  assert.deepEqual(
    test1.map((s) => ({ note: s.note, time: s.time, duration: s.duration })),
    [
      { note: "S", time: 0, duration: 0.5 },
      { note: "R", time: 0.5, duration: 0.5 },
    ],
  );

  // 2. Main note S ;, subnotes Sx1,Rx1 - -> subnote plays only in the first second
  const test2 = expandSubnotesForNoteSlots({
    note: "S",
    slots: [
      { duration: 1, subnoteToken: "Sx1,Rx1" },
      { duration: 1, subnoteToken: "-" },
    ],
    startTime: 0,
  });
  assert.deepEqual(
    test2.map((s) => ({ note: s.note, time: s.time, duration: s.duration })),
    [
      { note: "S", time: 0, duration: 0.5 },
      { note: "R", time: 0.5, duration: 0.5 },
      { note: "S", time: 1, duration: 1 },
    ],
  );

  // 3. Main note S ; ;, subnotes Sx1,Rx1 - - -> subnote plays only in the first second
  const test3 = expandSubnotesForNoteSlots({
    note: "S",
    slots: [
      { duration: 1, subnoteToken: "Sx1,Rx1" },
      { duration: 1, subnoteToken: "-" },
      { duration: 1, subnoteToken: "-" },
    ],
    startTime: 0,
  });
  assert.deepEqual(
    test3.map((s) => ({ note: s.note, time: s.time, duration: s.duration })),
    [
      { note: "S", time: 0, duration: 0.5 },
      { note: "R", time: 0.5, duration: 0.5 },
      { note: "S", time: 1, duration: 2 },
    ],
  );

  // 4. Main note S ; ;, subnotes Sx1,Rx1 - Sx1,Rx1 -> subnotes play in 1st and 3rd seconds
  const test4 = expandSubnotesForNoteSlots({
    note: "S",
    slots: [
      { duration: 1, subnoteToken: "Sx1,Rx1" },
      { duration: 1, subnoteToken: "-" },
      { duration: 1, subnoteToken: "Sx1,Rx1" },
    ],
    startTime: 0,
  });
  assert.deepEqual(
    test4.map((s) => ({ note: s.note, time: s.time, duration: s.duration })),
    [
      { note: "S", time: 0, duration: 0.5 },
      { note: "R", time: 0.5, duration: 0.5 },
      { note: "S", time: 1, duration: 1 },
      { note: "S", time: 2, duration: 0.5 },
      { note: "R", time: 2.5, duration: 0.5 },
    ],
  );

  // 5. Main note S ; ; ;, subnotes Sx1,Rx1 - Sx1,Rx1 - -> subnotes play in 1st and 3rd seconds
  const test5 = expandSubnotesForNoteSlots({
    note: "S",
    slots: [
      { duration: 1, subnoteToken: "Sx1,Rx1" },
      { duration: 1, subnoteToken: "-" },
      { duration: 1, subnoteToken: "Sx1,Rx1" },
      { duration: 1, subnoteToken: "-" },
    ],
    startTime: 0,
  });
  assert.deepEqual(
    test5.map((s) => ({ note: s.note, time: s.time, duration: s.duration })),
    [
      { note: "S", time: 0, duration: 0.5 },
      { note: "R", time: 0.5, duration: 0.5 },
      { note: "S", time: 1, duration: 1 },
      { note: "S", time: 2, duration: 0.5 },
      { note: "R", time: 2.5, duration: 0.5 },
      { note: "S", time: 3, duration: 1 },
    ],
  );

  // 6. Main note S ; ;, subnotes - - - -> no subnotes play; main note plays for 3 seconds
  const test6 = expandSubnotesForNoteSlots({
    note: "S",
    slots: [
      { duration: 1, subnoteToken: "-" },
      { duration: 1, subnoteToken: "-" },
      { duration: 1, subnoteToken: "-" },
    ],
    startTime: 0,
  });
  assert.deepEqual(
    test6.map((s) => ({ note: s.note, time: s.time, duration: s.duration })),
    [
      { note: "S", time: 0, duration: 3 },
    ],
  );
});

test("resolveEffectiveSubnotes and updateManualSubnotesToken handle auto/manual separation and override initialization", () => {
  const notes = "S R G M P";
  const autoSubnotes = "Sx1,Rx1 Rx1,Gx1 Gx1,Mx1 Mx1,Px1 -";

  // 1. New exercise with no manual subnotes -> uses Auto_subnotes
  assert.deepEqual(
    resolveEffectiveSubnotes({ notes, autoSubnotes, manualSubnotes: "" }),
    ["Sx1,Rx1", "Rx1,Gx1", "Gx1,Mx1", "Mx1,Px1", "-"],
  );

  // 2. User enters manual subnotes for note S -> initializes other empty fields with '.'
  const manualAfterFirstEdit = updateManualSubnotesToken({
    rawManualSubnotes: "",
    noteCount: 5,
    colIdx: 0,
    nextToken: "Sx1,Gx1",
  });
  assert.equal(manualAfterFirstEdit, "Sx1,Gx1 . . . .");

  // 3. User edits note G manually -> preserves S and '.' on others
  const manualAfterSecondEdit = updateManualSubnotesToken({
    rawManualSubnotes: manualAfterFirstEdit,
    noteCount: 5,
    colIdx: 2,
    nextToken: "Gx1,Px1",
  });
  assert.equal(manualAfterSecondEdit, "Sx1,Gx1 . Gx1,Px1 . .");

  // 4, 5, 6. User disables note M with '-' -> '.' uses Auto, '-' disables, custom uses Manual
  const manualWithDisable = updateManualSubnotesToken({
    rawManualSubnotes: manualAfterSecondEdit,
    noteCount: 5,
    colIdx: 3,
    nextToken: "-",
  });
  assert.equal(manualWithDisable, "Sx1,Gx1 . Gx1,Px1 - .");
  assert.deepEqual(
    resolveEffectiveSubnotes({ notes, autoSubnotes, manualSubnotes: manualWithDisable }),
    ["Sx1,Gx1", "Rx1,Gx1", "Gx1,Px1", "-", "-"],
  );

  // 7. Regenerating Auto_subnotes updates automatic values without changing manual values
  const regeneratedAuto = "Sx1,Mx1 Rx1,Mx1 Gx1,Px1 Mx1,Dx1 Px1,Dx1";
  assert.deepEqual(
    resolveEffectiveSubnotes({
      notes,
      autoSubnotes: regeneratedAuto,
      manualSubnotes: manualWithDisable,
    }),
    ["Sx1,Gx1", "Rx1,Mx1", "Gx1,Px1", "-", "Px1,Dx1"],
  );

  // 8. buildSectionAlignmentData retains both autoSubnotes and manualSubnotes
  const aligned = buildSectionAlignmentData({
    notes,
    autoSubnotes: regeneratedAuto,
    manualSubnotes: manualWithDisable,
  });
  assert.deepEqual(aligned.autoSubnotes, ["Sx1,Mx1", "Rx1,Mx1", "Gx1,Px1", "Mx1,Dx1", "Px1,Dx1"]);
  assert.deepEqual(aligned.manualSubnotes, ["Sx1,Gx1", ".", "Gx1,Px1", "-", "."]);

  // 9. Existing exercise with legacy subnotes (no auto/manual fields) remains compatible
  assert.deepEqual(
    resolveEffectiveSubnotes({
      notes,
      autoSubnotes: "",
      manualSubnotes: "",
      legacySubnotes: "- R1,G1 - - -",
    }),
    ["-", "R1,G1", "-", "-", "-"],
  );

  // 10. Auto_subnotes is empty (and no manual/legacy) -> does not generate unintended subnotes
  assert.deepEqual(
    resolveEffectiveSubnotes({
      notes,
      autoSubnotes: "",
      manualSubnotes: "",
      legacySubnotes: "",
    }),
    [],
  );

  // 11. Reconciling manual subnotes with newly generated auto subnotes replaces matching tokens with '.'
  assert.equal(
    reconcileManualSubnotesWithAuto({
      notes,
      autoSubnotes: "Sx1,Rx1 Rx1,Gx1 Gx1,Mx1 - -",
      manualSubnotes: "Sx1,Rx1 Rx1,Px1 Gx1,Mx1 - Px1,Dx1",
    }),
    ". Rx1,Px1 . . Px1,Dx1",
  );
  assert.equal(
    reconcileManualSubnotesWithAuto({
      notes,
      autoSubnotes: "Sx1,Rx1 Rx1,Gx1 Gx1,Mx1 - -",
      manualSubnotes: "",
    }),
    "",
  );
});
