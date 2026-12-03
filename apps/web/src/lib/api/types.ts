import type { components } from "./schema";

type S = components["schemas"];
export type Profile = S["ProfileOut"];
export type ProfileUpdate = S["ProfileUpdate"];
export type StudyPreferences = S["StudyPreferences"];
export type Goal = S["GoalOut"];
export type GoalCreate = S["GoalCreate"];
export type GoalUpdate = S["GoalUpdate"];
export type Roadmap = S["RoadmapOut"];
export type RoadmapVersion = S["RoadmapVersionOut"];
export type RoadmapModule = S["ModuleOut"];
export type Topic = S["TopicOut"];
export type Lesson = S["LessonOut"];
export type LessonMode = NonNullable<S["LessonGenerate"]["mode"]>;
export type Job = S["JobOut"];
export type DocumentItem = S["DocumentOut"];
export type DocumentStatus = S["DocumentStatusOut"];
export type AskAnswer = S["AskOut"];
export type Assessment = S["AssessmentOut"];
export type AssessmentSummary = S["AssessmentSummaryOut"];
export type Question = S["QuestionOut"];
export type AttemptResult = S["AttemptResultOut"];
export type AnswerIn = S["AnswerIn"];
export type Flashcard = S["FlashcardOut"];
export type DueQueue = S["DueQueueOut"];
export type Rating = S["ReviewIn"]["rating"];
export type Overview = S["AnalyticsOverview"];
export type GoalProgress = S["GoalProgress"];
export type TopicMastery = S["TopicMasteryOut"];
export type Recommendation = S["RecommendationOut"];
export type Resource = S["RankedResource"];
export type ResourceRecommendations = S["RecommendationResponse"];
export type ExportItem = S["ExportOut"];
export type ExportType = S["ExportCreate"]["export_type"];
export type Notification = S["NotificationOut"];
export type ShareLink = S["ShareLinkOut"];
export type ShareCard = S["ShareCardOut"];
export type Language = "en" | "hi" | "or";

/** Shape of LessonOut.content (lesson.v1 in apps/api/app/ai/schemas.py). */
export interface LessonContent {
  title: string;
  objectives: string[];
  sections: { heading: string; body: string }[];
  key_terms?: { term: string; definition: string }[];
  examples?: { title: string; body: string; code?: string | null; code_language?: string | null }[];
  common_mistakes?: string[];
  summary: string;
  quick_check?: { question: string; answer: string }[];
  citations?: { chunk_id: string; note?: string | null }[];
}
