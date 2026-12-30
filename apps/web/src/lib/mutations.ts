"use client";

import { api, idempotencyKey, unwrap } from "./api/client";
import type {
  Assessment, Flashcard, GoalCreate, GoalUpdate, Lesson, LessonMode, PlaylistItemCreate, PracticeLanguage, ProfileUpdate,
} from "./api/types";
import {
  buildContentSignature,
  detectSmartContext,
  getCachedFromMemory,
  loadLearningMemory,
  putCachedInMemory,
} from "@/features/learning-context/memory";

/**
 * A quiz this device already has for the same request, but only while the learner hasn't handed it in: once submitted,
 * its answers have been shown, so practising again needs new questions. The server decides (the quiz may have been
 * taken on another device, or belong to another account); if it can't say, a new quiz is written.
 */
async function openQuiz(sig: string): Promise<Assessment | null> {
  const cached = getCachedFromMemory<Assessment>(sig);
  if (!cached) return null;
  const mine = await unwrap(api.GET("/api/v1/assessments", { params: { query: { limit: 100 } } })).catch(() => []);
  return mine.some((a) => a.id === cached.id && a.attempts === 0) ? cached : null;
}

/** The browser stamps its copy of the study profile with `updated_at`. The API doesn't have that field and refuses the whole save. */
function withoutBrowserFields(body: ProfileUpdate): ProfileUpdate {
  if (!body.preferences?.learning_context) return body;
  const learning_context = { ...body.preferences.learning_context };
  delete (learning_context as { updated_at?: string }).updated_at;
  return { ...body, preferences: { ...body.preferences, learning_context } };
}

