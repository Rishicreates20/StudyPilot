"use client";

import { useInfiniteQuery, useQuery, type UseQueryOptions } from "@tanstack/react-query";
import { api, unwrap } from "./client";
import { isNotFound } from "./errors";
import type { Job } from "./types";

/** Query keys in one place so mutations can invalidate precisely. */
export const qk = {
  me: ["me"] as const,
  goals: (status?: string) => ["goals", status ?? "all"] as const,
  goal: (id: string) => ["goal", id] as const,
  roadmap: (goalId: string) => ["roadmap", "current", goalId] as const,
  roadmapById: (id: string) => ["roadmap", id] as const,
  roadmapVersions: (goalId: string) => ["roadmap", "versions", goalId] as const,
  topic: (id: string) => ["topic", id] as const,
  lesson: (topicId: string, mode: string) => ["lesson", topicId, mode] as const,
  overview: ["analytics", "overview"] as const,
  /** Under "analytics" so finishing a lesson (which refreshes analytics) refreshes today's plan too. */
  today: ["analytics", "today"] as const,
  goalProgress: (goalId: string) => ["analytics", "goal", goalId] as const,
  mastery: (goalId: string) => ["mastery", goalId] as const,
  recommendations: (goalId?: string) => ["recommendations", goalId ?? "all"] as const,
  documents: ["documents"] as const,
  /** Under "documents" so saving or moving a source refreshes the lesson it belongs to. */
  topicSources: (topicId: string) => ["documents", "topic", topicId] as const,
  document: (id: string) => ["document", id] as const,
  assessments: ["assessments"] as const,
  assessment: (id: string) => ["assessment", id] as const,
  due: ["flashcards", "due"] as const,
  cards: ["flashcards", "all"] as const,
  notifications: ["notifications"] as const,
  unread: ["notifications", "unread"] as const,
  exports: ["exports"] as const,
  job: (id: string) => ["job", id] as const,
  resources: (topicId: string, lang: string) => ["resources", topicId, lang] as const,
  shareLinks: (goalId: string) => ["share-links", goalId] as const,
  questions: ["questions"] as const,
  questionSearch: (q: string) => ["questions", "list", q] as const,
  question: (id: string) => ["questions", "one", id] as const,
  tutor: (placeId: string) => ["tutor", placeId] as const,
  askOptions: ["ask-options"] as const,
  usage: ["usage"] as const,
  library: ["resources", "library"] as const,
  playlists: ["playlists"] as const,
  playlist: (id: string) => ["playlists", id] as const,
  syllabi: ["syllabi"] as const,
  coverage: (goalId: string) => ["syllabus-coverage", goalId] as const,
  groups: ["groups"] as const,
  group: (id: string) => ["groups", id] as const,
  groupShare: (id: string) => ["group-share", id] as const,
  /** Under "practice" so a submission refreshes the list's solved ticks too. */
  practice: ["practice", "all"] as const,
  practiceProblem: (slug: string) => ["practice", "problem", slug] as const,
  /** Under "me" so saving the profile re-checks whether practice is suggested. */
  practiceSuggestion: ["me", "practice-suggestion"] as const,
};

type Opts<T> = Omit<UseQueryOptions<T>, "queryKey" | "queryFn">;

export const useMe = (o?: Opts<Awaited<ReturnType<typeof fetchMe>>>) => useQuery({ queryKey: qk.me, queryFn: fetchMe, ...o });
export const fetchMe = () => unwrap(api.GET("/api/v1/users/me"));

/** Today's AI and live video-search allowances (used, limit, remaining) and when they reset. */
export const useUsage = (enabled = true) =>
  useQuery({ queryKey: qk.usage, enabled, staleTime: 15_000, queryFn: () => unwrap(api.GET("/api/v1/users/me/usage")) });

/** What the server offers for a question, so the tutor chat only shows switches that work. */
export const useAskOptions = (enabled: boolean) =>
  useQuery({ queryKey: qk.askOptions, queryFn: () => unwrap(api.GET("/api/v1/ai/ask/options")), enabled, staleTime: 10 * 60_000 });

/** Past AI questions, newest first. With `q`, the first page also carries questions close to it in meaning. */
export const useQuestions = (q: string) =>
  useInfiniteQuery({
    queryKey: qk.questionSearch(q),
    initialPageParam: undefined as string | undefined,
    queryFn: ({ pageParam }) => unwrap(api.GET("/api/v1/ai/history", { params: { query: { q: q || undefined, cursor: pageParam } } })),
    getNextPageParam: (last) => last.next_cursor ?? undefined,
  });

export const useQuestion = (id: string) =>
  useQuery({
    queryKey: qk.question(id),
    queryFn: () => unwrap(api.GET("/api/v1/ai/history/{question_id}", { params: { path: { question_id: id } } })),
  });

export const useGoals = (status?: "active" | "paused" | "archived" | "completed") =>
  useQuery({
    queryKey: qk.goals(status),
    queryFn: () => unwrap(api.GET("/api/v1/goals", { params: { query: { status, limit: 50 } } })).then((p) => p.items),
  });

