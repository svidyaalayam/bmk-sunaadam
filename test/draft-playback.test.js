import assert from "node:assert/strict";
import test from "node:test";
import { buildDraftPlaybackEvents } from "../src/carnatic.js";

test("buildDraftPlaybackEvents builds timed events for all draft notes", () => {
  const result = buildDraftPlaybackEvents({
    notes: "S R ; G",
    bpm: 60,
  });

  assert.equal(result.parsedNoteCount, 4);
  assert.equal(result.events.length, 3);
  assert.equal(result.events[0].note, "S");
  assert.equal(result.events[0].time, 0);
  assert.equal(result.events[0].duration, 1);

  assert.equal(result.events[1].note, "R");
  assert.equal(result.events[1].time, 1);
  assert.equal(result.events[1].duration, 2);

  assert.equal(result.events[2].note, "G");
  assert.equal(result.events[2].time, 3);
  assert.equal(result.events[2].duration, 1);
  assert.equal(result.totalDuration, 4);
});

test("buildDraftPlaybackEvents slices a few notes from startNoteIndex with noteCount and preserves aligned subnotes", () => {
  const result = buildDraftPlaybackEvents({
    notes: "S R G M P D",
    autoSubnotes: "- S,R G,M - - -",
    manualSubnotes: ". . R,G . . .",
    bpm: 120,
    startNoteIndex: 1,
    noteCount: 2,
  });

  assert.equal(result.startNoteIndex, 1);
  assert.equal(result.endNoteIndex, 3);
  assert.equal(result.events.length, 2);
  assert.equal(result.events[0].sourceNoteIndex, 1);
  assert.equal(result.events[0].note, "S");
  assert.equal(result.events[0].legatoNotes.length, 1);
  assert.equal(result.events[0].legatoNotes[0].note, "R");

  assert.equal(result.events[1].sourceNoteIndex, 2);
  assert.equal(result.events[1].note, "R");
  assert.equal(result.events[1].legatoNotes.length, 1);
  assert.equal(result.events[1].legatoNotes[0].note, "G");
});

test("buildDraftPlaybackEvents merges '-' lyric continuations into a single legato phrase like CarnaticPage", () => {
  const result = buildDraftPlaybackEvents({
    notes: "S R G M",
    lyrics: "pa - - ma",
    bpm: 60,
    gayakiStyle: true,
  });

  assert.equal(result.highlightSlots.length, 4);
  assert.equal(result.events.length, 2);

  assert.equal(result.events[0].note, "S");
  assert.equal(result.events[0].time, 0);
  assert.equal(result.events[0].duration, 3);
  assert.equal(result.events[0].legatoNotes.length, 2);
  assert.equal(result.events[0].legatoNotes[0].note, "R");
  assert.equal(result.events[0].legatoNotes[0].offsetSec, 1);
  assert.equal(result.events[0].legatoNotes[1].note, "G");
  assert.equal(result.events[0].legatoNotes[1].offsetSec, 2);

  assert.equal(result.events[1].note, "M");
  assert.equal(result.events[1].time, 3);
  assert.equal(result.events[1].duration, 1);
});

test("buildDraftPlaybackEvents slices by inclusive endNoteIndex for start/end column selection", () => {
  const result = buildDraftPlaybackEvents({
    notes: "S R G M P D N S+",
    bpm: 60,
    startNoteIndex: 2,
    endNoteIndex: 4,
  });

  assert.equal(result.startNoteIndex, 2);
  assert.equal(result.endNoteIndex, 5);
  assert.deepEqual(
    result.events.map((ev) => ev.note),
    ["G", "M", "P"],
  );
  assert.equal(result.totalDuration, 3);
});
