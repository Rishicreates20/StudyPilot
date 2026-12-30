"use client";

import { useLayoutEffect, useRef, type Ref } from "react";
import { IconButton } from "@/components/ds";
import { MathText } from "@/components/math-text";

/** The message box. Enter sends and Shift+Enter starts a new line; while a reply is being written, Send becomes Stop. */
export function Composer(props: {
  value: string;
  onChange: (value: string) => void;
  onSend: () => void;
  onStop: () => void;
  busy: boolean;
  placeholder: string;
  quote: string | null;
  onClearQuote: () => void;
  /** Opens the chat without sending, to read earlier messages. */
  onOpen?: () => void;
  inputRef?: Ref<HTMLTextAreaElement>;
}) {
  const own = useRef<HTMLTextAreaElement | null>(null);
  // Grows with the text up to the height set in CSS, then scrolls.
  useLayoutEffect(() => {
    const el = own.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${el.scrollHeight}px`;
  }, [props.value]);
  const empty = !props.value.trim();
  return (
    <form
      className="tutor-composer"
      onSubmit={(e) => {
        e.preventDefault();
        if (!empty && !props.busy) props.onSend();
      }}
    >
      {props.quote ? (
        <div className="tutor-quote">
          <span className="tutor-quote__text">About: “<MathText text={props.quote} />”</span>
          <IconButton size="sm" icon="x" label="Don't ask about this text" onClick={props.onClearQuote} />
        </div>
      ) : null}
      <div className="tutor-composer__row">
        {props.onOpen ? <IconButton icon="message-square" label="Open the chat with your tutor" onClick={props.onOpen} /> : null}
        <textarea
          ref={(el) => {
            own.current = el;
            const r = props.inputRef;
            if (typeof r === "function") r(el);
            else if (r) r.current = el;
          }}
          rows={1}
          maxLength={2000}
          value={props.value}
          placeholder={props.placeholder}
          aria-label="Message your tutor"
          enterKeyHint="send"
          onChange={(e) => props.onChange(e.target.value)}
          onKeyDown={(e) => {
            // Enter also confirms a suggestion while typing Hindi or Odia, which must not send.
            if (e.key !== "Enter" || e.shiftKey || e.nativeEvent.isComposing) return;
            e.preventDefault();
            if (!empty && !props.busy) props.onSend();
          }}
        />
        {props.busy ? (
          <IconButton type="button" variant="primary" icon="square" label="Stop the reply" onClick={props.onStop} />
        ) : (
          <IconButton type="submit" variant="primary" icon="arrow-up" label="Send" disabled={empty} />
        )}
      </div>
    </form>
  );
}
