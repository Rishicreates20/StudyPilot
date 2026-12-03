"use client";

import { api, idempotencyKey, unwrap } from "./api/client";
import type { GoalCreate, GoalUpdate, LessonMode, ProfileUpdate } from "./api/types";

/** Thin wrappers around the write endpoints so screens read as intent. */
export const mutations = {
  updateMe: (body: ProfileUpdate) => unwrap(api.PATCH("/api/v1/users/me", { body })),
  deleteMe: () => unwrap(api.DELETE("/api/v1/users/me")),
  createGoal: (body: GoalCreate) => unwrap(api.POST("/api/v1/goals", { body })),
  updateGoal: (id: string, body: GoalUpdate) =>
    unwrap(api.PATCH("/api/v1/goals/{goal_id}", { params: { path: { goal_id: id } }, body })),
  deleteGoal: (id: string) => unwrap(api.DELETE("/api/v1/goals/{goal_id}", { params: { path: { goal_id: id } } })),
  generateRoadmap: (goalId: string, instructions?: string, documentIds: string[] = []) =>
    unwrap(api.POST("/api/v1/roadmaps/generate", { body: { goal_id: goalId, instructions: instructions || null, document_ids: documentIds } })),
  activateRoadmap: (id: string) => unwrap(api.POST("/api/v1/roadmaps/{roadmap_id}/activate", { params: { path: { roadmap_id: id } } })),
  setTopicStatus: (id: string, status: "active" | "completed") =>
    unwrap(api.PATCH("/api/v1/topics/{topic_id}/progress", { params: { path: { topic_id: id } }, body: { status } })),
  generateLesson: (topicId: string, mode: LessonMode, regenerate = false) =>
    unwrap(
      api.POST("/api/v1/lessons/generate", {
        params: { header: { "Idempotency-Key": idempotencyKey() } },
        body: { topic_id: topicId, mode, regenerate },
      }),
    ),
  recordSession: (body: { activity_type: "lesson" | "quiz" | "flashcards" | "reading" | "tutor" | "other"; topic_id?: string | null; goal_id?: string | null; started_at: string; ended_at: string }) =>
    unwrap(api.POST("/api/v1/study-sessions", { body })),
  generateAssessment: (topicId: string) =>
    unwrap(
      api.POST("/api/v1/assessments/generate", {
        params: { header: { "Idempotency-Key": idempotencyKey() } },
        body: { topic_id: topicId, question_count: 5, difficulty: "mixed" },
      }),
    ),
  /** A quiz written only from the learner's own notes (no topic needed). */
  quizFromDocuments: (documentIds: string[], questionCount = 5) =>
    unwrap(
      api.POST("/api/v1/assessments/generate", {
        params: { header: { "Idempotency-Key": idempotencyKey() } },
        body: { document_ids: documentIds, question_count: questionCount, difficulty: "mixed" },
      }),
    ),
  generateCards: (body: { topic_id?: string | null; lesson_id?: string | null; document_id?: string | null; count?: number }) =>
    unwrap(api.POST("/api/v1/flashcards/generate", { body })),
  nextStep: (goalId: string) => unwrap(api.POST("/api/v1/goals/{goal_id}/next-step", { params: { path: { goal_id: goalId } } })),
  shareGoal: (goalId: string, showName: boolean) =>
    unwrap(api.POST("/api/v1/share-links", { body: { goal_id: goalId, show_name: showName } })),
  stopSharing: (linkId: string) => unwrap(api.DELETE("/api/v1/share-links/{link_id}", { params: { path: { link_id: linkId } } })),
  updateRecommendation: (id: string, status: "accepted" | "dismissed" | "done") =>
    unwrap(api.PATCH("/api/v1/recommendations/{rec_id}", { params: { path: { rec_id: id } }, body: { status } })),
};
