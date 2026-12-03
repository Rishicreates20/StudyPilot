"use client";

import { useCallback, useEffect, useState } from "react";
import type { ReaderFontSize } from "@/components/ds";

/**
 * Desktop reader preferences and private notes, kept in this browser's localStorage.
 * Nothing here reaches the API: notes and bookmarks stay on this device until shared comments get a backend.
 */

export interface LessonBookmark {
  topicId: string;
  title: string;
  sectionId: string | null;
  sectionLabel: string | null;
  savedAt: string;
}

export interface LessonNote {
  id: string;
  text: string;
  /** The lesson text the learner had selected when writing the note. */
  quote: string | null;
  sectionLabel: string | null;
  createdAt: string;
}

const SIZE_KEY = "sp:reader:size";
const bookmarksKey = (userId: string) => `sp:reader:bookmarks:${userId}`;
const notesKey = (userId: string, topicId: string) => `sp:reader:notes:${userId}:${topicId}`;

export function readJson<T>(key: string, fallback: T): T {
  try {
    const raw = window.localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

export function writeJson(key: string, value: unknown): void {
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Private mode or a full quota: the preference simply isn't remembered.
  }
}

/** A value mirrored to localStorage under `key` (re-read when the key changes, e.g. another lesson). */
function useStored<T>(key: string | null, fallback: T, valid: (v: unknown) => v is T): [T, (next: T) => void] {
  const [value, setValue] = useState<T>(fallback);
  useEffect(() => {
    if (!key) return;
    const v = readJson<unknown>(key, fallback);
    setValue(valid(v) ? v : fallback);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- fallback/valid are constants per call site
  }, [key]);
  const set = useCallback(
    (next: T) => {
      setValue(next);
      if (key) writeJson(key, next);
    },
    [key],
  );
  return [value, set];
}

const isSize = (v: unknown): v is ReaderFontSize => v === "sm" || v === "md" || v === "lg";
const isRecord = (v: unknown): v is Record<string, LessonBookmark> => !!v && typeof v === "object" && !Array.isArray(v);
const isNotes = (v: unknown): v is LessonNote[] => Array.isArray(v);

export const useReaderSize = () => useStored<ReaderFontSize>(SIZE_KEY, "md", isSize);

/** This lesson's bookmark (with the section being read when it was set) and a toggle. */
export function useBookmark(userId: string | null, topicId: string) {
  const [all, setAll] = useStored<Record<string, LessonBookmark>>(userId ? bookmarksKey(userId) : null, {}, isRecord);
  const bookmark = all[topicId] ?? null;
  const toggle = (b: Omit<LessonBookmark, "topicId" | "savedAt">) => {
    const next = { ...all };
    if (next[topicId]) delete next[topicId];
    else next[topicId] = { ...b, topicId, savedAt: new Date().toISOString() };
    setAll(next);
  };
  return { bookmark, toggle };
}

/** Private notes on one lesson, oldest first (the thread reads like a conversation). */
export function useLessonNotes(userId: string | null, topicId: string) {
  const [notes, setNotes] = useStored<LessonNote[]>(userId ? notesKey(userId, topicId) : null, [], isNotes);
  const add = (text: string, quote: string | null, sectionLabel: string | null) =>
    setNotes([...notes, { id: newId(), text, quote, sectionLabel, createdAt: new Date().toISOString() }]);
  const remove = (id: string) => setNotes(notes.filter((n) => n.id !== id));
  return { notes, add, remove };
}

function newId(): string {
  try {
    return crypto.randomUUID();
  } catch {
    return `${Date.now()}-${Math.random().toString(36).slice(2)}`;
  }
}

/** Text the learner selected, tidied for a quote: whitespace collapsed, at most `max` characters. */
export function quoteFromSelection(text: string, max = 280): string | null {
  const t = text.replace(/\s+/g, " ").trim();
  if (t.length < 3) return null;
  return t.length > max ? t.slice(0, max - 1).trimEnd() + "…" : t;
}
