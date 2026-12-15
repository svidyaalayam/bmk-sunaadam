import test from "node:test";
import assert from "node:assert/strict";
import {
  buildSectionRows,
  buildTableSchedule,
  parseCarnaticNotes,
} from "../src/carnatic.js";

test("no-Talam sections use one note per column and are not expanded to a Talam cycle", () => {
  const notes = parseCarnaticNotes("S R G M P D");
  const section = {
    id: "arohana",
    title: "Arohana",
    noTalam: true,
    notes,
    lyrics: [],
  };

  const schedule = buildTableSchedule(
    [section],
    8,
    [true, true, true, true],
    60,
  );

  assert.equal(schedule.length, 1);
  assert.equal(schedule[0].noTalam, true);
  assert.equal(schedule[0].notesPerBeat, 1);
  assert.equal(schedule[0].repeatToCompleteTalam, false);
  assert.equal(schedule[0].duration, 6);
  assert.equal(schedule[0].talamStartTime, 0);
  assert.deepEqual(buildSectionRows(notes), [[
    ["S"], ["R"], ["G"], ["M"], ["P"], ["D"],
  ]]);

  const sequenceSchedule = buildTableSchedule(
    [{ ...section, notes: parseCarnaticNotes("S R G M P D N") }],
    8,
    [true, true, true, true],
    60,
    [{
      id: "arohana-step",
      sectionIds: ["arohana"],
      notesPerBeat: 4,
      repeatCount: 1,
    }],
  );
  assert.equal(sequenceSchedule.length, 1);
  assert.equal(sequenceSchedule[0].noTalam, true);
  assert.equal(sequenceSchedule[0].notesPerBeat, 1);
  assert.equal(buildSectionRows(sequenceSchedule[0].notes)[0].length, 7);

  const noTalamGapSchedule = buildTableSchedule(
    [{
      ...section,
      noTalam: true,
      startNotesGap: 2,
      notes: parseCarnaticNotes("S R"),
    }],
    8,
    [true, true, true, true],
    60,
  );
  assert.deepEqual(noTalamGapSchedule[0].notes, [";", ";", "S", "R"]);
});

test("no-Talam sections pause the Talam clock for later tables", () => {
  const sections = [
    { id: "intro", title: "Intro", noTalam: true, notes: parseCarnaticNotes("S R G"), lyrics: [] },
    { id: "first-talam", title: "First Talam", notes: parseCarnaticNotes("S R G M P D N S+"), lyrics: [] },
    { id: "bridge", title: "Bridge", noTalam: true, notes: parseCarnaticNotes("S R"), lyrics: [] },
    { id: "second-talam", title: "Second Talam", notes: parseCarnaticNotes("S R G M P D N S+"), lyrics: [] },
  ];

  const schedule = buildTableSchedule(
    sections,
    8,
    [true, false, false, false],
    60,
  );

  assert.deepEqual(
    schedule.map(({ tableStartTime, talamStartTime, noTalam }) => ({
      tableStartTime,
      talamStartTime,
      noTalam,
    })),
    [
      { tableStartTime: 0, talamStartTime: 0, noTalam: true },
      { tableStartTime: 3, talamStartTime: 0, noTalam: false },
      { tableStartTime: 11, talamStartTime: 8, noTalam: true },
      { tableStartTime: 13, talamStartTime: 8, noTalam: false },
    ],
  );
});

test("start-notes gaps align sections with the beginning of the Talam", () => {
  const sections = [
    {
      id: "first",
      title: "First",
      notes: parseCarnaticNotes("S R"),
      lyrics: [],
    },
    {
      id: "second",
      title: "Second",
      startNotesGap: 3,
      notes: parseCarnaticNotes("G M"),
      lyrics: [],
    },
  ];
  const sequence = [
    { id: "first-step", sectionIds: ["first"], notesPerBeat: 4, repeatCount: 1 },
    { id: "second-step", sectionIds: ["second"], notesPerBeat: 4, repeatCount: 2 },
  ];

  const playbackSchedule = buildTableSchedule(
    sections,
    8,
    [true, true, true, true],
    60,
    sequence,
    1,
    true,
    false,
  );

  const displaySchedule = buildTableSchedule(
    sections,
    8,
    [true, true, true, true],
    60,
    sequence,
    1,
    false,
    false,
  );

  assert.equal(playbackSchedule.length, 3);
  assert.deepEqual(playbackSchedule[0].notes, ["S", "R"]);
  assert.deepEqual(playbackSchedule[1].notes, [";", "G", "M"]);
  assert.deepEqual(playbackSchedule[1].nonRepeatingNoteIndices, [0]);
  assert.deepEqual(playbackSchedule[2].notes, ["G", "M"]);
  assert.deepEqual(playbackSchedule[2].nonRepeatingNoteIndices, []);
  assert.deepEqual(displaySchedule[1].notes, [";", "G", "M"]);
  assert.deepEqual(displaySchedule[1].displayNotes, [";", ";", ";", "G", "M"]);
  assert.deepEqual(displaySchedule[1].displayNonRepeatingNoteIndices, [0, 1, 2]);
  assert.deepEqual(displaySchedule[1].audioToDisplayNoteIndices, [0, 3, 4]);
  assert.equal(displaySchedule[1].repeatCount, 2);

  const standaloneSchedule = buildTableSchedule(
    sections,
    8,
    [true, true, true, true],
    60,
    [{ id: "standalone-second", sectionIds: ["second"], notesPerBeat: 4 }],
    1,
    true,
    false,
  );
  assert.deepEqual(standaloneSchedule[0].notes, [";", ";", ";", "G", "M"]);
});

