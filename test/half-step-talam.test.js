import test from "node:test";
import assert from "node:assert/strict";
import { buildTableSchedule, buildTalamRows, parseCarnaticNotes } from "../src/carnatic.js";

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
