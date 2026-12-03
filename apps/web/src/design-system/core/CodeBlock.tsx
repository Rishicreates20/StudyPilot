"use client";
import { useState } from "react";
import type { CodeBlockProps } from "../types";
import { cx } from "../utils";
import { Icon } from "./Icon";

/** Dark code frame in both themes, with Copy. */
export function CodeBlock({ code, language, className }: CodeBlockProps) {
  const [copied, setCopied] = useState(false);
  function copy() {
    try {
      void navigator.clipboard?.writeText(code);
    } catch {}
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  }
  return (
    <figure className={cx("sp-code", className)} style={{ margin: 0 }}>
      <figcaption className="sp-code__bar">
        {language || "code"}
        <button type="button" className="sp-code__copy sp-focus" onClick={copy}>
          <Icon name={copied ? "check" : "copy"} size={14} />
          {copied ? "Copied" : "Copy"}
        </button>
      </figcaption>
      <pre><code>{code}</code></pre>
    </figure>
  );
}