export const useGoal = (id?: string) =>
  useQuery({
    queryKey: qk.goal(id ?? ""),
    enabled: !!id,
    queryFn: () => unwrap(api.GET("/api/v1/goals/{goal_id}", { params: { path: { goal_id: id! } } })),
  });

/** The goal's active roadmap (or latest draft); `null` when the goal has none yet. */
export const useCurrentRoadmap = (goalId?: string) =>
  useQuery({ queryKey: qk.roadmap(goalId ?? ""), enabled: !!goalId, queryFn: () => fetchCurrentRoadmap(goalId!) });

export const fetchCurrentRoadmap = (goalId: string) =>
  unwrap(api.GET("/api/v1/goals/{goal_id}/roadmap", { params: { path: { goal_id: goalId } } })).catch((e) => {
    if (isNotFound(e)) return null;
    throw e;
  });

/** Saved resources (videos, articles…) in the learner's Library, newest first. */
export const useSavedResources = (enabled = true) =>
  useQuery({
    queryKey: qk.library,
    enabled,
    retry: false,
    staleTime: 60_000,
    queryFn: () => unwrap(api.GET("/api/v1/resources/library", { params: { query: { limit: 100 } } })),
  });

export const useRoadmap = (id?: string) =>
  useQuery({
    queryKey: qk.roadmapById(id ?? ""),
    enabled: !!id,
    queryFn: () => unwrap(api.GET("/api/v1/roadmaps/{roadmap_id}", { params: { path: { roadmap_id: id! } } })),
  });

export const useRoadmapVersions = (goalId?: string, enabled = true) =>
  useQuery({
    queryKey: qk.roadmapVersions(goalId ?? ""),
    enabled: !!goalId && enabled,
    queryFn: () => unwrap(api.GET("/api/v1/goals/{goal_id}/roadmaps", { params: { path: { goal_id: goalId! } } })),
  });

export const useTopic = (id?: string) =>
  useQuery({
    queryKey: qk.topic(id ?? ""),
    enabled: !!id,
    queryFn: () => unwrap(api.GET("/api/v1/topics/{topic_id}", { params: { path: { topic_id: id! } } })),
  });

/** Latest lesson for a topic at a depth; `null` when none has been generated yet. */
export const useLesson = (topicId: string | undefined, mode: "simpler" | "standard" | "deep_dive") =>
  useQuery({
    queryKey: qk.lesson(topicId ?? "", mode),
    enabled: !!topicId,
    queryFn: () =>
      unwrap(api.GET("/api/v1/topics/{topic_id}/lesson", { params: { path: { topic_id: topicId! }, query: { mode } } })).catch(
        (e) => {
          if (isNotFound(e)) return null;
          throw e;
        },
      ),
  });

export const useOverview = () => useQuery({ queryKey: qk.overview, queryFn: () => unwrap(api.GET("/api/v1/analytics/overview")) });

/** Today's lessons: seeded at the learner's usual pace on the first visit of the day. */
export const useToday = () => useQuery({ queryKey: qk.today, queryFn: () => unwrap(api.GET("/api/v1/today")) });

export const useGoalProgress = (goalId?: string) =>
  useQuery({
    queryKey: qk.goalProgress(goalId ?? ""),
    enabled: !!goalId,
    queryFn: () => unwrap(api.GET("/api/v1/analytics/goals/{goal_id}", { params: { path: { goal_id: goalId! } } })),
  });

export const useRecommendations = (goalId?: string) =>
  useQuery({
    queryKey: qk.recommendations(goalId),
    queryFn: () => unwrap(api.GET("/api/v1/recommendations", { params: { query: { goal_id: goalId, status: "pending", limit: 5 } } })),
  });

const IN_FLIGHT_DOCS = ["awaiting_upload", "uploaded", "queued", "processing"];

export const useDocuments = (opts?: { poll?: boolean }) =>
  useQuery({
    queryKey: qk.documents,
    queryFn: async () => {
      const items = (await unwrap(api.GET("/api/v1/documents", { params: { query: { limit: 100 } } }))).items;
      // The status endpoint also advances the document's ingest job when the API runs jobs inline (no worker),
      // so nudge each one still being read (long scans are read a few pages per nudge). Fire and forget: the list refresh shows the result.
      if (opts?.poll) {
        for (const d of items.filter((x) => x.status === "queued" || x.status === "uploaded" || x.status === "processing")) {
          void api.GET("/api/v1/documents/{document_id}/status", { params: { path: { document_id: d.id } } }).catch(() => undefined);
        }
      }
      return items;
    },
    refetchInterval: (q) =>
      opts?.poll && q.state.data?.some((d) => IN_FLIGHT_DOCS.includes(d.status)) ? 3000 : false,
  });

/** Notes, videos and links the learner filed under one topic, newest first. */
export const useTopicSources = (topicId: string) =>
  useQuery({
    queryKey: qk.topicSources(topicId),
    queryFn: () => unwrap(api.GET("/api/v1/documents", { params: { query: { topic_id: topicId, limit: 100 } } })).then((p) => p.items),
  });

export const useAssessments = () =>
  useQuery({ queryKey: qk.assessments, queryFn: () => unwrap(api.GET("/api/v1/assessments", { params: { query: { limit: 100 } } })) });

