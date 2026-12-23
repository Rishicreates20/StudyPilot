"use client";

import { useState, type FormEvent } from "react";
import { useMutation } from "@tanstack/react-query";
import { Button, Callout, Card, Chip, Input, NoticeBanner, PersonaTag } from "@/components/ds";
import { MathText } from "@/components/math-text";
import { AppSheet } from "@/components/shell/sheet";
import { api, unwrap } from "@/lib/api/client";
import { errorMessage } from "@/lib/api/errors";
import type { AskAnswer } from "@/lib/api/types";

/**
 * Ask a question answered only from the learner's own documents, with page references. When nothing relevant is
 * found the answer says so, and any general explanation is labelled as not from their sources.
 */
export function AskSheet(props: { open: boolean; onClose: () => void; topicId?: string; documentIds?: string[]; title?: string }) {
  const [question, setQuestion] = useState("");
  const [asked, setAsked] = useState<{ q: string; a: AskAnswer }[]>([]);
  const ask = useMutation({
    mutationFn: (q: string) =>
      unwrap(api.POST("/api/v1/ai/ask", { body: { question: q, topic_id: props.topicId ?? null, document_ids: props.documentIds ?? [] } })),
    onSuccess: (a, q) => {
      setAsked((list) => [...list, { q, a }]);
      setQuestion("");
    },
  });

  function submit(e: FormEvent) {
    e.preventDefault();
    const q = question.trim();
    if (q.length >= 2) ask.mutate(q);
  }

  return (
    <AppSheet open={props.open} title={props.title ?? "Ask your notes"} onClose={props.onClose}>
      <p className="app-p app-muted">Answers come from the notes and links in your Vault, with the page they came from.</p>
      {asked.map(({ q, a }, i) => (
        <div key={i} className="app-stack app-stack--sm">
          <div style={{ justifySelf: "end" }}>
            <PersonaTag tone="primary" pointer="right"><span><MathText text={q} /></span></PersonaTag>
          </div>
          <Card surface="outlined" padding="sm">
            <div className="app-stack app-stack--sm">
              <p className="app-p" style={{ whiteSpace: "pre-line" }}><MathText text={a.answer} /></p>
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
              {!a.grounded ? (
                <NoticeBanner tone="info">{a.coverage_note ?? "We didn't find this in your sources."}</NoticeBanner>
              ) : a.coverage_note ? (
                <p className="app-caption app-muted app-p">{a.coverage_note}</p>
              ) : null}
              {a.general_explanation ? (
                <Callout tone="tip" title="General explanation, not from your sources">
                  <p className="app-p"><MathText text={a.general_explanation} /></p>
                </Callout>
              ) : null}
              {a.follow_up_questions.length ? (
                <div className="sp-scroll-x" role="group" aria-label="Follow-up questions">
                  {a.follow_up_questions.map((f) => (
                    <Chip key={f} onClick={() => ask.mutate(f)}><span><MathText text={f} /></span></Chip>
                  ))}
                </div>
              ) : null}
              <span className="app-caption app-muted">AI-generated. Check important facts against your notes.</span>
            </div>
          </Card>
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
