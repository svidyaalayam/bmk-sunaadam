import { useEffect, useRef, useState } from "react";
import AccountMenu from "./AccountMenu";
import { apiFetch, useAuth } from "./auth";
import { createCarnaticAudio } from "./carnaticAudio";
import { createShruthiBox, SHRUTHI_NOTES } from "./shruthiAudio";
import { SHRUTHI_OPTIONS } from "./shruthiOptions";
import { ALL_MELAKARTAS } from "./melakartaData";
import {
  createTalamQuizQuestion,
  formatAngaSymbols,
  getTalamAnimationFrame,
  SAPTA_TALAMS,
  TALAM_QUIZ_QUESTIONS,
  TALAM_JATHIS,
} from "./talamQuiz";
import {
  createNoteQuizQuestion,
  createRagamQuizQuestion,
  evaluateQuizAnswer,
  getMelakartaNoteChoices,
  getNotePlaybackSequence,
  getRagamSequence,
  MAX_WRONG_ANSWERS,
  NOTE_QUIZ_CHOICES,
} from "./quiz";

function getStoredShruthi() {
  try {
    return localStorage.getItem("carnatic_tuner_shruthi") || "normal-G";
  } catch {
    return "normal-G";
  }
}

function getShruthiIndex(shruthi) {
  const noteName = shruthi.split("-").slice(1).join("-");
  return SHRUTHI_NOTES.findIndex((note) => note.name === noteName);
}

function getRagamChoiceId(ragam) {
  return String(ragam.id ?? ragam.name);
}

function TalamChoiceGrid({
  legend,
  choices = SAPTA_TALAMS,
  selectedId,
  onSelect,
  disabled = false,
  renderChoice,
}) {
  return (
    <fieldset disabled={disabled}>
      <legend>{legend}</legend>
      <div className="quiz-talam-choice-grid">
        {choices.map((talam) => (
          <button
            key={talam.id}
            type="button"
            className={`quiz-answer-button${selectedId === talam.id ? " quiz-talam-choice-selected" : ""}`}
            aria-pressed={selectedId === talam.id}
            onClick={() => onSelect(talam.id)}
          >
            {renderChoice
              ? renderChoice(talam)
              : (
                <>
                  <span className="quiz-talam-option-name">{talam.name}</span>
                  <span className="quiz-talam-anga-symbols">({formatAngaSymbols(talam.angas)})</span>
                </>
              )}
          </button>
        ))}
      </div>
    </fieldset>
  );
}

function JathiChoiceGrid({ selectedId, onSelect, disabled = false }) {
  return (
    <fieldset disabled={disabled}>
      <legend>Choose the Jathi</legend>
      <div className="quiz-talam-choice-grid">
        {TALAM_JATHIS.map((jathi) => (
          <button
            key={jathi.id}
            type="button"
            className={`quiz-answer-button${selectedId === jathi.id ? " quiz-talam-choice-selected" : ""}`}
            aria-pressed={selectedId === jathi.id}
            onClick={() => onSelect(jathi.id)}
          >
            {jathi.name} ({jathi.count})
          </button>
        ))}
      </div>
    </fieldset>
  );
}

