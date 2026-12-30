import { memo } from "react";
import { CodeBlock } from "@/components/ds";
import { MathText } from "@/components/math-text";
import { toBlocks, toInline } from "./blocks";

function Inline({ text }: { text: string }) {
  return (
    <>
      {toInline(text).map((s, i) =>
        s.kind === "code" ? <code key={i} className="tutor-code">{s.value}</code>
        : s.kind === "bold" ? <strong key={i}><MathText text={s.value} /></strong>
        : <MathText key={i} text={s.value} />,
      )}
    </>
  );
}

/** A tutor reply: paragraphs, lists, bold, code and formulas. */
export const ReplyText = memo(function ReplyText({ text }: { text: string }) {
  return (
    <div className="tutor-text">
      {toBlocks(text).map((b, i) => {
        if (b.kind === "code") return <CodeBlock key={i} code={b.text} language={b.language} />;
        if (b.kind === "p") return <p key={i}><Inline text={b.text} /></p>;
        const items = b.items.map((t, j) => <li key={j}><Inline text={t} /></li>);
        return b.kind === "ul" ? <ul key={i}>{items}</ul> : <ol key={i} start={b.start}>{items}</ol>;
      })}
    </div>
  );
});
