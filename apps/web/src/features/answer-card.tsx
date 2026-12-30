import { Callout, Card, NoticeBanner } from "@/components/ds";
import { MathText } from "@/components/math-text";
import { ReplyText } from "@/features/tutor/reply-text";
import type { AskAnswer } from "@/lib/api/types";

/**
 * Nothing in the learner's notes was used, so the general explanation is the answer: show it first. An answer that
 * cites their notes stays in front, even when it covers only part of the question.
 */
const leadsWithExplanation = (a: AskAnswer): a is AskAnswer & { general_explanation: string } =>
  !a.grounded && !a.citations.length && !!a.general_explanation;

/** One answer with the passages it came from. Used by the saved question history. */
export function AnswerCard({ answer: a }: { answer: AskAnswer }) {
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
          <ReplyText text={a.answer} />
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
        <span className="app-caption app-muted">AI-generated. Check important facts against your notes.</span>
      </div>
    </Card>
  );
}
