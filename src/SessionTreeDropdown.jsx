import { useEffect, useMemo, useRef, useState } from "react";
import {
  buildSessionTree,
  collectParentSessionIds,
  flattenSessionTree,
  getSessionBreadcrumb,
} from "./sessionTree";

export function SessionTreeDropdown({
  labelledBy,
  sessions,
  exercises,
  selectedSessionId,
  disabled = false,
  onSelectSession,
}) {
  const containerRef = useRef(null);
  const triggerRef = useRef(null);
  const optionRefs = useRef([]);

  const tree = useMemo(() => buildSessionTree(sessions), [sessions]);
  const allParentIds = useMemo(() => collectParentSessionIds(tree), [tree]);

  const [open, setOpen] = useState(false);
  const [expandedIds, setExpandedIds] = useState(() => new Set(allParentIds));
  const [focusedIndex, setFocusedIndex] = useState(0);

  const exerciseCounts = useMemo(() => {
    const counts = new Map();
    if (!Array.isArray(exercises)) return counts;
    for (const exercise of exercises) {
      if (exercise?.sessionId === null || exercise?.sessionId === undefined) continue;
      const key = String(exercise.sessionId);
      counts.set(key, (counts.get(key) || 0) + 1);
    }
    return counts;
  }, [exercises]);

  const rows = useMemo(
    () => flattenSessionTree(tree, expandedIds),
    [tree, expandedIds],
  );

  const allTreeRows = useMemo(() => flattenSessionTree(tree), [tree]);

  const selectedId = selectedSessionId != null ? String(selectedSessionId) : "";
  const selectedRow =
    allTreeRows.find((row) => row.session.id === selectedId) ||
    allTreeRows.find((row) => (exerciseCounts.get(row.session.id) || 0) > 0) ||
    allTreeRows[0] ||
    null;

  const selectedLabel = selectedRow?.session?.name || "Select session";
  const selectedBreadcrumb = getSessionBreadcrumb(sessions, selectedRow?.session?.id);

  useEffect(() => {
    if (!open) return undefined;

    function handlePointerDown(event) {
      if (containerRef.current && !containerRef.current.contains(event.target)) {
        setOpen(false);
      }
    }

    function handleWindowKeyDown(event) {
      if (event.key === "Escape") {
        setOpen(false);
        triggerRef.current?.focus();
      }
    }

    document.addEventListener("pointerdown", handlePointerDown);
    window.addEventListener("keydown", handleWindowKeyDown);
    return () => {
      document.removeEventListener("pointerdown", handlePointerDown);
      window.removeEventListener("keydown", handleWindowKeyDown);
    };
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const target = optionRefs.current[focusedIndex];
    if (target && typeof target.focus === "function") {
      target.focus({ preventScroll: true });
    }
  }, [open, focusedIndex]);

  function openDropdown() {
    if (disabled || !tree.length) return;
    const defaultExpanded = collectParentSessionIds(tree);
    setExpandedIds(defaultExpanded);
    const expandedRows = flattenSessionTree(tree, defaultExpanded);
    const selectedIdx = expandedRows.findIndex((row) => row.session.id === selectedId);
    setFocusedIndex(selectedIdx >= 0 ? selectedIdx : 0);
    setOpen(true);
  }

  function toggleDropdown() {
    if (open) {
      setOpen(false);
    } else {
      openDropdown();
    }
  }

  function toggleExpanded(sessionId) {
    setExpandedIds((current) => {
      const next = new Set(current);
      if (next.has(sessionId)) {
        next.delete(sessionId);
      } else {
        next.add(sessionId);
      }
      return next;
    });
  }

  function handleActivateRow(row) {
    const directCount = exerciseCounts.get(row.session.id) || 0;
    if (row.hasChildren && directCount === 0) {
      toggleExpanded(row.session.id);
      return;
    }
    onSelectSession(row.session.id);
    setOpen(false);
    triggerRef.current?.focus();
  }

  function handleTriggerKeyDown(event) {
    if (disabled) return;
    if (event.key === "ArrowDown" || event.key === "ArrowUp" || event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      if (!open) {
        openDropdown();
      }
    }
  }

  function handleTreeKeyDown(event, row, index) {
    if (event.key === "ArrowDown") {
      event.preventDefault();
      setFocusedIndex(Math.min(rows.length - 1, index + 1));
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      setFocusedIndex(Math.max(0, index - 1));
    } else if (event.key === "Home") {
      event.preventDefault();
      setFocusedIndex(0);
    } else if (event.key === "End") {
      event.preventDefault();
      setFocusedIndex(Math.max(0, rows.length - 1));
    } else if (event.key === "ArrowRight" && row.hasChildren) {
      event.preventDefault();
      if (!expandedIds.has(row.session.id)) {
        toggleExpanded(row.session.id);
      } else if (index + 1 < rows.length) {
        setFocusedIndex(index + 1);
      }
    } else if (event.key === "ArrowLeft") {
      event.preventDefault();
      if (row.hasChildren && expandedIds.has(row.session.id)) {
        toggleExpanded(row.session.id);
      } else if (row.session.parentId) {
        const parentIdx = rows.findIndex((item) => item.session.id === row.session.parentId);
        if (parentIdx >= 0) setFocusedIndex(parentIdx);
      }
    } else if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      handleActivateRow(row);
    } else if (event.key === "Tab") {
      setOpen(false);
    }
  }

  return (
    <div
      ref={containerRef}
      className={`session-tree-dropdown${open ? " session-tree-dropdown--open" : ""}${disabled ? " session-tree-dropdown--disabled" : ""}`}
    >
      <button
        ref={triggerRef}
        type="button"
        className="session-tree-trigger"
        aria-labelledby={labelledBy}
        aria-haspopup="tree"
        aria-expanded={open}
        title={selectedBreadcrumb || selectedLabel}
        disabled={disabled}
        onClick={toggleDropdown}
        onKeyDown={handleTriggerKeyDown}
      >
        <span className="session-tree-trigger-text">{selectedLabel}</span>
        <span className="session-tree-trigger-caret" aria-hidden="true">
          <svg width="12" height="8" viewBox="0 0 12 8" fill="none">
            <path
              d="M1.4 0L6 4.6 10.6 0 12 1.4l-6 6-6-6z"
              fill="currentColor"
            />
          </svg>
        </span>
      </button>

      {open && (
        <div className="session-tree-popover">
          <div className="session-tree-list" role="tree" aria-labelledby={labelledBy}>
            {rows.map((row, index) => {
              const { session, depth, hasChildren, isLastChild, ancestorGuides } = row;
              const isExpanded = expandedIds.has(session.id);
              const isSelected = session.id === selectedRow?.session?.id;
              const directCount = exerciseCounts.get(session.id) || 0;
              const isContainerOnly = hasChildren && directCount === 0;

              return (
                <div
                  key={session.id}
                  ref={(el) => {
                    optionRefs.current[index] = el;
                  }}
                  role="treeitem"
                  tabIndex={index === focusedIndex ? 0 : -1}
                  aria-level={depth + 1}
                  aria-expanded={hasChildren ? isExpanded : undefined}
                  aria-selected={isSelected}
                  className={`session-tree-node${
                    depth === 0 ? " session-tree-node--root" : ""
                  }${isContainerOnly ? " session-tree-node--group" : ""}${
                    isSelected ? " session-tree-node--selected" : ""
                  }`}
                  onClick={() => handleActivateRow(row)}
                  onKeyDown={(event) => handleTreeKeyDown(event, row, index)}
                >
                  {depth > 0 && (
                    <span className="session-tree-connectors" aria-hidden="true">
                      {ancestorGuides.map((hasLine, guideIdx) => (
                        <span
                          key={guideIdx}
                          className={`session-tree-guide${hasLine ? " session-tree-guide--line" : ""}`}
                        />
                      ))}
                      <span
                        className={`session-tree-branch${isLastChild ? " session-tree-branch--last" : ""}`}
                      />
                    </span>
                  )}

                  {hasChildren ? (
                    <button
                      type="button"
                      tabIndex={-1}
                      className="session-tree-toggle"
                      aria-label={`${isExpanded ? "Collapse" : "Expand"} ${session.name}`}
                      onClick={(event) => {
                        event.stopPropagation();
                        toggleExpanded(session.id);
                      }}
                    >
                      <svg
                        width="10"
                        height="10"
                        viewBox="0 0 10 10"
                        fill="none"
                        className={isExpanded ? "is-expanded" : ""}
                      >
                        <path
                          d="M3 1.5L7 5L3 8.5"
                          stroke="currentColor"
                          strokeWidth="1.6"
                          strokeLinecap="round"
                          strokeLinejoin="round"
                        />
                      </svg>
                    </button>
                  ) : (
                    depth === 0 && <span className="session-tree-leaf-dot" aria-hidden="true" />
                  )}

                  <span className="session-tree-label">{session.name}</span>

                  <span className="session-tree-meta">
                    {directCount > 0 && (
                      <span
                        className="session-tree-count"
                        title={`${directCount} exercise${directCount === 1 ? "" : "s"}`}
                      >
                        {directCount}
                      </span>
                    )}
                    {isContainerOnly && (
                      <span className="session-tree-group-badge">
                        {session.children.length}
                      </span>
                    )}
                    {isSelected && (
                      <span className="session-tree-check" aria-hidden="true">
                        ✓
                      </span>
                    )}
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
