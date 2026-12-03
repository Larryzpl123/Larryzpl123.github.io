#!/usr/bin/env python3
"""render_cv.py: copy the text of cv.pdf into cv.html, so the CV can be read without JavaScript.

cv.html draws the PDF pages as images with pdf.js. Search engines, AI tools that fetch pages without running
scripts, and screen readers cannot read an image, so the same text is also written into cv.html between
<!--CVTEXT--> and <!--/CVTEXT--> (visually hidden; it is the text alternative of the page images).

    python3 render_cv.py          rewrite the block from cv.pdf
    python3 render_cv.py --check  exit 1 if the block does not match cv.pdf

Needs `pdftotext` (poppler: `brew install poppler`). Without it the script says so and changes nothing.
"""
import html
import re
import shutil
import subprocess
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
PDF, PAGE = HERE / "cv.pdf", HERE / "cv.html"
START, END = "<!--CVTEXT-->", "<!--/CVTEXT-->"


def text_html():
    raw = subprocess.run(["pdftotext", "-layout", str(PDF), "-"], capture_output=True, text=True, check=True).stdout
    out, items = [], None

    def close_list():
        nonlocal items
        if items is not None:
            out.append("<ul>" + "".join("<li>%s</li>" % html.escape(i) for i in items) + "</ul>")
            items = None

    for line in raw.splitlines():
        line = line.replace("​", "").rstrip()
        s = line.strip()
        if not s:
            continue
        if re.fullmatch(r"[A-Z][A-Z &]{3,}", s):                 # section heading
            close_list(); out.append("<h2>%s</h2>" % html.escape(s.title().replace("&", "and")))
        elif s.startswith("●"):                              # bullet
            if items is None:
                items = []
            items.append(s.lstrip("● ").strip())
        elif items is not None and line.startswith("   "):         # wrapped bullet line
            items[-1] += " " + s
        else:                                                      # title / plain line; right-hand dates joined
            close_list(); out.append("<p>%s</p>" % html.escape(" · ".join(re.split(r"\s{3,}", s))))
    close_list()
    return "\n".join(out)


def main():
    if not shutil.which("pdftotext"):
        print("render_cv.py: pdftotext not found (brew install poppler); cv.html text left as it is")
        return 0
    page = PAGE.read_text(encoding="utf-8")
    if START not in page or END not in page:
        print("render_cv.py: markers missing in cv.html"); return 1
    new = re.sub(re.escape(START) + r".*?" + re.escape(END), lambda m: START + "\n" + text_html() + "\n" + END, page, flags=re.S)
    if "--check" in sys.argv:
        if new != page:
            print("render_cv.py: cv.html text is out of date; run python3 render_cv.py"); return 1
        print("OK: cv.html text matches cv.pdf"); return 0
    if new != page:
        PAGE.write_text(new, encoding="utf-8"); print("updated  cv.html (CV text)")
    else:
        print("cv.html CV text already up to date")
    return 0


if __name__ == "__main__":
    sys.exit(main())