export const useAssessment = (id?: string) =>
  useQuery({
    queryKey: qk.assessment(id ?? ""),
    enabled: !!id,
    queryFn: () => unwrap(api.GET("/api/v1/assessments/{assessment_id}", { params: { path: { assessment_id: id! } } })),
  });

export const useDueCards = () =>
  useQuery({ queryKey: qk.due, queryFn: () => unwrap(api.GET("/api/v1/flashcards/due", { params: { query: { limit: 50, new_limit: 10 } } })) });

export const useCards = () =>
  useQuery({ queryKey: qk.cards, queryFn: () => unwrap(api.GET("/api/v1/flashcards", { params: { query: { limit: 100 } } })) });

export const useNotifications = () =>
  useQuery({
    queryKey: qk.notifications,
    queryFn: () => unwrap(api.GET("/api/v1/notifications", { params: { query: { limit: 50 } } })).then((p) => p.items),
  });

export const useUnreadCount = () =>
  useQuery({
    queryKey: qk.unread,
    refetchInterval: 60_000,
    queryFn: () => unwrap(api.GET("/api/v1/notifications/unread-count")).then((r) => Number((r as { unread?: number }).unread ?? 0)),
  });

export const useExports = (poll = false) =>
  useQuery({
    queryKey: qk.exports,
    queryFn: () => unwrap(api.GET("/api/v1/exports", { params: { query: { limit: 20 } } })),
    refetchInterval: (q) => (poll && q.state.data?.some((e) => e.status === "queued" || e.status === "rendering") ? 3000 : false),
  });

export const TERMINAL_JOB = ["completed", "failed", "dead", "cancelled"];

/** Polls a background job until it reaches a terminal state. */
export const useJob = (id?: string | null) =>
  useQuery<Job>({
    queryKey: qk.job(id ?? ""),
    enabled: !!id,
    queryFn: () => unwrap(api.GET("/api/v1/jobs/{job_id}", { params: { path: { job_id: id! } } })),
    refetchInterval: (q) => (q.state.data && TERMINAL_JOB.includes(q.state.data.status) ? false : 1500),
  });

/** The goal's active share link, or null when it isn't shared. */
export const useShareLink = (goalId?: string) =>
  useQuery({
    queryKey: qk.shareLinks(goalId ?? ""),
    enabled: !!goalId,
    queryFn: () =>
      unwrap(api.GET("/api/v1/share-links", { params: { query: { goal_id: goalId! } } })).then((l) => l[0] ?? null),
  });

export const usePlaylists = () =>
  useQuery({ queryKey: qk.playlists, queryFn: () => unwrap(api.GET("/api/v1/playlists")) });

export const usePlaylist = (id?: string) =>
  useQuery({
    queryKey: qk.playlist(id ?? ""),
    enabled: !!id,
    queryFn: () => unwrap(api.GET("/api/v1/playlists/{playlist_id}", { params: { path: { playlist_id: id! } } })),
  });

export const useSyllabi = (enabled = true) =>
  useQuery({ queryKey: qk.syllabi, enabled, staleTime: 5 * 60_000, queryFn: () => unwrap(api.GET("/api/v1/syllabi")) });

/** The goal's syllabus coverage; `null` when no syllabus is linked yet. */
export const useCoverage = (goalId?: string) =>
  useQuery({
    queryKey: qk.coverage(goalId ?? ""),
    enabled: !!goalId,
    queryFn: () =>
      unwrap(api.GET("/api/v1/goals/{goal_id}/syllabus", { params: { path: { goal_id: goalId! } } })).catch((e) => {
        if (isNotFound(e)) return null;
        throw e;
      }),
  });

export const useGroups = () => useQuery({ queryKey: qk.groups, queryFn: () => unwrap(api.GET("/api/v1/groups")) });

export const useGroup = (id?: string) =>
  useQuery({
    queryKey: qk.group(id ?? ""),
    enabled: !!id,
    queryFn: () => unwrap(api.GET("/api/v1/groups/{group_id}", { params: { path: { group_id: id! } } })),
  });

export const useGroupShare = (id?: string) =>
  useQuery({
    queryKey: qk.groupShare(id ?? ""),
    enabled: !!id,
    queryFn: () => unwrap(api.GET("/api/v1/group-shares/{share_id}", { params: { path: { share_id: id! } } })),
  });

/** Whether coding practice is suggested to this learner (their profile is about computer science). */
export const usePracticeSuggestion = (enabled = true) =>
  useQuery({
    queryKey: qk.practiceSuggestion,
    enabled,
    staleTime: 5 * 60_000,
    retry: false,
    queryFn: () => unwrap(api.GET("/api/v1/practice/suggestion")),
  });

export const usePractice = () =>
  useQuery({ queryKey: qk.practice, queryFn: () => unwrap(api.GET("/api/v1/practice")) });

export const usePracticeProblem = (slug: string) =>
  useQuery({
    queryKey: qk.practiceProblem(slug),
    queryFn: () => unwrap(api.GET("/api/v1/practice/{slug}", { params: { path: { slug } } })),
  });
