
import "./App.css";
import AccountMenu from "./AccountMenu";
import { useAuth } from "./auth";

const features = [
  {
    number: "01",
    title: "Systematic Practice with Different Speeds and Talas",
    description:
      "Practise every exercise systematically with Tala support and different note groupings. Start with 1 note per beat and gradually progress to 2, 3 and 4 notes per beat, developing speed, accuracy, rhythm and confidence.",
    points: [
      "1 note per beat",
      "2 notes per beat",
      "3 notes per beat",
      "4 notes per beat",
      "Practise at different BPM settings",
    ],
  },
  {
    number: "02",
    title: "Shruthi Accuracy and Frequency Analysis",
    description:
      "Develop accurate Shruthi alignment while singing or playing an instrument. Sunaadam analyses the frequency of the notes you perform and helps you understand how closely they match the expected notes.",
    points: [
      "Understand the frequency of musical notes",
      "Identify deviations from the selected Shruthi",
      "Improve pitch accuracy through repeated practice",
      "Develop better listening and musical discipline",
    ],
  },
  {
    number: "03",
    title: "Practise All 72 Melakartha Ragas",
    description:
      "Explore and practise exercises in all 72 Melakartha Ragas. This systematic approach helps students become familiar with different Swara combinations and understand the structure of Ragas.",
    points: [
      "Practise Swara exercises in all 72 Melakartha Ragas",
      "Understand Arohanam and Avarohanam",
      "Develop familiarity with different Swara patterns",
      "Build a foundation for learning Janya Ragas",
      "Improve Swara and Raga identification skills",
    ],
  },
  {
    number: "04",
    title: "Understand Tala and Rhythm",
    description:
      "Every exercise and song becomes an opportunity to understand rhythm more deeply. Practise at different speeds, follow the beat and understand the placement of Swaras within each Tala.",
    points: [
      "Understand the exact rhythm of each exercise",
      "Improve timing and Tala awareness",
      "Identify rhythmic mistakes",
      "Repeat difficult sections until you achieve accuracy",
    ],
  },
  {
    number: "05",
    title: "Learn from Different Artists",
    description:
      "Listening to different artists is an important part of learning Carnatic music. Explore links to recordings and performances to understand how different musicians interpret the same composition.",
    points: [
      "Listen to compositions performed by different artists",
      "Understand the Sangathis used by different artists",
      "Compare different musical interpretations",
      "Learn variations in musical expression",
      "Develop your own musical understanding through listening",
    ],
  },
  {
    number: "06",
    title: "Learn Music Theory Alongside Practical Lessons",
    description:
      "Combine theoretical knowledge with practical learning. Understand musical concepts through your lessons and practise writing music theory in preparation for standard music examination board syllabuses.",
    points: [
      "Learn Swaras, Ragas and Talas",
      "Understand Melakartha and Janya Raga classifications",
      "Practise writing Swara exercises and compositions",
      "Strengthen theoretical knowledge",
      "Prepare for music theory examinations",
    ],
  },
  {
    number: "07",
    title: "Raga Identification and Listening Quizzes",
    description:
      "Develop the ability to recognise Ragas through listening. Interactive quizzes encourage students to identify Ragas, understand characteristic Swara patterns and develop their musical appreciation.",
    points: [
      "Practise identifying different Ragas",
      "Recognise characteristic Swara patterns",
      "Improve listening and analytical skills",
      "Develop an appreciation of Ragalapana",
      "Understand and enjoy Swara Kalpanam in concerts",
    ],
  },
  {
    number: "08",
    title: "Record, Analyse and Improve",
    description:
      "Record your practice sessions and analyse your performance. Compare the notes you sing or play with the prescribed exercise, identify mistakes and work towards improving your accuracy.",
    points: [
      "Record your practice sessions",
      "Analyse your performance against the exercise",
      "Identify mistakes and areas for improvement",
      "Save recordings for teacher review when signed in",
      "Receive valuable feedback from your teacher",
    ],
  },
];

const practiceSteps = [
  {
    title: "Choose a lesson",
    description:
      "Open Carnatic Notes, choose a session, then select the exercise you want to practise. The exercise tables show the notes grouped by section and notes per beat.",
  },
  {
    title: "Set your practice sound",
    description:
      "Choose your Shruthi and instrument, adjust Notes Vol, and optionally start the Shruthi drone. Set BPM to choose the exercise speed. You can change the tempo for each exercise before playing.",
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
    title: "Practise repeatedly",
    description:
      "Turn on Repeat to loop the exercise while you practise. Listen to the phrasing, sing or play along, and use the visual note and beat cues to keep your place.",
  },
  {
    title: "Record and review your practice",
    description:
      "Use the practice recording controls to record your session. Select Analyze Performance for immediate feedback comparing the notes you played with the exercise. When signed in, save the recording so your teacher can review it and provide comments.",
  },
];

