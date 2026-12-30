"use client";

import { useEffect, useRef } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api, unwrap } from "@/lib/api/client";
import type { StudyGuide, StudySection } from "@/lib/api/types";
import { deviceTimeZone } from "@/lib/format";
import { applyProgress, nextPending, withProgress, withSection } from "./logic";

import {
  buildContentSignature,
  getCachedFromMemory,
  loadLearningMemory,
  putCachedInMemory,
  saveNoteToMemory,
} from "@/features/learning-context/memory";

export const studyKey = (docId: string) => ["study", docId] as const;

export const useStudyGuide = (docId: string) =>
  useQuery({
    queryKey: studyKey(docId),
    queryFn: () => unwrap(api.GET("/api/v1/documents/{document_id}/study", { params: { path: { document_id: docId } } })),
  });

const writeSection = async (docId: string, sectionId: string, rewrite = false) => {
  const mem = loadLearningMemory();
  const sig = buildContentSignature("study_section", `${docId}:${sectionId}`, mem.profile);
  if (!rewrite) {
    const cached = getCachedFromMemory<StudySection>(sig);
    if (cached && cached.status === "ready" && cached.notes) {
      return cached;
    }
  }
  const res = await unwrap(
    api.POST("/api/v1/documents/{document_id}/study/sections/{section_id}", {
      params: { path: { document_id: docId, section_id: sectionId }, query: { rewrite } },
    }),
  );
  if (res.notes) {
    saveNoteToMemory({
      documentId: docId,
      title: res.title,
      summary: res.notes.summary,
      keyTerms: res.notes.terms.map((t) => t.term),
    });
    putCachedInMemory("study_section", sig, res);
  }
  return res;
};

/**
 * Writes the open section when it isn't written yet, then quietly prepares the next one so it's ready by the time
 * the learner gets there. Each section is requested once per page visit; errors surface for the open section only.
 */
export function useSectionWriter(docId: string, guide: StudyGuide | undefined, openId: string | undefined) {
  const qc = useQueryClient();
  const started = useRef(new Set<string>());
  const put = (s: StudySection) => qc.setQueryData<StudyGuide>(studyKey(docId), (g) => (g ? withSection(g, s) : g));

  const open = useMutation({
    mutationFn: (v: { id: string; rewrite?: boolean }) => writeSection(docId, v.id, v.rewrite),
    onSuccess: put,
  });
  const ahead = useMutation({ mutationFn: (id: string) => writeSection(docId, id), onSuccess: put });

  const current = guide?.sections.find((s) => s.id === openId);
  useEffect(() => {
    if (!current || current.status !== "pending" || started.current.has(current.id)) return;
    started.current.add(current.id);
    open.mutate({ id: current.id });
  }, [current, open]);

  useEffect(() => {
    if (!guide || !current || current.status !== "ready" || open.isPending || ahead.isPending) return;
    const next = nextPending(guide, current.id);
    if (!next || started.current.has(next.id)) return;
    started.current.add(next.id);
    ahead.mutate(next.id);
  }, [guide, current, open.isPending, ahead]);

  const writing = (id: string) =>
    (open.isPending && open.variables?.id === id) || (ahead.isPending && ahead.variables === id);
  return {
    writing,
    error: open.isError && open.variables?.id === openId ? open.error : null,
    retry: () => openId && open.mutate({ id: openId }),
    rewrite: (id: string) => open.mutate({ id, rewrite: true }),
    rewriting: open.isPending && !!open.variables?.rewrite,
  };
}

export function useMoreQuestions(docId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (sectionId: string) =>
      unwrap(
        api.POST("/api/v1/documents/{document_id}/study/sections/{section_id}/questions", {
          params: { path: { document_id: docId, section_id: sectionId } },
          body: { count: 3 },
        }),
      ),
    onSuccess: (s) => qc.setQueryData<StudyGuide>(studyKey(docId), (g) => (g ? withSection(g, s) : g)),
  });
}

type ProgressChange = Parameters<typeof applyProgress>[1];

/** Answers and revised marks update on screen at once and sync in the background. */
export function useStudyProgress(docId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (change: ProgressChange) =>
      unwrap(api.PATCH("/api/v1/documents/{document_id}/study/progress", { params: { path: { document_id: docId } }, body: change })),
    onMutate: (change) =>
      qc.setQueryData<StudyGuide>(studyKey(docId), (g) => (g ? withProgress(g, applyProgress(g.progress, change)) : g)),
    onSuccess: (p) => qc.setQueryData<StudyGuide>(studyKey(docId), (g) => (g ? withProgress(g, p) : g)),
  });
}

export const askSection = (docId: string, sectionTitle: string, question: string) =>
  unwrap(
    api.POST("/api/v1/ai/ask", {
      // Naming the section steers retrieval to the right pages of this document.
      body: { question, section: sectionTitle.slice(0, 300), document_ids: [docId], top_k: 6, timezone: deviceTimeZone() },
    }),
  );
