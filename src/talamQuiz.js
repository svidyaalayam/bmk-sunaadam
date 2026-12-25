import { resolveBeatImageNumber } from "./carnatic.js";

export const SAPTA_TALAMS = [
  { id: "dhruva", name: "Dhruva", angas: ["laghu", "drutam", "laghu", "laghu"] },
  { id: "matya", name: "Matya", angas: ["laghu", "drutam", "laghu"] },
  { id: "rupaka", name: "Rupaka", angas: ["drutam", "laghu"] },
  { id: "jhampa", name: "Jhampa", angas: ["laghu", "anudrutam", "drutam"] },
  { id: "triputa", name: "Triputa", angas: ["laghu", "drutam", "drutam"] },
  { id: "ata", name: "Ata", angas: ["laghu", "laghu", "drutam", "drutam"] },
  { id: "eka", name: "Eka", angas: ["laghu"] },
];

export const TALAM_JATHIS = [
  { id: "tisra", name: "Tisra", count: 3 },
  { id: "chaturasra", name: "Chaturasra", count: 4 },
  { id: "khanda", name: "Khanda", count: 5 },
  { id: "misra", name: "Misra", count: 7 },
  { id: "sankeerna", name: "Sankeerna", count: 9 },
];

const ANGA_SYMBOLS = {
  laghu: "I",
  drutam: "O",
  anudrutam: "U",
};

export function formatAngaSymbols(angas) {
  return angas.map((anga) => {
    const symbol = ANGA_SYMBOLS[anga];
    if (!symbol) throw new Error(`Unsupported Talam anga: ${anga}`);
    return symbol;
  }).join(" ");
}

const DRUTAM_BEATS = [0, 6];
const ANUDRUTAM_BEATS = [0];

function getLaghuBeats(count) {
  return Array.from({ length: count }, (_, index) => (
    index === 0 ? 0 : ((index - 1) % 5) + 1
  ));
}

function createTalam(talam, jathi) {
  const beatNumbers = [];
  const beatGroups = [];

  for (const anga of talam.angas) {
    const angaBeats = anga === "laghu"
      ? getLaghuBeats(jathi.count)
      : anga === "drutam"
        ? DRUTAM_BEATS
        : ANUDRUTAM_BEATS;
    beatNumbers.push(...angaBeats);
    beatGroups.push(angaBeats.length);
  }

  return {
    id: `${talam.id}-${jathi.id}`,
    talamId: talam.id,
    talamName: talam.name,
    jathiId: jathi.id,
    jathiName: jathi.name,
    name: `${jathi.name} Jathi ${talam.name} Talam`,
    beats: beatNumbers.length,
    beatNumbers,
    beatGroups,
  };
}

export const TALAM_QUIZ_QUESTIONS = SAPTA_TALAMS.flatMap((talam) => (
  TALAM_JATHIS.map((jathi) => createTalam(talam, jathi))
));

export function createTalamQuizQuestion(random = Math.random, previousId = null) {
  const candidates = TALAM_QUIZ_QUESTIONS.filter((question) => question.id !== previousId);
  if (!candidates.length) throw new Error("No Talam questions are available.");
  const index = Math.min(candidates.length - 1, Math.max(0, Math.floor(random() * candidates.length)));
  return candidates[index];
}

export function getTalamAnimationFrame(question, elapsedMs, beatDurationMs = 700) {
  if (!question?.beatNumbers?.length || beatDurationMs <= 0) {
    throw new Error("A valid Talam beat pattern and beat duration are required.");
  }

  const cycleDuration = question.beatNumbers.length * beatDurationMs;
  const cyclePosition = ((elapsedMs % cycleDuration) + cycleDuration) % cycleDuration;
  const beatIndex = Math.floor(cyclePosition / beatDurationMs);
  const progress = (cyclePosition % beatDurationMs) / beatDurationMs;

  return {
    beatIndex,
    beatCount: beatIndex + 1,
    totalBeats: question.beatNumbers.length,
    progress,
    imageNumber: resolveBeatImageNumber(question.beatNumbers, beatIndex, progress),
  };
}
