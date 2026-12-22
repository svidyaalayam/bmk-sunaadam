import test from "node:test";
import assert from "node:assert/strict";
import {
  buildDefaultRagamPlayback,
  buildTableSchedule,
  resolveExerciseDefaultBpm,
} from "../src/carnatic.js";

test("exercise BPM defaults to 40 when unset and uses valid exercise defaults", () => {
  assert.equal(resolveExerciseDefaultBpm(null), 40);
  assert.equal(resolveExerciseDefaultBpm(undefined), 40);
  assert.equal(resolveExerciseDefaultBpm(85), 85);
  assert.equal(resolveExerciseDefaultBpm(301), 40);
});

test("playback part text is carried to its scheduled table", () => {
  const [table] = buildTableSchedule(
    [{
      id: "pallavi",
      title: "Pallavi",
      notes: ["S", "R"],
      lyrics: [],
    }],
    8,
    [true, true, true, true],
    40,
    [{
      id: "part-step-1",
      sectionIds: ["pallavi"],
      notesPerBeat: 1,
      textAboveTable: "Sing slowly",
      textBelowTable: "Repeat three times",
    }],
  );

  assert.equal(table.textAboveTable, "Sing slowly");
  assert.equal(table.textBelowTable, "Repeat three times");
});

test("playback sequence entries can share a part while using their own BPM", () => {
  const schedule = buildTableSchedule(
    [
      { id: "aro-40", title: "Arohanam", notes: ["S", "R"], noTalam: true },
      { id: "ava-80", title: "Avarohanam", notes: ["R", "S"], noTalam: true },
    ],
    8,
    [true, true, true, true],
    120,
    [
      {
        id: "ragam-40",
        partKey: "default-ragam",
        sectionIds: ["aro-40"],
        bpm: 40,
        isDefaultRagamPart: true,
      },
      {
        id: "ragam-80",
        partKey: "default-ragam",
        sectionIds: ["ava-80"],
        bpm: 80,
        isDefaultRagamPart: true,
      },
    ],
  );

  assert.deepEqual(schedule.map(({ bpm, partKey, isDefaultRagamPart }) => (
    { bpm, partKey, isDefaultRagamPart }
  )), [
    { bpm: 40, partKey: "default-ragam", isDefaultRagamPart: true },
    { bpm: 80, partKey: "default-ragam", isDefaultRagamPart: true },
  ]);
  assert.equal(schedule[0].duration, schedule[1].duration * 2);
});

test("locked-Ragam playback creates both scales at all four tempos with matching subnotes", () => {
  const playback = buildDefaultRagamPlayback({
    id: 7,
    name: "Test Ragam",
    arohanam: "S R G",
    avarohanam: "G R S",
    arohanamSubnotes40Bpm: "Sx2 . .",
    avarohanamSubnotes160Bpm: ". . Sx3",
    swaraIntervals: { S: 0, R: 2, G: 4 },
  });

  assert.equal(playback.sections.length, 8);
  assert.ok(playback.sections.every((sec) => sec.noTalam === true));
  assert.deepEqual(playback.sequence.map((step) => step.bpm), [40, 80, 120, 160]);
  assert.equal(new Set(playback.sequence.map((step) => step.partKey)).size, 1);
  assert.equal(playback.sections[0].title, "Arohanam");
  assert.deepEqual(playback.sections[0].subnotes, ["Sx2", "-", "-"]);
  assert.equal(playback.sections[7].title, "Avarohanam");
  assert.deepEqual(playback.sections[7].subnotes, ["-", "-", "Sx3"]);

  const schedule = buildTableSchedule(
    playback.sections,
    8,
    [true, true, true, true],
    120,
    playback.sequence,
  );
  assert.deepEqual(schedule.map((table) => [table.noTalam, table.bpm, table.displaySections?.length]), [
    [true, 40, 2],
    [true, 80, 2],
    [true, 120, 2],
    [true, 160, 2],
  ]);
  assert.equal(schedule[0].subnotes[0], "Sx2");
});
