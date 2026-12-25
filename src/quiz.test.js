import test from "node:test";
import assert from "node:assert/strict";
import { resolveBeatImageNumber } from "./carnatic.js";
import { ALL_MELAKARTAS } from "./melakartaData.js";
import {
  createNoteQuizQuestion,
  createRagamQuizQuestion,
  evaluateQuizAnswer,
  getMelakartaNoteChoices,
  getNotePlaybackSequence,
  getRagamSequence,
  MAX_WRONG_ANSWERS,
  NOTE_QUIZ_CHOICES,
} from "./quiz.js";
import {
  createTalamQuizQuestion,
  formatAngaSymbols,
  getTalamAnimationFrame,
  TALAM_JATHIS,
  TALAM_QUIZ_QUESTIONS,
} from "./talamQuiz.js";

test("note quiz includes each requested swara position once", () => {
  assert.deepEqual(
    NOTE_QUIZ_CHOICES.map((choice) => choice.id),
    ["S", "R1", "R2/G1", "R3/G2", "G3", "M1", "M2", "P", "D1", "D2/N1", "D3/N2", "N3", "S+"],
  );
});

test("note quiz avoids repeating the previous answer when possible", () => {
  assert.notEqual(createNoteQuizQuestion(() => 0, "S").id, "S");
});

test("each Melakarta enables exactly its eight swara pitch positions", () => {
  for (const melakarta of ALL_MELAKARTAS) {
    const choices = getMelakartaNoteChoices(melakarta);
    assert.equal(choices.length, 8, melakarta.name);
    assert.ok(choices.some((choice) => choice.id === "S"), melakarta.name);
    assert.ok(choices.some((choice) => choice.id === "S+"), melakarta.name);
  }
});

test("Melakarta note questions are selected only from the allowed swaras", () => {
  const melakarta = ALL_MELAKARTAS[64];
  const availableChoices = getMelakartaNoteChoices(melakarta);

  for (let index = 0; index < 8; index += 1) {
    const question = createNoteQuizQuestion(() => index / 8, null, availableChoices);
    assert.ok(availableChoices.some((choice) => choice.id === question.id));
  }
});

test("note playback can include Sa before the selected note", () => {
  assert.deepEqual(getNotePlaybackSequence("R2", "with-sa"), ["S", "R2"]);
  assert.deepEqual(getNotePlaybackSequence("R2", "individual"), ["R2"]);
});

test("quiz awards a mark for a correct answer before the three-wrong-answer limit", () => {
  const result = evaluateQuizAnswer("R1", "R1", 2);

  assert.equal(result.earnedMark, true);
  assert.equal(result.roundComplete, true);
  assert.equal(result.wrongAnswers, 2);
});

test("quiz ends without a mark on the third wrong answer", () => {
  let result = evaluateQuizAnswer("R1", "S", 0);
  assert.equal(result.roundComplete, false);

  result = evaluateQuizAnswer("R1", "G3", result.wrongAnswers);
  assert.equal(result.roundComplete, false);

  result = evaluateQuizAnswer("R1", "P", result.wrongAnswers);
  assert.equal(result.wrongAnswers, MAX_WRONG_ANSWERS);
  assert.equal(result.roundComplete, true);
  assert.equal(result.earnedMark, false);
});

test("ragam quiz builds a playable question with four distinct choices", () => {
  const ragams = ["Kalyani", "Mohanam", "Hamsadhwani", "Bhairavi"].map((name, id) => ({
    id,
    name,
    arohanam: "S R2 G3 M2 P D2 N3 S+",
    avarohanam: "S+ N3 D2 P M2 G3 R2 S",
  }));
  const question = createRagamQuizQuestion(ragams, () => 0.5);

  assert.equal(question.choices.length, 4);
  assert.equal(new Set(question.choices.map((ragam) => ragam.id)).size, 4);
  assert.ok(question.choices.some((ragam) => ragam.id === question.answer.id));
  assert.deepEqual(getRagamSequence(question.answer).slice(0, 3), ["S", "R2", "G3"]);
});

test("ragam quiz reports when fewer than four valid choices are available", () => {
  assert.throws(
    () => createRagamQuizQuestion([{ id: 1, name: "Kalyani", arohanam: "S R2 G3" }]),
    /At least four playable ragams/,
  );
});

