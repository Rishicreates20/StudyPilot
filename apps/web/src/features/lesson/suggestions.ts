import type { IllustrationName } from "@/components/ds";
import type { AssessmentSummary, DocumentItem, Flashcard, Topic } from "@/lib/api/types";
import type { components } from "@/lib/api/schema";
import { duration } from "@/lib/format";

type LibraryItem = components["schemas"]["LibraryItem"];

/** Topics under this mastery score are suggested for review. */
export const WEAK_SCORE = 75;

export interface Suggestion {
  key: string;
  illustration: IllustrationName;
  kind: string;
  title: string;
  reason: string;
  /** In-app route, external URL (opens in a new tab) or an action the reader runs. */
  target: { href: string } | { url: string } | { action: "quiz" };
}

export interface SuggestionInput {
  topicId: string;
  /** Lesson is on screen (a quiz can be written from it). */
  hasLesson: boolean;
  /** The learner's quizzes (any topic). */
  assessments: AssessmentSummary[];
  /** Today's review queue (due + new cards). */
  dueCards: Flashcard[];
  /** Saved resources in the Library. */
  library: LibraryItem[];
  /** Vault documents this lesson was written from. */
  sourceDocuments: DocumentItem[];
  /** Other topics on the same roadmap. */
  roadmapTopics: Topic[];
}

const TYPE_LABEL: Record<string, string> = { video: "Video", course: "Course", textbook: "Textbook", article: "Article", practice: "Practice" };
const TYPE_ART: Record<string, IllustrationName> = { video: "video", course: "book", textbook: "book", article: "link", practice: "assignment" };

/**
 * "Suggested for you" for one lesson, built only from the learner's own data: this lesson's quiz, flashcards from this
 * topic that are due, Library and Vault sources tied to this topic, and other topics scored under 75%. Nothing generic:
 * when there's no data, there's no suggestion. At most `limit` items, one of each kind first.
 */
export function buildSuggestions(input: SuggestionInput, limit = 4): Suggestion[] {
  const first: Suggestion[] = [];
  const more: Suggestion[] = [];

  // 1. This lesson's quiz: the newest one for the topic, or a new one written from the lesson.
  const quiz = input.assessments
    .filter((a) => a.topic_id === input.topicId)
    .sort((a, b) => b.created_at.localeCompare(a.created_at))[0];
  if (quiz) {
    const tried = (quiz.attempts ?? 0) > 0;
    first.push({
      key: `quiz-${quiz.id}`,
      illustration: "quiz",
      kind: `Quiz · ${quiz.question_count} questions`,
      title: "Check this lesson",
      reason: quiz.best_score != null ? `Your best score is ${Math.round(quiz.best_score)}%` : tried ? "You started it but haven't finished" : "Written for this topic, not taken yet",
      target: { href: `/quiz/${quiz.id}` },
    });
  } else if (input.hasLesson) {
    first.push({ key: "quiz-new", illustration: "quiz", kind: "Quiz · 5 questions", title: "Check this lesson", reason: "Written from this lesson; it updates your mastery", target: { action: "quiz" } });
  }

  // 2. Flashcards from this topic waiting in today's review.
  const cards = input.dueCards.filter((c) => c.topic_id === input.topicId && !c.suspended);
  if (cards.length) {
    const fresh = cards.filter((c) => c.state === "new").length;
    const due = cards.length - fresh;
    const lapsed = cards.filter((c) => c.lapses > 0).length;
    first.push({
      key: "cards",
      illustration: "cards",
      kind: `Flashcards · ${cards.length} ${due ? "due" : "new"}`,
      title: cards[0].deck && cards[0].deck !== "default" ? cards[0].deck : "Cards from this topic",
      reason: lapsed ? `You forgot ${lapsed === 1 ? "1 of these" : `${lapsed} of these`} before` : due ? `${due} due for review today${fresh ? `, ${fresh} new` : ""}` : "New cards from this topic, not reviewed yet",
      target: { href: "/review" },
    });
  }

  // 3. Sources for this topic: Library items saved against it, then the Vault notes the lesson was written from.
  const sources: Suggestion[] = [
    ...input.library
      .filter((i) => i.topic_id === input.topicId && i.resource.availability_status !== "unavailable")
      .map((i): Suggestion => {
        const len = duration(i.resource.duration_seconds);
        const total = i.resource.duration_seconds ?? 0;
        const pct = i.progress && !i.progress.completed_at && total > 0 ? Math.min(99, (i.progress.watched_seconds / total) * 100) : 0;
        return {
          key: `lib-${i.resource.resource_id}`,
          illustration: TYPE_ART[i.resource.type] ?? "link",
          kind: [TYPE_LABEL[i.resource.type] ?? "Resource", len].filter(Boolean).join(" · "),
          title: i.resource.title,
          reason: pct >= 1 ? `Saved for this topic · ${Math.round(pct)}% watched` : `Saved in "${i.collection_name}" for this topic`,
          target: { url: i.resource.canonical_url },
        };
      }),
    ...input.sourceDocuments.map((d): Suggestion => ({
      key: `doc-${d.id}`,
      illustration: d.kind === "video" ? "video" : d.kind === "link" ? "link" : d.kind === "assignment" ? "assignment" : "notebook",
      kind: d.kind === "assignment" ? "Your assignment" : "Your notes",
      title: d.title,
      reason: "This lesson was written from it",
      target: { href: "/vault" },
    })),
  ];
  if (sources[0]) first.push(sources[0]);
  more.push(...sources.slice(1));

  // 4. Weak spots: other topics on this roadmap the learner has been tested on and scored under 75%, lowest first.
  const weak = input.roadmapTopics
    .filter((t) => t.id !== input.topicId && t.mastery_score != null && t.mastery_score > 0 && t.mastery_score < WEAK_SCORE)
    .sort((a, b) => (a.mastery_score ?? 0) - (b.mastery_score ?? 0))
    .map((t): Suggestion => ({
      key: `weak-${t.id}`,
      illustration: "target",
      kind: "Weak spot",
      title: t.title,
      reason: `Scored ${Math.round(t.mastery_score ?? 0)}%, under ${WEAK_SCORE}%: worth a review`,
      target: { href: `/learn/${t.id}` },
    }));
  if (weak[0]) first.push(weak[0]);
  more.push(...weak.slice(1));

  return [...first, ...more].slice(0, limit);
}
