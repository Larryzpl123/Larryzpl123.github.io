#!/usr/bin/env python3
"""render_projects.py: write a snapshot of the public repositories into projects.html.

The Projects page lists the repositories live from the GitHub API in the visitor's browser. Without
JavaScript (search engines, AI tools that fetch the page) that list would be empty, so the same list is also
written into the HTML between <!--REPOS--> ... <!--/REPOS--> (and the count, pager and topic chips the same way).
In a browser, stats.js then redraws the list from live data, so stars, forks and dates are always current;
the snapshot only has to be close enough not to make the page jump.

Mirrors stats.js: forks are left out (except SHOW_FORKS), newest update first, 12 per page, the same row format and columns.

"Updated" is the date of the newest commit that is not one of this site's own automatic commits (the daily
workflow adds a 404 page and the theme settings to every project site, which would otherwise make every repo look
freshly updated). Those dates are written to repo-dates.json, which stats.js reads; a repo whose last push is newer
than its entry there is looked up again in the browser.

    python3 render_projects.py           fetch and rewrite (run by the pre-commit hook)
If GitHub cannot be reached, the existing snapshot is kept and the script exits 0 (it never blocks a commit).
"""
import datetime as dt
import html
import json
import os
import re
import subprocess
import sys
import urllib.request
from pathlib import Path

USER, PER = "Larryzpl123", 12
# forks are left out, except these: forks whose main copy lives in an organization of mine
# (Cross-Dimension-Duel's is G-a-m-e/Cross-Dimension-Duel). Same list as stats.js.
SHOW_FORKS = ["Cross-Dimension-Duel"]
PAGE = Path(__file__).resolve().parent / "projects.html"
DATES = Path(__file__).resolve().parent / "repo-dates.json"
# Repositories that are plumbing for this site, not projects. Keep in step with HIDE in stats.js.
HIDE = {"site-theme", "Larryzpl123.github.io", "Larryzpl123", "open-problem-runs"}
# Commit messages of this site's automatic commits (.github/workflows/project-404.yml). Keep in step with stats.js.
BOT_MESSAGES = {"Show the site's 404 page", "Use the main site's look for this page", "Update the site theme"}
FORK = "\ue000\ue001"   # two characters wide when columns are measured; drawn as the fork icon (same as stats.js)
FORK_SVG = ('<svg class="fork" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.5" viewBox="0 0 16 16" role="img" aria-label="forks"><circle cx="4" cy="3" r="1.6"/>'
            '<circle cx="12" cy="3" r="1.6"/><circle cx="8" cy="13" r="1.6"/>'
            '<path d="M4 4.6v1.4c0 1.4 1 2.2 2.2 2.2h3.6C11 8.2 12 7.4 12 6V4.6M8 8.2v3.2"/></svg>')
MONTHS = "Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec".split()


def token():
    """A GitHub token if one is at hand (raises the API limit from 60 to 5000 an hour); none is needed."""
    t = os.environ.get("GH_TOKEN") or os.environ.get("GITHUB_TOKEN")
    if t:
        return t
    try:
        return subprocess.run(["gh", "auth", "token"], capture_output=True, text=True, timeout=5).stdout.strip() or None
    except Exception:
        return None


TOKEN = token()


def gh_get(url):
    headers = {"User-Agent": "render_projects.py", "Accept": "application/vnd.github+json"}
    if TOKEN:
        headers["Authorization"] = "Bearer " + TOKEN
    with urllib.request.urlopen(urllib.request.Request(url, headers=headers), timeout=8) as r:
        return json.load(r)


def fetch():
    out, page = [], 1
    while page <= 10:
        batch = gh_get("https://api.github.com/users/%s/repos?per_page=100&type=owner&page=%d" % (USER, page))
        out += batch
        if len(batch) < 100:
            break
        page += 1
    return [x for x in out if (not x.get("fork") or x["name"] in SHOW_FORKS) and x["name"] not in HIDE]


