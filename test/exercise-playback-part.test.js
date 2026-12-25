import test from "node:test";
import assert from "node:assert/strict";
import {
  buildDefaultRagamPlayback,
  buildTableSchedule,
  parseCarnaticNotes,
  resolveExerciseDefaultBpm,
  resolveRepeatDisplayNoteIndex,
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

test("repeat pass maps audio indices onto original display table without dropping start-notes gap", () => {
  const sections = [{
    id: 1,
    title: "Pallavi",
    notes: parseCarnaticNotes("S+ ; S+* N* P G R ;* S* ; S S ;* R* ; R G ;* G* ;"),
    startNotesGap: 3,
    noTalam: false,
  }];
  const sequence = [{
    id: "p1",
    partKey: "part-1",
    sectionIds: [1],
    notesPerBeat: 2,
    repeatCount: 2,
  }];

  const expanded = buildTableSchedule(sections, 8, [true, true, true, true], 60, sequence, 1, true);
  assert.equal(expanded.length, 2);
  const pass1 = expanded[0];
  const pass2 = expanded[1];

  // Pass 1 display table starts with 3 ';' gap markers; pass 2 audio has no gap.
  assert.deepEqual(pass1.displayNotes.slice(0, 4), [";", ";", ";", "S+"]);
  assert.equal(pass2.notes[0], "S+");
  assert.deepEqual(pass2.nonRepeatingNoteIndices, []);

  // Pass 2 noteIndex 0 ('S+') must map to index 3 ('S+') on pass 1's preserved display table.
  assert.equal(
    resolveRepeatDisplayNoteIndex({
      noteIndex: 0,
      notes: pass1.displayNotes,
      nonRepeatingNoteIndices: pass1.displayNonRepeatingNoteIndices,
      activePlaybackNotes: pass2.notes,
      activePlaybackNonRepeatingNoteIndices: pass2.nonRepeatingNoteIndices,
      audioToDisplayNoteIndices: pass2.audioToDisplayNoteIndices,
      useOriginalDisplayTable: true,
    }),
    3,
  );
});

test("second playback part first pass maps audio indices onto its display table when phase skips gap", () => {
  const sections = [
    {
      id: 1,
      title: "Section 1",
      notes: parseCarnaticNotes("S+ ; S+* N* P G R ;* S* ; S S ;* R* ; R G ;* G* ;"),
      startNotesGap: 3,
      noTalam: false,
    },
    {
      id: 2,
      title: "Section 2",
      notes: parseCarnaticNotes("S+ ; S+* N* P G R ;* S* ; S S ;* R* ; R G ;* G* ;"),
      startNotesGap: 3,
      noTalam: false,
    },
  ];
  const sequence = [
    { id: "p1", partKey: "part-1", sectionIds: [1], notesPerBeat: 2, repeatCount: 1 },
    { id: "p2", partKey: "part-2", sectionIds: [2], notesPerBeat: 2, repeatCount: 2 },
  ];

  const displaySchedule = buildTableSchedule(sections, 8, [true, true, true, true], 60, sequence, 1, false, true, false, [], {}, false);
  const playbackSchedule = buildTableSchedule(sections, 8, [true, true, true, true], 60, sequence, 1, true, true, false, [], {}, true);

  const part2Display = displaySchedule[1];
  const part2Pass1 = playbackSchedule[1];

  // Display table for Playback-2 starts with 3 ';' gap markers
  assert.deepEqual(part2Display.displayNotes.slice(0, 4), [";", ";", ";", "S+"]);
  // Playback-2's 1st pass audio starts directly on S+ because phase from Playback-1 already covers the gap
  assert.equal(part2Pass1.notes[0], "S+");
  assert.deepEqual(part2Pass1.nonRepeatingNoteIndices, []);
  // Playback-2's 1st pass starts at Talam phase = 12 units (4th position, Beat 2 in 2-notes/beat),
  // so Talam beat hand and bell stay aligned to the 4th position rather than resetting to Beat 1.
  assert.equal(playbackSchedule[0].startPhaseUnits, 0);
  assert.equal(part2Pass1.startPhaseUnits, 12);
  assert.equal(playbackSchedule[2].startPhaseUnits, 12);

  // Even on Playback-2's 1st pass, audio noteIndex 0 ('S+') must map to display index 3 ('S+')
  assert.equal(
    resolveRepeatDisplayNoteIndex({
      noteIndex: 0,
      notes: part2Display.displayNotes,
      nonRepeatingNoteIndices: part2Display.displayNonRepeatingNoteIndices,
      activePlaybackNotes: part2Pass1.notes,
      activePlaybackNonRepeatingNoteIndices: part2Pass1.nonRepeatingNoteIndices,
      audioToDisplayNoteIndices: part2Pass1.audioToDisplayNoteIndices,
      useOriginalDisplayTable: true,
    }),
    3,
  );
});
