#!/usr/bin/env python3
"""Makes <repo>/index.html for every public repository that has a README and no index page of its own, so
larryzpl123.github.io/<repo>/ shows that README (readme.js fetches it from GitHub when the page opens).

Each file is readme.html with the repository's name and description filled in. They only need to be made again when a
repository is added or its description changes; until then 404.html shows a new repository's README anyway.
A repository with its own GitHub Pages site is served by GitHub from there, and its folder here (if any) is not used.
Run by the pre-commit hook. Offline or rate limited: everything is left as it is.

  python3 render_readmes.py          make or update the folders
  python3 render_readmes.py --list   print them, for "git add"
"""
import html
import sys
import urllib.error
import urllib.request
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import render_projects as P

ROOT = Path(__file__).resolve().parent
MARK = "<!-- made by render_readmes.py from readme.html -->"
NOT_HERE = {"site-theme", "Larryzpl123", "Larryzpl123.github.io"}


def folders():
    return sorted(p.parent.name for p in ROOT.glob("*/index.html") if MARK in p.read_text(encoding="utf-8"))


def has(repo, path):
    req = urllib.request.Request("https://raw.githubusercontent.com/%s/%s/HEAD/%s" % (P.USER, repo, path), method="HEAD")
    try:
        with urllib.request.urlopen(req, timeout=8):
            return True
    except urllib.error.HTTPError as e:
        if e.code == 404:
            return False
        raise


def page(template, name, desc):
    e = html.escape
    meta = ('<meta name="description" content="%s" />\n' % e(desc)) if desc else ""
    og = '<meta property="og:title" content="%s" />\n' % e(name)
    if desc:
        og += '<meta property="og:description" content="%s" />\n' % e(desc)
    head = ("<title>%s \u00b7 Peilin Larry Zhong</title>\n" % e(name)) + meta + og + \
        '<link rel="canonical" href="https://larryzpl123.github.io/%s/" />\n' % e(name) + MARK
    old = "<title>README \u00b7 Peilin Larry Zhong</title>"
    if old not in template:
        raise SystemExit("render_readmes.py: the title line is missing in readme.html")
    return template.replace(old, head)


def main():
    if "--list" in sys.argv:
        print("\n".join(folders()))
        return 0
    mine = folders()
    try:
        repos, n = [], 1
        while True:
            batch = P.gh_get("https://api.github.com/users/%s/repos?per_page=100&type=owner&page=%d" % (P.USER, n))
            repos += batch
            if len(batch) < 100:
                break
            n += 1
        repos = [r for r in repos if r["name"] not in NOT_HERE and (not r["fork"] or r["name"] in P.SHOW_FORKS)]
        new = [r for r in repos if r["name"] not in mine]
        with ThreadPoolExecutor(8) as ex:
            own = list(ex.map(lambda r: has(r["name"], "index.html") or not has(r["name"], "README.md"), new))
    except Exception as e:
        print("render_readmes.py: GitHub not reachable (%s); README pages left as they are" % e)
        return 0
    skip = {r["name"] for r, o in zip(new, own) if o}
    template, changed = (ROOT / "readme.html").read_text(encoding="utf-8"), 0
    for r in repos:
        if r["name"] in skip:
            continue
        f, text = ROOT / r["name"] / "index.html", page(template, r["name"], r.get("description") or "")
        if f.exists() and MARK not in f.read_text(encoding="utf-8"):
            continue                                   # a folder of this site with the same name: never touched
        if not f.exists() or f.read_text(encoding="utf-8") != text:
            f.parent.mkdir(exist_ok=True)
            f.write_text(text, encoding="utf-8")
            changed += 1
    print("README pages: %d, %s" % (len(folders()), "%d updated" % changed if changed else "already up to date"))
    return 0


if __name__ == "__main__":
    sys.exit(main())