def real_updates(repos):
    """name -> {"pushed": pushed_at, "updated": date of the newest commit that is not an automatic one}.
    Entries whose pushed_at has not changed are reused, so a commit costs one API call per repo pushed since."""
    try:
        old = json.loads(DATES.read_text(encoding="utf-8"))
    except Exception:
        old = {}
    out = {}
    for r in repos:
        o = old.get(r["name"])
        if o and o.get("pushed") == r["pushed_at"]:
            out[r["name"]] = o
            continue
        try:
            commits = gh_get("https://api.github.com/repos/%s/%s/commits?per_page=30" % (USER, r["name"]))
        except Exception:
            continue   # empty repo or no network: stats.js and build() fall back to pushed_at
        mine = next((c for c in commits if c["commit"]["message"].split("\n")[0].strip() not in BOT_MESSAGES), None)
        out[r["name"]] = {"pushed": r["pushed_at"], "updated": mine["commit"]["committer"]["date"] if mine else r["pushed_at"]}
    return out


def date_fixed(iso):
    d = dt.datetime.strptime(iso[:10], "%Y-%m-%d")
    return "%s %s%d, %d" % (MONTHS[d.month - 1], " " if d.day < 10 else "", d.day, d.year)


def row_cells(r):
    sf = "  ".join(x for x in [("%d ★" % r["stargazers_count"]) if r["stargazers_count"] else "",
                               ("%d %s" % (r["forks_count"], FORK)) if r["forks_count"] else ""] if x)
    when = r.get("updated") or r.get("pushed_at")
    return [sf, "Updated " + date_fixed(when) if when else "", r.get("language") or ""]


def meta_html(cells, cols):
    spans = []
    for k, x in enumerate(cells):
        nxt = k + 1 < len(cells) and cells[k + 1]
        before = any(cells[: k + 1])
        cls = "st" + ("" if (nxt and before) else " nodot")
        spans.append('<span class="%s">%s</span>' % (cls, html.escape(x, quote=False).replace(FORK, FORK_SVG)))
    return '<div class="project-meta" style="grid-template-columns: %s;">%s</div>' % (cols, " ".join(spans))


def pager_html(last):
    if last <= 1:
        return ""
    def b(label, p, dis=False, cur=False):
        return '<button type="button" data-p="%s"%s%s>%s</button>' % (p, " disabled" if dis else "", ' aria-current="page"' if cur else "", label)
    lo, hi = 2, min(last - 1, 3)
    nums = [1] + (["…"] if lo > 2 else []) + list(range(lo, hi + 1)) + (["…"] if hi < last - 1 else []) + [last]
    return (b("«", 1, True) + b("‹", 0, True)
            + "".join('<span class="gap">…</span>' if p == "…" else b(p, p, False, p == 1) for p in nums)
            + b("›", 2) + b("»", last)
            + '<label class="jump">Go to page <input type="number" min="1" max="%d" value="1" aria-label="Page number" /></label>' % last)


# projects that run somewhere else: their name goes to the running site, not to the README page. Same list as stats.js.
SITES = {"ssa_e-dining": "https://ssaedining.pythonanywhere.com/",
         "smart-schedule": "https://smartschedule.pythonanywhere.com/sample",
         "FOOSBALL-ELOSYSTEM": "https://larryzpl123.github.io/FOOSBALL-ELOSYSTEM/README.html"}   # its index page is the scoreboard; the README links to it


def site_url(r):
    """The repo's own GitHub Pages site (its README page, or its own index), else None. Same rule as stats.js."""
    if r["name"] in SITES:
        return SITES[r["name"]]
    if not r.get("has_pages"):
        return None
    return "https://larryzpl123.github.io/" if r["name"].lower() == "larryzpl123.github.io" else "https://larryzpl123.github.io/%s/" % r["name"]


