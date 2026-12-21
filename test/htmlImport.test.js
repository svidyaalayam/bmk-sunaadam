import test from "node:test";
import assert from "node:assert/strict";
import {
  cleanNoteToken,
  expandCleanNoteTokens,
  formatSelectedRowText,
  normalizeImportedNotesAndLyrics,
  parseHtmlTableRows,
} from "../src/htmlImport.js";

test("parseHtmlTableRows handles empty input and HTML without table rows", () => {
  const empty = parseHtmlTableRows("   ");
  assert.equal(empty.rows.length, 0);
  assert.ok(empty.error.length > 0);

  const noRows = parseHtmlTableRows("<div><p>No table here</p></div>");
  assert.equal(noRows.rows.length, 0);
  assert.ok(noRows.error.length > 0);
});

test("cleanNoteToken converts octave quotes, non-underlined commas, and underlined tokens", () => {
  assert.equal(cleanNoteToken("S’"), "S+");
  assert.equal(cleanNoteToken("R'"), "R+");
  assert.equal(cleanNoteToken("‘N"), "N-");
  assert.equal(cleanNoteToken("'P"), "P-");
  assert.equal(cleanNoteToken(","), ";");
  assert.equal(cleanNoteToken("M,PM<<U>>"), "M,PM_");
  assert.equal(cleanNoteToken("S’,R’S’<<U>>"), "S+,R+S+_");
  assert.deepEqual(expandCleanNoteTokens("M,PM[[U]]"), ["M_", ";_", "P_", "M_"]);
  assert.deepEqual(expandCleanNoteTokens("S’,R’S’[[U]]"), ["S+_", ";_", "R+_", "S+_"]);
  assert.deepEqual(expandCleanNoteTokens("S‘N‘N,[[U]]"), ["S_", "N-_", "N-_", ";_"]);
});

