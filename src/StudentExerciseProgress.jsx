import { useMemo, useState } from "react";
import { apiFetch } from "./auth";
import { SessionTreeDropdown } from "./SessionTreeDropdown";

const PART_QUESTIONS = [
  {
    field: "understood",
    statusField: "understoodStatus",
    label: "Understood exercise?",
    fullPrompt: "Have you understood this exercise?",
  },
  {
    field: "memorised",
    statusField: "memorisedStatus",
    label: "Memorised this part?",
    fullPrompt: "Have you memorised this part?",
  },
  {
    field: "singWithTalam",
    statusField: "singWithTalamStatus",
    label: "Sing with Talam?",
    fullPrompt: "Can you sing playing with Talam?",
  },
  {
    field: "playInstrumentWithBeat",
    statusField: "playInstrumentWithBeatStatus",
    label: "Instrument with beat?",
    fullPrompt: "Can you play instrument following the beat?",
  },
  {
    field: "recordedAndSent",
    statusField: "recordedAndSentStatus",
    label: "Recorded & sent?",
    fullPrompt: "Have you recorded the session and sent to teacher?",
  },
];

function statusLabel(status) {
  if (status === "agreed") return "Agreed";
  if (status === "more_practice") return "More practice required";
  return "Pending";
}

function statusClass(status) {
  if (status === "agreed") return "progress-badge--agreed";
  if (status === "more_practice") return "progress-badge--practice";
  return "progress-badge--pending";
}

