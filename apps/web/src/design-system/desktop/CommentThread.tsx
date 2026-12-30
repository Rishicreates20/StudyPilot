"use client";
import { useId, useState } from "react";
import type { CommentThreadProps } from "../types";
import { cx } from "../utils";
import { Avatar } from "../core/Avatar";
import { Badge } from "../core/Badge";
import { Button } from "../core/Button";
import { Icon } from "../core/Icon";

/** Desktop app (right rail). Comments with an optional quote, newest at the bottom, and a composer. */
export function CommentThread({ comments = [], title, hideTitle, placeholder, hint, pendingQuote, onClearQuote, onSubmit, onDelete, className }: CommentThreadProps) {
  const [text, setText] = useState("");
  const id = useId();
  return (
    <section className={cx("sp-comments", className)} aria-label={title || "Comments"}>
      {hideTitle ? null : (
        <h3 className="sp-rail__title">{title || "Comments"}{comments.length ? <span className="sp-sidenav__count">{comments.length}</span> : null}</h3>
      )}
      {comments.length ? (
        <ol className="sp-comments__list">
          {comments.map((c, i) => (
            <li key={c.id ?? i} className={cx("sp-comment", c.mentor && "sp-comment--mentor")}>
              <Avatar name={c.name} illustration={c.avatar} size={32} tone={c.mentor ? "sun" : "lilac"} />
              <div className="sp-comment__body">
                <p className="sp-comment__head"><strong>{c.name}</strong>{c.mentor ? <Badge tone="primary">Mentor</Badge> : null}<span>{c.time}</span></p>
                {c.quote ? <blockquote className="sp-comment__quote">{c.quote}</blockquote> : null}
                <p className="sp-comment__text">{c.text}</p>
                <div className="sp-comment__actions">
                  {onDelete ? (
                    <button type="button" className="sp-focus" onClick={() => onDelete(c, i)}><Icon name="x" size={14} />Delete</button>
                  ) : (
                    <>
                      <button type="button" className="sp-focus"><Icon name="thumbs-up" size={14} />{c.likes ? c.likes : "Helpful"}</button>
                      <button type="button" className="sp-focus"><Icon name="reply" size={14} />Reply</button>
                    </>
                  )}
                </div>
              </div>
            </li>
          ))}
        </ol>
      ) : null}
      <form
        className="sp-comments__compose"
        onSubmit={(e) => {
          e.preventDefault();
          if (text.trim() && onSubmit) onSubmit(text.trim());
          setText("");
        }}
      >
        {pendingQuote ? (
          <div className="sp-comments__pending">
            <blockquote className="sp-comment__quote">{pendingQuote}</blockquote>
            {onClearQuote ? <button type="button" className="sp-focus" aria-label="Remove quote" onClick={onClearQuote}><Icon name="x" size={14} /></button> : null}
          </div>
        ) : null}
        <label className="sp-sr" htmlFor={id}>{title === "My notes" ? "Add a note" : "Add a comment"}</label>
        <textarea id={id} rows={2} value={text} placeholder={placeholder || "Ask a question or add a note about this section…"} onChange={(e) => setText(e.target.value)} />
        <div className="sp-comments__row">
          <span className="sp-field__hint">{hint || "Select text in the lesson to quote it"}</span>
          <Button size="sm" icon="send" type="submit" disabled={!text.trim()}>Post</Button>
        </div>
      </form>
    </section>
  );
}
