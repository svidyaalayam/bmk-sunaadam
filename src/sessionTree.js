function normalizeId(value) {
  if (value === null || value === undefined || value === "") return null;
  return String(value);
}

function getParentId(session) {
  return normalizeId(session?.parentId ?? session?.parent_id ?? null);
}

export function isCarnaticRootSession(session) {
  return String(session?.name || "").trim().toLowerCase() === "carnatic";
}

/**
 * Build a properly ordered session tree.
 *
 * When `carnaticOnly` is true, only the Carnatic root session and its
 * descendants are included (falling back to all roots if no Carnatic
 * session exists). Otherwise all root sessions are included with Carnatic
 * ordered first.
 */
export function buildSessionTree(sessions = [], { carnaticOnly = false } = {}) {
  if (!Array.isArray(sessions) || !sessions.length) return [];

  const normalized = sessions
    .filter((session) => session && normalizeId(session.id) !== null)
    .map((session) => ({
      ...session,
      id: normalizeId(session.id),
      parentId: getParentId(session),
    }));

  const childrenByParentId = new Map();
  for (const session of normalized) {
    const key = session.parentId ?? "__root__";
    if (!childrenByParentId.has(key)) {
      childrenByParentId.set(key, []);
    }
    childrenByParentId.get(key).push(session);
  }

  const allRoots = childrenByParentId.get("__root__") || [];
  let selectedRoots;

  if (carnaticOnly) {
    selectedRoots = allRoots.filter(isCarnaticRootSession);
    if (!selectedRoots.length) {
      selectedRoots = normalized.filter(isCarnaticRootSession);
    }
    if (!selectedRoots.length) {
      selectedRoots = allRoots;
    }
  } else {
    const carnaticRoots = allRoots.filter(isCarnaticRootSession);
    const otherRoots = allRoots.filter((session) => !isCarnaticRootSession(session));
    selectedRoots = [...carnaticRoots, ...otherRoots];
  }

  const visited = new Set();

  function buildNode(session, depth) {
    if (visited.has(session.id)) return null;
    visited.add(session.id);

    const rawChildren = childrenByParentId.get(session.id) || [];
    const children = [];
    for (const child of rawChildren) {
      const childNode = buildNode(child, depth + 1);
      if (childNode) children.push(childNode);
    }

    return {
      ...session,
      depth,
      children,
    };
  }

  return selectedRoots
    .map((root) => buildNode(root, 0))
    .filter(Boolean);
}

/**
 * Build a properly ordered session tree containing only the Carnatic root
 * session and its descendants (falling back to all roots if no Carnatic
 * session exists in the dataset).
 */
export function buildCarnaticSessionTree(sessions = []) {
  return buildSessionTree(sessions, { carnaticOnly: true });
}

/**
 * Flatten a session tree in depth-first display order with tree connector metadata.
 */
export function flattenSessionTree(nodes = [], expandedIds = null) {
  const rows = [];

  function walk(siblings, ancestorGuides) {
    siblings.forEach((node, index) => {
      const isLastChild = index === siblings.length - 1;
      const hasChildren = Array.isArray(node.children) && node.children.length > 0;
      rows.push({
        session: node,
        depth: node.depth ?? ancestorGuides.length,
        hasChildren,
        isLastChild,
        ancestorGuides,
      });

      const isExpanded = expandedIds === null || expandedIds.has(node.id);
      if (hasChildren && isExpanded) {
        const nextGuides =
          (node.depth ?? ancestorGuides.length) === 0
            ? ancestorGuides
            : [...ancestorGuides, !isLastChild];
        walk(node.children, nextGuides);
      }
    });
  }

  walk(nodes, []);
  return rows;
}

export function collectParentSessionIds(nodes = []) {
  const ids = new Set();

  function walk(list) {
    for (const node of list) {
      if (node.children?.length) {
        ids.add(node.id);
        walk(node.children);
      }
    }
  }

  walk(nodes);
  return ids;
}

export function getCarnaticSessionIds(sessions = []) {
  const tree = buildCarnaticSessionTree(sessions);
  return new Set(flattenSessionTree(tree).map((row) => row.session.id));
}

export function getSessionBreadcrumb(sessions = [], sessionId) {
  const targetId = normalizeId(sessionId);
  if (!targetId || !Array.isArray(sessions)) return "";

  const byId = new Map();
  for (const session of sessions) {
    const id = normalizeId(session?.id);
    if (id !== null) {
      byId.set(id, { ...session, id, parentId: getParentId(session) });
    }
  }

  const parts = [];
  const seen = new Set();
  let current = byId.get(targetId);
  while (current && !seen.has(current.id)) {
    seen.add(current.id);
    parts.unshift(current.name);
    current = current.parentId ? byId.get(current.parentId) : null;
  }

  return parts.join(" › ");
}

export function pickInitialCarnaticSelection(sessions = [], exercises = []) {
  if (!Array.isArray(exercises) || !exercises.length) return null;
  const carnaticIds = getCarnaticSessionIds(sessions);
  if (!carnaticIds.size) return exercises[0];
  return (
    exercises.find((exercise) => carnaticIds.has(normalizeId(exercise?.sessionId))) ||
    exercises[0]
  );
}
