import test from "node:test";
import assert from "node:assert/strict";
import {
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
