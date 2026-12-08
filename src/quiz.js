import { parseCarnaticNotes } from "./carnatic.js";

export const NOTE_QUIZ_CHOICES = [
  { id: "S", label: "S", audioNote: "S", semitone: 0 },
  { id: "R1", label: "R1", audioNote: "R1", semitone: 1 },
  { id: "R2/G1", label: "R2 / G1", audioNote: "R2", semitone: 2 },
  { id: "R3/G2", label: "R3 / G2", audioNote: "R3", semitone: 3 },
  { id: "G3", label: "G3", audioNote: "G3", semitone: 4 },
  { id: "M1", label: "M1", audioNote: "M1", semitone: 5 },
  { id: "M2", label: "M2", audioNote: "M2", semitone: 6 },
  { id: "P", label: "P", audioNote: "P", semitone: 7 },
  { id: "D1", label: "D1", audioNote: "D1", semitone: 8 },
  { id: "D2/N1", label: "D2 / N1", audioNote: "D2", semitone: 9 },
  { id: "D3/N2", label: "D3 / N2", audioNote: "D3", semitone: 10 },
  { id: "N3", label: "N3", audioNote: "N3", semitone: 11 },
  { id: "S+", label: "S (upper)", audioNote: "S+", semitone: 12 },
];

export const MAX_WRONG_ANSWERS = 3;

function randomIndex(length, random) {
  return Math.min(length - 1, Math.max(0, Math.floor(random() * length)));
}

export function evaluateQuizAnswer(correctId, selectedId, wrongAnswers) {
  if (selectedId === correctId) {
    return { correct: true, wrongAnswers, roundComplete: true, earnedMark: true };
  }
  const nextWrongAnswers = wrongAnswers + 1;
  return {
    correct: false,
    wrongAnswers: nextWrongAnswers,
    roundComplete: nextWrongAnswers >= MAX_WRONG_ANSWERS,
    earnedMark: false,
  };
}

export function getMelakartaNoteChoices(melakarta) {
  if (!melakarta?.intervals) return [];
  const allowedSemitones = new Set(
    Object.values(melakarta.intervals).map((semitone) => semitone % 12),
  );
  return NOTE_QUIZ_CHOICES.filter((choice) => allowedSemitones.has(choice.semitone % 12));
}

export function createNoteQuizQuestion(
  random = Math.random,
  previousId = null,
  availableChoices = NOTE_QUIZ_CHOICES,
) {
  const choices = availableChoices.filter((choice) => choice.id !== previousId);
  if (!choices.length) throw new Error("No note choices are available for this quiz.");
  return choices[randomIndex(choices.length, random)];
}

export function getNotePlaybackSequence(note, mode = "individual") {
  return mode === "with-sa" ? ["S", note] : [note];
}

export function getRagamSequence(ragam) {
  return [
    ...parseCarnaticNotes(ragam?.arohanam || ""),
    ...parseCarnaticNotes(ragam?.avarohanam || ""),
  ].filter((note) => note !== ";");
}

function getRagamId(ragam) {
  return String(ragam?.id ?? ragam?.name ?? "");
}

export function createRagamQuizQuestion(ragams, random = Math.random, previousId = null) {
  const candidates = ragams.filter(
    (ragam) => ragam?.name && getRagamSequence(ragam).length > 0,
  );
  if (candidates.length < 4) {
    throw new Error("At least four playable ragams are required for this quiz.");
  }

  const targetPool = candidates.filter((ragam) => getRagamId(ragam) !== previousId);
  const target = targetPool[randomIndex(targetPool.length, random)];
  const distractors = candidates.filter((ragam) => getRagamId(ragam) !== getRagamId(target));

  for (let index = distractors.length - 1; index > 0; index -= 1) {
    const swapIndex = randomIndex(index + 1, random);
    [distractors[index], distractors[swapIndex]] = [distractors[swapIndex], distractors[index]];
  }

  const choices = [target, ...distractors.slice(0, 3)];
  for (let index = choices.length - 1; index > 0; index -= 1) {
    const swapIndex = randomIndex(index + 1, random);
    [choices[index], choices[swapIndex]] = [choices[swapIndex], choices[index]];
  }

  return {
    answer: target,
    choices,
  };
}
