export const GAMAKAM_PRESETS = {
  // Ascending: Hold start (low) -> snap to peak (high) -> snap to target (0)
  kampitaAsc: (lowOffset = -2, highOffset = 2) => [
    { offset: lowOffset,  timeRatio: 0.00, holdRatio: 0.24 },
    { offset: highOffset, timeRatio: 0.32, holdRatio: 0.06 },
    { offset: 0,          timeRatio: 0.42 },
  ],

  // Descending: Hold start (high) -> park on target (0) -> pull up (high) -> drop to target (0)
  kampitaDesc: (highOffset = 2) => [
    { offset: highOffset, timeRatio: 0.00, holdRatio: 0.22 },
    { offset: 0,          timeRatio: 0.28, holdRatio: 0.16 },
    { offset: highOffset, timeRatio: 0.50, holdRatio: 0.05 },
    { offset: 0,          timeRatio: 0.58 },
  ],

  // Jaru: Smooth slide from an anchor swara into target
  jaru: (startOffset = -2, anchorHold = 0.22) => [
    { offset: startOffset, timeRatio: 0.00, holdRatio: anchorHold },
    { offset: 0,           timeRatio: anchorHold + 0.12 },
  ],

  // Nokku: Quick upper-note stress at attack
  nokku: (stressOffset = 2) => [
    { offset: stressOffset, timeRatio: 0.00, holdRatio: 0.10 },
    { offset: 0,            timeRatio: 0.18 },
  ],

  // Orikkai: Lands on target note, flicks upward near the tail
  orikkai: (flickOffset = 2) => [
    { offset: 0,           timeRatio: 0.00, holdRatio: 0.72 },
    { offset: flickOffset, timeRatio: 0.80, holdRatio: 0.06 },
    { offset: 0,           timeRatio: 0.88 },
  ],
};

export function stripGamakamTag(rawNote) {
  return String(rawNote || "").replace(/\[.*?\]/g, "");
}

export function getGamakamFromNoteTag(rawNote, enabled = true) {
  if (!enabled || !rawNote || rawNote.startsWith(";") || rawNote === ",") {
    return null;
  }
  const match = String(rawNote).match(/\[([a-zA-Z0-9_]+)(?::([^\]]+))?\]/);
  if (!match) return null;

  const [, presetName, argsStr] = match;
  const presetFn = GAMAKAM_PRESETS[presetName];
  if (typeof presetFn !== "function") return null;

  const args = argsStr
    ? argsStr.split(",").map((v) => Number(v.trim())).filter((n) => Number.isFinite(n))
    : [];
  return presetFn(...args);
}

export function resolveNoteGamakamCurve(note, gamakamToken = "", enabled = true) {
  if (!enabled) return null;
  const trimmed = String(gamakamToken || "").trim();
  if (trimmed && trimmed !== "-") {
    return getGamakamFromNoteTag(trimmed, enabled);
  }
  return getGamakamFromNoteTag(note, enabled);
}
