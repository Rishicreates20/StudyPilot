/** The small amount of Markdown the tutor may use, split into blocks. Anything else stays as plain text. */
export type Block =
  | { kind: "p"; text: string }
  | { kind: "ul" | "ol"; items: string[]; start?: number }
  | { kind: "code"; text: string; language?: string };

const BULLET = /^\s*[-*•]\s+([\s\S]*)$/;
const STEP = /^\s*(\d+)[.)]\s+([\s\S]*)$/;

/** Whether a $$…$$ or \[…\] formula starts in this text and hasn't ended yet. */
function inFormula(text: string): boolean {
  const t = text.replace(/`[^`\n]*`|\\\\/g, ""); // "\\[4pt]" is a row break, not a start
  return t.split("$$").length % 2 === 0 || t.lastIndexOf("\\[") > t.lastIndexOf("\\]");
}

export function toBlocks(text: string): Block[] {
  const out: Block[] = [];
  let para: string[] = [];
  const endPara = () => {
    if (para.length) out.push({ kind: "p", text: para.join("\n") });
    para = [];
  };
  const lines = text.split("\n");
  for (let i = 0; i < lines.length; i++) {
    let line = lines[i];
    const fence = /^\s*```\s*([\w+#-]*)\s*$/.exec(line);
    if (fence) {
      endPara();
      const code: string[] = [];
      // A reply still being written may not have closed its code yet; show what's there.
      while (++i < lines.length && !/^\s*```\s*$/.test(lines[i])) code.push(lines[i]);
      out.push({ kind: "code", text: code.join("\n"), language: fence[1] || undefined });
      continue;
    }
    // A formula over several lines stays whole, so its "- x" isn't read as a bullet. LaTeX has no blank lines in one.
    while (inFormula(line) && lines[i + 1]?.trim() && !/^\s*```/.test(lines[i + 1])) line += `\n${lines[++i]}`;
    const bullet = BULLET.exec(line);
    const step = bullet ? null : STEP.exec(line);
    if (bullet || step) {
      endPara();
      const kind = bullet ? "ul" : "ol";
      const last = out[out.length - 1];
      const item = bullet ? bullet[1] : step![2];
      if (last?.kind === kind) last.items.push(item);
      else out.push({ kind, items: [item], start: step ? Number(step[1]) : undefined });
    } else if (line.trim()) para.push(line);
    else endPara();
  }
  endPara();
  return out;
}

/** Text split at **bold** and `code`. A lone marker, or one in "2 ** 3", stays as it was typed. */
export function toInline(text: string): { kind: "text" | "bold" | "code"; value: string }[] {
  const out: { kind: "text" | "bold" | "code"; value: string }[] = [];
  let at = 0;
  for (const m of text.matchAll(/`([^`\n]+)`|\*\*(\S(?:[^*\n]*[^\s*])?)\*\*/g)) {
    if (m.index > at) out.push({ kind: "text", value: text.slice(at, m.index) });
    out.push(m[1] !== undefined ? { kind: "code", value: m[1] } : { kind: "bold", value: m[2] });
    at = m.index + m[0].length;
  }
  if (at < text.length) out.push({ kind: "text", value: text.slice(at) });
  return out;
}
