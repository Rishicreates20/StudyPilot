"use client";

import { Suspense, useEffect, useState } from "react";
import { useParams, useRouter, useSearchParams } from "next/navigation";
import { TopBar } from "@/components/ds";
import { Frame, Nav } from "@/components/shell/frame";
import { ErrorNotice, ScreenSkeleton } from "@/components/shell/states";
import { useStudyGuide } from "@/features/study-notes/api";
import { startSection } from "@/features/study-notes/logic";
import { StudyView, WholeNoteActions } from "@/features/study-notes/study-view";

/** Interactive study notes for one Vault document: sections with key points, recall mode, practice questions and Q&A. */
function StudyScreen() {
  const { docId } = useParams<{ docId: string }>();
  const params = useSearchParams();
  const router = useRouter();
  const guide = useStudyGuide(docId);
  const [sectionId, setSectionId] = useState<string | null>(params.get("s"));

  useEffect(() => {
    if (!guide.data) return;
    if (!sectionId || !guide.data.sections.some((s) => s.id === sectionId)) setSectionId(startSection(guide.data)?.id ?? null);
  }, [guide.data, sectionId]);

  function open(id: string) {
    setSectionId(id);
    router.replace(`/vault/${docId}?s=${id}`, { scroll: false });
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  return (
    <Frame>
      <TopBar title={guide.data?.title ?? "Study notes"} onBack={() => router.push("/vault")} backLabel="Back to Vault" />
      <main className="app-main">
        {guide.isPending ? (
          <ScreenSkeleton />
        ) : guide.error ? (
          <ErrorNotice error={guide.error} title="Couldn't open these notes" onRetry={() => guide.refetch()} />
        ) : !guide.data.sections.length ? (
          <ErrorNotice error={new Error("This source has no text to study yet.")} title="Nothing to study yet" />
        ) : sectionId ? (
          <>
            <StudyView guide={guide.data} sectionId={sectionId} onSection={open} />
            <WholeNoteActions docId={docId} />
          </>
        ) : null}
      </main>
      <Nav />
    </Frame>
  );
}

export default function StudyPage() {
  return (
    <Suspense>
      <StudyScreen />
    </Suspense>
  );
}
