import test from "node:test";
import assert from "node:assert/strict";
import {
  buildCarnaticSessionTree,
  buildSessionTree,
  collectParentSessionIds,
  flattenSessionTree,
  getCarnaticSessionIds,
  getSessionBreadcrumb,
  pickInitialCarnaticSelection,
} from "../src/sessionTree.js";

test("buildCarnaticSessionTree filters out non-Carnatic sessions and orders Carnatic children under Carnatic", () => {
  const apiSessions = [
    { id: 1, name: "Carnatic", parentId: null, allowRagamChange: false },
    { id: 4, name: "Sarali swarams", parentId: 1, allowRagamChange: true },
    { id: 2, name: "Hindustani", parentId: null, allowRagamChange: false },
    { id: 5, name: "Geethams", parentId: 1, allowRagamChange: false },
    { id: 6, name: "Janta swarams", parentId: 1, allowRagamChange: true },
    { id: 3, name: "General songs", parentId: null, allowRagamChange: false },
    { id: 8, name: "Upper Shayi swarams", parentId: 1, allowRagamChange: true },
    { id: 7, name: "Datu Swarams", parentId: 1, allowRagamChange: true },
    { id: 9, name: "Alankarams", parentId: 1, allowRagamChange: true },
    { id: 10, name: "Varnams", parentId: 1, allowRagamChange: false },
  ];

  const tree = buildCarnaticSessionTree(apiSessions);
  assert.equal(tree.length, 1);
  assert.equal(tree[0].id, "1");
  assert.equal(tree[0].name, "Carnatic");
  assert.deepEqual(
    tree[0].children.map((child) => [child.id, child.name]),
    [
      ["4", "Sarali swarams"],
      ["5", "Geethams"],
      ["6", "Janta swarams"],
      ["8", "Upper Shayi swarams"],
      ["7", "Datu Swarams"],
      ["9", "Alankarams"],
      ["10", "Varnams"],
    ],
  );

  const flat = flattenSessionTree(tree);
  assert.deepEqual(
    flat.map((row) => [row.session.id, row.depth, row.isLastChild]),
    [
      ["1", 0, true],
      ["4", 1, false],
      ["5", 1, false],
      ["6", 1, false],
      ["8", 1, false],
      ["7", 1, false],
      ["9", 1, false],
      ["10", 1, true],
    ],
  );

  const ids = getCarnaticSessionIds(apiSessions);
  assert.equal(ids.has("2"), false);
  assert.equal(ids.has("3"), false);
  assert.equal(ids.has("1"), true);
  assert.equal(ids.has("10"), true);
});

test("flattenSessionTree supports nested descendants and collapse/expand", () => {
  const sessions = [
    { id: 1, name: "Carnatic", parentId: null },
    { id: 2, name: "Hindustani", parentId: null },
    { id: 20, name: "Raga alapana", parentId: 2 },
    { id: 4, name: "Sarali swarams", parentId: 1 },
    { id: 5, name: "Geethams", parentId: 1 },
    { id: 11, name: "Pillari Geethams", parentId: 5 },
    { id: 12, name: "Ghana Raga Geethams", parentId: 5 },
    { id: 6, name: "Varnams", parentId: 1 },
  ];

  const tree = buildCarnaticSessionTree(sessions);
  const parentIds = collectParentSessionIds(tree);
  assert.deepEqual([...parentIds], ["1", "5"]);

  const expandedRows = flattenSessionTree(tree, parentIds);
  assert.deepEqual(
    expandedRows.map((row) => ({
      id: row.session.id,
      depth: row.depth,
      isLast: row.isLastChild,
      guides: row.ancestorGuides,
    })),
    [
      { id: "1", depth: 0, isLast: true, guides: [] },
      { id: "4", depth: 1, isLast: false, guides: [] },
      { id: "5", depth: 1, isLast: false, guides: [] },
      { id: "11", depth: 2, isLast: false, guides: [true] },
      { id: "12", depth: 2, isLast: true, guides: [true] },
      { id: "6", depth: 1, isLast: true, guides: [] },
    ],
  );

  // Collapse Geethams (5)
  const collapsedGeethams = new Set(["1"]);
  assert.deepEqual(
    flattenSessionTree(tree, collapsedGeethams).map((row) => row.session.id),
    ["1", "4", "5", "6"],
  );
});

test("pickInitialCarnaticSelection chooses first Carnatic exercise even if non-Carnatic appears first", () => {
  const sessions = [
    { id: 2, name: "Hindustani", parentId: null },
    { id: 1, name: "Carnatic", parentId: null },
    { id: 4, name: "Sarali swarams", parentId: 1 },
  ];
  const exercises = [
    { id: 99, title: "Hindustani Lesson", sessionId: 2 },
    { id: 101, title: "Sarali Swara-1", sessionId: 4 },
  ];

  const chosen = pickInitialCarnaticSelection(sessions, exercises);
  assert.equal(chosen.id, 101);
  assert.equal(getSessionBreadcrumb(sessions, 4), "Carnatic › Sarali swarams");
});

test("buildCarnaticSessionTree handles cycles and missing Carnatic root safely", () => {
  const cyclic = [
    { id: 1, name: "Carnatic", parentId: null },
    { id: 2, name: "Child A", parentId: 3 },
    { id: 3, name: "Child B", parentId: 2 },
    { id: 4, name: "Valid Child", parentId: 1 },
  ];
  const cyclicTree = buildCarnaticSessionTree(cyclic);
  assert.deepEqual(
    flattenSessionTree(cyclicTree).map((row) => row.session.id),
    ["1", "4"],
  );

  const fallback = [
    { id: "a", name: "Root A", parentId: null },
    { id: "b", name: "Child A1", parentId: "a" },
  ];
  const fallbackTree = buildCarnaticSessionTree(fallback);
  assert.deepEqual(
    flattenSessionTree(fallbackTree).map((row) => row.session.id),
    ["a", "b"],
  );
});

test("buildSessionTree includes all root sessions with Carnatic first", () => {
  const apiSessions = [
    { id: 2, name: "Hindustani", parentId: null },
    { id: 1, name: "Carnatic", parentId: null },
    { id: 4, name: "Sarali swarams", parentId: 1 },
    { id: 20, name: "Raga alapana", parentId: 2 },
    { id: 3, name: "General songs", parentId: null },
  ];

  const tree = buildSessionTree(apiSessions);
  assert.deepEqual(
    tree.map((node) => node.name),
    ["Carnatic", "Hindustani", "General songs"],
  );

  const flat = flattenSessionTree(tree);
  assert.deepEqual(
    flat.map((row) => [row.session.id, row.depth, row.isLastChild]),
    [
      ["1", 0, false],
      ["4", 1, true],
      ["2", 0, false],
      ["20", 1, true],
      ["3", 0, true],
    ],
  );
});