test("parseHtmlTableRows splits notes and aligned lyrics into individual columns with octave/comma/underline conversions", () => {
  const sampleHtml = `
    <table>
      <tbody>
        <tr><td colspan="4"><span>reethigowLam - S G2 R2 G2 M1 N2 N2 S’</span></td></tr>
        <tr>
          <td><span>P&nbsp; ,&nbsp; ,&nbsp; , &nbsp; M&nbsp; G&nbsp; </span><span style="text-decoration: underline;">M,PM</span><span> &nbsp; G&nbsp; R&nbsp; S&nbsp; ,</span></td>
          <td><span>S ‘N ‘P&nbsp; , &nbsp; ‘N&nbsp; ,&nbsp; S&nbsp; , &nbsp; R&nbsp; ,&nbsp; G&nbsp; R</span></td>
          <td><span>S’ ,&nbsp; ,&nbsp; S&nbsp; &nbsp; &nbsp; &nbsp;</span></td>
          <td><br></td>
        </tr>
        <tr>
          <td><span style="color: red;">shA&nbsp; &nbsp; &nbsp; &nbsp; &nbsp; ra&nbsp; &nbsp; dhAm &nbsp; &nbsp; &nbsp; &nbsp; bA</span></td>
          <td><span style="color: red;">pA&nbsp; &nbsp; &nbsp; &nbsp; &nbsp; &nbsp; &nbsp; &nbsp; &nbsp; la &nbsp; &nbsp; ya&nbsp; &nbsp; mAm</span></td>
          <td><span style="color: red;">sa&nbsp; &nbsp; dha</span></td>
          <td><br></td>
        </tr>
      </tbody>
    </table>
  `;

  const { rows, error } = parseHtmlTableRows(sampleHtml);
  assert.equal(error, "");
  assert.equal(rows.length, 3);

  // Row 0: Header
  assert.equal(rows[0].kind, "header");
  assert.equal(rows[0].cells.length, 1);
  assert.equal(rows[0].cells[0].text, "reethigowLam - S G2 R2 G2 M1 N2 N2 S’");

  // Row 1: Notes split into individual columns with M_ ;_ -> M, P_ -> P*, M_ -> M*
  assert.equal(rows[1].kind, "notes");
  assert.equal(
    formatSelectedRowText(rows[1]),
    "P ; ; ; M G M P* M* G R S ; S N- P- ; N- ; S ; R ; G R S+ ; ; S",
  );

  // Row 2: Lyrics aligned 1-to-1 with normalized notes (dhAm -> dhAm - - across M P* M*)
  assert.equal(rows[2].kind, "lyrics");
  assert.equal(rows[2].cells.length, rows[1].cells.length);
  assert.equal(
    formatSelectedRowText(rows[2]),
    "shA - - - ra - dhAm - - - - bA - pA - - - - - la - ya - mAm - sa - dha -",
  );

  // Explicit check for M,PM underlined with full Google Docs span style and lyric dhAm
  const mpmHtml = `
    <table>
      <tr><td><span>P&nbsp; ,&nbsp; ,&nbsp; , &nbsp; M&nbsp; G&nbsp; </span><span style="font-family: &quot;Courier New&quot;, monospace; font-size: 11pt; font-variant: normal; font-weight: 700; text-decoration-skip-ink: none; text-decoration: underline; vertical-align: baseline; white-space: pre-wrap;">M,PM</span><span> &nbsp; G&nbsp; R&nbsp; S&nbsp; ,</span></td></tr>
      <tr><td><span style="color: red;">shA&nbsp; &nbsp; &nbsp; &nbsp; &nbsp; ra&nbsp; &nbsp; dhAm &nbsp; &nbsp; &nbsp; &nbsp; bA</span></td></tr>
    </table>
  `;
  const mpmParsed = parseHtmlTableRows(mpmHtml);
  assert.deepEqual(
    mpmParsed.rows[0].cells.map((c) => c.text),
    ["P", ";", ";", ";", "M", "G", "M", "P*", "M*", "G", "R", "S", ";"],
  );
  assert.deepEqual(
    mpmParsed.rows[1].cells.map((c) => c.text),
    ["shA", "-", "-", "-", "ra", "-", "dhAm", "-", "-", "-", "-", "bA", "-"],
  );
});

test("normalizeImportedNotesAndLyrics converts underscore pairs, orphan ;_, single _, and double __", () => {
  const res = normalizeImportedNotesAndLyrics(
    ["S_", ";_", "R_", ";_", ";_", "G_", "P__", "D+_"],
    ["sa", "-", "ri", "-", "-", "ga", "pa", "da"],
  );
  assert.deepEqual(res.notes, ["S", "R", ";*", "G*", "P*_", "D+*"]);
  assert.deepEqual(res.lyrics, ["sa", "ri", "-", "ga", "pa", "da"]);

  const doubleHtml = `
    <table>
      <tr><td><u><span style="text-decoration: underline;">S</span></u>&nbsp;&nbsp;<u>G</u></td></tr>
      <tr><td><span style="color: red;">sa ga</span></td></tr>
    </table>
  `;
  const parsedDouble = parseHtmlTableRows(doubleHtml);
  assert.deepEqual(
    parsedDouble.rows[0].cells.map((c) => c.text),
    ["S*_", "G*"],
  );
  assert.deepEqual(
    parsedDouble.rows[1].cells.map((c) => c.text),
    ["sa", "ga"],
  );
});

test("parseHtmlTableRows handles malformed HTML and note-only rows gracefully", () => {
  const malformed = "<table><tr><td><span>S’</span></td><td><span>‘N</span><tr><td><span>G</span>";
  const { rows, error } = parseHtmlTableRows(malformed);
  assert.equal(error, "");
  assert.equal(rows.length, 2);
  assert.equal(formatSelectedRowText(rows[0]), "S+ N-");
  assert.equal(formatSelectedRowText(rows[1]), "G");
});
