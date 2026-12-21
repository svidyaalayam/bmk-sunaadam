function decodeHtmlEntities(text) {
  return String(text || "")
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&#(\d+);/g, (_, dec) => String.fromCodePoint(Number(dec)))
    .replace(/&#x([0-9a-f]+);/gi, (_, hex) => String.fromCodePoint(Number.parseInt(hex, 16)))
    .replace(/\u00a0/g, " ");
}

function parseSpanAttr(attrString, name) {
  const match = String(attrString || "").match(
    new RegExp(`${name}\\s*=\\s*(?:"(\\d+)"|'(\\d+)'|(\\d+))`, "i"),
  );
  const raw = match ? (match[1] || match[2] || match[3]) : "";
  const parsed = Number.parseInt(raw, 10);
  return Number.isFinite(parsed) && parsed > 1 ? parsed : 1;
}

function resolveUnderlineDepth(rawToken, forceUnderlined = 0) {
  const token = String(rawToken || "");
  const markerCount = (token.match(/<<U>>|\[\[U\]\]/g) || []).length;
  const forcedDepth = forceUnderlined === true ? 1 : Number(forceUnderlined) || 0;
  return Math.max(markerCount, forcedDepth);
}

export function cleanNoteToken(rawToken, forceUnderlined = false) {
  let token = String(rawToken || "");
  const underlineDepth = resolveUnderlineDepth(token, forceUnderlined);
  const isUnderlined = underlineDepth > 0;

  if (token.includes("<<U>>") || token.includes("[[U]]")) {
    token = token.replace(/<<U>>|\[\[U\]\]/g, "");
  }

  // Replace non-underlined commas with semicolons; keep underlined commas as commas.
  if (!isUnderlined) {
    token = token.replace(/,/g, ";");
  }

  // Suffix apostrophe/quote (e.g., R’ or R') -> R+
  token = token.replace(/([srgmpdnSRGMPDN])['’‘]/g, "$1+");

  // Prefix apostrophe/quote (e.g., ‘N or 'N) -> N-
  token = token.replace(/['’‘]([srgmpdnSRGMPDN])/g, "$1-");

  // Append '*_' for double-underlined or '_' for single-underlined tokens
  if (underlineDepth >= 2 && token) {
    token = `${token}*_`;
  } else if (isUnderlined && token) {
    token = `${token}_`;
  }

  return token;
}

export function expandCleanNoteTokens(rawToken, forceUnderlined = false) {
  const token = String(rawToken || "");
  const underlineDepth = resolveUnderlineDepth(token, forceUnderlined);
  const isUnderlined = underlineDepth > 0;
  if (!isUnderlined) {
    const cleaned = cleanNoteToken(token, 0);
    return cleaned ? [cleaned] : [];
  }

  const suffix = underlineDepth >= 2 ? "*_" : "_";
  const stripped = token.replace(/<<U>>|\[\[U\]\]/g, "");
  const parts = stripped.match(/[‘'][srgmpdnSRGMPDN]\d?|[srgmpdnSRGMPDN]\d?[’']?|,/g);
  if (!parts || !parts.length) {
    const cleaned = cleanNoteToken(token, underlineDepth);
    return cleaned ? [cleaned] : [];
  }

  return parts.map((part) => {
    if (part === ",") return `;${suffix}`;
    const withOctave = part
      .replace(/^['‘]([srgmpdnSRGMPDN]\d?)$/, "$1-")
      .replace(/^([srgmpdnSRGMPDN]\d?)[’']$/, "$1+");
    return `${withOctave}${suffix}`;
  });
}

function isSingleUnderscoreNote(token) {
  return (
    typeof token === "string"
    && token.endsWith("_")
    && !token.endsWith("__")
    && !token.endsWith("*_")
    && token !== ";_"
  );
}

export function normalizeImportedNotesAndLyrics(noteTokens, lyricTokens = null) {
  const notes = [];
  const lyrics = Array.isArray(lyricTokens) ? [] : null;
  const sourceNotes = Array.isArray(noteTokens) ? noteTokens : [];

  for (let i = 0; i < sourceNotes.length; i += 1) {
    const token = sourceNotes[i];
    const nextToken = sourceNotes[i + 1];

    if (isSingleUnderscoreNote(token) && nextToken === ";_") {
      notes.push(token.slice(0, -1));
      if (lyrics) {
        const l1 = lyricTokens[i] ?? "-";
        const l2 = lyricTokens[i + 1] ?? "-";
        lyrics.push(l1 !== "-" && l1 !== "" ? l1 : l2);
      }
      i += 1;
      continue;
    }

    if (token === ";_") {
      notes.push(";*");
    } else if (typeof token === "string" && token.endsWith("__")) {
      notes.push(`${token.slice(0, -2)}*_`);
    } else if (isSingleUnderscoreNote(token)) {
      notes.push(`${token.slice(0, -1)}*`);
    } else {
      notes.push(token);
    }

    if (lyrics) {
      lyrics.push(lyricTokens[i] ?? "-");
    }
  }

  return { notes, lyrics };
}

function splitWhitespaceTokens(text) {
  return String(text || "").trim().split(/\s+/).filter(Boolean);
}

function extractTokensWithMask(textSlice, maskSlice) {
  const tokens = [];
  for (const match of String(textSlice || "").matchAll(/\S+/g)) {
    const start = match.index ?? 0;
    const end = start + match[0].length;
    let underlineDepth = 0;
    if (Array.isArray(maskSlice)) {
      for (let k = start; k < end; k += 1) {
        const depth = Number(maskSlice[k] || 0);
        if (depth > underlineDepth) {
          underlineDepth = depth;
        }
      }
    }
    tokens.push(...expandCleanNoteTokens(match[0], underlineDepth));
  }
  return tokens;
}

function hasRedColorStyle(style = "") {
  const normalized = String(style || "").toLowerCase().replace(/\s+/g, "");
  return normalized.includes("color:red");
}

function hasUnderlineStyle(style = "") {
  const normalized = String(style || "").toLowerCase().replace(/\s+/g, "");
  return normalized.includes("text-decoration:underline")
    || normalized.includes("text-decoration-line:underline");
}

function extractDomCellTextAndMask(cell) {
  let plainText = "";
  const underlinedMask = [];

  const walk = (node, inheritedDepth) => {
    if (node.nodeType === 3 /* Node.TEXT_NODE */) {
      const text = (node.nodeValue || "").replace(/\u00a0/g, " ");
      plainText += text;
      for (let i = 0; i < text.length; i += 1) {
        underlinedMask.push(inheritedDepth);
      }
      return;
    }
    if (node.nodeType !== 1 /* Node.ELEMENT_NODE */) return;
    const added = (node.tagName === "U" || hasUnderlineStyle(node.getAttribute("style"))) ? 1 : 0;
    const nextDepth = inheritedDepth + added;
    for (const child of Array.from(node.childNodes || [])) {
      walk(child, nextDepth);
    }
  };

  walk(cell, 0);
  return { plainText, underlinedMask };
}

function extractFallbackCellTextAndMask(innerHtml) {
  let plainText = "";
  const underlinedMask = [];
  const tagStack = [];
  const tokenRegex = /<(\/?)([a-z0-9]+)\b([^>]*)>|([^<]+)/gi;
  let match;

  while ((match = tokenRegex.exec(String(innerHtml || ""))) !== null) {
    if (match[4] !== undefined) {
      const text = decodeHtmlEntities(match[4]);
      const underlineDepth = tagStack.reduce((sum, val) => sum + val, 0);
      plainText += text;
      for (let i = 0; i < text.length; i += 1) {
        underlinedMask.push(underlineDepth);
      }
    } else {
      const isClosing = match[1] === "/";
      const tagName = (match[2] || "").toLowerCase();
      const attrs = match[3] || "";
      if (tagName === "br" || tagName === "img" || tagName === "hr") continue;
      if (isClosing) {
        if (tagStack.length) tagStack.pop();
      } else {
        const styleMatch = attrs.match(/style\s*=\s*(?:"([^"]*)"|'([^']*)')/i);
        const style = styleMatch ? (styleMatch[1] || styleMatch[2] || "") : "";
        tagStack.push((tagName === "u" || hasUnderlineStyle(style)) ? 1 : 0);
      }
    }
  }

  return { plainText, underlinedMask };
}

function extractRawRowsFromDom(htmlString) {
  const doc = new DOMParser().parseFromString(htmlString, "text/html");
  const trElements = Array.from(doc.querySelectorAll("tr"));
  return trElements.map((tr) => {
    const directCells = Array.from(tr.children || []).filter((el) => el.tagName === "TD");
    const tdElements = directCells.length ? directCells : Array.from(tr.querySelectorAll("td"));
    const spans = Array.from(tr.querySelectorAll("span"));
    const isRedRow = spans.some((s) => hasRedColorStyle(s.getAttribute("style")));

    return {
      hasSpans: spans.length > 0,
      isRedRow,
      cells: tdElements.map((td) => {
        const colspan = Number.parseInt(td.getAttribute("colspan") || "1", 10);
        const rowspan = Number.parseInt(td.getAttribute("rowspan") || "1", 10);
        const { plainText, underlinedMask } = extractDomCellTextAndMask(td);
        return {
          plainText,
          underlinedMask,
          colspan: Number.isFinite(colspan) && colspan > 1 ? colspan : 1,
          rowspan: Number.isFinite(rowspan) && rowspan > 1 ? rowspan : 1,
        };
      }),
    };
  });
}

function extractRawRowsFallback(htmlString) {
  const rows = [];
  const trRegex = /<tr\b[^>]*>([\s\S]*?)(?:<\/tr>|(?=<tr\b|<\/tbody>|<\/table>|$))/gi;
  let trMatch;

  while ((trMatch = trRegex.exec(htmlString)) !== null) {
    const rowHtml = trMatch[1];
    const spanStyles = [...rowHtml.matchAll(/<span\b([^>]*)>/gi)].map((m) => {
      const styleMatch = m[1].match(/style\s*=\s*(?:"([^"]*)"|'([^']*)')/i);
      return styleMatch ? (styleMatch[1] || styleMatch[2] || "") : "";
    });
    const hasSpans = /<span\b/i.test(rowHtml);
    const isRedRow = spanStyles.some((style) => hasRedColorStyle(style));

    const cells = [];
    const tdRegex = /<td\b([^>]*)>([\s\S]*?)(?:<\/td>|(?=<td\b|<\/tr>|$))/gi;
    let tdMatch;
    while ((tdMatch = tdRegex.exec(rowHtml)) !== null) {
      const attrs = tdMatch[1] || "";
      const innerHtml = tdMatch[2] || "";
      const { plainText, underlinedMask } = extractFallbackCellTextAndMask(innerHtml);
      cells.push({
        plainText,
        underlinedMask,
        colspan: parseSpanAttr(attrs, "colspan"),
        rowspan: parseSpanAttr(attrs, "rowspan"),
      });
    }

    rows.push({ hasSpans, isRedRow, cells });
  }

  return rows;
}

function buildRowObject(rowIndex, kind, tokens, colspan = 1) {
  return {
    rowIndex,
    kind,
    cells: tokens.map((text, cellIndex) => ({
      cellIndex,
      text,
      colspan,
      rowspan: 1,
    })),
  };
}

function alignNoteAndLyricCells(noteCells, lyricCells) {
  const sheetNoteRow = [];
  const sheetLyricRow = [];

  for (let colIdx = 0; colIdx < lyricCells.length; colIdx += 1) {
    const lStr = lyricCells[colIdx] || "";
    const noteCell = colIdx < noteCells.length
      ? noteCells[colIdx]
      : { plainText: "", underlinedMask: [] };
    const nStr = noteCell.plainText || "";
    const nMask = noteCell.underlinedMask || [];

    const syllables = [...lStr.matchAll(/\S+/g)].map((m) => ({
      syllable: m[0],
      startIdx: m.index ?? 0,
    }));

    if (!syllables.length) {
      const tokens = extractTokensWithMask(nStr, nMask);
      sheetNoteRow.push(...tokens);
      sheetLyricRow.push(...Array(tokens.length).fill("-"));
      continue;
    }

    const firstStart = syllables[0].startIdx;
    if (firstStart > 0) {
      const prefixTokens = extractTokensWithMask(
        nStr.slice(0, firstStart),
        nMask.slice(0, firstStart),
      );
      sheetNoteRow.push(...prefixTokens);
      sheetLyricRow.push(...Array(prefixTokens.length).fill("-"));
    }

    for (let i = 0; i < syllables.length; i += 1) {
      const { syllable, startIdx } = syllables[i];
      const endIdx = i + 1 < syllables.length ? syllables[i + 1].startIdx : nStr.length;
      const tokens = extractTokensWithMask(
        nStr.slice(startIdx, endIdx),
        nMask.slice(startIdx, endIdx),
      );

      if (tokens.length) {
        sheetNoteRow.push(...tokens);
        sheetLyricRow.push(syllable);
        sheetLyricRow.push(...Array(tokens.length - 1).fill("-"));
      } else {
        sheetNoteRow.push("");
        sheetLyricRow.push(syllable);
      }
    }
  }

  return normalizeImportedNotesAndLyrics(sheetNoteRow, sheetLyricRow);
}

export function parseHtmlTableRows(htmlString = "") {
  const raw = String(htmlString ?? "");
  if (!raw.trim()) {
    return {
      rows: [],
      error: "No HTML content supplied. Paste HTML or upload an HTML file first.",
    };
  }

  let rawRows = [];
  try {
    rawRows = typeof DOMParser !== "undefined"
      ? extractRawRowsFromDom(raw)
      : extractRawRowsFallback(raw);
  } catch (err) {
    return {
      rows: [],
      error: err?.message || "Could not parse the supplied HTML.",
    };
  }

  if (!rawRows.length) {
    return {
      rows: [],
      error: "No table rows (<tr>) were found in the supplied HTML.",
    };
  }

  const outputRows = [];
  let pendingNoteRows = [];

  const flushPendingNoteRows = () => {
    for (const noteCells of pendingNoteRows) {
      const rawNoteTokens = noteCells.flatMap((cell) =>
        extractTokensWithMask(cell.plainText, cell.underlinedMask),
      );
      const { notes: noteTokens } = normalizeImportedNotesAndLyrics(rawNoteTokens);
      outputRows.push(buildRowObject(outputRows.length, "notes", noteTokens));
    }
    pendingNoteRows = [];
  };

  for (const rawRow of rawRows) {
    const { cells, hasSpans, isRedRow } = rawRow;

    if (cells.length === 1 && cells[0].colspan > 1) {
      flushPendingNoteRows();
      const headerText = cells[0].plainText.trim();
      outputRows.push(buildRowObject(outputRows.length, "header", [headerText], cells[0].colspan));
      continue;
    }

    if (!hasSpans) {
      if (cells.length === 0) {
        outputRows.push(buildRowObject(outputRows.length, "empty", []));
      }
      continue;
    }

    if (!isRedRow) {
      pendingNoteRows.push(cells);
    } else {
      const lyricCells = cells.map((cell) => cell.plainText);
      if (pendingNoteRows.length) {
        for (const noteCells of pendingNoteRows) {
          const { notes: sheetNoteRow, lyrics: sheetLyricRow } = alignNoteAndLyricCells(
            noteCells,
            lyricCells,
          );
          outputRows.push(buildRowObject(outputRows.length, "notes", sheetNoteRow));
          outputRows.push(buildRowObject(outputRows.length, "lyrics", sheetLyricRow));
        }
        pendingNoteRows = [];
      } else {
        const lyricTokens = lyricCells.flatMap((cellText) => splitWhitespaceTokens(cellText));
        outputRows.push(buildRowObject(outputRows.length, "lyrics", lyricTokens));
      }
    }
  }

  flushPendingNoteRows();

  if (!outputRows.length) {
    return {
      rows: [],
      error: "No table rows with extractable content were found in the HTML.",
    };
  }

  return { rows: outputRows, error: "" };
}

export function formatSelectedRowText(row) {
  if (!row || !Array.isArray(row.cells)) return "";
  return row.cells.map((cell) => cell.text).join(" ");
}