test("start gaps are not added after the section has passed its requested Talam position", () => {
  const sections = [
    { id: "first", title: "First", notes: parseCarnaticNotes("S R G"), lyrics: [] },
    {
      id: "second",
      title: "Second",
      startNotesGap: 2,
      notes: parseCarnaticNotes("M P"),
      lyrics: [],
    },
  ];
  const schedule = buildTableSchedule(
    sections,
    2,
    [true, true, true, true],
    60,
    [
      { id: "first-step", sectionIds: ["first"], notesPerBeat: 2 },
      { id: "second-step", sectionIds: ["second"], notesPerBeat: 2 },
    ],
    1,
    true,
    true,
  );

  assert.deepEqual(schedule[1].notes, ["M", "P"]);
});

test("buildTableSchedule preserves section descriptions without playback sequence", () => {
  const sections = [
    {
      id: "sec-1",
      title: "Pallavi",
      description: "First speed pallavi section.",
      notes: parseCarnaticNotes("S R G M P D N S+"),
      lyrics: [],
    },
    {
      id: "sec-2",
      title: "Charanam",
      description: "Charanam section instructions.",
      notes: parseCarnaticNotes("S+ N D P M G R S"),
      lyrics: [],
    },
  ];

  const schedule = buildTableSchedule(sections, 8, [true, false, false, false], 60);
  assert.equal(schedule.length, 2);
  assert.equal(schedule[0].section.title, "Pallavi");
  assert.equal(schedule[0].section.description, "First speed pallavi section.");
  assert.equal(schedule[1].section.title, "Charanam");
  assert.equal(schedule[1].section.description, "Charanam section instructions.");
});

test("buildTableSchedule preserves section descriptions with playback sequence", () => {
  const firstRagamIntervals = { S: 0, R: 1, G: 4, M: 5, P: 7, D: 8, N: 11 };
  const secondRagamIntervals = { S: 0, R: 2, G: 4, M: 5, P: 7, D: 9, N: 11 };
  const sections = [
    {
      id: "sec-1",
      title: "Charanam-1",
      description: "Charanam 1 explanation.",
      swaraIntervals: firstRagamIntervals,
      notes: parseCarnaticNotes("S R G M P D N S+"),
      lyrics: [],
    },
    {
      id: "sec-2",
      title: "Charanam-2",
      description: "Charanam 2 explanation.",
      swaraIntervals: secondRagamIntervals,
      notes: parseCarnaticNotes("S+ N D P M G R S"),
      lyrics: [],
    },
  ];

  const playbackSequence = [
    {
      id: "part-1",
      name: "Charanam-1 (1st Speed)",
      sectionIds: ["sec-1"],
      notesPerBeat: 1,
      repeatCount: 1,
    },
    {
      id: "part-2",
      name: "Charanam-2 (1st Speed)",
      sectionIds: ["sec-2"],
      notesPerBeat: 1,
      repeatCount: 1,
    },
  ];

  const schedule = buildTableSchedule(
    sections,
    8,
    [true, true, true, true],
    60,
    playbackSequence,
  );

  assert.equal(schedule.length, 2);
  assert.equal(schedule[0].section.title, "Charanam-1 (1st Speed)");
  assert.equal(schedule[0].section.description, "Charanam 1 explanation.");
  assert.deepEqual(schedule[0].section.swaraIntervals, firstRagamIntervals);
  assert.equal(schedule[1].section.title, "Charanam-2 (1st Speed)");
  assert.equal(schedule[1].section.description, "Charanam 2 explanation.");
  assert.deepEqual(schedule[1].section.swaraIntervals, secondRagamIntervals);

  const combinedSchedule = buildTableSchedule(
    sections,
    8,
    [true, true, true, true],
    60,
    [{
      id: "combined",
      sectionIds: ["sec-1", "sec-2"],
      notesPerBeat: 1,
      repeatCount: 1,
    }],
  );
  assert.deepEqual(combinedSchedule[0].noteSwaraIntervals, [
    ...sections[0].notes.map(() => firstRagamIntervals),
    ...sections[1].notes.map(() => secondRagamIntervals),
  ]);
});

test("sections with and without description are properly distinguishable", () => {
  const sections = [
    { id: "1", title: "Pallavi", description: "Learn carefully", notes: [] },
    { id: "2", title: "Anupallavi", description: "", notes: [] },
    { id: "3", title: "Charanam", description: "   ", notes: [] },
  ];

  const withDesc = sections.filter((s) => Boolean(s.description?.trim()));
  assert.equal(withDesc.length, 1);
  assert.equal(withDesc[0].title, "Pallavi");
  assert.equal(withDesc[0].description, "Learn carefully");
});
