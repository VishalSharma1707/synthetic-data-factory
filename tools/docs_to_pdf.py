"""Turns the Markdown updates and decision log into PDFs. Needs: pip install reportlab

Run from the repository root.
Usage: python tools/docs_to_pdf.py [file.md ...]   (default: the decision log and every update)
"""
import re
import sys
from pathlib import Path
from xml.sax.saxutils import escape

from reportlab.lib import colors
from reportlab.lib.pagesizes import A4, landscape
from reportlab.lib.styles import ParagraphStyle
from reportlab.lib.units import mm
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont
from reportlab.platypus import Paragraph, SimpleDocTemplate, Spacer, Table, TableStyle

DOCS = Path.cwd() / "docs"
NAVY, LINE, PALE = colors.HexColor("#00104d"), colors.HexColor("#c9cee3"), colors.HexColor("#f3f5fc")

FONTS = Path("C:/Windows/Fonts")
for name, file in {"Doc": "segoeui.ttf", "Doc-Bold": "segoeuib.ttf", "Code": "consola.ttf"}.items():
    pdfmetrics.registerFont(TTFont(name, FONTS / file))
pdfmetrics.registerFontFamily("Doc", normal="Doc", bold="Doc-Bold", italic="Doc", boldItalic="Doc-Bold")

BODY = ParagraphStyle("body", fontName="Doc", fontSize=10, leading=14.5, spaceAfter=6)
CELL = ParagraphStyle("cell", parent=BODY, fontSize=8.8, leading=12, spaceAfter=0)
HEAD = ParagraphStyle("head", parent=CELL, fontName="Doc-Bold", textColor=colors.white)
H = {
    1: ParagraphStyle("h1", fontName="Doc-Bold", fontSize=19, leading=24, textColor=NAVY, spaceAfter=8),
    2: ParagraphStyle("h2", fontName="Doc-Bold", fontSize=13, leading=17, textColor=NAVY, spaceBefore=12, spaceAfter=5, keepWithNext=1),
    3: ParagraphStyle("h3", fontName="Doc-Bold", fontSize=11, leading=15, textColor=NAVY, spaceBefore=8, spaceAfter=4, keepWithNext=1),
}


def inline(text: str) -> str:
    text = escape(text.strip())
    parts = re.split(r"(`[^`]+`)", text)
    for i, part in enumerate(parts):
        if part.startswith("`"):
            parts[i] = f'<font name="Code">{part[1:-1]}</font>'
        else:
            parts[i] = re.sub(r"\*\*(.+?)\*\*", r"<b>\1</b>", part).replace("-&gt;", "→")
    # A bold phrase may contain code
    return re.sub(r"\*\*(.+?)\*\*", r"<b>\1</b>", "".join(parts))


def table(lines: list[str], width: float) -> Table:
    rows = [[c.strip() for c in line.strip().strip("|").split("|")] for line in lines]
    rows = [rows[0]] + rows[2:]
    count = len(rows[0])
    # Share the width by text length, but leave every column room for its longest word
    plain = [[re.sub(r"[`*]", "", row[i]) for row in rows] for i in range(count)]
    font = lambda t: pdfmetrics.stringWidth(t, "Code" if "/" in t or "_" in t else "Doc-Bold", 8.8)
    least = [min(width * 0.45, max(font(w) for t in column for w in (t.split() or [""])) + 13) for column in plain]
    weight = [min(90, max(len(t) for t in column)) ** 0.8 for column in plain]
    spare = max(0, width - sum(least))
    widths = [m + spare * w / sum(weight) for m, w in zip(least, weight)]
    widths = [w * width / sum(widths) for w in widths]
    data = [[Paragraph(inline(c), HEAD) for c in rows[0]]] + [[Paragraph(inline(c), CELL) for c in r] for r in rows[1:]]
    return Table(data, widths, repeatRows=1, style=TableStyle([
        ("BACKGROUND", (0, 0), (-1, 0), NAVY), ("ROWBACKGROUNDS", (0, 1), (-1, -1), [colors.white, PALE]),
        ("GRID", (0, 0), (-1, -1), 0.5, LINE), ("VALIGN", (0, 0), (-1, -1), "TOP"),
        ("LEFTPADDING", (0, 0), (-1, -1), 5), ("RIGHTPADDING", (0, 0), (-1, -1), 5),
        ("TOPPADDING", (0, 0), (-1, -1), 4), ("BOTTOMPADDING", (0, 0), (-1, -1), 5)]))


def convert(source: Path) -> Path:
    lines = source.read_text(encoding="utf-8").splitlines()
    wide = any(line.count("|") > 6 for line in lines)
    page = landscape(A4) if wide else A4
    target = DOCS / "pdf" / f"UC44-{source.stem}.pdf"
    target.parent.mkdir(exist_ok=True)
    title = next((line[2:] for line in lines if line.startswith("# ")), source.stem)
    doc = SimpleDocTemplate(str(target), pagesize=page, leftMargin=18 * mm, rightMargin=18 * mm, topMargin=16 * mm,
                            bottomMargin=18 * mm, title=title, author="UC44 team")
    story, i = [], 0
    while i < len(lines):
        line = lines[i]
        if line.startswith("|"):
            end = next((j for j in range(i, len(lines)) if not lines[j].startswith("|")), len(lines))
            story += [table(lines[i:end], doc.width), Spacer(1, 9)]
            i = end
            continue
        if heading := re.match(r"(#{1,3}) (.+)", line):
            story.append(Paragraph(inline(heading[2]), H[len(heading[1])]))
        elif item := re.match(r"(\s*)(-|\d+\.) (.+)", line):
            indent = 14 + 5 * len(item[1])
            style = ParagraphStyle("item", parent=BODY, leftIndent=indent, bulletIndent=indent - 13, spaceAfter=3)
            story.append(Paragraph(inline(item[3]), style, bulletText="•" if item[2] == "-" else item[2]))
        elif line.strip():
            story.append(Paragraph(inline(line), BODY))
        i += 1

    def footer(canvas, _):
        canvas.setFont("Doc", 8)
        canvas.setFillColor(colors.HexColor("#5b6180"))
        canvas.drawString(18 * mm, 10 * mm, f"UC44 Privacy-Preserving Synthetic Data Factory  ·  {title}")
        canvas.drawRightString(page[0] - 18 * mm, 10 * mm, f"Page {canvas.getPageNumber()}")

    doc.build(story, onFirstPage=footer, onLaterPages=footer)
    return target


if __name__ == "__main__":
    chosen = [Path(a) for a in sys.argv[1:]] or [DOCS / "decision-log.md", *sorted((DOCS / "updates").glob("*.md"))]
    for path in chosen:
        print(convert(path))
