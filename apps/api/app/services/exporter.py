"""Export rendering. Content is assembled into a small block model from persisted records, then rendered to
Markdown or PDF (fpdf2 with HarfBuzz shaping and bundled Noto fonts, so Hindi and Odia render correctly)."""

from __future__ import annotations

import csv
import io
import json
from dataclasses import dataclass, field
from datetime import UTC, datetime
from pathlib import Path
from typing import Literal

FONT_DIR = Path(__file__).resolve().parent.parent / "assets" / "fonts"
BlockKind = Literal["h1", "h2", "h3", "p", "bullet", "code", "meta", "rule"]


@dataclass(slots=True)
class Block:
    kind: BlockKind
    text: str = ""


@dataclass(slots=True)
class ExportDoc:
    title: str
    blocks: list[Block] = field(default_factory=list)

    def h(self, level: int, text: str) -> None:
        self.blocks.append(Block(f"h{min(max(level, 1), 3)}", text))  # type: ignore[arg-type]

    def p(self, text: str | None) -> None:
        if text:
            self.blocks.append(Block("p", text))

    def bullet(self, text: str) -> None:
        self.blocks.append(Block("bullet", text))

    def code(self, text: str) -> None:
        self.blocks.append(Block("code", text))

    def meta(self, text: str) -> None:
        self.blocks.append(Block("meta", text))

    def rule(self) -> None:
        self.blocks.append(Block("rule"))


def to_markdown(doc: ExportDoc) -> bytes:
    out = [f"# {doc.title}", ""]
    for b in doc.blocks:
        if b.kind == "h1":
            out += [f"## {b.text}", ""]
        elif b.kind == "h2":
            out += [f"### {b.text}", ""]
        elif b.kind == "h3":
            out += [f"#### {b.text}", ""]
        elif b.kind == "bullet":
            out.append(f"- {b.text}")
        elif b.kind == "code":
            out += ["```", b.text, "```", ""]
        elif b.kind == "meta":
            out += [f"_{b.text}_", ""]
        elif b.kind == "rule":
            out += ["---", ""]
        else:
            out += [b.text, ""]
    out += ["", f"_Exported from StudyPilot on {datetime.now(UTC).date().isoformat()}. "
                "AI-generated study material: check important facts against your sources._"]
    return "\n".join(out).encode("utf-8")


def to_pdf(doc: ExportDoc) -> bytes:
    from fpdf import FPDF

    pdf = FPDF(format="A4")
    pdf.set_margins(18, 18, 18)
    pdf.set_auto_page_break(True, margin=18)
    for fam, reg, bold in (("noto", "NotoSans-Regular.ttf", "NotoSans-Bold.ttf"),
                           ("deva", "NotoSansDevanagari-Regular.ttf", "NotoSansDevanagari-Bold.ttf"),
                           ("orya", "NotoSansOriya-Regular.ttf", "NotoSansOriya-Bold.ttf")):
        pdf.add_font(fam, "", str(FONT_DIR / reg))
        pdf.add_font(fam, "B", str(FONT_DIR / bold))
    pdf.add_font("mono", "", str(FONT_DIR / "NotoSansMono-Regular.ttf"))
    pdf.set_fallback_fonts(["deva", "orya"], exact_match=False)
    try:
        pdf.set_text_shaping(True)
    except Exception:  # noqa: BLE001 - uharfbuzz missing: still render, without complex shaping
        pass
    pdf.set_title(doc.title)
    pdf.set_creator("StudyPilot")
    pdf.add_page()
    width = pdf.epw

    def write(text: str, size: float, style: str = "", family: str = "noto", gap: float = 2.0) -> None:
        pdf.set_font(family, style, size)
        pdf.multi_cell(width, size * 0.5 + 1.2, text, new_x="LMARGIN", new_y="NEXT")
        pdf.ln(gap)

    write(doc.title, 20, "B", gap=4)
    for b in doc.blocks:
        if b.kind == "h1":
            pdf.ln(2)
            write(b.text, 16, "B")
        elif b.kind == "h2":
            write(b.text, 13, "B")
        elif b.kind == "h3":
            write(b.text, 11.5, "B", gap=1)
        elif b.kind == "bullet":
            write(f"•  {b.text}", 10.5, gap=0.8)
        elif b.kind == "code":
            pdf.set_fill_color(240, 240, 240)
            pdf.set_font("mono", "", 9)
            pdf.multi_cell(width, 5, b.text, fill=True, new_x="LMARGIN", new_y="NEXT")
            pdf.ln(2)
        elif b.kind == "meta":
            pdf.set_text_color(100, 100, 100)
            write(b.text, 9)
            pdf.set_text_color(0, 0, 0)
        elif b.kind == "rule":
            y = pdf.get_y() + 1
            pdf.line(pdf.l_margin, y, pdf.l_margin + width, y)
            pdf.ln(4)
        else:
            write(b.text, 10.5)
    pdf.ln(4)
    pdf.set_text_color(110, 110, 110)
    write(f"Exported from StudyPilot on {datetime.now(UTC).date().isoformat()}. AI-generated study material: "
          "check important facts against your sources.", 8.5)
    return bytes(pdf.output())


def to_csv(rows: list[dict]) -> bytes:
    buf = io.StringIO()
    if rows:
        w = csv.DictWriter(buf, fieldnames=list(rows[0].keys()))
        w.writeheader()
        w.writerows(rows)
    return ("﻿" + buf.getvalue()).encode("utf-8")  # BOM so spreadsheet apps detect UTF-8


def to_json(data: dict) -> bytes:
    return json.dumps(data, ensure_ascii=False, indent=2, default=str).encode("utf-8")
