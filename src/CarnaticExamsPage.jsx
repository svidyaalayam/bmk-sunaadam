import { useEffect, useState } from "react";
import AccountMenu from "./AccountMenu";
import { apiFetch, useAuth } from "./auth";
import { sanitizeRichText } from "./sanitizeRichText";

function ExamNavigation() {
  return (
    <nav className="top-nav" aria-label="Main navigation">
      <a href="/carnatic">Carnatic notes</a>
      <a href="/shruthi">Shruthi tuner</a>
      <a href="/quiz">Quiz &amp; Exams</a>
      <span aria-current="page">Carnatic Exams</span>
      <a href="/about">About &amp; guide</a>
      <AccountMenu />
    </nav>
  );
}

export default function CarnaticExamsPage() {
  const { user, loading: authLoading, authError } = useAuth();
  const [boards, setBoards] = useState([]);
  const [catalogLoading, setCatalogLoading] = useState(true);
  const [catalogError, setCatalogError] = useState("");
  const [selectedBoardId, setSelectedBoardId] = useState(null);
  const [selectedLevelId, setSelectedLevelId] = useState(null);
  const [practice, setPractice] = useState(null);
  const [questions, setQuestions] = useState([]);
  const [questionsLoading, setQuestionsLoading] = useState(false);
  const [questionsError, setQuestionsError] = useState("");
  const [questionIndex, setQuestionIndex] = useState(0);
  const [answer, setAnswer] = useState("");
  const [answerResult, setAnswerResult] = useState(null);
  const [answerLoading, setAnswerLoading] = useState(false);
  const [score, setScore] = useState(0);

  useEffect(() => {
    if (authLoading || !user) return undefined;
    const controller = new AbortController();
    setCatalogLoading(true);
    setCatalogError("");
    apiFetch("/api/carnatic-exams/", { signal: controller.signal })
      .then((data) => {
        if (!Array.isArray(data.boards)) {
          throw new Error("The exam catalog response is invalid.");
        }
        setBoards(data.boards);
      })
      .catch((error) => {
        if (error.name !== "AbortError") {
          setCatalogError(error instanceof Error ? error.message : "Could not load Carnatic exams.");
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) setCatalogLoading(false);
      });
    return () => controller.abort();
  }, [authLoading, user]);

  const selectedBoard = boards.find((board) => board.id === selectedBoardId) || null;
  const selectedLevel = selectedBoard?.levels.find((level) => level.id === selectedLevelId) || null;
  const activeQuestion = questions[questionIndex] || null;
  const isComplete = Boolean(practice && !questionsLoading && questions.length && !activeQuestion);

  async function startPractice(kind, item) {
    setPractice({
      kind,
      id: item.id,
      title: item.title || item.name,
      subtitle: kind === "topic" ? "Syllabus topic practice" : "Model question paper",
      instructions: item.instructions || "",
      durationMinutes: item.durationMinutes || 0,
    });
    setQuestions([]);
    setQuestionsLoading(true);
    setQuestionsError("");
    setQuestionIndex(0);
    setAnswer("");
    setAnswerResult(null);
    setScore(0);

    try {
      const data = await apiFetch(
        `/api/carnatic-exams/questions/?${kind}Id=${encodeURIComponent(item.id)}`,
      );
      if (!Array.isArray(data.questions)) {
        throw new Error("The exam questions response is invalid.");
      }
      setQuestions(data.questions);
    } catch (error) {
      setQuestionsError(error instanceof Error ? error.message : "Could not load questions.");
    } finally {
      setQuestionsLoading(false);
    }
  }

  function returnToCatalog() {
    setPractice(null);
    setQuestions([]);
    setQuestionsError("");
    setAnswerResult(null);
    setAnswer("");
  }

  function goBack() {
    if (practice) {
      returnToCatalog();
    } else if (selectedLevelId !== null) {
      setSelectedLevelId(null);
    } else if (selectedBoardId !== null) {
      setSelectedBoardId(null);
    } else {
      window.location.href = "/quiz";
    }
  }

  async function submitAnswer(event) {
    event.preventDefault();
    if (!activeQuestion || !answer.trim() || answerLoading || answerResult) return;
    setAnswerLoading(true);
    setQuestionsError("");
    try {
      const result = await apiFetch(`/api/carnatic-exams/questions/${activeQuestion.id}/answer/`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ answer }),
      });
      setAnswerResult(result);
      if (result.correct) setScore((current) => current + 1);
    } catch (error) {
      setQuestionsError(error instanceof Error ? error.message : "Could not check your answer.");
    } finally {
      setAnswerLoading(false);
    }
  }

  function nextQuestion() {
    setQuestionIndex((current) => current + 1);
    setAnswer("");
    setAnswerResult(null);
    setQuestionsError("");
  }

  if (authLoading) {
    return (
      <main className="page quiz-page">
        <ExamNavigation />
        <p className="status" role="status">Checking your account…</p>
      </main>
    );
  }

  if (!user) {
    return (
      <main className="page quiz-page">
        <ExamNavigation />
        <section className="student-access-gate" role="region" aria-label="Access denied">
          <h2>Access denied</h2>
          <p>{authError || "Sign in with an active account to access Carnatic exams."}</p>
        </section>
      </main>
    );
  }

  return (
    <main className="page quiz-page">
      <ExamNavigation />
      <header className="heading">
        <p className="eyebrow">QUIZ &amp; EXAMS</p>
        <h1>Carnatic Exams</h1>
        <p className="lede">Explore board syllabi, practice topics, and try model question papers.</p>
      </header>

      <div className="exam-page-toolbar">
        <button type="button" className="quiz-back-button" onClick={goBack}>
          {practice ? "Back to syllabus" : selectedLevelId !== null ? "Back to levels" : "Back to Quiz & Exams"}
        </button>
        {selectedBoard && <span>{selectedBoard.name}{selectedLevel ? ` · ${selectedLevel.name}` : ""}</span>}
      </div>

      {catalogLoading ? (
        <p className="status" role="status">Loading Carnatic exam boards…</p>
      ) : catalogError ? (
        <section className="student-access-gate" role="region" aria-label="Exam catalog error">
          <h2>Could not load exams</h2>
          <p>{catalogError}</p>
        </section>
      ) : practice ? (
        <section className="quiz-round exam-practice" aria-label="Exam question practice">
          <div className="quiz-round-header">
            <div>
              <p className="eyebrow">{practice.subtitle}</p>
              <h2>{practice.title}</h2>
            </div>
            {questions.length > 0 && !isComplete && (
              <span className="quiz-score" aria-live="polite">
                Question {questionIndex + 1} of {questions.length} · Score {score}
              </span>
            )}
          </div>

          {practice.instructions && <p>{practice.instructions}</p>}
          {practice.durationMinutes > 0 && (
            <p className="exam-paper-duration">Suggested time: {practice.durationMinutes} minutes</p>
          )}
          {questionsLoading ? (
            <p className="status" role="status">Loading questions…</p>
          ) : questionsError ? (
            <p className="quiz-error" role="alert">{questionsError}</p>
          ) : !questions.length ? (
            <div className="exam-empty-state">
              <p>No active questions have been added to this item yet.</p>
              <button type="button" className="quiz-next-button" onClick={returnToCatalog}>
                Back to syllabus
              </button>
            </div>
          ) : isComplete ? (
            <div className="exam-results" role="status">
              <h3>Practice complete</h3>
              <p>Your score: <strong>{score} / {questions.length}</strong></p>
              <button type="button" className="quiz-next-button" onClick={returnToCatalog}>
                Back to syllabus
              </button>
            </div>
          ) : activeQuestion ? (
            <form onSubmit={submitAnswer}>
              <p className="exam-question-prompt">{activeQuestion.prompt}</p>
              {activeQuestion.type === "multiple_choice" ? (
                <fieldset className="exam-answer-options" disabled={Boolean(answerResult) || answerLoading}>
                  <legend>Choose an answer</legend>
                  {activeQuestion.options.map((option) => (
                    <label className="exam-answer-option" key={option}>
                      <input
                        type="radio"
                        name={`question-${activeQuestion.id}`}
                        value={option}
                        checked={answer === option}
                        onChange={(event) => setAnswer(event.target.value)}
                      />
                      <span>{option}</span>
                    </label>
                  ))}
                </fieldset>
              ) : activeQuestion.type === "true_false" ? (
                <div className="exam-answer-options">
                  {["True", "False"].map((option) => (
                    <label className="exam-answer-option" key={option}>
                      <input
                        type="radio"
                        name={`question-${activeQuestion.id}`}
                        value={option}
                        checked={answer.toLowerCase() === option.toLowerCase()}
                        disabled={Boolean(answerResult) || answerLoading}
                        onChange={(event) => setAnswer(event.target.value)}
                      />
                      <span>{option}</span>
                    </label>
                  ))}
                </div>
              ) : (
                <label className="exam-short-answer">
                  <span>Your answer</span>
                  <input
                    type="text"
                    value={answer}
                    onChange={(event) => setAnswer(event.target.value)}
                    disabled={Boolean(answerResult) || answerLoading}
                    autoComplete="off"
                  />
                </label>
              )}

              {answerResult && (
                <div
                  className={`quiz-feedback ${answerResult.correct ? "is-correct" : "is-missed"}`}
                  role="status"
                >
                  <strong>{answerResult.correct ? "Correct!" : "Not quite."}</strong>
                  {!answerResult.correct && <span> Correct answer: {answerResult.correctAnswer}</span>}
                  {answerResult.explanation && <p>{answerResult.explanation}</p>}
                </div>
              )}
              {questionsError && <p className="quiz-error" role="alert">{questionsError}</p>}
              {!answerResult ? (
                <button
                  type="submit"
                  className="quiz-next-button"
                  disabled={!answer.trim() || answerLoading}
                >
                  {answerLoading ? "Checking…" : "Check answer"}
                </button>
              ) : (
                <button type="button" className="quiz-next-button" onClick={nextQuestion}>
                  {questionIndex + 1 === questions.length ? "See results" : "Next question"}
                </button>
              )}
            </form>
          ) : null}
        </section>
      ) : catalogError ? null : !selectedBoard ? (
        <section className="quiz-game-list" aria-label="Carnatic exam boards">
          {boards.length ? boards.map((board, index) => (
            <button
              className="quiz-game-card"
              type="button"
              key={board.id}
              onClick={() => setSelectedBoardId(board.id)}
            >
              <span className="quiz-game-number">{String(index + 1).padStart(2, "0")}</span>
              <span className="quiz-game-title">{board.shortName || board.name}</span>
              <span className="quiz-game-description">{board.description || "Browse syllabus levels and model papers."}</span>
              <span className="quiz-game-action">{board.levels.length} level{board.levels.length === 1 ? "" : "s"}</span>
            </button>
          )) : (
            <p className="exam-empty-state">Carnatic exam boards will appear here when published by the admin.</p>
          )}
        </section>
      ) : !selectedLevel ? (
        <section className="quiz-game-list" aria-label={`${selectedBoard.name} levels`}>
          {selectedBoard.levels.length ? selectedBoard.levels.map((level, index) => (
            <div
              className="quiz-game-card"
              role="button"
              tabIndex={0}
              key={level.id}
              onClick={() => setSelectedLevelId(level.id)}
              onKeyDown={(event) => {
                if (event.key === "Enter" || event.key === " ") {
                  event.preventDefault();
                  setSelectedLevelId(level.id);
                }
              }}
            >
              <span className="quiz-game-number">{String(index + 1).padStart(2, "0")}</span>
              <span className="quiz-game-title">{level.name}</span>
              <div
                className="quiz-game-description quiz-game-description--rich"
                dangerouslySetInnerHTML={{
                  __html: sanitizeRichText(
                    level.description || "View syllabus topics and model question papers.",
                  ),
                }}
              />
              <span className="quiz-game-action">
                {level.topics.length} topic{level.topics.length === 1 ? "" : "s"} · {level.papers.length} paper{level.papers.length === 1 ? "" : "s"}
              </span>
            </div>
          )) : (
            <p className="exam-empty-state">No active levels have been added for this board.</p>
          )}
        </section>
      ) : (
        <div className="exam-level-content">
          <section aria-labelledby="exam-topics-title">
            <h2 id="exam-topics-title">Syllabus topics</h2>
            {selectedLevel.topics.length ? (
              <div className="quiz-game-list">
                {selectedLevel.topics.map((topic, index) => (
                  <div
                    className="quiz-game-card"
                    role="button"
                    tabIndex={0}
                    key={topic.id}
                    onClick={() => startPractice("topic", topic)}
                    onKeyDown={(event) => {
                      if (event.key === "Enter" || event.key === " ") {
                        event.preventDefault();
                        startPractice("topic", topic);
                      }
                    }}
                  >
                    <span className="quiz-game-number">{String(index + 1).padStart(2, "0")}</span>
                    <span className="quiz-game-title">{topic.title}</span>
                    <div
                      className="quiz-game-description quiz-game-description--rich"
                      dangerouslySetInnerHTML={{
                        __html: sanitizeRichText(
                          topic.description || "Practice questions from this syllabus topic.",
                        ),
                      }}
                    />
                    <span className="quiz-game-action">
                      {topic.questionCount} question{topic.questionCount === 1 ? "" : "s"}
                    </span>
                  </div>
                ))}
              </div>
            ) : (
              <p className="exam-empty-state">No syllabus topics have been added for this level.</p>
            )}
          </section>

          <section aria-labelledby="exam-papers-title">
            <h2 id="exam-papers-title">Model question papers</h2>
            {selectedLevel.papers.length ? (
              <div className="quiz-game-list">
                {selectedLevel.papers.map((paper, index) => (
                  <button
                    className="quiz-game-card"
                    type="button"
                    key={paper.id}
                    onClick={() => startPractice("paper", paper)}
                  >
                    <span className="quiz-game-number">{String(index + 1).padStart(2, "0")}</span>
                    <span className="quiz-game-title">{paper.title}</span>
                    <span className="quiz-game-description">
                      {paper.year ? `Year: ${paper.year}. ` : ""}
                      {paper.instructions || "Practice this model question paper."}
                    </span>
                    <span className="quiz-game-action">
                      {paper.questionCount} question{paper.questionCount === 1 ? "" : "s"}
                      {paper.durationMinutes ? ` · ${paper.durationMinutes} min` : ""}
                    </span>
                  </button>
                ))}
              </div>
            ) : (
              <p className="exam-empty-state">No model question papers have been added for this level.</p>
            )}
          </section>
        </div>
      )}
    </main>
  );
}
