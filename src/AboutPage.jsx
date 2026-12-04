import "./App.css";
import AccountMenu from "./AccountMenu";

const practiceSteps = [
  {
    title: "Choose a lesson",
    description:
      "Open Carnatic notes, choose a session, then choose the exercise you want to practice. The exercise tables show the notes grouped by section and notes per beat.",
  },
  {
    title: "Set your practice sound",
    description:
      "Choose your Shruthi and instrument, set Notes Vol, and optionally start the Shruthi drone. Set BPM to choose the exercise speed; you can change the tempo for each exercise before playing.",
  },
  {
    title: "Play and follow along",
    description:
      "Select Play to hear the exercise. Follow the highlighted notes and beat animation as they move through the tables. Use Pause to take a break, Resume to continue, or Stop to start over.",
  },
  {
    title: "Focus on the sections you need",
    description:
      "Use the Keep 1, 2, 3 or 4 notes/beat checkboxes to play one or more note groupings together. You can also use each section's Exclude checkbox, or choose Exclude none to include everything.",
  },
  {
    title: "Practice repeatedly",
    description:
      "Turn on Repeat to loop the exercise while you practice. Listen to the phrasing, sing or play along, and use the visual note and beat cues to keep your place.",
  },
  {
    title: "Record and review your practice",
    description:
      "Use the practice recording controls to record your session. Select Analyze performance for immediate feedback comparing the notes you played with the exercise. When signed in, save the recording so your teacher can review it and provide comments.",
  },
];

export default function AboutPage() {
  return (
    <main className="page about-page">
      <nav className="top-nav" aria-label="Main navigation">
        <a href="/shruthi">Shruthi tuner</a>
        <a href="/carnatic">Carnatic notes</a>
        <span aria-current="page">About &amp; guide</span>
        <AccountMenu />
      </nav>

      <header className="about-heading">
        <p className="eyebrow">ABOUT SUNAADAM</p>
        <h1>About &amp; user guide</h1>
        <p className="lede">
          Learn how to choose an exercise, follow the notes, and make each practice session your own.
        </p>
      </header>

      <section className="about-guide" aria-labelledby="practice-guide-title">
        <h2 id="practice-guide-title">Using the Carnatic notes practice</h2>
        <ol className="about-guide-steps">
          {practiceSteps.map((step) => (
            <li key={step.title}>
              <h3>{step.title}</h3>
              <p>{step.description}</p>
            </li>
          ))}
        </ol>
      </section>

      <section className="about-contact" aria-labelledby="about-contact-title">
        <p className="eyebrow">ABOUT &amp; CONTACT</p>
        <h2 id="about-contact-title">Developed by Rama Krishna Nemani</h2>
        <p>
          Suggestions are welcome. Please contact us:
        </p>
        <ul>
          <li><a href="tel:+917930191457">07930191457</a></li>
          <li><a href="mailto:nrk72@yahoo.com">nrk72@yahoo.com</a></li>
        </ul>
      </section>
    </main>
  );
}
