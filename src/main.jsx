import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import App from "./App";
import AboutPage from "./AboutPage";
import CarnaticPage from "./CarnaticPage";
import CarnaticExamsPage from "./CarnaticExamsPage";
import QuizPage from "./QuizPage";
import ShruthiPage from "./ShruthiPage";
import VocalStudioPage from "./VocalStudioPage";
import ExerciseEditPage from "./ExerciseEditPage";
import { AuthProvider } from "./auth";
import "./index.css";

const Page =
  window.location.pathname === "/about"
    ? AboutPage
    : window.location.pathname === "/quiz/exams"
      ? CarnaticExamsPage
      : window.location.pathname === "/quiz"
        ? QuizPage
        : window.location.pathname === "/shruthi"
          ? ShruthiPage
          : window.location.pathname === "/midi"
            ? App
            : window.location.pathname === "/vocal-studio"
              ? VocalStudioPage
              : window.location.pathname === "/exercise-edit"
                ? ExerciseEditPage
                : CarnaticPage;

createRoot(document.getElementById("root")).render(
  <StrictMode>
    <AuthProvider>
      <Page />
    </AuthProvider>
  </StrictMode>,
);
