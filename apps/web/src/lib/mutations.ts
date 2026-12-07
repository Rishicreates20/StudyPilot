"use client";

import { api, idempotencyKey, unwrap } from "./api/client";
import type { GoalCreate, GoalUpdate, LessonMode, PlaylistItemCreate, ProfileUpdate } from "./api/types";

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
  addTodayLessons: (count: number, goalId?: string) =>
    unwrap(api.POST("/api/v1/today/lessons", { body: { count, goal_id: goalId ?? null } })),
  removeTodayLesson: (topicId: string) =>
    unwrap(api.DELETE("/api/v1/today/lessons/{topic_id}", { params: { path: { topic_id: topicId } } })),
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
};
