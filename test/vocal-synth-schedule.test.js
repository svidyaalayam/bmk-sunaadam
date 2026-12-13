import assert from "node:assert/strict";
import test from "node:test";
import {
  alignLyricsToTalamRows,
  buildTalamRows,
  parseCarnaticNotes,
  parseLyrics,
} from "../src/carnatic.js";
import { scheduleToCompositionJson } from "../src/vocalSynthSchedule.js";

test("lyrics cells follow half-note note cells", () => {
  const notes = parseCarnaticNotes(
    "S+ ;* R+* N ;* S+* D ;* N* P ;* D* M ;* P* M ;* G* M ;* P* D ;* N*",
  );
  const lyrics = parseLyrics(
    "Sa - mba vi - ma no - ha raa - pa raa - tpa raa - kru paa - ka raa - shri",
  );
  const noteRows = buildTalamRows(notes, 8, 2);
  const lyricRows = alignLyricsToTalamRows(noteRows, notes, lyrics, 8, 2);

  assert.deepEqual(noteRows[0][0], ["S+", ";*", "R+*"]);
  assert.deepEqual(lyricRows[0][0], ["Sa", "-", "mba"]);
});

test("vocal synth schedule pairs half-note lyrics with their note durations", () => {
  const composition = scheduleToCompositionJson({
    schedule: [{
      displayNotes: ["S", ";*", "R*", "G", "P"],
      displayLyrics: ["Ra", "-", "ra", "ve", "nu", "ignored"],
      beats: 8,
      notesPerBeat: 1,
      repeatToCompleteTalam: true,
      section: { title: "Main" },
    }],
  });
  const section = composition.sections[0];

  assert.deepEqual(section.notes.split(" "), ["S", ";*", "R*", "G", "P", "S", ";*", "R*", "G", "P"]);
  assert.deepEqual(section.lyrics.split(" "), [
    "Ra", "-", "ra", "ve", "nu",
    "Ra", "-", "ra", "ve", "nu",
  ]);
});

test("vocal synth schedule pads missing lyrics and ignores extras", () => {
  const shortLyrics = scheduleToCompositionJson({
    schedule: [{
      displayNotes: ["S", "R", "G"],
      displayLyrics: ["Ra"],
      noTalam: true,
      section: { title: "Short" },
    }],
  });
  const extraLyrics = scheduleToCompositionJson({
    schedule: [{
      displayNotes: ["S", "R", "G"],
      displayLyrics: ["Ra", "extra", "ignored", "also-ignored"],
      noTalam: true,
      section: { title: "Main" },
    }],
  });

  assert.equal(shortLyrics.sections[0].lyrics, "Ra - -");
  assert.equal(extraLyrics.sections[0].lyrics, "Ra extra ignored");
});