export function StudentExerciseProgress({
  user,
  sessions,
  exercises,
  studentExercisesData,
  onReload,
}) {
  const [busyKey, setBusyKey] = useState("");
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [filterStudentId, setFilterStudentId] = useState("");
  const [selectedSessionId, setSelectedSessionId] = useState("");
  const [selectedExerciseId, setSelectedExerciseId] = useState("");

  const sessionNameById = useMemo(() => {
    const map = new Map();
    for (const session of sessions || []) {
      map.set(String(session.id), session.name);
    }
    return map;
  }, [sessions]);

  const accesses = studentExercisesData?.accesses || [];
  const students = studentExercisesData?.students || [];

  const accessByExerciseId = useMemo(() => {
    const map = new Map();
    for (const item of accesses) {
      map.set(String(item.exerciseId), item);
    }
    return map;
  }, [accesses]);

  async function requestAccess(exerciseId) {
    setBusyKey(`req-${exerciseId}`);
    setError("");
    setMessage("");
    try {
      await apiFetch("/api/student-exercises/request/", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ exerciseId: Number(exerciseId) }),
      });
      setMessage("Exercise access request sent.");
      await onReload();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not request exercise access.");
    } finally {
      setBusyKey("");
    }
  }

  async function updateDeclaration(exerciseId, payload) {
    const key = `decl-${exerciseId}-${payload.partKey || "full"}`;
    setBusyKey(key);
    setError("");
    try {
      await apiFetch(`/api/student-exercises/${exerciseId}/declaration/`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      await onReload();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save your declaration.");
    } finally {
      setBusyKey("");
    }
  }

  async function reviewAccess(studentId, exerciseId, status) {
    setBusyKey(`grant-${studentId}-${exerciseId}`);
    setError("");
    setMessage("");
    try {
      await apiFetch("/api/student-exercises/grant/", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          studentId: Number(studentId),
          exerciseId: Number(exerciseId),
          status,
        }),
      });
      setMessage(
        status === "approved"
          ? "Exercise access approved."
          : "Exercise access request rejected.",
      );
      await onReload();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not update exercise access.");
    } finally {
      setBusyKey("");
    }
  }

  async function verifyAnswer(accessId, payload) {
    setBusyKey(`verify-${accessId}-${payload.partKey || "full"}-${payload.field}`);
    setError("");
    try {
      await apiFetch(`/api/student-exercises/access/${accessId}/verify/`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      await onReload();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save verification.");
    } finally {
      setBusyKey("");
    }
  }

  async function removeAccess(accessId) {
    setBusyKey(`remove-${accessId}`);
    setError("");
    setMessage("");
    try {
      await apiFetch(`/api/student-exercises/access/${accessId}/`, {
        method: "DELETE",
      });
      setMessage("Exercise access removed.");
      await onReload();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not remove exercise access.");
    } finally {
      setBusyKey("");
    }
  }

  if (user?.role === "student") {
    const selectableExercises = exercises || [];
    const effectiveSessionId = selectableExercises.some(
      (ex) => String(ex.sessionId) === String(selectedSessionId),
    )
      ? String(selectedSessionId)
      : String(selectableExercises[0]?.sessionId || "");
    const sessionExercises = selectableExercises.filter(
      (ex) => String(ex.sessionId) === effectiveSessionId,
    );
    const effectiveExerciseId = sessionExercises.some(
      (ex) => String(ex.id) === String(selectedExerciseId),
    )
      ? String(selectedExerciseId)
      : String(sessionExercises[0]?.id || "");
    const selectedExercise =
      sessionExercises.find((ex) => String(ex.id) === effectiveExerciseId) || null;
    const selectedAccess = selectedExercise
      ? accessByExerciseId.get(String(selectedExercise.id)) || null
      : null;

    return (
      <section className="class-workspace">
        <h2>My exercises &amp; progress</h2>
        {error && <p className="practice-recording-error" role="alert">{error}</p>}
        {message && <p className="class-action-message" role="status">{message}</p>}

        {selectableExercises.length ? (
          <>
            <div className="controls-row curriculum-row">
              <div className="curriculum-select session-select">
                <span id="dashboard-student-session-label" className="control-label">
                  Session
                </span>
                <SessionTreeDropdown
                  labelledBy="dashboard-student-session-label"
                  sessions={sessions}
                  exercises={selectableExercises}
                  selectedSessionId={effectiveSessionId}
                  onSelectSession={(nextSessionId) => {
                    setSelectedSessionId(String(nextSessionId));
                    const firstEx = selectableExercises.find(
                      (ex) => String(ex.sessionId) === String(nextSessionId),
                    );
                    setSelectedExerciseId(firstEx ? String(firstEx.id) : "");
                  }}
                />
              </div>
              <label className="curriculum-select">
                <span className="control-label">Exercise</span>
                <select
                  value={effectiveExerciseId}
                  onChange={(event) => setSelectedExerciseId(event.target.value)}
                >
                  {sessionExercises.map((exercise) => {
                    const acc = accessByExerciseId.get(String(exercise.id));
                    const suffix =
                      acc?.status === "approved"
                        ? ""
                        : acc?.status === "pending"
                          ? " (Pending)"
                          : " (No access)";
                    return (
                      <option value={String(exercise.id)} key={exercise.id}>
                        {exercise.title}{suffix}
                      </option>
                    );
                  })}
                </select>
              </label>
            </div>

            {selectedAccess?.status === "approved" ? (
              <div className="student-exercise-list">
                <article key={selectedAccess.id} className="student-exercise-card">
                  <div className="student-exercise-card-header">
                    <div>
                      <p className="class-homework-class">{selectedAccess.sessionName}</p>
                      <h3>{selectedAccess.exerciseTitle}</h3>
                    </div>
                    <div className="student-exercise-card-actions">
                      <span
                        className={`progress-pill${selectedAccess.progressPercent === 100 ? " progress-pill--complete" : ""}`}
                      >
                        {selectedAccess.progressPercent === 100
                          ? "100% achieved"
                          : `${selectedAccess.progressPercent}% (${selectedAccess.agreedCount}/${selectedAccess.totalCount} agreed)`}
                      </span>
                      <a
                        className="secondary button-link"
                        href={`/?exercise=${selectedAccess.exerciseId}`}
                      >
                        Open exercise
                      </a>
                    </div>
                  </div>

                  <div className="dashboard-table-wrap">
                    <table className="dashboard-table student-progress-table">
                      <thead>
                        <tr>
                          <th scope="col">Playback part / table</th>
                          <th scope="col">Listens</th>
                          <th scope="col">Action</th>
                          {PART_QUESTIONS.map((q) => (
                            <th key={q.field} scope="col" title={q.fullPrompt}>
                              {q.label}
                            </th>
                          ))}
                        </tr>
                      </thead>
                      <tbody>
                        {selectedAccess.parts.map((part) => (
                          <tr key={part.partKey}>
                            <td>{part.partLabel}</td>
                            <td>{part.listenCount}</td>
                            <td>
                              <a
                                className="secondary tiny-btn button-link"
                                href={`/?exercise=${selectedAccess.exerciseId}&part=${encodeURIComponent(part.partKey)}`}
                              >
                                View/Play
                              </a>
                            </td>
                            {PART_QUESTIONS.map((q) => {
                              const checked = Boolean(part[q.field]);
                              const status = part[q.statusField];
                              return (
                                <td key={q.field}>
                                  <label className="student-tick-cell">
                                    <input
                                      type="checkbox"
                                      checked={checked}
                                      disabled={busyKey === `decl-${selectedAccess.exerciseId}-${part.partKey}`}
                                      onChange={(event) =>
                                        updateDeclaration(selectedAccess.exerciseId, {
                                          partKey: part.partKey,
                                          [q.field]: event.target.checked,
                                        })
                                      }
                                    />
                                    <span className={`progress-badge ${statusClass(status)}`}>
                                      {statusLabel(status)}
                                    </span>
                                  </label>
                                </td>
                              );
                            })}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>

                  <div className="student-full-exercise-question">
                    <label className="student-tick-inline">
                      <input
                        type="checkbox"
                        checked={Boolean(selectedAccess.playAllSectionsWithTalam)}
                        disabled={busyKey === `decl-${selectedAccess.exerciseId}-full`}
                        onChange={(event) =>
                          updateDeclaration(selectedAccess.exerciseId, {
                            playAllSectionsWithTalam: event.target.checked,
                          })
                        }
                      />
                      <span>Can you play all sections continuously with Talam?</span>
                    </label>
                    <span className={`progress-badge ${statusClass(selectedAccess.playAllSectionsWithTalamStatus)}`}>
                      {statusLabel(selectedAccess.playAllSectionsWithTalamStatus)}
                    </span>
                  </div>
                </article>
              </div>
            ) : selectedExercise ? (
              <div className="student-access-gate" role="region" aria-label="Exercise access required">
                <p className="class-homework-class">
                  {sessionNameById.get(String(selectedExercise.sessionId)) || "Session"}
                </p>
                <h3>{selectedExercise.title}</h3>
                <p>You don't have access to this exercise. Request for access.</p>
                <div className="student-access-gate-actions">
                  {selectedAccess?.status === "pending" ? (
                    <span className="progress-badge progress-badge--pending">
                      Access request pending approval
                    </span>
                  ) : (
                    <>
                      {selectedAccess?.status === "rejected" && (
                        <span className="progress-badge progress-badge--practice">
                          Previous request rejected
                        </span>
                      )}
                      <button
                        type="button"
                        disabled={busyKey === `req-${selectedExercise.id}`}
                        onClick={() => requestAccess(selectedExercise.id)}
                      >
                        {busyKey === `req-${selectedExercise.id}` ? "Requesting..." : "Request access"}
                      </button>
                    </>
                  )}
                </div>
              </div>
            ) : (
              <p className="saved-recordings-empty">No exercises in this session.</p>
            )}
          </>
        ) : (
          <p className="saved-recordings-empty">No exercises are available yet.</p>
        )}
      </section>
    );
  }

  if (user?.role === "teacher" || user?.role === "admin") {
    const pendingRequests = accesses.filter((item) => item.status === "pending");
    const selectableExercises = exercises || [];
    const effectiveSessionId = selectableExercises.some(
      (ex) => String(ex.sessionId) === String(selectedSessionId),
    )
      ? String(selectedSessionId)
      : String(selectableExercises[0]?.sessionId || "");
    const sessionExercises = selectableExercises.filter(
      (ex) => String(ex.sessionId) === effectiveSessionId,
    );
    const effectiveExerciseId = sessionExercises.some(
      (ex) => String(ex.id) === String(selectedExerciseId),
    )
      ? String(selectedExerciseId)
      : String(sessionExercises[0]?.id || "");
    const selectedExercise =
      sessionExercises.find((ex) => String(ex.id) === effectiveExerciseId) || null;
    const selectedStudent = filterStudentId
      ? students.find((student) => String(student.id) === String(filterStudentId)) || null
      : null;
    const selectedStudentAccess =
      selectedStudent && selectedExercise
        ? accesses.find(
            (item) =>
              String(item.student.id) === String(selectedStudent.id) &&
              String(item.exerciseId) === String(selectedExercise.id),
          ) || null
        : null;
    const displayedAccesses = accesses.filter(
      (item) =>
        item.status === "approved" &&
        String(item.exerciseId) === effectiveExerciseId &&
        (!filterStudentId || String(item.student.id) === String(filterStudentId)),
    );

    return (
      <section className="class-workspace">
        <h2>Exercise access &amp; student progress</h2>
        {error && <p className="practice-recording-error" role="alert">{error}</p>}
        {message && <p className="class-action-message" role="status">{message}</p>}

        <h3>Pending access requests</h3>
        {pendingRequests.length ? (
          <div className="dashboard-table-wrap">
            <table className="dashboard-table">
              <thead>
                <tr>
                  <th scope="col">Student</th>
                  <th scope="col">Session</th>
                  <th scope="col">Exercise</th>
                  <th scope="col">Previous lesson practiced</th>
                  <th scope="col">Requested</th>
                  <th scope="col">Action</th>
                </tr>
              </thead>
              <tbody>
                {pendingRequests.map((req) => (
                  <tr key={req.id}>
                    <td>{req.student.name} ({req.student.email})</td>
                    <td>{req.sessionName}</td>
                    <td>{req.exerciseTitle}</td>
                    <td>{req.previousLessonNote || "—"}</td>
                    <td>{new Date(req.requestedAt).toLocaleString()}</td>
                    <td className="dashboard-recording-actions">
                      <button
                        type="button"
                        disabled={busyKey === `grant-${req.student.id}-${req.exerciseId}`}
                        onClick={() => reviewAccess(req.student.id, req.exerciseId, "approved")}
                      >
                        Approve
                      </button>
                      <button
                        type="button"
                        className="secondary"
                        disabled={busyKey === `grant-${req.student.id}-${req.exerciseId}`}
                        onClick={() => reviewAccess(req.student.id, req.exerciseId, "rejected")}
                      >
                        Reject
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <p className="saved-recordings-empty">No pending exercise access requests.</p>
        )}

        <h3>Student exercise progress &amp; access</h3>
        {selectableExercises.length ? (
          <>
            <div className="controls-row curriculum-row">
              <label className="curriculum-select">
                <span className="control-label">Student</span>
                <select
                  value={filterStudentId}
                  onChange={(event) => setFilterStudentId(event.target.value)}
                >
                  <option value="">All students</option>
                  {students.map((student) => (
                    <option key={student.id} value={student.id}>
                      {student.name} ({student.email})
                    </option>
                  ))}
                </select>
              </label>
              <div className="curriculum-select session-select">
                <span id="dashboard-staff-session-label" className="control-label">
                  Session
                </span>
                <SessionTreeDropdown
                  labelledBy="dashboard-staff-session-label"
                  sessions={sessions}
                  exercises={selectableExercises}
                  selectedSessionId={effectiveSessionId}
                  onSelectSession={(nextSessionId) => {
                    setSelectedSessionId(String(nextSessionId));
                    const firstEx = selectableExercises.find(
                      (ex) => String(ex.sessionId) === String(nextSessionId),
                    );
                    setSelectedExerciseId(firstEx ? String(firstEx.id) : "");
                  }}
                />
              </div>
              <label className="curriculum-select">
                <span className="control-label">Exercise</span>
                <select
                  value={effectiveExerciseId}
                  onChange={(event) => setSelectedExerciseId(event.target.value)}
                >
                  {sessionExercises.map((exercise) => {
                    let suffix = "";
                    if (selectedStudent) {
                      const acc = accesses.find(
                        (item) =>
                          String(item.student.id) === String(selectedStudent.id) &&
                          String(item.exerciseId) === String(exercise.id),
                      );
                      suffix =
                        acc?.status === "approved"
                          ? ""
                          : acc?.status === "pending"
                            ? " (Pending)"
                            : " (No access)";
                    }
                    return (
                      <option value={String(exercise.id)} key={exercise.id}>
                        {exercise.title}{suffix}
                      </option>
                    );
                  })}
                </select>
              </label>
            </div>

            {selectedStudent && selectedExercise && selectedStudentAccess?.status !== "approved" ? (
              <div className="student-access-gate" role="region" aria-label="Student exercise access">
                <p className="class-homework-class">
                  {selectedStudent.name} ({selectedStudent.email}) ·{" "}
                  {sessionNameById.get(String(selectedExercise.sessionId)) || "Session"}
                </p>
                <h3>{selectedExercise.title}</h3>
                <p>
                  {selectedStudentAccess?.status === "pending"
                    ? "This student has requested access to this exercise."
                    : selectedStudentAccess?.status === "rejected"
                      ? "Access was previously rejected for this student."
                      : "This student does not have access to this exercise yet."}
                </p>
                <div className="student-access-gate-actions">
                  <button
                    type="button"
                    disabled={busyKey === `grant-${selectedStudent.id}-${selectedExercise.id}`}
                    onClick={() =>
                      reviewAccess(selectedStudent.id, selectedExercise.id, "approved")
                    }
                  >
                    {busyKey === `grant-${selectedStudent.id}-${selectedExercise.id}`
                      ? "Granting..."
                      : selectedStudentAccess?.status === "pending"
                        ? "Approve access"
                        : "Grant access"}
                  </button>
                  {selectedStudentAccess?.status === "pending" && (
                    <button
                      type="button"
                      className="secondary"
                      disabled={busyKey === `grant-${selectedStudent.id}-${selectedExercise.id}`}
                      onClick={() =>
                        reviewAccess(selectedStudent.id, selectedExercise.id, "rejected")
                      }
                    >
                      Reject
                    </button>
                  )}
                </div>
              </div>
            ) : displayedAccesses.length ? (
              <div className="student-exercise-list">
                {displayedAccesses.map((access) => (
              <article key={access.id} className="student-exercise-card">
                <div className="student-exercise-card-header">
                  <div>
                    <p className="class-homework-class">
                      {access.student.name} ({access.student.email}) · {access.sessionName}
                    </p>
                    <h3>{access.exerciseTitle}</h3>
                  </div>
                  <div className="student-exercise-card-actions">
                    <span
                      className={`progress-pill${access.progressPercent === 100 ? " progress-pill--complete" : ""}`}
                    >
                      {access.progressPercent === 100
                        ? "100% achieved"
                        : `${access.progressPercent}% (${access.agreedCount}/${access.totalCount} agreed)`}
                    </span>
                    <button
                      type="button"
                      className="secondary dashboard-delete-button"
                      disabled={busyKey === `remove-${access.id}`}
                      onClick={() => removeAccess(access.id)}
                    >
                      {busyKey === `remove-${access.id}` ? "Removing..." : "Remove access"}
                    </button>
                  </div>
                </div>

                <div className="dashboard-table-wrap">
                  <table className="dashboard-table student-progress-table">
                    <thead>
                      <tr>
                        <th scope="col">Playback part / table</th>
                        <th scope="col">Listens</th>
                        <th scope="col">Action</th>
                        {PART_QUESTIONS.map((q) => (
                          <th key={q.field} scope="col" title={q.fullPrompt}>
                            {q.label}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {access.parts.map((part) => (
                        <tr key={part.partKey}>
                          <td>{part.partLabel}</td>
                          <td>{part.listenCount}</td>
                          <td>
                            <a
                              className="secondary tiny-btn button-link"
                              href={`/?exercise=${access.exerciseId}&part=${encodeURIComponent(part.partKey)}`}
                            >
                              View/Play
                            </a>
                          </td>
                          {PART_QUESTIONS.map((q) => {
                            const checked = Boolean(part[q.field]);
                            const status = part[q.statusField];
                            return (
                              <td key={q.field}>
                                <div className="teacher-verify-cell">
                                  <span className="teacher-student-answer">
                                    Student: {checked ? "✓ Yes" : "No"}
                                  </span>
                                  <span className={`progress-badge ${statusClass(status)}`}>
                                    {statusLabel(status)}
                                  </span>
                                  <div className="teacher-verify-actions">
                                    <button
                                      type="button"
                                      className="secondary tiny-btn"
                                      disabled={
                                        status === "agreed" ||
                                        busyKey === `verify-${access.id}-${part.partKey}-${q.field}`
                                      }
                                      onClick={() =>
                                        verifyAnswer(access.id, {
                                          partKey: part.partKey,
                                          field: q.field,
                                          status: "agreed",
                                        })
                                      }
                                    >
                                      Agree
                                    </button>
                                    <button
                                      type="button"
                                      className="secondary tiny-btn"
                                      disabled={
                                        status === "more_practice" ||
                                        busyKey === `verify-${access.id}-${part.partKey}-${q.field}`
                                      }
                                      onClick={() =>
                                        verifyAnswer(access.id, {
                                          partKey: part.partKey,
                                          field: q.field,
                                          status: "more_practice",
                                        })
                                      }
                                    >
                                      More practice
                                    </button>
                                  </div>
                                </div>
                              </td>
                            );
                          })}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                <div className="student-full-exercise-question">
                  <div>
                    <strong>Can you play all sections continuously with Talam?</strong>{" "}
                    <span>(Student: {access.playAllSectionsWithTalam ? "✓ Yes" : "No"})</span>
                  </div>
                  <div className="teacher-verify-actions">
                    <span className={`progress-badge ${statusClass(access.playAllSectionsWithTalamStatus)}`}>
                      {statusLabel(access.playAllSectionsWithTalamStatus)}
                    </span>
                    <button
                      type="button"
                      className="secondary tiny-btn"
                      disabled={
                        access.playAllSectionsWithTalamStatus === "agreed" ||
                        busyKey === `verify-${access.id}-full-playAllSectionsWithTalam`
                      }
                      onClick={() =>
                        verifyAnswer(access.id, {
                          field: "playAllSectionsWithTalam",
                          status: "agreed",
                        })
                      }
                    >
                      Agree
                    </button>
                    <button
                      type="button"
                      className="secondary tiny-btn"
                      disabled={
                        access.playAllSectionsWithTalamStatus === "more_practice" ||
                        busyKey === `verify-${access.id}-full-playAllSectionsWithTalam`
                      }
                      onClick={() =>
                        verifyAnswer(access.id, {
                          field: "playAllSectionsWithTalam",
                          status: "more_practice",
                        })
                      }
                    >
                      More practice
                    </button>
                  </div>
                </div>
              </article>
            ))}
              </div>
            ) : (
              <p className="saved-recordings-empty">
                No students have access to this exercise yet. Select a student above to grant access.
              </p>
            )}
          </>
        ) : (
          <p className="saved-recordings-empty">No exercises are available yet.</p>
        )}
      </section>
    );
  }

  return null;
}
