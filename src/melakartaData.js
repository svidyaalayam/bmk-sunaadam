/**
 * melakartaData.js
 *
 * Comprehensive definitions for all 72 Melakarta ragas of Carnatic music,
 * their Chakras, standard swara intervals, swara variant names,
 * and target frequency formulas.
 */

export const MELAKARTA_NAMES = [
  "Kanakangi", "Ratnangi", "Ganamurti", "Vanaspati", "Manavati", "Tanarupi",
  "Senavati", "Hanumatodi", "Dhenuka", "Natakapriya", "Kokilapriya", "Rupavati",
  "Gayakapriya", "Vakulabharanam", "Mayamalavagowla", "Chakravakam", "Suryakantam",
  "Hatakambari", "Jhankaradhwani", "Natabhairavi", "Keeravani", "Kharaharapriya",
  "Gaurimanohari", "Varunapriya", "Mararanjani", "Charukesi", "Sarasangi",
  "Harikambhoji", "Dheerasankarabharanam", "Naganandini", "Yagapriya",
  "Ragavardhini", "Gangeyabhushani", "Vagadheeswari", "Shulini", "Chalanata",
  "Salagam", "Jalarnavam", "Jhalavarali", "Navaneetam", "Pavani", "Raghupriya",
  "Gavambodhi", "Bhavapriya", "Shubhapantuvarali", "Shadvidhamargini", "Suvarnangi",
  "Divyamani", "Dhavalambari", "Namanarayani", "Kamavardhini", "Ramapriya",
  "Gamanashrama", "Viswambhari", "Shamalangi", "Shanmukhapriya", "Simhendramadhyamam",
  "Hemavati", "Dharmavati", "Neetimati", "Kantamani", "Rishabhapriya", "Latangi",
  "Vachaspati", "Mechakalyani", "Chitrambari", "Sucharitra", "Jyotisvarupini",
  "Dhatuvardhani", "Nasikabhushani", "Kosalam", "Rasikapriya"
];

export const CHAKRA_NAMES = [
  "Indu", "Netra", "Agni", "Veda", "Bana", "Rutu",
  "Rishi", "Vasu", "Brahma", "Disi", "Rudra", "Aditya"
];

const RG_VARIANTS = [
  { r: 1, g: 2, rName: "R1", gName: "G1" },
  { r: 1, g: 3, rName: "R1", gName: "G2" },
  { r: 1, g: 4, rName: "R1", gName: "G3" },
  { r: 2, g: 3, rName: "R2", gName: "G2" },
  { r: 2, g: 4, rName: "R2", gName: "G3" },
  { r: 3, g: 4, rName: "R3", gName: "G3" }
];

const DN_VARIANTS = [
  { d: 8, n: 9, dName: "D1", nName: "N1" },
  { d: 8, n: 10, dName: "D1", nName: "N2" },
  { d: 8, n: 11, dName: "D1", nName: "N3" },
  { d: 9, n: 10, dName: "D2", nName: "N2" },
  { d: 9, n: 11, dName: "D2", nName: "N3" },
  { d: 10, n: 11, dName: "D3", nName: "N3" }
];

export const SWARA_DESCRIPTIONS = {
  S: "Shadjam",
  R1: "Shuddha Rishabham",
  R2: "Chatushruti Rishabham",
  R3: "Shatshruti Rishabham",
  G1: "Shuddha Gandharam",
  G2: "Sadharana Gandharam",
  G3: "Antara Gandharam",
  M1: "Shuddha Madhyamam",
  M2: "Prati Madhyamam",
  P: "Panchamam",
  D1: "Shuddha Dhaivatham",
  D2: "Chatushruti Dhaivatham",
  D3: "Shatshruti Dhaivatham",
  N1: "Shuddha Nishadham",
  N2: "Kaishiki Nishadham",
  N3: "Kakali Nishadham",
  "S+": "Tara Sthayi Shadjam",
};

export const SWARA_ORDER = [
  { key: "S", label: "Sa" },
  { key: "R", label: "Ri" },
  { key: "G", label: "Ga" },
  { key: "M", label: "Ma" },
  { key: "P", label: "Pa" },
  { key: "D", label: "Da" },
  { key: "N", label: "Ni" },
  { key: "S+", label: "Sȧ" },
];

/**
 * Returns full details for a Melakarta number (1 to 72)
 */
