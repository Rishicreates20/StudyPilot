import type { ReactNode } from "react";
import { NoticeBanner } from "@/components/ds";

/** Web · a plain reading page for the privacy notice and terms. */
export function LegalPage({ title, updated, children }: { title: string; updated: string; children: ReactNode }) {
  return (
    <main className="sp-wsection">
      <article className="sp-legal mx-auto grid max-w-[720px] gap-4">
        <p className="sp-wsection__eyebrow m-0">StudyPilot</p>
        <h1 className="sp-wsection__title m-0">{title}</h1>
        <p className="type-caption m-0 text-ink-muted">Last updated {updated}</p>
        {children}
      </article>
    </main>
  );
}

/** Where privacy and terms questions go. */
export const CONTACT_EMAIL = "rishikeshsarangi122004@gmail.com";

/** The contact address as a mail link. */
export function ContactEmail() {
  return <a href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</a>;
}

/** Shown until the founder has reviewed the text. */
export function LegalDraftNotice() {
  return (
    <NoticeBanner tone="info" title="Draft">
      This text is a draft for StudyPilot&apos;s invite-only early access and is being reviewed.
    </NoticeBanner>
  );
}