def title_html(r):
    site = site_url(r)
    if not site:
        return '<a href="%s" target="_blank" rel="noopener">%s</a>' % (html.escape(r["html_url"]), html.escape(r["name"]))
    return ('<a href="%s">%s</a><a class="code" href="%s" target="_blank" rel="noopener" title="Repository on GitHub">Repo &rarr;</a>'
            % (html.escape(site), html.escape(r["name"]), html.escape(r["html_url"])))


def build(repos):
    repos = sorted(repos, key=lambda r: r.get("updated") or r.get("pushed_at") or "", reverse=True)
    table = [row_cells(r) for r in repos]
    w = [max(len(row[j]) for row in table) for j in range(3)]
    cols = " ".join("%dch" % (x + 3 if k < 2 else x) for k, x in enumerate(w))
    rows = "".join('<article class="repo"><h3>%s</h3>%s%s</article>'
                   % (title_html(r),
                      ("<p>%s</p>" % html.escape(r["description"])) if r.get("description") else "",
                      meta_html(c, cols)) for r, c in zip(repos, table))
    n = len(repos)
    shown = ("1\u2013%d of " % PER) if n > PER else ""          # page 1 of several: "1–12 of 31 repositories", as stats.js
    return rows, "%s%d %s" % (shown, n, "repository" if n == 1 else "repositories"), pager_html(max(1, -(-n // PER)))


# GitHub topics that name a programming language: not shown as chips (the language menu covers them).
# Keep in step with LANG_TOPICS in stats.js.
LANG_TOPICS = {"python", "python3", "java", "javascript", "js", "vanilla-javascript", "typescript", "html", "html5", "css",
               "lua", "sql", "xml", "cpp", "c", "csharp", "tex", "latex", "gdscript", "matlab", "r", "go", "rust",
               "shell", "bash"}


def topics_html(repos):
    """Every GitHub topic (other than a language) shared by two or more repositories, most used first (as stats.js)."""
    n = {}
    for x in repos:
        for t in x.get("topics") or []:
            if t not in LANG_TOPICS:
                n[t] = n.get(t, 0) + 1
    top = sorted((t for t in n if n[t] >= 2), key=lambda t: (-n[t], t))
    chip = lambda t, label: '<button type="button" class="chip-f" data-topic="%s" aria-pressed="%s">%s</button>' % (
        html.escape(t), "true" if t == "" else "false", html.escape(label))
    return (chip("", "All") + "".join(chip(t, t) for t in top)) if top else ""


def put(doc, name, body):
    pat = r"(<!--%s-->).*?(<!--/%s-->)" % (name, name)
    if not re.search(pat, doc, flags=re.S):
        raise SystemExit("render_projects.py: <!--%s--> markers missing in projects.html" % name)
    return re.sub(pat, lambda m: m.group(1) + body + m.group(2), doc, flags=re.S)


def main():
    try:
        repos = fetch()
    except Exception as e:  # offline, rate limit, ...: keep the old snapshot
        print("render_projects.py: GitHub not reachable (%s); snapshot left as it is" % e)
        return 0
    dates = real_updates(repos)
    for r in repos:
        r["updated"] = (dates.get(r["name"]) or {}).get("updated")
    text = json.dumps(dates, indent=1, sort_keys=True) + "\n"
    if not DATES.exists() or DATES.read_text(encoding="utf-8") != text:
        DATES.write_text(text, encoding="utf-8")
        print("updated  repo-dates.json")
    rows, count, pager = build(repos)
    doc = PAGE.read_text(encoding="utf-8")
    new = put(put(put(put(doc, "REPOS", rows), "COUNT", count), "PAGER", pager), "TOPICS", topics_html(repos))
    if new != doc:
        PAGE.write_text(new, encoding="utf-8")
        print("updated  projects.html (%s)" % count)
    else:
        print("projects.html snapshot already up to date")
    return 0


if __name__ == "__main__":
    sys.exit(main())
