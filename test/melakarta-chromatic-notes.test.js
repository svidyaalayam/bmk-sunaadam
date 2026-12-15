import assert from "node:assert/strict";
import test from "node:test";
import { getMelakartaChromaticNotes } from "../src/melakartaData.js";

test("melakarta chromatic positions contain seven swaras and empty intervening slots", () => {
  assert.deepEqual(getMelakartaChromaticNotes(15), [
    "S", "R1", "", "", "G3", "M1", "", "P", "D1", "", "", "N3",
  ]);
});

test("melakarta chromatic positions update for the selected melakarta", () => {
  assert.deepEqual(getMelakartaChromaticNotes(29), [
    "S", "", "R2", "", "G3", "M1", "", "P", "", "D2", "", "N3",
  ]);
});

test("invalid melakarta numbers do not produce a default scale", () => {
  assert.equal(getMelakartaChromaticNotes(0), null);
});