export default function QuizPage() {
  const { user, loading: authLoading, authError } = useAuth();
  const audioRef = useRef(null);
  const droneRef = useRef(null);
  const playbackTimerRef = useRef(null);
  const playbackIdRef = useRef(0);
  const previousNoteIdRef = useRef(null);
  const previousRagamIdRef = useRef(null);
  const previousTalamIdRef = useRef(null);
  const talamStartedAtRef = useRef(0);
  const talamElapsedRef = useRef(0);
  const [shruthi, setShruthi] = useState(getStoredShruthi);
  const [dronePlaying, setDronePlaying] = useState(false);
  const [droneNote, setDroneNote] = useState("pa");
  const [droneBusy, setDroneBusy] = useState(false);
  const [game, setGame] = useState(null);
  const [question, setQuestion] = useState(null);
  const [phase, setPhase] = useState("answering");
  const [wrongAnswers, setWrongAnswers] = useState(0);
  const [score, setScore] = useState(0);
  const [rounds, setRounds] = useState(0);
  const [feedback, setFeedback] = useState("");
  const [replayCount, setReplayCount] = useState(0);
  const [audioBusy, setAudioBusy] = useState(false);
  const [audioError, setAudioError] = useState("");
  const [ragams, setRagams] = useState([]);
  const [ragamLoading, setRagamLoading] = useState(true);
  const [ragamError, setRagamError] = useState("");
  const [selectedMelakartaNumber, setSelectedMelakartaNumber] = useState("all");
  const [selectedTalamAnswer, setSelectedTalamAnswer] = useState("");
  const [selectedJathiAnswer, setSelectedJathiAnswer] = useState("");
  const [selectedLearnTalamId, setSelectedLearnTalamId] = useState("");
  const [selectedLearnJathiId, setSelectedLearnJathiId] = useState("");
  const [talamMode, setTalamMode] = useState("test");
  const [talamPlaying, setTalamPlaying] = useState(false);
  const [talamFrame, setTalamFrame] = useState({
    beatIndex: 0,
    beatCount: 1,
    totalBeats: 1,
    progress: 0,
    imageNumber: 0,
  });

  useEffect(() => {
    if (authLoading || !user?.id) return undefined;
    const audio = createCarnaticAudio();
    const drone = createShruthiBox({ getContext: () => audio.getAudioContext() });
    const stopAudio = () => {
      drone.stop();
      audio.stop();
    };
    const handlePageHide = () => {
      playbackIdRef.current += 1;
      if (playbackTimerRef.current !== null) {
        window.clearTimeout(playbackTimerRef.current);
        playbackTimerRef.current = null;
      }
      stopAudio();
      setDronePlaying(false);
      setAudioBusy(false);
    };
    audioRef.current = audio;
    droneRef.current = drone;
    window.addEventListener("pagehide", handlePageHide);
    return () => {
      window.removeEventListener("pagehide", handlePageHide);
      playbackIdRef.current += 1;
      if (playbackTimerRef.current !== null) {
        window.clearTimeout(playbackTimerRef.current);
      }
      stopAudio();
      audio.close();
    };
  }, [authLoading, user?.id]);

  useEffect(() => {
    if (user?.defaultShruthi) setShruthi(user.defaultShruthi);
  }, [user?.defaultShruthi]);

  useEffect(() => {
    if (
      game !== "talams"
      || !talamPlaying
      || !["answering", "learning"].includes(phase)
      || !question
    ) return undefined;
    const updateFrame = () => {
      const elapsed = talamElapsedRef.current + performance.now() - talamStartedAtRef.current;
      setTalamFrame(getTalamAnimationFrame(question, elapsed));
    };
    updateFrame();
    const timer = window.setInterval(updateFrame, 50);
    return () => window.clearInterval(timer);
  }, [game, phase, question, talamPlaying]);

  useEffect(() => {
    if (authLoading || !user?.id) {
      setRagamLoading(false);
      return undefined;
    }
    let active = true;
    const controller = new AbortController();
    setRagamLoading(true);
    setRagamError("");

    apiFetch("/api/curriculum/", { signal: controller.signal })
      .then((data) => {
        if (!Array.isArray(data.ragams)) {
          throw new Error("The curriculum response did not include ragam data.");
        }
        if (active) setRagams(data.ragams);
      })
      .catch((error) => {
        if (active && error.name !== "AbortError") {
          setRagamError(error instanceof Error ? error.message : "Could not load ragams.");
        }
      })
      .finally(() => {
        if (active) setRagamLoading(false);
      });

    return () => {
      active = false;
      controller.abort();
    };
  }, [authLoading, user?.id]);

  function prepareRound(selectedGame, nextQuestion) {
    setGame(selectedGame);
    setQuestion(nextQuestion);
    setWrongAnswers(0);
    setPhase("answering");
    setFeedback("");
    setReplayCount(0);
    setAudioError("");
    setAudioBusy(false);
    setSelectedTalamAnswer("");
    setSelectedJathiAnswer("");
    setTalamPlaying(false);
  }

  function startTalamQuestion() {
    const nextQuestion = createTalamQuizQuestion(Math.random, previousTalamIdRef.current);
    previousTalamIdRef.current = nextQuestion.id;
    prepareRound("talams", nextQuestion);
    setTalamMode("test");
    talamElapsedRef.current = 0;
    talamStartedAtRef.current = performance.now();
    setTalamFrame(getTalamAnimationFrame(nextQuestion, 0));
    setTalamPlaying(true);
  }

  function changeTalamMode(mode) {
    if (mode === "test") {
      startTalamQuestion();
      return;
    }

    setTalamMode("learn");
    setQuestion(null);
    setPhase("learning");
    setWrongAnswers(0);
    setFeedback("");
    setTalamPlaying(false);
    setSelectedTalamAnswer("");
    setSelectedJathiAnswer("");
  }

  function showLearnTalam() {
    const selectedQuestion = TALAM_QUIZ_QUESTIONS.find(
      (item) => item.talamId === selectedLearnTalamId && item.jathiId === selectedLearnJathiId,
    );
    if (!selectedQuestion) {
      setFeedback("Choose a Talam and Jathi to show its beat pattern.");
      return;
    }

    prepareRound("talams", selectedQuestion);
    setTalamMode("learn");
    setPhase("learning");
    talamElapsedRef.current = 0;
    talamStartedAtRef.current = performance.now();
    setTalamFrame(getTalamAnimationFrame(selectedQuestion, 0));
    setTalamPlaying(true);
  }

  function changeLearnTalam(value) {
    setSelectedLearnTalamId(value);
    setQuestion(null);
    setTalamPlaying(false);
    setFeedback("");
  }

  function changeLearnJathi(value) {
    setSelectedLearnJathiId(value);
    setQuestion(null);
    setTalamPlaying(false);
    setFeedback("");
  }

  function toggleTalamAnimation() {
    if (talamPlaying) {
      talamElapsedRef.current += performance.now() - talamStartedAtRef.current;
      setTalamPlaying(false);
      return;
    }
    talamStartedAtRef.current = performance.now();
    setTalamPlaying(true);
  }

  function restartTalamAnimation() {
    if (!question) return;
    talamElapsedRef.current = 0;
    talamStartedAtRef.current = performance.now();
    setTalamFrame(getTalamAnimationFrame(question, 0));
    setTalamPlaying(true);
  }

  function startNoteQuestion(melakartaNumber = selectedMelakartaNumber) {
    const melakarta = melakartaNumber === "all"
      ? null
      : ALL_MELAKARTAS.find((item) => String(item.number) === melakartaNumber);
    const availableChoices = melakarta
      ? getMelakartaNoteChoices(melakarta)
      : NOTE_QUIZ_CHOICES;
    const nextQuestion = createNoteQuizQuestion(
      Math.random,
      previousNoteIdRef.current,
      availableChoices,
    );
    previousNoteIdRef.current = nextQuestion.id;
    prepareRound("notes", nextQuestion);
    void playQuestion("notes", nextQuestion);
  }

  function handleMelakartaChange(event) {
    const value = event.target.value;
    setSelectedMelakartaNumber(value);
    if (game === "notes") startNoteQuestion(value);
  }

  function startGame(selectedGame) {
    if (selectedGame === "notes") {
      startNoteQuestion();
      return;
    }

    if (selectedGame === "talams") {
      startTalamQuestion();
      return;
    }

    try {
      const nextQuestion = createRagamQuizQuestion(ragams, Math.random, previousRagamIdRef.current);
      previousRagamIdRef.current = getRagamChoiceId(nextQuestion.answer);
      prepareRound(selectedGame, nextQuestion);
      void playQuestion(selectedGame, nextQuestion);
    } catch (error) {
      setRagamError(error instanceof Error ? error.message : "Could not start the ragam quiz.");
    }
  }

  function startDrone(selectedShruthi = shruthi, selectedDroneNote = droneNote) {
    const drone = droneRef.current;
    const index = getShruthiIndex(selectedShruthi);
    if (!drone || index < 0) return Promise.reject(new Error("Select a valid Shruthi."));
    return drone.play(index, selectedDroneNote);
  }

  async function toggleDrone() {
    setAudioError("");
    if (dronePlaying) {
      droneRef.current?.stop();
      setDronePlaying(false);
      return;
    }

    setDroneBusy(true);
    try {
      await startDrone();
      setDronePlaying(true);
    } catch (error) {
      setAudioError(error instanceof Error ? error.message : "Could not start the Shruthi drone.");
    } finally {
      setDroneBusy(false);
    }
  }

  async function handleDroneNoteChange(value) {
    setDroneNote(value);
    if (dronePlaying) {
      try {
        await startDrone(shruthi, value);
      } catch (error) {
        setAudioError(error instanceof Error ? error.message : "Could not change the Shruthi drone.");
      }
    }
  }

  async function handleShruthiChange(event) {
    const value = event.target.value;
    setShruthi(value);
    try {
      localStorage.setItem("carnatic_tuner_shruthi", value);
    } catch {
      // The selected Shruthi still works for this page when storage is unavailable.
    }
    if (dronePlaying) {
      try {
        await startDrone(value);
      } catch (error) {
        setAudioError(error instanceof Error ? error.message : "Could not change the Shruthi drone.");
      }
    }
  }

  function scheduleAudioSequence(notes, { playbackId, intervals, duration, volume, intervalMs, countPlayback }) {
    const audio = audioRef.current;
    let noteIndex = 0;
    const playNextNote = () => {
      if (playbackIdRef.current !== playbackId) return;
      if (noteIndex >= notes.length) {
        playbackTimerRef.current = null;
        setAudioBusy(false);
        if (countPlayback) setReplayCount((count) => count + 1);
        return;
      }
      try {
        audio.playNote(notes[noteIndex], shruthi, volume, intervals, "flute", duration);
        noteIndex += 1;
        playbackTimerRef.current = window.setTimeout(
          playNextNote,
          intervalMs ?? duration * 1000 + 120,
        );
      } catch (error) {
        playbackTimerRef.current = null;
        setAudioBusy(false);
        setAudioError(error instanceof Error ? error.message : "Could not play the note.");
      }
    };
    playNextNote();
  }

  async function testNoteChoice(option) {
    if (audioBusy) return;
    const playbackId = ++playbackIdRef.current;
    setAudioBusy(true);
    setAudioError("");
    let sequenceScheduled = false;
    try {
      const audio = audioRef.current;
      if (!audio) throw new Error("Audio is not ready yet. Try again in a moment.");
      await audio.resume();
      if (playbackIdRef.current !== playbackId) return;
      scheduleAudioSequence(
        [option.audioNote],
        {
          playbackId,
          duration: 0.85,
          volume: 0.55,
          countPlayback: false,
        },
      );
      sequenceScheduled = true;
    } catch (error) {
      setAudioError(error instanceof Error ? error.message : "Could not play this note.");
    } finally {
      if (!sequenceScheduled) setAudioBusy(false);
    }
  }

  async function playQuestion(promptGame = game, promptQuestion = question, noteMode = "individual") {
    if (!promptQuestion || audioBusy) return;
    const playbackId = ++playbackIdRef.current;
    setAudioBusy(true);
    setAudioError("");
    setFeedback("");
    let sequenceScheduled = false;
    try {
      const audio = audioRef.current;
      if (!audio) throw new Error("Audio is not ready yet. Try again in a moment.");
      let sequence;
      let intervals;
      let duration;
      let volume;
      let intervalMs;
      if (promptGame === "notes") {
        sequence = getNotePlaybackSequence(promptQuestion.audioNote, noteMode);
        duration = 0.85;
        volume = 0.55;
      } else {
        sequence = getRagamSequence(promptQuestion.answer);
        if (!sequence.length) throw new Error("This ragam has no playable notes.");
        intervals = promptQuestion.answer.swaraIntervals;
        duration = 0.42;
        volume = 0.48;
        intervalMs = 460;
      }
      await audio.resume();
      if (playbackIdRef.current !== playbackId) return;
      scheduleAudioSequence(sequence, {
        playbackId,
        intervals,
        duration,
        volume,
        intervalMs,
        countPlayback: true,
      });
      sequenceScheduled = true;
    } catch (error) {
      setAudioError(error instanceof Error ? error.message : "Could not play the question.");
    } finally {
      if (!sequenceScheduled) setAudioBusy(false);
    }
  }

  function answerQuestion(answerId) {
    if (!question || phase !== "answering") return;
    if (game === "talams") {
      answerTalamQuestion();
      return;
    }
    const correctId = game === "notes" ? question.id : getRagamChoiceId(question.answer);
    const result = evaluateQuizAnswer(correctId, answerId, wrongAnswers);
    setWrongAnswers(result.wrongAnswers);
    if (result.earnedMark) {
      setPhase("correct");
      setScore((value) => value + 1);
      setRounds((value) => value + 1);
      setFeedback("Correct! You earned one mark.");
      return;
    }

    if (result.roundComplete) {
      setPhase("missed");
      setRounds((value) => value + 1);
      const answerLabel = game === "notes" ? question.label : question.answer.name;
      setFeedback(`That was your third incorrect attempt. The answer was ${answerLabel}. No mark this round.`);
    } else {
      const attemptsRemaining = MAX_WRONG_ANSWERS - result.wrongAnswers;
      setFeedback(`Not quite. ${attemptsRemaining} ${attemptsRemaining === 1 ? "attempt" : "attempts"} remaining.`);
    }
  }

  function answerTalamQuestion() {
    if (!selectedTalamAnswer || !selectedJathiAnswer) {
      setFeedback("Choose both the Talam and Jathi before checking your answer.");
      return;
    }

    const selectedId = `${selectedTalamAnswer}-${selectedJathiAnswer}`;
    const result = evaluateQuizAnswer(question.id, selectedId, wrongAnswers);
    setWrongAnswers(result.wrongAnswers);

    if (result.earnedMark) {
      setPhase("correct");
      setTalamPlaying(false);
      setScore((value) => value + 1);
      setRounds((value) => value + 1);
      setFeedback("Correct! You identified both the Jathi and Talam and earned one mark.");
    } else if (result.roundComplete) {
      setPhase("missed");
      setTalamPlaying(false);
      setRounds((value) => value + 1);
      setFeedback(`That was your third incorrect attempt. The answer was ${question.name} (${question.beats} beats). No mark this round.`);
    } else {
      const attemptsRemaining = MAX_WRONG_ANSWERS - result.wrongAnswers;
      setFeedback(`Not quite. ${attemptsRemaining} ${attemptsRemaining === 1 ? "attempt" : "attempts"} remaining.`);
    }
  }

  function nextQuestion() {
    startGame(game);
  }

  function returnToGames() {
    playbackIdRef.current += 1;
    if (playbackTimerRef.current !== null) {
      window.clearTimeout(playbackTimerRef.current);
      playbackTimerRef.current = null;
    }
    audioRef.current?.stop();
    setAudioBusy(false);
    setGame(null);
    setQuestion(null);
    setTalamMode("test");
    setTalamPlaying(false);
    setFeedback("");
    setAudioError("");
    setDronePlaying(false);
    droneRef.current?.stop();
  }

  const answerOptions = game === "notes"
    ? NOTE_QUIZ_CHOICES
    : game === "ragams"
      ? question?.choices || []
      : [];
  const selectedMelakarta = selectedMelakartaNumber === "all"
    ? null
    : ALL_MELAKARTAS.find((item) => String(item.number) === selectedMelakartaNumber);
  const enabledNoteIds = new Set(
    selectedMelakarta
      ? getMelakartaNoteChoices(selectedMelakarta).map((choice) => choice.id)
      : NOTE_QUIZ_CHOICES.map((choice) => choice.id),
  );
  const answerId = question
    ? game === "notes"
      ? question.id
      : game === "ragams"
        ? getRagamChoiceId(question.answer)
        : question.id
    : "";
  const canControlTalamAnimation = phase === "answering" || phase === "learning";
  const talamAnimationPanel = game === "talams" && question && (
    <div className="quiz-talam-animation">
      <div className="quiz-talam-beat-status" role="status">
        <strong>Beat {talamFrame.beatCount} of {question.beats}</strong>
        <span>{question.beats} beats in this cycle</span>
      </div>
      <div className="beat-image-placeholder quiz-talam-beat-image">
        <span className="beat-count">{talamFrame.beatCount}</span>
        <img
          src={`/beat-images/beat-${talamFrame.imageNumber}.jpeg`}
          alt={talamFrame.imageNumber === 9
            ? "Hand lifted before the next position"
            : `Hand gesture for beat ${talamFrame.beatCount}`}
        />
      </div>
      <div className="quiz-talam-animation-controls">
        <button
          type="button"
          className="quiz-play-button"
          onClick={toggleTalamAnimation}
          disabled={!canControlTalamAnimation}
        >
          {talamPlaying ? "Pause animation" : "Resume animation"}
        </button>
        <button
          type="button"
          className="quiz-play-button quiz-play-with-sa"
          onClick={restartTalamAnimation}
          disabled={!canControlTalamAnimation}
        >
          Restart animation
        </button>
      </div>
    </div>
  );

  if (authLoading) {
    return (
      <main className="page quiz-page">
        <nav className="top-nav" aria-label="Main navigation">
          <a href="/carnatic">Carnatic notes</a>
          <a href="/shruthi">Shruthi tuner</a>
          <span aria-current="page">Quiz &amp; Exams</span>
          <a href="/about">About &amp; guide</a>
          <AccountMenu />
        </nav>
        <p className="status" role="status">Checking your account…</p>
      </main>
    );
  }

  if (!user) {
    return (
      <main className="page quiz-page">
        <nav className="top-nav" aria-label="Main navigation">
          <a href="/carnatic">Carnatic notes</a>
          <a href="/shruthi">Shruthi tuner</a>
          <span aria-current="page">Quiz &amp; Exams</span>
          <a href="/about">About &amp; guide</a>
          <AccountMenu />
        </nav>
        <section className="student-access-gate" role="region" aria-label="Access denied">
          <h2>Access denied</h2>
          <p>{authError || "Sign in with an active account to access quizzes."}</p>
        </section>
      </main>
    );
  }

  return (
    <main className="page quiz-page">
      <nav className="top-nav" aria-label="Main navigation">
        <a href="/carnatic">Carnatic notes</a>
        <a href="/shruthi">Shruthi tuner</a>
        <span aria-current="page">Quiz &amp; Exams</span>
        <a href="/about">About &amp; guide</a>
        <AccountMenu />
      </nav>

      <header className="heading">
        <p className="eyebrow">MUSICAL GAMES</p>
        <h1>Quiz &amp; Exams</h1>
        <p className="lede">Play musical quizzes or practice Carnatic exam syllabi and model papers.</p>
      </header>

      <section className="quiz-settings" aria-label="Quiz sound settings">
        <label className="curriculum-select quiz-shruthi-select">
          <span className="control-label">Shruthi (tonic)</span>
          <select value={shruthi} onChange={handleShruthiChange}>
            {SHRUTHI_OPTIONS.map((group) => (
              <optgroup label={group.label} key={group.label}>
                {group.notes.map((note) => (
                  <option value={note.value} key={note.value}>{note.label}</option>
                ))}
              </optgroup>
            ))}
          </select>
        </label>
      </section>
      <section className="tuner-tanpura-card quiz-drone-card" aria-label="Shruthi box drone">
        <div className="tanpura-header">
          <div>
            <h4 className="tanpura-title">Shruthi Drone (Tanpura)</h4>
            <p className="tanpura-desc">Play a continuous drone in your selected Shruthi while practicing.</p>
          </div>
          <button
            type="button"
            className={`tanpura-toggle-button ${dronePlaying ? "playing" : ""}`}
            onClick={toggleDrone}
            disabled={droneBusy}
          >
            {droneBusy ? "Starting…" : dronePlaying ? "Stop Drone" : "Start Drone"}
          </button>
        </div>
        <div className="drone-options-compact">
          {[
            ["pa", "Pa (Panchamam)"],
            ["ma", "Ma (Madhyamam)"],
            ["ni", "Ni (Nishadham)"],
            ["null", "Tonic (Sa only)"],
          ].map(([value, label]) => (
            <label
              key={value}
              className={`drone-option-pill ${droneNote === value ? "selected" : ""}`}
            >
              <input
                type="radio"
                name="quizDroneNote"
                value={value}
                checked={droneNote === value}
                onChange={() => handleDroneNoteChange(value)}
              />
              <span>{label}</span>
            </label>
          ))}
        </div>
      </section>

      {audioError && <p className="quiz-error" role="alert">{audioError}</p>}

      {!game ? (
        <section className="quiz-game-list" aria-label="Choose a quiz game">
          <button className="quiz-game-card" type="button" onClick={() => startGame("notes")}>
            <span className="quiz-game-number">01</span>
            <span className="quiz-game-title">Identify the notes</span>
            <span className="quiz-game-description">
              Hear a random swara and choose its name from the full Carnatic note set.
            </span>
            <span className="quiz-game-action">Start notes quiz</span>
          </button>
          <button className="quiz-game-card" type="button" onClick={() => startGame("talams")}>
            <span className="quiz-game-number">02</span>
            <span className="quiz-game-title">Identify the Talam</span>
            <span className="quiz-game-description">
              Watch the beat-hand animation, count the beats, and identify its Jathi and Talam.
            </span>
            <span className="quiz-game-action">Start Talam quiz</span>
          </button>
          <button
            className="quiz-game-card"
            type="button"
            onClick={() => startGame("ragams")}
            disabled={ragamLoading || Boolean(ragamError) || ragams.length < 4}
          >
            <span className="quiz-game-number">03</span>
            <span className="quiz-game-title">Identify the Ragam</span>
            <span className="quiz-game-description">
              Listen to an arohanam and avarohanam, then choose the Ragam.
            </span>
            <span className="quiz-game-action">
              {ragamLoading
                ? "Loading ragams…"
                : ragamError
                  ? "Ragams unavailable"
                  : ragams.length < 4
                    ? "At least four playable ragams are required"
                    : "Start Ragam quiz"}
            </span>
          </button>
          <a className="quiz-game-card" href="/quiz/exams">
            <span className="quiz-game-number">04</span>
            <span className="quiz-game-title">Carnatic Exams</span>
            <span className="quiz-game-description">
              Explore board exam syllabi, practice topics, and answer model-paper questions.
            </span>
            <span className="quiz-game-action">Browse exams</span>
          </a>
          {ragamError && (
            <div className="quiz-error quiz-ragam-error" role="alert">
              <span>Could not load Ragams: {ragamError}</span>
              <button
                type="button"
                onClick={() => {
                  setRagamLoading(true);
                  setRagamError("");
                  apiFetch("/api/curriculum/")
                    .then((data) => {
                      if (!Array.isArray(data.ragams)) throw new Error("The curriculum response did not include ragam data.");
                      setRagams(data.ragams);
                    })
                    .catch((error) => setRagamError(error instanceof Error ? error.message : "Could not load ragams."))
                    .finally(() => setRagamLoading(false));
                }}
              >
                Retry
              </button>
            </div>
          )}
        </section>
      ) : (
        <section
          className="quiz-round"
          aria-label={game === "notes" ? "Identify the note" : game === "ragams" ? "Identify the Ragam" : "Identify the Talam"}
        >
          <div className="quiz-round-header">
            <button type="button" className="quiz-back-button" onClick={returnToGames}>← All games</button>
            {(game !== "talams" || talamMode === "test") && (
              <span className="quiz-score" aria-live="polite">Marks: {score}</span>
            )}
          </div>
          <div className="quiz-round-heading">
            <p className="eyebrow">
              {game === "notes"
                ? "IDENTIFY THE NOTES"
                : game === "ragams"
                  ? "IDENTIFY THE RAGAM"
                  : talamMode === "learn"
                    ? "LEARN THE TALAM"
                    : "IDENTIFY THE TALAM"}
            </p>
            <h2>
              {game === "notes"
                ? "Which note did you hear?"
                : game === "ragams"
                  ? "Which Ragam did you hear?"
                  : talamMode === "learn"
                    ? "Choose a Talam to learn"
                    : "Which Jathi and Talam is this?"}
            </h2>
            <p>
              {game === "notes"
                ? "Replay as often as you like. Listening again does not use an answer attempt."
                : game === "ragams"
                  ? "Listen to the ascending and descending note sequence. Replay as often as you like."
                  : talamMode === "learn"
                    ? "Select a Jathi and Talam to see its anga pattern and beat count."
                    : "Follow the hand movements and beat count, then choose both the Jathi and Talam."}
            </p>
          </div>

          {game === "notes" && (
            <div className="quiz-melakarta-setting">
              <label htmlFor="quiz-melakarta">Melakarta scale</label>
              <select
                id="quiz-melakarta"
                value={selectedMelakartaNumber}
                onChange={handleMelakartaChange}
                disabled={audioBusy}
              >
                <option value="all">All notes</option>
                {ALL_MELAKARTAS.map((melakarta) => (
                  <option key={melakarta.number} value={melakarta.number}>
                    {melakarta.number}. {melakarta.name}
                  </option>
                ))}
              </select>
              <p>
                {selectedMelakarta
                  ? `${getMelakartaNoteChoices(selectedMelakarta).length} swara positions are enabled. Dimmed notes are not used in this Melakarta.`
                  : "All 13 note positions are enabled."}
              </p>
            </div>
          )}

          {game === "talams" && (
            <div className="quiz-talam-mode-toggle" role="group" aria-label="Talam quiz mode">
              <button
                type="button"
                className={talamMode === "learn" ? "selected" : ""}
                aria-pressed={talamMode === "learn"}
                onClick={() => changeTalamMode("learn")}
              >
                Learn
              </button>
              <button
                type="button"
                className={talamMode === "test" ? "selected" : ""}
                aria-pressed={talamMode === "test"}
                onClick={() => changeTalamMode("test")}
              >
                Test
              </button>
            </div>
          )}

          {(game !== "talams" || talamMode === "test") && (
            <div className="quiz-round-stats">
              <span>Score: {score}</span>
              <span>Rounds: {rounds}</span>
              <span>Wrong attempts: {wrongAnswers} / {MAX_WRONG_ANSWERS}</span>
            </div>
          )}

          {game !== "talams" && <div className="quiz-audio-controls">
            {game === "notes" ? (
              <>
                <button
                  type="button"
                  className="quiz-play-button"
                  onClick={() => playQuestion("notes", question, "individual")}
                  disabled={audioBusy}
                >
                  {audioBusy ? "Playing…" : "Listen again"}
                </button>
                <button
                  type="button"
                  className="quiz-play-button quiz-play-with-sa"
                  onClick={() => playQuestion("notes", question, "with-sa")}
                  disabled={audioBusy}
                >
                  {audioBusy ? "Playing…" : "Listen with Sa"}
                </button>
              </>
            ) : game === "ragams" ? (
              <button
                type="button"
                className="quiz-play-button"
                onClick={() => playQuestion()}
                disabled={audioBusy}
              >
                {audioBusy ? "Playing…" : "Listen to sequence again"}
              </button>
            ) : null}
            {replayCount > 0 && (
              <span>
                Question audio played {replayCount} {replayCount === 1 ? "time" : "times"}
              </span>
            )}
          </div>}

          {game === "talams" ? (
            talamMode === "learn" ? (
              <div className="quiz-talam-learn">
                <div className="quiz-talam-answer-groups">
                  <TalamChoiceGrid
                    legend="Choose the Talam"
                    choices={SAPTA_TALAMS}
                    selectedId={selectedLearnTalamId}
                    onSelect={changeLearnTalam}
                    renderChoice={(talam) => (
                      <>
                        <span className="quiz-talam-option-name">{talam.name}</span>
                        <span className="quiz-talam-anga-symbols">({formatAngaSymbols(talam.angas)})</span>
                      </>
                    )}
                  />
                  <JathiChoiceGrid
                    selectedId={selectedLearnJathiId}
                    onSelect={changeLearnJathi}
                  />
                </div>
                <button
                  type="button"
                  className="quiz-next-button quiz-talam-show-button"
                  onClick={showLearnTalam}
                  disabled={!selectedLearnTalamId || !selectedLearnJathiId}
                >
                  Show Talam
                </button>
                {question && (
                  <>
                    <h3 className="quiz-talam-learn-title">
                      {question.name} ({question.beats} beats)
                    </h3>
                    {talamAnimationPanel}
                  </>
                )}
              </div>
            ) : (
              <>
                {talamAnimationPanel}
                <div className="quiz-talam-answer-groups">
                  <TalamChoiceGrid
                    legend="Choose the Talam"
                    choices={SAPTA_TALAMS}
                    selectedId={selectedTalamAnswer}
                    onSelect={setSelectedTalamAnswer}
                    disabled={phase !== "answering"}
                    renderChoice={(talam) => (
                      <>
                        <span className="quiz-talam-option-name">{talam.name}</span>
                        <span className="quiz-talam-anga-symbols">({formatAngaSymbols(talam.angas)})</span>
                      </>
                    )}
                  />
                  <JathiChoiceGrid
                    selectedId={selectedJathiAnswer}
                    onSelect={setSelectedJathiAnswer}
                    disabled={phase !== "answering"}
                  />
                </div>
                <button
                  type="button"
                  className="quiz-next-button"
                  onClick={answerTalamQuestion}
                  disabled={phase !== "answering"}
                >
                  Check answer
                </button>
              </>
            )
          ) : (
          <div className={`quiz-answer-grid ${game === "notes" ? "note-answer-grid" : "ragam-answer-grid"}`}>
            {answerOptions.map((option) => {
              const optionId = game === "notes" ? option.id : getRagamChoiceId(option);
              const optionLabel = game === "notes" ? option.label : option.name;
              const isCorrectAnswer = phase !== "answering" && optionId === answerId;
              if (game === "notes") {
                const isNoteEnabled = enabledNoteIds.has(optionId);
                return (
                  <div
                    className={`quiz-note-option${isNoteEnabled ? "" : " quiz-note-option-disabled"}`}
                    key={optionId}
                  >
                    <span className="quiz-note-label">{optionLabel}</span>
                    {!isNoteEnabled && (
                      <span className="quiz-note-unavailable">Not in this Melakarta</span>
                    )}
                    <div className="quiz-note-option-actions">
                      <button
                        type="button"
                        className="quiz-answer-button quiz-test-button"
                        onClick={() => testNoteChoice(option)}
                        disabled={!isNoteEnabled || audioBusy}
                      >
                        Test
                      </button>
                      <button
                        type="button"
                        className={`quiz-answer-button quiz-select-button${isCorrectAnswer ? " quiz-correct-answer" : ""}`}
                        onClick={() => answerQuestion(optionId)}
                        disabled={!isNoteEnabled || phase !== "answering" || audioBusy}
                      >
                        Select
                      </button>
                    </div>
                  </div>
                );
              }
              return (
                <button
                  type="button"
                  className={`quiz-answer-button${isCorrectAnswer ? " quiz-correct-answer" : ""}`}
                  key={optionId}
                  onClick={() => answerQuestion(optionId)}
                  disabled={phase !== "answering" || audioBusy}
                >
                  {optionLabel}
                </button>
              );
            })}
          </div>
          )}

          {feedback && (
            <p className={`quiz-feedback ${phase === "correct" ? "is-correct" : phase === "missed" ? "is-missed" : ""}`} role="status">
              {feedback}
            </p>
          )}
          {phase !== "answering" && !(game === "talams" && talamMode === "learn") && (
            <button type="button" className="quiz-next-button" onClick={nextQuestion}>
              Next question
            </button>
          )}
        </section>
      )}
    </main>
  );
}
