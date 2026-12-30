"use client";

import { useState, type FormEvent } from "react";
import Link from "next/link";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Button, Callout, Card, Chip, Input, NoticeBanner, PersonaTag } from "@/components/ds";
import { MathText } from "@/components/math-text";
import { AppSheet } from "@/components/shell/sheet";
import { api, unwrap } from "@/lib/api/client";
import { errorMessage } from "@/lib/api/errors";
import { qk } from "@/lib/api/queries";
import type { AskAnswer } from "@/lib/api/types";
import { isDemo } from "@/lib/env";

/**
 * Ask a question answered only from the learner's own documents, with page references. When nothing relevant is
 * found the answer says so, and any general explanation is labelled as not from their sources.
 */
export function AskSheet(props: { open: boolean; onClose: () => void; topicId?: string; documentIds?: string[]; title?: string }) {
  const qc = useQueryClient();
  const [question, setQuestion] = useState("");
  const [asked, setAsked] = useState<{ q: string; a: AskAnswer }[]>([]);
  const ask = useMutation({
    mutationFn: (q: string) =>
      unwrap(api.POST("/api/v1/ai/ask", { body: { question: q, topic_id: props.topicId ?? null, document_ids: props.documentIds ?? [] } })),
    onSuccess: (a, q) => {
      setAsked((list) => [...list, { q, a }]);
      setQuestion("");
      if (a.history_id) qc.invalidateQueries({ queryKey: qk.questions });
    },
  });

  function submit(e: FormEvent) {
    e.preventDefault();
    const q = question.trim();
    if (q.length >= 2) ask.mutate(q);
  }

  return (
    <AppSheet open={props.open} title={props.title ?? "Ask your notes"} onClose={props.onClose}>
      <p className="app-p app-muted">Answers come from the notes and links in your Vault, with the page they came from.{isDemo ? null : <> <Link href="/vault/questions" className="app-link-button">Past questions</Link></>}</p>
      {asked.map(({ q, a }, i) => (
        <div key={i} className="app-stack app-stack--sm">
          <div style={{ justifySelf: "end" }}>
            <PersonaTag tone="primary" pointer="right"><span><MathText text={q} /></span></PersonaTag>
          </div>
          <AnswerCard answer={a} onFollowUp={(f) => ask.mutate(f)} />
        </div>
      ))}
      {ask.error ? <NoticeBanner tone="error">{errorMessage(ask.error)}</NoticeBanner> : null}
      <form onSubmit={submit} className="app-stack app-stack--sm">
        <Input
          label="Your question"
          value={question}
          onChange={(e) => setQuestion(e.target.value)}
          placeholder="e.g. Why do we flip the sign when dividing by a negative?"
          maxLength={2000}
        />
        <Button type="submit" icon="sparkles" loading={ask.isPending} disabled={question.trim().length < 2}>
          {ask.isPending ? "Searching your notes…" : "Ask"}
        </Button>
      </form>
    </AppSheet>
  );
}

/**
 * Nothing in the learner's notes was used, so the general explanation is the answer: show it first. An answer that
 * cites their notes stays in front, even when it covers only part of the question.
 */
export const leadsWithExplanation = (a: AskAnswer): a is AskAnswer & { general_explanation: string } =>
  !a.grounded && !a.citations.length && !!a.general_explanation;

/** One answer with the passages it came from. Shared by the Ask sheet and the saved question history. */
export function AnswerCard({ answer: a, onFollowUp }: { answer: AskAnswer; onFollowUp?: (question: string) => void }) {
  const explanationFirst = leadsWithExplanation(a);
  return (
    <Card surface="outlined" padding="sm">
      <div className="app-stack app-stack--sm">
        {explanationFirst ? (
          <>
            <span className="app-caption app-muted" style={{ fontWeight: 600 }}>General explanation, not from your sources</span>
            <p className="app-p" style={{ whiteSpace: "pre-line" }}><MathText text={a.general_explanation!} /></p>
            <p className="app-caption app-muted app-p"><MathText text={a.answer} /></p>
          </>
        ) : (
          <p className="app-p" style={{ whiteSpace: "pre-line" }}><MathText text={a.answer} /></p>
        )}
        {a.citations.length ? (
          <div className="app-stack app-stack--sm">
            <span className="app-caption app-muted" style={{ fontWeight: 600 }}>From your sources</span>
            {a.citations.map((c) => (
              <p key={c.chunk_id} className="app-caption app-p">
                <strong>{c.document_title}</strong>
                {c.page_number != null ? (c.page_unit === "seconds" ? ` · at ${Math.floor(c.page_number / 60)}:${String(c.page_number % 60).padStart(2, "0")}` : ` · page ${c.page_number}`) : ""}
                {c.section ? ` · ${c.section}` : ""}: “<MathText text={c.snippet} />”
              </p>
            ))}
          </div>
        ) : null}
        {explanationFirst ? null : !a.grounded ? (
          <NoticeBanner tone="info">{a.coverage_note ?? "We didn't find this in your sources."}</NoticeBanner>
        ) : a.coverage_note ? (
          <p className="app-caption app-muted app-p">{a.coverage_note}</p>
        ) : null}
        {a.general_explanation && !explanationFirst ? (
          <Callout tone="tip" title="General explanation, not from your sources">
            <p className="app-p"><MathText text={a.general_explanation} /></p>
          </Callout>
        ) : null}
        {onFollowUp && a.follow_up_questions.length ? (
          <div className="sp-scroll-x" role="group" aria-label="Follow-up questions">
            {a.follow_up_questions.map((f) => (
              <Chip key={f} onClick={() => onFollowUp(f)}><span><MathText text={f} /></span></Chip>
            ))}
          </div>
        ) : null}
        <span className="app-caption app-muted">AI-generated. Check important facts against your notes.</span>
      </div>
    </Card>
  );
}