export default function AboutPage() {
  const { user, loading } = useAuth();

  return (
    <main className="page about-page">
      <nav className="top-nav" aria-label="Main navigation">
        <a href="/shruthi">Shruthi tuner</a>
        <a href="/carnatic">Carnatic notes</a>
        {!loading && user && <a href="/quiz">Quiz &amp; Exams</a>}
        <span aria-current="page">About &amp; guide</span>
        <AccountMenu />
      </nav>

      <header className="about-heading">
        <p className="eyebrow">ABOUT SUNAADAM</p>
        <h1>A Complete Carnatic Music Learning Platform</h1>
        <p className="lede">
          Learn systematically. Practise intelligently. Listen carefully.
          Improve continuously.
        </p>
        <p>
          Sunaadam brings together practical Carnatic music lessons, Shruthi
          accuracy, Tala training, Raga exploration, music theory and
          performance analysis in one integrated learning platform.
        </p>
        <p>
          Our aim is to help students develop a strong foundation in Carnatic
          music, become independent learners and gain the confidence to
          appreciate, understand and perform music.
        </p>
      </header>

      <section className="about-features" aria-labelledby="features-title">
        <div className="about-section-heading">
          <p className="eyebrow">EXPLORE SUNAADAM</p>
          <h2 id="features-title">Key Features and Learning Benefits</h2>
          <p>
            A structured approach to learning, practising, listening and
            understanding Carnatic music.
          </p>
        </div>

        <div className="about-feature-grid">
          {features.map((feature) => (
            <article className="about-feature" key={feature.number}>
              <span className="about-feature-number">
                {feature.number}
              </span>
              <h3>{feature.title}</h3>
              <p>{feature.description}</p>
              <ul>
                {feature.points.map((point) => (
                  <li key={point}>{point}</li>
                ))}
              </ul>
            </article>
          ))}
        </div>
      </section>

      <section
        className="about-guide"
        aria-labelledby="practice-guide-title"
      >
        <p className="eyebrow">GETTING STARTED</p>
        <h2 id="practice-guide-title">
          Using the Carnatic Notes Practice
        </h2>
        <p>
          Follow these steps to make the most of your practice sessions.
        </p>

        <ol className="about-guide-steps">
          {practiceSteps.map((step) => (
            <li key={step.title}>
              <h3>{step.title}</h3>
              <p>{step.description}</p>
            </li>
          ))}
        </ol>
      </section>

      <section
        className="about-learning"
        aria-labelledby="learning-title"
      >
        <p className="eyebrow">CONTINUOUS IMPROVEMENT</p>
        <h2 id="learning-title">
          Practise. Record. Analyse. Improve.
        </h2>
        <p>
          Learning music requires regular practice, careful listening and
          an understanding of our own mistakes. Sunaadam encourages students
          to take an active role in their musical development.
        </p>

        <div className="about-learning-cycle">
          {[
            "Practise",
            "Record",
            "Analyse",
            "Identify mistakes",
            "Improve",
          ].map((item, index) => (
            <div className="about-learning-step" key={item}>
              <span>{index + 1}</span>
              <strong>{item}</strong>
            </div>
          ))}
        </div>

        <p>
          With systematic practice and regular feedback, students can
          gradually improve their Shruthi, Swara accuracy, Tala,
          understanding of Ragas and overall musical confidence.
        </p>
      </section>

      <section className="about-vision" aria-labelledby="vision-title">
        <p className="eyebrow">OUR VISION</p>
        <h2 id="vision-title">
          Making Carnatic Music Learning More Structured,
          Interactive and Enjoyable
        </h2>
        <p>
          Sunaadam aims to bridge the gap between traditional Carnatic
          music teaching and modern technology.
        </p>
        <p>
          Our objective is not just to help students learn songs and
          exercises, but also to help them understand the science,
          structure and beauty behind music.
        </p>
        <p>
          By combining systematic practice, frequency analysis,
          Tala training, Raga exploration, music theory and performance
          assessment, Sunaadam encourages students to become confident,
          knowledgeable and independent musicians.
        </p>
      </section>

      <section
        className="about-contact"
        aria-labelledby="about-contact-title"
      >
        <p className="eyebrow">ABOUT &amp; CONTACT</p>
        <h2 id="about-contact-title">
          A product of Balamukundam Online Languages (Telugu & Sanskrit) School, developed by Rama Krishna Nemani
        </h2>
        <p>
          Your suggestions and feedback are welcome. Please contact us:
        </p>
        <ul>
          <li className="about-contact-item">
            <span className="about-contact-name">Rama Krishna Nemani</span>
            <span className="about-contact-divider" aria-hidden="true">·</span>
            <a href="tel:+447930191457">+447930191457</a>
          </li>
          <li className="about-contact-item">
            <a href="mailto:nrk72@yahoo.com">
              nrk72@yahoo.com
            </a>
          </li>
        </ul>
      </section>
    </main>
  );
}