test("Talam quiz generates all 35 jathi and sapta-tala combinations", () => {
  assert.equal(TALAM_JATHIS.length, 5);
  assert.equal(TALAM_QUIZ_QUESTIONS.length, 35);
  assert.equal(new Set(TALAM_QUIZ_QUESTIONS.map((question) => question.id)).size, 35);
  assert.ok(TALAM_QUIZ_QUESTIONS.every((question) => (
    question.beats === question.beatNumbers.length
      && question.beats === question.beatGroups.reduce((total, group) => total + group, 0)
  )));
  assert.deepEqual(
    TALAM_QUIZ_QUESTIONS
      .filter((question) => question.jathiId === "tisra")
      .map((question) => [question.talamId, question.beats]),
    [
      ["dhruva", 11],
      ["matya", 8],
      ["rupaka", 5],
      ["jhampa", 6],
      ["triputa", 7],
      ["ata", 10],
      ["eka", 3],
    ],
  );
});

test("Talam quiz questions use the available hand images for each anga", () => {
  for (const question of TALAM_QUIZ_QUESTIONS) {
    assert.ok(question.beatNumbers.every((number) => number >= 0 && number <= 6));
    assert.ok(question.beatGroups.every((group) => group > 0));
  }
  assert.deepEqual(
    TALAM_QUIZ_QUESTIONS.find((question) => question.id === "triputa-chaturasra").beatNumbers,
    [0, 1, 2, 3, 0, 6, 0, 6],
  );
  assert.deepEqual(
    TALAM_QUIZ_QUESTIONS.find((question) => question.id === "rupaka-chaturasra").beatNumbers,
    [0, 6, 0, 1, 2, 3],
  );
  assert.deepEqual(TALAM_QUIZ_QUESTIONS.find((question) => question.id === "dhruva-tisra").beatNumbers, [
    0, 1, 2, 0, 6, 0, 1, 2, 0, 1, 2,
  ]);
});

test("Talam quiz question selection avoids repeating the previous question", () => {
  const firstQuestion = createTalamQuizQuestion(() => 0);
  const nextQuestion = createTalamQuizQuestion(() => 0, firstQuestion.id);

  assert.notEqual(nextQuestion.id, firstQuestion.id);
});

test("Talam anga patterns display their standard symbols", () => {
  assert.equal(formatAngaSymbols(["laghu", "drutam", "drutam"]), "I O O");
  assert.equal(formatAngaSymbols(["laghu", "anudrutam", "drutam"]), "I U O");
  assert.throws(() => formatAngaSymbols(["unknown"]), /Unsupported Talam anga/);
});

test("Talam animation displays the count, wraps, and lifts the hand before changing", () => {
  const question = TALAM_QUIZ_QUESTIONS.find((item) => item.id === "eka-tisra");

  assert.deepEqual(getTalamAnimationFrame(question, 0), {
    beatIndex: 0,
    beatCount: 1,
    totalBeats: 3,
    progress: 0,
    imageNumber: 0,
  });
  assert.equal(getTalamAnimationFrame(question, 630).imageNumber, 9);
  assert.equal(getTalamAnimationFrame(question, 700).beatCount, 2);
  assert.equal(getTalamAnimationFrame(question, 2100).beatCount, 1);
});

test("resolveBeatImageNumber and Talam animation hold the previous image and skip lift on -1 beats", () => {
  const beatNumbers = [0, -1, 6, -1];

  // Beat 0 (0) -> next beat is -1, so do not lift at progress >= 0.9
  assert.equal(resolveBeatImageNumber(beatNumbers, 0, 0), 0);
  assert.equal(resolveBeatImageNumber(beatNumbers, 0, 0.95), 0);

  // Beat 1 (-1) -> holds beat 0's image (0); next beat is 6, so lift (9) at progress >= 0.9
  assert.equal(resolveBeatImageNumber(beatNumbers, 1, 0.2), 0);
  assert.equal(resolveBeatImageNumber(beatNumbers, 1, 0.95), 9);

  // Beat 2 (6) -> next beat is -1, so stay on 6
  assert.equal(resolveBeatImageNumber(beatNumbers, 2, 0.95), 6);

  // Beat 3 (-1) -> holds 6; wraps to beat 0 (0), so lift (9) at progress >= 0.9
  assert.equal(resolveBeatImageNumber(beatNumbers, 3, 0.1), 6);
  assert.equal(resolveBeatImageNumber(beatNumbers, 3, 0.95), 9);

  // All -1 fallback stays on 0 and never lifts
  assert.equal(resolveBeatImageNumber([-1, -1], 0, 0.95), 0);

  // Works through getTalamAnimationFrame as well
  const customQuestion = { beatNumbers };
  assert.equal(getTalamAnimationFrame(customQuestion, 630).imageNumber, 0);
  assert.equal(getTalamAnimationFrame(customQuestion, 700).imageNumber, 0);
  assert.equal(getTalamAnimationFrame(customQuestion, 1330).imageNumber, 9);
  assert.equal(getTalamAnimationFrame(customQuestion, 1400).imageNumber, 6);
});
