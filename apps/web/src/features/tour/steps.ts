export type TourName = "lesson" | "today";

export interface TourStep {
  /** The first of these on screen is highlighted. A step with nothing on screen is left out. */
  target: string;
  title: string;
  body: string;
}

/** A destination, in the phone's bottom bar or the desktop sidebar. */
const nav = (href: string) => `.sp-nav__item[href="${href}"], .sp-sidenav__item[href="${href}"]`;

/** A new learner lands in their first lesson straight after making a plan, so that tour comes first. */
export const TOURS: Record<TourName, TourStep[]> = {
  lesson: [
    {
      target: '.sp-seg[aria-label="Lesson depth"]',
      title: "Too hard? Too easy?",
      body: "Switch to Simpler or Deep dive and we write this lesson again at that level.",
    },
    {
      target: ".sp-focus-pill",
      title: "Your time counts itself",
      body: "The clock runs while you read. Press pause when you take a break.",
    },
    {
      target: '[data-tour="tutor"]',
      title: "When you're stuck",
      body: "Type your doubt here, any time. Your tutor knows this lesson and answers right away.",
    },
    {
      target: '[data-tour="lesson-finish"]',
      title: "Finish, then test yourself",
      body: "A few quick questions show what stuck. Your next lesson is ready after that.",
    },
  ],
  today: [
    {
      target: '[data-tour="up-next"]',
      title: "Start here every day",
      body: "Your next lesson is always at the top. Open it and you're studying.",
    },
    {
      target: '[data-tour="today-lessons"]',
      title: "Got more time today?",
      body: "Press + to add one, two or three more lessons from your plan.",
    },
    {
      target: nav("/roadmap"),
      title: "See the whole plan",
      body: "Roadmap shows every topic from day one to your goal, and which ones you've finished.",
    },
    {
      target: nav("/review"),
      title: "Come back to remember",
      body: "Flashcards wait in Review and return just before you'd forget them. A few minutes a day is enough.",
    },
    {
      target: nav("/vault"),
      title: "Bring your own notes",
      body: "Add a PDF, a photo or a link to Vault. We turn it into notes, quizzes and a study plan.",
    },
  ],
};