/** Thin wrappers around the write endpoints so screens read as intent. */
export const mutations = {
  updateMe: (body: ProfileUpdate) => unwrap(api.PATCH("/api/v1/users/me", { body: withoutBrowserFields(body) })),
  deleteMe: () => unwrap(api.DELETE("/api/v1/users/me")),
  deleteQuestion: (id: string) => unwrap(api.DELETE("/api/v1/ai/history/{question_id}", { params: { path: { question_id: id } } })),
  clearQuestions: () => unwrap(api.DELETE("/api/v1/ai/history")),
  createGoal: (body: GoalCreate) => unwrap(api.POST("/api/v1/goals", { body })),
  updateGoal: (id: string, body: GoalUpdate) =>
    unwrap(api.PATCH("/api/v1/goals/{goal_id}", { params: { path: { goal_id: id } }, body })),
  deleteGoal: (id: string) => unwrap(api.DELETE("/api/v1/goals/{goal_id}", { params: { path: { goal_id: id } } })),
  generateRoadmap: (goalId: string, instructions?: string, documentIds: string[] = []) => {
    const mem = loadLearningMemory();
    const autoContext = detectSmartContext({ profile: mem.profile, frequentTopics: mem.frequentTopics }).contextPrompt;
    const mergedInstructions = [instructions?.trim(), autoContext].filter(Boolean).join(" | ").slice(0, 500);
    return unwrap(
      api.POST("/api/v1/roadmaps/generate", {
        body: { goal_id: goalId, instructions: mergedInstructions || null, document_ids: documentIds },
      }),
    );
  },
  activateRoadmap: (id: string) => unwrap(api.POST("/api/v1/roadmaps/{roadmap_id}/activate", { params: { path: { roadmap_id: id } } })),
  setTopicStatus: (id: string, status: "active" | "completed") =>
    unwrap(api.PATCH("/api/v1/topics/{topic_id}/progress", { params: { path: { topic_id: id } }, body: { status } })),
  addTodayLessons: (count: number, goalId?: string) =>
    unwrap(api.POST("/api/v1/today/lessons", { body: { count, goal_id: goalId ?? null } })),
  removeTodayLesson: (topicId: string) =>
    unwrap(api.DELETE("/api/v1/today/lessons/{topic_id}", { params: { path: { topic_id: topicId } } })),
  generateLesson: async (topicId: string, mode: LessonMode, regenerate = false) => {
    const mem = loadLearningMemory();
    const sig = buildContentSignature("lesson", topicId, mem.profile, mode);
    if (!regenerate) {
      const cached = getCachedFromMemory<Lesson>(sig);
      if (cached) return cached;
    }
    const res = await unwrap(
      api.POST("/api/v1/lessons/generate", {
        params: { header: { "Idempotency-Key": idempotencyKey() } },
        body: { topic_id: topicId, mode, regenerate },
      }),
    );
    return putCachedInMemory("lesson", sig, res);
  },
  recordSession: (body: { activity_type: "lesson" | "quiz" | "flashcards" | "reading" | "tutor" | "other"; topic_id?: string | null; goal_id?: string | null; started_at: string; ended_at: string }) =>
    unwrap(api.POST("/api/v1/study-sessions", { body })),
  generateAssessment: async (topicId: string, regenerate = false) => {
    const mem = loadLearningMemory();
    const sig = buildContentSignature("quiz", topicId, mem.profile, "topic-5");
    if (!regenerate) {
      const open = await openQuiz(sig);
      if (open) return open;
    }
    const res = await unwrap(
      api.POST("/api/v1/assessments/generate", {
        params: { header: { "Idempotency-Key": idempotencyKey() } },
        body: { topic_id: topicId, question_count: 5, difficulty: "mixed" },
      }),
    );
    return putCachedInMemory("quiz", sig, res);
  },
  /** A quiz written only from the learner's own notes (no topic needed). */
  quizFromDocuments: async (documentIds: string[], questionCount = 5, regenerate = false) => {
    const mem = loadLearningMemory();
    const sig = buildContentSignature("quiz", documentIds.join(","), mem.profile, `docs-${questionCount}`);
    if (!regenerate) {
      const open = await openQuiz(sig);
      if (open) return open;
    }
    const res = await unwrap(
      api.POST("/api/v1/assessments/generate", {
        params: { header: { "Idempotency-Key": idempotencyKey() } },
        body: { document_ids: documentIds, question_count: questionCount, difficulty: "mixed" },
      }),
    );
    return putCachedInMemory("quiz", sig, res);
  },
  generateCards: async (body: { topic_id?: string | null; lesson_id?: string | null; document_id?: string | null; count?: number; regenerate?: boolean }) => {
    const mem = loadLearningMemory();
    const targetKey = body.document_id ?? body.topic_id ?? body.lesson_id ?? "general";
    const sig = buildContentSignature("flashcards", targetKey, mem.profile, String(body.count ?? 6));
    if (!body.regenerate) {
      const cached = getCachedFromMemory<Flashcard[]>(sig);
      if (cached) return cached;
    }
    const { regenerate: _regen, ...apiBody } = body;
    const res = await unwrap(api.POST("/api/v1/flashcards/generate", { body: apiBody }));
    return putCachedInMemory("flashcards", sig, res);
  },
  nextStep: (goalId: string) => unwrap(api.POST("/api/v1/goals/{goal_id}/next-step", { params: { path: { goal_id: goalId } } })),
  shareGoal: (goalId: string, showName: boolean) =>
    unwrap(api.POST("/api/v1/share-links", { body: { goal_id: goalId, show_name: showName } })),
  stopSharing: (linkId: string) => unwrap(api.DELETE("/api/v1/share-links/{link_id}", { params: { path: { link_id: linkId } } })),
  updateRecommendation: (id: string, status: "accepted" | "dismissed" | "done") =>
    unwrap(api.PATCH("/api/v1/recommendations/{rec_id}", { params: { path: { rec_id: id } }, body: { status } })),
  saveResource: (resourceId: string, collection: string, topicId?: string | null) =>
    unwrap(api.POST("/api/v1/resources/{resource_id}/save", { params: { path: { resource_id: resourceId } }, body: { saved: true, collection_name: collection, topic_id: topicId ?? null } })),

  // Playlists
  createPlaylist: (body: { title: string; description?: string | null; goal_id?: string | null }) => unwrap(api.POST("/api/v1/playlists", { body })),
  playlistFromModule: (moduleId: string) => unwrap(api.POST("/api/v1/playlists/from-module", { body: { module_id: moduleId } })),
  updatePlaylist: (id: string, body: { title?: string; description?: string | null }) =>
    unwrap(api.PATCH("/api/v1/playlists/{playlist_id}", { params: { path: { playlist_id: id } }, body })),
  deletePlaylist: (id: string) => unwrap(api.DELETE("/api/v1/playlists/{playlist_id}", { params: { path: { playlist_id: id } } })),
  addPlaylistItem: (id: string, body: PlaylistItemCreate) =>
    unwrap(api.POST("/api/v1/playlists/{playlist_id}/items", { params: { path: { playlist_id: id } }, body })),
  updatePlaylistItem: (itemId: string, body: { done?: boolean; title?: string; note?: string | null }) =>
    unwrap(api.PATCH("/api/v1/playlist-items/{item_id}", { params: { path: { item_id: itemId } }, body })),
  deletePlaylistItem: (itemId: string) => unwrap(api.DELETE("/api/v1/playlist-items/{item_id}", { params: { path: { item_id: itemId } } })),
  reorderPlaylist: (id: string, itemIds: string[]) =>
    unwrap(api.PUT("/api/v1/playlists/{playlist_id}/order", { params: { path: { playlist_id: id } }, body: { item_ids: itemIds } })),

  // Syllabus
  createSyllabus: (body: { title: string; exam?: string | null; text?: string | null; document_id?: string | null }) =>
    unwrap(api.POST("/api/v1/syllabi", { body })),
  deleteSyllabus: (id: string) => unwrap(api.DELETE("/api/v1/syllabi/{syllabus_id}", { params: { path: { syllabus_id: id } } })),
  setGoalSyllabus: (goalId: string, syllabusId: string) =>
    unwrap(api.PUT("/api/v1/goals/{goal_id}/syllabus", { params: { path: { goal_id: goalId } }, body: { syllabus_id: syllabusId } })),
  unlinkGoalSyllabus: (goalId: string) => unwrap(api.DELETE("/api/v1/goals/{goal_id}/syllabus", { params: { path: { goal_id: goalId } } })),
  linkSyllabusTopic: (goalId: string, unitId: string, topicId: string, linked: boolean) =>
    unwrap(api.POST("/api/v1/goals/{goal_id}/syllabus/links", { params: { path: { goal_id: goalId } }, body: { unit_id: unitId, topic_id: topicId, linked } })),

  // Study groups
  createGroup: (body: { name: string; description?: string | null }) => unwrap(api.POST("/api/v1/groups", { body })),
  joinGroup: (code: string) => unwrap(api.POST("/api/v1/groups/join", { body: { code } })),
  updateGroup: (id: string, body: { name?: string; description?: string | null; invites_open?: boolean; new_invite_code?: boolean }) =>
    unwrap(api.PATCH("/api/v1/groups/{group_id}", { params: { path: { group_id: id } }, body })),
  deleteGroup: (id: string) => unwrap(api.DELETE("/api/v1/groups/{group_id}", { params: { path: { group_id: id } } })),
  leaveGroup: (id: string) => unwrap(api.POST("/api/v1/groups/{group_id}/leave", { params: { path: { group_id: id } } })),
  setMemberRole: (id: string, userId: string, role: "owner" | "mentor" | "member") =>
    unwrap(api.PATCH("/api/v1/groups/{group_id}/members/{member_id}", { params: { path: { group_id: id, member_id: userId } }, body: { role } })),
  removeMember: (id: string, userId: string) =>
    unwrap(api.DELETE("/api/v1/groups/{group_id}/members/{member_id}", { params: { path: { group_id: id, member_id: userId } } })),
  shareWithGroup: (
    groupId: string,
    body: { kind: "roadmap" | "playlist"; goal_id?: string | null; playlist_id?: string | null; show_progress: boolean; allow_copy: boolean; note?: string | null },
  ) => unwrap(api.POST("/api/v1/groups/{group_id}/shares", { params: { path: { group_id: groupId } }, body })),
  unshare: (shareId: string) => unwrap(api.DELETE("/api/v1/group-shares/{share_id}", { params: { path: { share_id: shareId } } })),
  copyShare: (shareId: string) => unwrap(api.POST("/api/v1/group-shares/{share_id}/copy", { params: { path: { share_id: shareId } } })),
  /** Try code on the samples, or on the learner's own input. Nothing is saved. */
  runPractice: (slug: string, language: PracticeLanguage, source: string, customInput?: string | null) =>
    unwrap(api.POST("/api/v1/practice/{slug}/run", {
      params: { path: { slug } },
      body: { language, source, ...(customInput != null ? { custom_input: customInput } : {}) },
    })),
  /** Judge code on every test and save the attempt. */
  submitPractice: (slug: string, language: PracticeLanguage, source: string) =>
    unwrap(api.POST("/api/v1/practice/{slug}/submit", { params: { path: { slug } }, body: { language, source } })),
};
