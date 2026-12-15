import test from "node:test";
import assert from "node:assert/strict";
import {
  buildTableSchedule,
  buildTalamRows,
  getTalamPhaseAfterSchedule,
  parseCarnaticNotes,
} from "../src/carnatic.js";

function buildGapSchedule(sections, initialPhaseState = {}, showActualGapMarkers = false) {
  const playbackSequence = sections.map((section, index) => ({
    id: `step-${index}`,
    sectionId: section.id,
    notesPerBeat: 2,
    repeatCount: 1,
  }));
  return buildTableSchedule(
    sections,
    4,
    [true, true, true, true],
    60,
    playbackSequence,
    1,
    true,
    false,
    false,
    [],
    initialPhaseState,
    showActualGapMarkers,
  );
}

test("startNotesGap supports 0.5 multiples using half-note gap markers", () => {
  const sections = [
    { id: 1, notes: parseCarnaticNotes("P* D* S+ ;"), startNotesGap: 0.5 },
    { id: 2, notes: parseCarnaticNotes("S R G M"), startNotesGap: 1.5 },
  ];
  const playbackSequence = [
    { id: "s1", sectionId: 1, notesPerBeat: 2, repeatCount: 1 },
    { id: "s2", sectionId: 2, notesPerBeat: 2, repeatCount: 1 },
  ];

  const schedule = buildTableSchedule(
    sections,
    4,
    [true, true, true, true],
    60,
    playbackSequence,
    1,
    true,
    false,
    false,
    [],
  );

  assert.deepEqual(schedule[0].notes.slice(0, 3), [";*", "P*", "D*"]);
  assert.deepEqual(schedule[0].displayNotes.slice(0, 3), [";*", "P*", "D*"]);
  assert.deepEqual(schedule[1].displayNotes.slice(0, 4), [";", ";*", "S", "R"]);
});

test("startNotesGap subtracts the previous section remainder across a full Talam", () => {
  const schedule = buildGapSchedule([
    { id: "first", notes: parseCarnaticNotes("S S S R R R G G G") },
    { id: "second", startNotesGap: 1, notes: parseCarnaticNotes("M") },
  ]);

  assert.deepEqual(schedule[1].notes, ["M"]);
});

test("startNotesGap inserts only the fractional difference from the previous remainder", () => {
  const schedule = buildGapSchedule([
    { id: "first", notes: parseCarnaticNotes("S S S R R R G G G") },
    { id: "second", startNotesGap: 1.5, notes: parseCarnaticNotes("M") },
  ]);

  assert.deepEqual(schedule[1].notes, [";*", "M"]);
});

test("startNotesGap adds the full fractional gap when the previous remainder is zero", () => {
  const schedule = buildGapSchedule([
    { id: "first", notes: parseCarnaticNotes("S S S R R R G G") },
    { id: "second", startNotesGap: 1.5, notes: parseCarnaticNotes("M") },
  ]);

  assert.deepEqual(schedule[1].notes, [";", ";*", "M"]);
});

test("startNotesGap carries the Talam remainder when there is no playback sequence", () => {
  const sections = [
    { id: "first", notes: parseCarnaticNotes("S S S R R R G G G") },
    { id: "second", startNotesGap: 1.5, notes: parseCarnaticNotes("M") },
  ];
  const schedule = buildTableSchedule(
    sections,
    4,
    [false, true, false, false],
    60,
    [],
    1,
    false,
    false,
    false,
    [],
  );

  assert.deepEqual(schedule[1].notes, [";*", "M"]);
});

test("repeating a session starts with the previous pass's Talam remainder", () => {
  const sections = [{
    id: "session",
    startNotesGap: 1.5,
    notes: parseCarnaticNotes("S S S R R R G G G"),
  }];
  const firstPass = buildGapSchedule(sections, {}, true);
  const nextPassPhase = getTalamPhaseAfterSchedule(firstPass, 4, true);
  const secondPass = buildGapSchedule(sections, nextPassPhase, true);

  assert.deepEqual(firstPass[0].notes.slice(0, 3), [";", ";*", "S"]);
  assert.deepEqual(firstPass[0].displayNotes.slice(0, 3), [";", ";*", "S"]);
  assert.deepEqual(nextPassPhase, { sequence: 10 / 32 });
  assert.deepEqual(secondPass[0].notes, sections[0].notes);
  assert.deepEqual(secondPass[0].displayNotes, sections[0].notes);
});

test("repeat-count parts recalculate their start gap on every repetition", () => {
  const sections = [
    {
      id: "repeated",
      startNotesGap: 1,
      notes: parseCarnaticNotes("S S S R R R G"),
    },
    {
      id: "following",
      startNotesGap: 1,
      notes: parseCarnaticNotes("M"),
    },
  ];
  const schedule = buildTableSchedule(
    sections,
    4,
    [true, true, true, true],
    60,
    [
      { id: "repeat-step", sectionId: "repeated", notesPerBeat: 2, repeatCount: 2 },
      { id: "following-step", sectionId: "following", notesPerBeat: 2, repeatCount: 1 },
    ],
    1,
    true,
    false,
    false,
    [],
    {},
    true,
  );

  assert.equal(schedule.length, 3);
  assert.equal(schedule[0].notes[0], ";");
  assert.deepEqual(schedule[0].displayNotes, schedule[0].notes);
  assert.equal(schedule[1].notes[0], ";");
  assert.deepEqual(schedule[1].displayNotes, schedule[1].notes);
  assert.deepEqual(schedule[2].notes, [";", "M"]);
  assert.deepEqual(schedule[2].displayNotes, schedule[2].notes);
});

test("notesPerBeat supports 0.5 multiples in buildTalamRows and buildTableSchedule", () => {
  const rows = buildTalamRows(
    parseCarnaticNotes("S R* G M* P D*"),
    4,
    1.5,
    1,
    false,
    true,
  );
  // 1.5 notes per beat = 6 units per cell:
  // Cell 0: S (4u) + R* (2u) = 6u
  // Cell 1: G (4u) + M* (2u) = 6u
  // Cell 2: P (4u) + D* (2u) = 6u
  // Cell 3 (padded): [";", ";*"] = 6u
  assert.deepEqual(rows, [
    [
      ["S", "R*"],
      ["G", "M*"],
      ["P", "D*"],
      [";", ";*"],
    ],
  ]);

  const schedule = buildTableSchedule(
    [{ id: 1, notes: parseCarnaticNotes("S R* G M* P D*"), startNotesGap: 0 }],
    4,
    [true, true, true, true],
    60,
    [{ id: "s1", sectionId: 1, notesPerBeat: 1.5, repeatCount: 1 }],
    1,
    true,
    false,
    true,
    [],
  );
  assert.equal(schedule[0].notesPerBeat, 1.5);
  assert.equal(schedule[0].duration, 4);
});
