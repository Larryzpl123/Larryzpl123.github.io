#!/usr/bin/env python3
"""render_timeline.py: build the timeline from timeline.txt.

    timeline.html   every entry, newest first, grouped by year, with the years in the section rail
    index.html      the five newest entries, in the Timeline section (between <!--TL--> and <!--/TL-->)

    python3 render_timeline.py          write both
    python3 render_timeline.py --check  exit 1 if either is out of date (the pre-commit hook and CI run this)
"""
import html
import re
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
THREADS = {"Research": "Research", "Writing": "History & writing", "Building": "Building", "Clubs": "Clubs & service"}
MONTHS = "Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec".split()
HOME_COUNT = 5
ROMAN = "I II III IV V VI VII VIII IX X XI XII XIII XIV XV".split()


def entries():
    text = (HERE / "timeline.txt").read_text(encoding="utf-8")
    text = "\n".join(l for l in text.splitlines() if not l.startswith("#"))
    out = []
    for block in re.split(r"\n\s*\n", text.strip()):
        f = dict((k, v.strip()) for k, v in re.findall(r"^([A-Z]+):[ \t]*(.*)$", block, flags=re.M))
        if not f:
            continue
        for key in ("START", "THREAD", "TITLE"):
            if not f.get(key):
                raise SystemExit("render_timeline.py: an entry has no %s:\n%s" % (key, block))
        if f["THREAD"] not in THREADS:
            raise SystemExit("render_timeline.py: THREAD must be one of %s, not %r" % (", ".join(THREADS), f["THREAD"]))
        for key in ("START", "END"):
            v = f.get(key, "")
            if v and v != "now" and not re.fullmatch(r"\d{4}-\d\d-\d\d", v):
                raise SystemExit("render_timeline.py: %s must be YYYY-MM-DD%s, not %r" % (key, ' or "now"' if key == "END" else "", v))
        out.append(f)
    # newest first; on the same day, keep the order of the file
    return sorted(out, key=lambda f: f["START"], reverse=True)


def month(d, day=False):
    y, m, dd = d.split("-")
    return "%s%s %s" % (MONTHS[int(m) - 1], " %d," % int(dd) if day else "", y)


def when(f):
    if f.get("WHEN"):
        return f["WHEN"]
    end = f.get("END", "")
    if not end:
        return month(f["START"], True)
    if end == "now":
        return month(f["START"]) + " \u2013 now"
    return month(f["START"]) + " \u2013 " + month(end)


def item(f):
    e = lambda s: html.escape(s, quote=False)
    note = (", " + e(f["NOTE"])) if f.get("NOTE") else ""
    title = e(f["TITLE"])
    if f.get("LINK"):           # a page of this site opens in place; anything else in a new tab
        out = "" if f["LINK"].startswith("/") else ' target="_blank" rel="noopener"'
        title = '<a href="%s"%s>%s</a>' % (html.escape(f["LINK"]), out, title)
    return ('<li class="%s" data-t="%s"><span class="tl-when">%s</span> <span class="tl-what"><b>%s</b>%s'
            ' <span class="tl-tag">%s</span></span></li>') % (
        "tl-span" if f.get("END") else "", f["THREAD"], e(when(f)), title, note, e(THREADS[f["THREAD"]]))


def full(es):
    parts, year = [], None
    for f in es:
        y = f["START"][:4]
        if y != year:
            if year:
                parts.append("</ol>")
            parts.append('<h2 class="tl-year" id="y%s">%s</h2><ol class="tl">' % (y, y))
            year = y
        parts.append(item(f))
    parts.append("</ol>")
    return "".join(parts)


def rail(es):
    years = sorted({f["START"][:4] for f in es}, reverse=True)
    links = "".join('<a href="#y%s"><b>%s</b><span>%s</span><i></i></a>' % (y, y, ROMAN[k] if k < len(ROMAN) else k + 1)
                    for k, y in enumerate(years))
    return ('<nav class="rail" aria-label="Years" data-spy style="--n:%d">'
            '<span class="rail-track" aria-hidden="true"><span class="rail-fill"></span></span>%s</nav>') % (len(years), links)


def put(doc, name, body, page):
    pat = r"(<!--%s-->).*?(<!--/%s-->)" % (name, name)
    if not re.search(pat, doc, flags=re.S):
        raise SystemExit("render_timeline.py: <!--%s--> markers missing in %s" % (name, page))
    return re.sub(pat, lambda m: m.group(1) + body + m.group(2), doc, flags=re.S)


def main():
    es = entries()
    jobs = [("timeline.html", [("TLRAIL", rail(es)), ("TIMELINE", full(es))]),
            ("index.html", [("TL", '<ol class="tl">%s</ol>' % "".join(item(f) for f in es[:HOME_COUNT]))])]
    stale = 0
    for page, blocks in jobs:
        path = HERE / page
        doc = path.read_text(encoding="utf-8")
        new = doc
        for name, body in blocks:
            new = put(new, name, body, page)
        if new == doc:
            continue
        if "--check" in sys.argv:
            print("render_timeline.py: %s is out of date; run python3 render_timeline.py" % page); stale = 1
        else:
            path.write_text(new, encoding="utf-8"); print("updated  " + page)
    if "--check" in sys.argv and not stale:
        print("OK: timeline matches timeline.txt (%d entries)" % len(es))
    return stale


if __name__ == "__main__":
    sys.exit(main())