export function getMelakarta(number) {
  const num = Math.max(1, Math.min(72, Number(number) || 15));
  const zeroIndex = num - 1;
  const chakraIndex = Math.floor(zeroIndex / 6);
  const chakraName = CHAKRA_NAMES[chakraIndex] || "";
  const rgIndex = chakraIndex % 6;
  const dnIndex = zeroIndex % 6;

  const rg = RG_VARIANTS[rgIndex];
  const dn = DN_VARIANTS[dnIndex];
  const m = num <= 36 ? 5 : 6;
  const mName = num <= 36 ? "M1" : "M2";

  const intervals = {
    S: 0,
    R: rg.r,
    G: rg.g,
    M: m,
    P: 7,
    D: dn.d,
    N: dn.n,
    "S+": 12,
  };

  const swaras = {
    S: "S",
    R: rg.rName,
    G: rg.gName,
    M: mName,
    P: "P",
    D: dn.dName,
    N: dn.nName,
    "S+": "S+",
  };

  return {
    number: num,
    name: MELAKARTA_NAMES[zeroIndex],
    chakra: chakraName,
    chakraNumber: chakraIndex + 1,
    intervals,
    swaras,
  };
}

export function getMelakartaChromaticNotes(number) {
  const melakartaNumber = Number(number);
  if (!Number.isInteger(melakartaNumber) || melakartaNumber < 1 || melakartaNumber > 72) {
    return null;
  }

  const melakarta = getMelakarta(melakartaNumber);
  const notes = Array(12).fill("");
  for (const key of ["S", "R", "G", "M", "P", "D", "N"]) {
    notes[melakarta.intervals[key]] = melakarta.swaras[key];
  }
  return notes;
}

/**
 * Pre-generate the complete list of 72 Melakartas for dropdowns
 */
export const ALL_MELAKARTAS = Array.from({ length: 72 }, (_, index) => getMelakarta(index + 1));

const CHROMATIC_NOTES = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"];

/**
 * Calculates the fundamental tonic frequency for a given shruthi string (e.g. "normal-C", "lower-G#")
 */
export function getShruthiFrequency(shruthi) {
  const [, octave, noteName] = String(shruthi || "").match(/^(lower|normal|higher)-(.+)$/) || [];
  const noteIndex = CHROMATIC_NOTES.indexOf(noteName);
  if (noteIndex < 0) return 261.63; // Default to Middle C
  const octaveOffset = octave === "lower" ? -1 : octave === "higher" ? 1 : 0;
  return 261.63 * Math.pow(2, (noteIndex + octaveOffset * 12) / 12);
}

/**
 * Calculates the exact target frequency for a selected note key ("S", "R", etc.) in a given Melakarta
 */
export function getTargetSwaraDetails(shruthi, melakartaNumber, swaraKey = "S") {
  const melakarta = getMelakarta(melakartaNumber);
  const baseFreq = getShruthiFrequency(shruthi);
  const interval = melakarta.intervals[swaraKey] ?? 0;
  const variantCode = melakarta.swaras[swaraKey] ?? swaraKey;
  const description = SWARA_DESCRIPTIONS[variantCode] || variantCode;
  const frequency = baseFreq * Math.pow(2, interval / 12);

  const swaraMeta = SWARA_ORDER.find((s) => s.key === swaraKey) || { key: swaraKey, label: swaraKey };

  return {
    key: swaraKey,
    label: swaraMeta.label,
    variantCode,
    description,
    interval,
    targetFrequency: frequency,
    baseShruthiFrequency: baseFreq,
    melakarta,
  };
}

/**
 * Identifies which Carnatic swara (Sa, Ri, Ga, Ma, Pa, Da, Ni) in the given Melakarta
 * matches the detected frequency (ignoring octave differences).
 * Returns null if no swara in the Melakarta is within toleranceCents.
 */
export function identifyCarnaticSwara(
  detectedFreq,
  baseShruthiFreq,
  melakartaNumber,
  toleranceCents = 45
) {
  if (!detectedFreq || !baseShruthiFreq || detectedFreq <= 0 || baseShruthiFreq <= 0) {
    return null;
  }

  const melakarta = getMelakarta(melakartaNumber);
  const semitonesFromBase = 12 * Math.log2(detectedFreq / baseShruthiFreq);
  const baseKeys = ["S", "R", "G", "M", "P", "D", "N"];

  let bestMatch = null;
  let bestAbsCents = Infinity;

  for (const key of baseKeys) {
    const interval = melakarta.intervals[key];
    const diffSemitones = ((semitonesFromBase - interval + 6) % 12 + 12) % 12 - 6;
    const centsDiff = diffSemitones * 100;
    const absCents = Math.abs(centsDiff);

    if (absCents < bestAbsCents) {
      bestAbsCents = absCents;
      const variantCode = melakarta.swaras[key] ?? key;
      const swaraMeta = SWARA_ORDER.find((s) => s.key === key) || { key, label: key };
      bestMatch = {
        key,
        label: swaraMeta.label,
        variantCode,
        description: SWARA_DESCRIPTIONS[variantCode] || variantCode,
        centsDiff,
      };
    }
  }

  if (!bestMatch || bestAbsCents > toleranceCents) {
    return null;
  }

  return bestMatch;
}
