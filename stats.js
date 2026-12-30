/* stats.js: live numbers for the home page cards and the Projects page.
   Every number is fetched in the visitor's browser from a public API and cached for 6 hours:
     GitHub    api.github.com    language, last push, stars, forks
     Zenodo    zenodo.org/api    version, date, unique views, unique downloads (all versions)
     OpenAlex  api.openalex.org  cited-by count
   A number that is 0 or missing is not shown. If an API fails, the card simply shows less. */
(function () {
  'use strict';
  var USER = 'Larryzpl123';
  var TTL = 6 * 3600 * 1000;

  // ---------------------------------------------------------------- data
  function cacheGet(k) { try { var v = JSON.parse(localStorage.getItem(k)); if (v && Date.now() - v.t < TTL) return v.d; } catch (e) {} return null; }
  function cacheSet(k, d) { try { localStorage.setItem(k, JSON.stringify({ t: Date.now(), d: d })); } catch (e) {} }
  var inflight = {};
  function cached(k, fn) {
    var c = cacheGet(k); if (c) return Promise.resolve(c);
    if (!inflight[k]) inflight[k] = fn().then(function (d) { cacheSet(k, d); return d; }).finally(function () { delete inflight[k]; });
    return inflight[k];
  }
  function fresh(k, fn) { return fn().then(function (d) { cacheSet(k, d); return d; }); }   // skip the cache, keep the answer
  function getJSON(url) { return fetch(url).then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); }); }

  // Repositories that are plumbing for this site, not projects; and the messages of the site's own automatic commits
  // (.github/workflows/project-404.yml), which must not count as updates. Keep both in step with render_projects.py.
  var HIDE = ['site-theme', 'Larryzpl123.github.io', 'Larryzpl123', 'open-problem-runs'];
  var BOT_MESSAGES = ["Show the site's 404 page", "Use the main site's look for this page", "Update the site theme"];
  // projects that run somewhere else: their name goes to the running site, not to the README page. Keep in step with render_projects.py.
  var SITES = { 'ssa_e-dining': 'https://ssaedining.pythonanywhere.com/', 'smart-schedule': 'https://smartschedule.pythonanywhere.com/sample',
    'FOOSBALL-ELOSYSTEM': 'https://larryzpl123.github.io/FOOSBALL-ELOSYSTEM/README.html' };   // its index page is the scoreboard; the README links to it
  var GH_KEY = 'stats-gh-v5';
  // forks are left out of the Projects page, except these: forks whose main copy lives in an organization of mine
  // (Cross-Dimension-Duel's is G-a-m-e/Cross-Dimension-Duel). Keep in step with render_projects.py.
  var SHOW_FORKS = ['Cross-Dimension-Duel'];
  function shown(r) { return !r.fork || SHOW_FORKS.indexOf(r.name) >= 0; }
  // "Updated" = the newest commit that is not an automatic one. repo-dates.json (written by render_projects.py) has it
  // for every repo as of the last site build; a repo pushed since then is looked up here (one request, cached).
  function realDates(list) {
    return fetch('/repo-dates.json').then(function (r) { return r.ok ? r.json() : {}; }).catch(function () { return {}; }).then(function (known) {
      return Promise.all(list.map(function (r) {
        var k = known[r.name];
        if (k && k.pushed === r.pushed) { r.updated = k.updated; return; }
        return cached('stats-upd-v1-' + r.name + '-' + r.pushed, function () {
          return getJSON('https://api.github.com/repos/' + USER + '/' + r.name + '/commits?per_page=30').then(function (cs) {
            var mine = cs.filter(function (c) { return BOT_MESSAGES.indexOf(c.commit.message.split('\n')[0].trim()) < 0; })[0];
            return mine ? mine.commit.committer.date : r.pushed;
          });
        }).then(function (d) { r.updated = d; }, function () { r.updated = r.pushed; });
      })).then(function () { return list; });
    });
  }
  function ghRepos() {
    return cached(GH_KEY, function () {
      var out = [];
      function page(p) {
        return getJSON('https://api.github.com/users/' + USER + '/repos?per_page=100&type=owner&page=' + p).then(function (a) {
          a.forEach(function (x) {
            if (HIDE.indexOf(x.name) >= 0) return;
            out.push({ name: x.name, url: x.html_url, pages: !!x.has_pages, desc: x.description || '', lang: x.language || '', pushed: x.pushed_at,
                       stars: x.stargazers_count || 0, forks: x.forks_count || 0, fork: !!x.fork, topics: x.topics || [] });
          });
          return a.length === 100 && p < 10 ? page(p + 1) : out;
        });
      }
      return page(1).then(realDates);
    }).then(function (list) {
      // hidden repos are filtered on every read, not only when fetching, so a list cached before a repo was hidden
      // does not bring it back
      return list.filter(function (r) { return HIDE.indexOf(r.name) < 0; });
    });
  }
  function zenodo(id, force) {
    return (force ? fresh : cached)('stats-zen-v2-' + id, function () {
      return getJSON('https://zenodo.org/api/records/' + id).then(function (j) {
        var s = j.stats || {};
        return { title: j.metadata.title, creators: (j.metadata.creators || []).map(function (c) { return c.name; }),
                 date: j.metadata.publication_date, version: j.metadata.version || '', conceptdoi: j.conceptdoi || j.doi,
                 views: s.unique_views || 0, downloads: s.unique_downloads || 0, html: (j.links && j.links.self_html) || '' };
      });
    });
  }
  function openalex(doi, force) {
    return (force ? fresh : cached)('stats-oa-v1-' + doi, function () {
      return getJSON('https://api.openalex.org/works/doi:' + doi).then(function (j) { return { cited: j.cited_by_count || 0 }; },
                                                                       function () { return { cited: 0 }; });
    });
  }

  // ---------------------------------------------------------------- helpers
  function esc(s) { return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); }
  // a date without a time (Zenodo's) is that calendar day everywhere, not UTC midnight (the day before in the US)
  function toDate(iso) { return new Date(/^\d{4}-\d\d-\d\d$/.test(iso) ? iso + 'T00:00:00' : iso); }
  function fmtDate(iso) { var d = toDate(iso); return isNaN(d) ? '' : d.toLocaleDateString('en-US', { year: 'numeric', month: 'short', day: 'numeric' }); }
  function fmtDateFixed(iso) {
    var d = toDate(iso); if (isNaN(d)) return '';
    var m = d.toLocaleDateString('en-US', { month: 'short' }), day = d.getDate();
    return m + ' ' + (day < 10 ? '\u2007' : '') + day + ', ' + d.getFullYear();
  }
  function n(x, word) { return x > 0 ? x.toLocaleString() + ' ' + word + (x === 1 || /s$/.test(word) ? '' : 's') : ''; }
  function slug(t) { return t.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 48); }
  // a stats row = fixed columns; an empty string keeps its column (so numbers line up across cards) but shows nothing
  // the icons carry their own size and colours for readers that drop the page's CSS (Chrome's Reading mode)
  // FORK stands for the fork icon inside a cell's text: two characters wide when columns are measured
  var FORK = '\uE000\uE001';
  var FORK_SVG = '<svg class="fork" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.5" viewBox="0 0 16 16" role="img" aria-label="forks"><circle cx="4" cy="3" r="1.6"/><circle cx="12" cy="3" r="1.6"/><circle cx="8" cy="13" r="1.6"/><path d="M4 4.6v1.4c0 1.4 1 2.2 2.2 2.2h3.6C11 8.2 12 7.4 12 6V4.6M8 8.2v3.2"/></svg>';
  // compact paper rows (used only when the word version does not fit its card): an icon stands for the word,
  // two characters wide like the fork icon; hovering it names it
  var CITE = '\uE002\uE003', VIEW = '\uE004\uE005', DOWN = '\uE006\uE007';
  function icon(name, body) { return '<svg class="fork ico" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.5" viewBox="0 0 16 16" role="img" aria-label="' + name + '"><title>' + name + '</title>' + body + '</svg>'; }
  var ICONS = [[FORK, FORK_SVG],
    [CITE, icon('citations', '<path d="M3.2 11.8c-.2-3.4 1-5.6 3.6-7M9.2 11.8c-.2-3.4 1-5.6 3.6-7"/><circle cx="4.6" cy="11" r="1.6"/><circle cx="10.6" cy="11" r="1.6"/>')],
    [VIEW, icon('views', '<path d="M1.5 8S3.9 3.6 8 3.6 14.5 8 14.5 8 12.1 12.4 8 12.4 1.5 8 1.5 8z"/><circle cx="8" cy="8" r="2"/>')],
    [DOWN, icon('downloads', '<path d="M8 2.2v8M4.6 7 8 10.4 11.4 7M2.6 13.6h10.8"/>')]];
  function cells(list) {
    return list.map(function (x) {
      var h = esc(x || ''); ICONS.forEach(function (p) { h = h.split(p[0]).join(p[1]); });
      return '<span class="st">' + h + '</span>';
    }).join(' ');
  }
  function repoCells(r) { return [[r.stars > 0 ? r.stars + ' \u2605' : '', r.forks > 0 ? r.forks + ' ' + FORK : ''].filter(Boolean).join('  '), (r.updated || r.pushed) ? 'Updated ' + fmtDateFixed(r.updated || r.pushed) : '', r.lang]; }
  // line columns up across every row in a group: each column gets the width of its longest entry (monospace font),
  // and a column that is empty in every row is dropped
  function widths(table) {         // table = array of rows of strings
    var w = []; table.forEach(function (row) { row.forEach(function (x, j) { w[j] = Math.max(w[j] || 0, (x || '').length); }); }); return w;
  }
  function align(rows, w, compact) {
    var w0 = w;
    rows.forEach(function (r) { if (r.__full) r.__cells = compact ? r.__compact : r.__full; });
    rows.forEach(function (r) { if (r.__cells) r.innerHTML = cells(r.__cells); });   // start from the full set of columns
    rows = rows.filter(function (r) { return r.children.length; });
    if (!rows.length) return;
    var ncol = rows[0].children.length;
    var table = rows.map(function (r) { return r.__cells ? r.__cells.slice() : [].map.call(r.children, function (c) { return c.textContent; }); });
    if (w) w = w.slice();
    else {
      w = widths(table);
      // drop a column that is empty in every row
      for (var j = 0; j < ncol; j++) if (table.every(function (row) { return !row[j]; })) w[j] = 0;
    }
    var keep = w.filter(Boolean);
    rows.forEach(function (r) { for (var j = ncol - 1; j >= 0; j--) if (!w[j]) r.removeChild(r.children[j]); });
    // lay the cells out on `lines` lines of `per` columns; a column is as wide as its longest entry on any line,
    // and every column but the last on a line also holds the separator: text, then the dot centred in its 3ch slot
    function layout(lines) {
      var per = Math.ceil(keep.length / lines), cw = [];
      keep.forEach(function (x, k) { var j = k % per; cw[j] = Math.max(cw[j] || 0, x); });
      var cols = cw.map(function (x, j) { return (j < per - 1 ? x + 3 : x) + 'ch'; }).join(' ');
      rows.forEach(function (r) {
        r.style.gridTemplateColumns = cols;
        r.style.gridAutoFlow = lines > 1 ? 'row' : '';
        r.classList.toggle('two-line', lines > 1);
        var c = [].slice.call(r.children);
        // the dot after a cell is drawn only if the next cell on the same line has text and something before it on
        // that line does too; an empty cell keeps its slot, so the next dot stays in line with the other rows
        c.forEach(function (x, k) {
          var start = k - k % per, lineEnd = k % per === per - 1;
          var next = !lineEnd && c[k + 1] && c[k + 1].textContent;
          var before = c.slice(start, k + 1).some(function (y) { return y.textContent; });
          x.classList.toggle('nodot', !(next && before));
        });
      });
    }
    layout(1);
    // a row wider than its card (the narrower cards of the centred page) must not spill out of the card;
    // the type stays the same size
    var over = rows.some(function (r) {
      var card = r.closest('.project'); if (!card || !r.firstElementChild) return false;
      var cs = getComputedStyle(card), room = card.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight);
      // a paper row shares its line with the Expand button: the row has to leave room for it
      var line = r.parentElement, btn = line && line.classList.contains('meta-line') && line.querySelector('.details-btn');
      if (btn) room -= btn.getBoundingClientRect().width + (parseFloat(getComputedStyle(line).columnGap) || 0);
      var a = r.firstElementChild.getBoundingClientRect(), b = r.lastElementChild.getBoundingClientRect();
      return b.right - a.left > room + 1;
    });
    if (!over) return;
    // first the compact row (icons for the words); only if even that does not fit, two lines
    if (!compact && rows.some(function (r) { return r.__compact; })) return align(rows, w0, true);
    if (keep.length > 2) layout(2);
  }
  function citations(z) {
    var a = z.creators.map(function (c) { var p = c.split(','); var last = p[0].trim(), first = (p[1] || '').trim();
      return { last: last, first: first, init: first.split(/\s+/).filter(Boolean).map(function (w) { return w[0] + '.'; }).join(' ') }; });
    var year = (z.date || '').slice(0, 4), doi = z.conceptdoi;
    var apa = a.map(function (x) { return x.last + ', ' + x.init; }).join(', ') + ' (' + year + '). ' + z.title +
              (z.version ? ' (Version ' + z.version + ')' : '') + ' [Preprint]. Zenodo. https://doi.org/' + doi;
    var word = (z.title.match(/[A-Za-z]{4,}/) || ['paper'])[0].toLowerCase();
    var bib = '@misc{' + (a[0] ? a[0].last.toLowerCase() : 'anon') + year + word + ',\n' +
      '  author    = {' + a.map(function (x) { return x.last + ', ' + x.first; }).join(' and ') + '},\n' +
      '  title     = {' + z.title + '},\n  year      = {' + year + '},\n  publisher = {Zenodo},\n' +
      (z.version ? '  version   = {' + z.version + '},\n' : '') +
      '  doi       = {' + doi + '},\n  url       = {https://doi.org/' + doi + '},\n  note      = {Preprint}}';
    return { apa: apa, bib: bib };
  }
  function copy(text, btn) {
    var done = function () { var t = btn.textContent; btn.textContent = 'Copied'; setTimeout(function () { btn.textContent = t; }, 1200); };
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(text).then(done, function () {});
  }

  // repos that a home card links somewhere other than GitHub
  var REPO_FOR_TITLE = { 'smart schedule': 'smart-schedule' };

  // ---------------------------------------------------------------- home page cards
  function enhanceHome() {
    ['works', 'selected-work'].forEach(function (key) {
      var box = document.querySelector('[data-content="' + key + '"]');
      if (!box) return;
      var cards = Array.prototype.slice.call(box.querySelectorAll('.project'));
      if (!cards.length || cards[0].__enh) return;     // already done for these cards (a live re-render brings new ones)
      cards[0].__enh = true;
      var oldBar = box.previousElementSibling; if (oldBar && oldBar.classList.contains('chipbar')) oldBar.remove();

      // tag chips: the part of the tag before " · "
      var tags = [];
      cards.forEach(function (c) {
        var t = (c.querySelector('.project-tag') || {}).textContent || '';
        c.dataset.cat = t.split('·')[0].trim();
        if (c.dataset.cat && tags.indexOf(c.dataset.cat) < 0) tags.push(c.dataset.cat);
      });
      if (tags.length > 1) {
        var bar = document.createElement('div'); bar.className = 'chipbar';
        bar.innerHTML = ['All'].concat(tags).map(function (t, i) { return '<button type="button" class="chip-f" aria-pressed="' + (i ? 'false' : 'true') + '">' + esc(t) + '</button>'; }).join('') +
          (key === 'selected-work' ? '<a class="chip-link" href="projects.html">All repositories →</a>' : '');
        box.parentNode.insertBefore(bar, box);
        bar.addEventListener('click', function (e) {
          var b = e.target.closest('.chip-f'); if (!b) return;
          bar.querySelectorAll('.chip-f').forEach(function (x) { x.setAttribute('aria-pressed', x === b); });
          var t = b.textContent;
          var k = 0;                         // the grid styles columns by nth-child, which hidden cards still count
          cards.forEach(function (c) {
            var on = t === 'All' ? !c.classList.contains('tag-only') : c.dataset.cat === t;
            c.style.display = on ? '' : 'none';
            c.classList.remove('pos-l', 'pos-r', 'solo'); if (on) c.classList.add(k++ % 2 ? 'pos-r' : 'pos-l');
          });
          var vis = cards.filter(function (c) { return c.style.display !== 'none'; }), last = vis[vis.length - 1];
          if (last && vis.length % 2) last.classList.add('solo');   // a lone last card: no divider beside it
          box.classList.toggle('filtered', t !== 'All');
        });
      }

      var jobs = [];
      cards.forEach(function (c) {
        var a = c.querySelector('h3 a'), title = (c.querySelector('h3') || {}).textContent || '';
        if (!c.id) c.id = slug(title);
        var href = a ? a.getAttribute('href') : '';
        var zen = href.match(/doi\.org\/10\.5281\/zenodo\.(\d+)/);
        var rb = c.querySelector('a.repo-btn');   // a card whose title goes to the project's own site names its repo here
        var gh = (rb ? rb.getAttribute('href') : href).match(/github\.com\/([^\/]+)\/([^\/#?]+)/);
        var repoName = gh ? gh[2] : REPO_FOR_TITLE[Object.keys(REPO_FOR_TITLE).filter(function (k) { return title.toLowerCase().indexOf(k) >= 0; })[0]];
        if (!zen && !repoName) return;                       // nothing to show for this card

        // use the empty slot the page was rendered with (it already holds the row's height); make one if missing
        var meta = c.querySelector('.project-meta');
        if (!meta) { meta = document.createElement('div'); var h3 = c.querySelector('h3'); h3.parentNode.insertBefore(meta, h3.nextSibling); }
        meta.className = 'project-meta ' + (zen ? 'm-paper' : 'm-repo');

        if (zen) {
          var id = zen[1], doi = '10.5281/zenodo.' + id;
          // with numbers already cached, draw at once (before the first paint), otherwise when they arrive
          var renderZ = function (z, cited) {
            var oldDet = c.querySelector('.project-details'), wasOpen = !!(oldDet && !oldDet.hidden);
            if (oldDet) oldDet.remove();
            var oldBtn = c.querySelector('.details-btn'); if (oldBtn) oldBtn.remove();
            var date = z.date ? fmtDateFixed(z.date) : '', ver = z.version ? 'v' + z.version : '';
            var ic = function (k, x) { return x > 0 ? x.toLocaleString() + ' ' + k : ''; };   // number, then icon, like 3 ★
            meta.__full = [n(cited, 'citation'), n(z.views, 'view'), n(z.downloads, 'download'), date, ver];
            // the compact row also leaves out the version (still in the citation under Expand), so Expand fits beside it
            meta.__compact = [ic(CITE, cited), ic(VIEW, z.views), ic(DOWN, z.downloads), date];
            meta.__cells = meta.__full;
            meta.innerHTML = cells(meta.__cells);
            // Expand: what does not fit on the row
            var btn = document.createElement('button'); btn.type = 'button'; btn.className = 'details-btn'; btn.setAttribute('aria-expanded', 'false'); btn.textContent = 'Expand';
            var det = document.createElement('div'); det.className = 'project-details'; det.hidden = true;
            var line = meta.parentNode.classList.contains('meta-line') ? meta.parentNode : null;
            if (!line) { line = document.createElement('div'); line.className = 'meta-line'; meta.parentNode.insertBefore(line, meta); line.appendChild(meta); }
            line.appendChild(btn);
            c.appendChild(det);
            btn.addEventListener('click', function () {
              det.hidden = !det.hidden; btn.setAttribute('aria-expanded', String(!det.hidden)); btn.textContent = det.hidden ? 'Expand' : 'Collapse';
              if (!det.hidden && history.replaceState) history.replaceState(null, '', '#' + c.id);
            });
            if (wasOpen) { det.hidden = false; btn.setAttribute('aria-expanded', 'true'); btn.textContent = 'Collapse'; }
            var cit = citations(z);
            det.innerHTML =
              '<dl><dt>DOI</dt><dd><a href="https://doi.org/' + esc(z.conceptdoi) + '" target="_blank" rel="noopener">' + esc(z.conceptdoi) + '</a><br><small>(always resolves to the latest version)</small></dd>' +
              (z.version ? '<dt>Version</dt><dd>' + esc(z.version) + (z.date ? ', published ' + esc(fmtDate(z.date)) : '') + '</dd>' : '') +
              '<dt>Counts</dt><dd><small>Views and downloads are unique and summed over all versions (Zenodo).' + (cited > 0 ? ' Citations come from OpenAlex.' : '') + '</small></dd></dl>' +
              '<div class="cite"><div class="cite-head"><span>Cite</span><button type="button" data-f="apa">Copy APA</button><button type="button" data-f="bib">Copy BibTeX</button></div>' +
              '<pre class="cite-apa">' + esc(cit.apa) + '</pre><pre class="cite-bib">' + esc(cit.bib) + '</pre></div>';
            det.querySelectorAll('.cite button').forEach(function (b) { b.addEventListener('click', function () { copy(cit[b.dataset.f], b); }); });
          };
          var zc = cacheGet('stats-zen-v2-' + id), oc = cacheGet('stats-oa-v1-' + doi);
          if (zc && oc) {
            renderZ(zc, oc.cited);
            Promise.all([zenodo(id, true), openalex(doi, true)]).then(function (r) {
              if (JSON.stringify(r[0]) !== JSON.stringify(zc) || r[1].cited !== oc.cited) { renderZ(r[0], r[1].cited); alignBox(); }
            }).catch(function () {});
          }
          else jobs.push(Promise.all([zenodo(id), openalex(doi)]).then(function (r) { renderZ(r[0], r[1].cited); }).catch(function () { (meta.closest('.meta-line') || meta).remove(); }));
        } else {
          var renderR = function (all) {
            var r = all.filter(function (x) { return x.name.toLowerCase() === repoName.toLowerCase(); })[0];
            if (!r) throw new Error('no repo');
            meta.__cells = repoCells(r); meta.innerHTML = cells(meta.__cells);
          };
          var gc = cacheGet(GH_KEY);
          if (gc) { try { renderR(gc); } catch (e) { meta.remove(); } }
          else jobs.push(ghRepos().then(renderR).catch(function () { meta.remove(); }));
        }
      });
      // writing rows and repo rows have different columns, so each kind is aligned on its own
      var alignBox = function () {
        align([].slice.call(box.querySelectorAll('.m-paper')));
        align([].slice.call(box.querySelectorAll('.m-repo')));
      };
      alignBox();
      if (jobs.length) Promise.all(jobs.map(function (p) { return p.catch(function () {}); })).then(function () {
        alignBox();
      });
    });
    // deep link: #card-id opens that card
    var h = location.hash.slice(1), t = h && document.getElementById(h);
    if (t && t.classList.contains('project')) {
      var open = function () { var b = t.querySelector('.details-btn'); if (b && t.querySelector('.project-details').hidden) b.click(); t.scrollIntoView({ block: 'start' }); };
      setTimeout(open, 600);
    }
  }

  // ---------------------------------------------------------------- projects page
  // GitHub topics that name a programming language: they are not shown as topic chips (the language menu covers
  // them), and the language menu also finds a repository through them, not only through its main language.
  // Keep in step with LANG_TOPICS in render_projects.py.
  var LANG_TOPICS = { python: 'Python', python3: 'Python', java: 'Java', javascript: 'JavaScript', js: 'JavaScript',
    'vanilla-javascript': 'JavaScript', typescript: 'TypeScript', html: 'HTML', html5: 'HTML', css: 'CSS', lua: 'Lua',
    sql: 'SQL', xml: 'XML', cpp: 'C++', c: 'C', csharp: 'C#', tex: 'TeX', latex: 'TeX', gdscript: 'GDScript',
    matlab: 'MATLAB', r: 'R', go: 'Go', rust: 'Rust', shell: 'Shell', bash: 'Shell' };
  function langsOf(r) {
    var out = r.lang ? [r.lang] : [];
    (r.topics || []).forEach(function (t) { var l = LANG_TOPICS[t]; if (l && out.indexOf(l) < 0) out.push(l); });
    return out;
  }
  function topicChips(own) {
    var n = {}; own.forEach(function (r) { (r.topics || []).forEach(function (t) { if (!LANG_TOPICS[t]) n[t] = (n[t] || 0) + 1; }); });
    var top = Object.keys(n).filter(function (t) { return n[t] >= 2; }).sort(function (a, b) { return n[b] - n[a] || (a < b ? -1 : 1); });
    var chip = function (t, label) { return '<button type="button" class="chip-f" data-topic="' + esc(t) + '" aria-pressed="false">' + esc(label) + '</button>'; };
    return top.length ? chip('', 'All') + top.map(function (t) { return chip(t, t); }).join('') : '';
  }
  function projectsPage() {
    var root = document.getElementById('repos'); if (!root) return;
    var PER = 12, state = { q: '', lang: '', sort: 'pushed', page: 1, topic: '' };
    var $ = function (id) { return document.getElementById(id); };
    var all = [], W = null;
    // the search, menus, topic and page live in the address (projects.html?search=foosball&page=2), so a reload, Back or a
    // shared link shows the same list. Older links kept the topic and page after a # (#t=…&p=…); those still work.
    var url = new URLSearchParams(location.search), old = new URLSearchParams(location.hash.slice(1));
    state.q = url.get('search') || ''; state.lang = url.get('lang') || '';
    state.topic = url.get('topic') || old.get('t') || ''; state.page = +(url.get('page') || old.get('p')) || 1;
    if (['stars', 'name'].indexOf(url.get('sort')) >= 0) state.sort = url.get('sort');
    $('q').value = state.q; $('sort').value = state.sort;
    if (state.q || state.lang || state.topic || state.page > 1 || state.sort !== 'pushed') root.style.visibility = 'hidden';   // not the default list first

    function filtered() {
      var q = state.q.trim().toLowerCase();
      var list = all.filter(function (r) {
        if (!shown(r)) return false;                    // forks are copies kept for reference, not my work
        if (state.lang && langsOf(r).indexOf(state.lang) < 0) return false;
        if (state.topic && (r.topics || []).indexOf(state.topic) < 0) return false;
        // the search also looks at the GitHub topics, with or without their hyphens
        var topics = (r.topics || []).join(' ');
        return !q || (r.name + ' ' + r.desc + ' ' + topics + ' ' + topics.replace(/-/g, ' ')).toLowerCase().indexOf(q) >= 0;
      });
      var when = function (r) { return r.updated || r.pushed || ''; };
      var by = { pushed: function (a, b) { return when(b).localeCompare(when(a)); },
                 stars: function (a, b) { return b.stars - a.stars || when(b).localeCompare(when(a)); },
                 name: function (a, b) { return a.name.toLowerCase().localeCompare(b.name.toLowerCase()); } };
      return list.sort(by[state.sort]);
    }
    function pages(cur, last) {               // 1 … cur-2 … cur+2 … last
      var out = [], lo = Math.max(2, cur - 2), hi = Math.min(last - 1, cur + 2);
      out.push(1); if (lo > 2) out.push('…');
      for (var i = lo; i <= hi; i++) out.push(i);
      if (hi < last - 1) out.push('…'); if (last > 1) out.push(last);
      return out;
    }
    function draw() {
      var list = filtered(), last = Math.max(1, Math.ceil(list.length / PER));
      state.page = Math.min(Math.max(1, state.page), last);
      // more than one page: which ones are showing, "13–24 of 31 repositories"
      $('count').textContent = (list.length > PER ? ((state.page - 1) * PER + 1) + '\u2013' + Math.min(state.page * PER, list.length) + ' of ' : '') +
        list.length + (list.length === 1 ? ' repository' : ' repositories');
      var slice = list.slice((state.page - 1) * PER, state.page * PER);
      root.innerHTML = slice.length ? slice.map(function (r) {
        // a repo with its own Pages site opens that site (its README page or its own index); a small Repo button keeps the repo
        // one click away. Same rule as render_projects.py.
        var site = SITES[r.name] || (r.pages ? (r.name.toLowerCase() === 'larryzpl123.github.io' ? 'https://larryzpl123.github.io/' : 'https://larryzpl123.github.io/' + r.name + '/') : '');
        return '<article class="repo"><h3>' + (site
            ? '<a href="' + esc(site) + '">' + esc(r.name) + '</a><a class="code" href="' + esc(r.url) + '" target="_blank" rel="noopener" title="Repository on GitHub">Repo &rarr;</a>'
            : '<a href="' + esc(r.url) + '" target="_blank" rel="noopener">' + esc(r.name) + '</a>') +
'</h3>' +
          (r.desc ? '<p>' + esc(r.desc) + '</p>' : '') + '<div class="project-meta">' + cells(repoCells(r)) + '</div></article>';
      }).join('') : '<p class="empty">No repositories match.</p>';
      align([].slice.call(root.querySelectorAll('.project-meta')), W);
      root.classList.add('live');
      var pg = $('pager');
      if (last <= 1) { pg.innerHTML = ''; } else {
        var b = function (label, p, dis, cur) { return '<button type="button" data-p="' + p + '"' + (dis ? ' disabled' : '') + (cur ? ' aria-current="page"' : '') + '>' + label + '</button>'; };
        pg.innerHTML = b('«', 1, state.page === 1) + b('‹', state.page - 1, state.page === 1) +
          pages(state.page, last).map(function (p) { return p === '…' ? '<span class="gap">…</span>' : b(p, p, false, p === state.page); }).join('') +
          b('›', state.page + 1, state.page === last) + b('»', last, state.page === last) +
          '<label class="jump">Go to page <input type="number" min="1" max="' + last + '" value="' + state.page + '" aria-label="Page number" /></label>';
      }
      root.style.visibility = '';
      var u = new URLSearchParams();
      if (state.q.trim()) u.set('search', state.q.trim());
      if (state.lang) u.set('lang', state.lang);
      if (state.topic) u.set('topic', state.topic);
      if (state.sort !== 'pushed') u.set('sort', state.sort);
      if (state.page > 1) u.set('page', state.page);
      try { history.replaceState(null, '', location.pathname + (u.toString() ? '?' + u : '')); } catch (e) {}   // Safari limits how often
      document.querySelectorAll('#topics .chip-f').forEach(function (b) { b.setAttribute('aria-pressed', String(b.dataset.topic === state.topic)); });
      document.querySelectorAll('.rail a[data-lang]').forEach(function (a) { if (a.dataset.lang === state.lang) a.setAttribute('aria-current', 'true'); else a.removeAttribute('aria-current'); });
      if (window.Rail) Rail.fill();
    }
    $('pager').addEventListener('click', function (e) { var b = e.target.closest('button[data-p]'); if (!b || b.disabled) return; state.page = +b.dataset.p; draw(); window.scrollTo({ top: root.offsetTop - 120 }); });
    $('pager').addEventListener('change', function (e) { if (e.target.matches('.jump input')) { state.page = +e.target.value || 1; draw(); } });
    $('q').addEventListener('input', function (e) { state.q = e.target.value; state.page = 1; draw(); });
    $('lang').addEventListener('change', function (e) { state.lang = e.target.value; state.page = 1; draw(); });
    $('sort').addEventListener('change', function (e) { state.sort = e.target.value; state.page = 1; draw(); });
    $('topics').addEventListener('click', function (e) {
      var b = e.target.closest('.chip-f'); if (!b) return;
      state.topic = b.dataset.topic === state.topic ? '' : b.dataset.topic; state.page = 1; draw();
    });

    ghRepos().then(function (list) {
      all = list;
      var own = list.filter(shown);
      W = widths(own.map(repoCells));          // one set of column widths for every page, filter and sort
      // topic chips: every GitHub topic (other than a language) that two or more repositories share, most used first (same rule as
      // render_projects.py, which writes the same chips into the page so it does not jump)
      $('topics').innerHTML = topicChips(own);
      if (state.topic && !own.some(function (r) { return (r.topics || []).indexOf(state.topic) >= 0; })) state.topic = '';
      // the language menu lists every language a shown repo has, as its main language or as a topic
      var langs = []; own.forEach(function (r) { langsOf(r).forEach(function (l) { if (langs.indexOf(l) < 0) langs.push(l); }); });
      langs.sort().forEach(function (l) { var o = document.createElement('option'); o.value = l; o.textContent = l; $('lang').appendChild(o); });
      if (langs.indexOf(state.lang) < 0) state.lang = '';
      $('lang').value = state.lang;
      // right-hand rail: the same languages with their counts; a click filters like the menu does
      var rail = document.querySelector('.rail');
      if (rail) {
        var count = function (l) { return own.filter(function (r) { return !l || langsOf(r).indexOf(l) >= 0; }).length; };
        rail.style.setProperty('--n', langs.length + 1);
        rail.insertAdjacentHTML('beforeend', [''].concat(langs).map(function (l) {
          return '<a data-lang="' + esc(l) + '"><b>' + esc(l || 'All') + '</b><span>' + count(l) + '</span><i></i></a>';
        }).join(''));
        if (window.Rail) Rail.spy();
        rail.addEventListener('click', function (e) {
          var a = e.target.closest('a[data-lang]'); if (!a) return;
          state.lang = a.dataset.lang; $('lang').value = state.lang; state.page = 1; draw();
        });
      }
      draw();
    }).catch(function () {
      root.style.visibility = '';
      root.innerHTML = '<p class="empty">Couldn’t reach GitHub right now. <a href="https://github.com/' + USER + '?tab=repositories">See the repositories on GitHub</a>.</p>';
    });
  }

  // the cards change width when the window is resized or the section rail is turned off or on: align again
  var realignT;
  function realign() {
    clearTimeout(realignT);
    realignT = setTimeout(function () {
      document.querySelectorAll('.projects').forEach(function (box) {
        align([].slice.call(box.querySelectorAll('.m-paper')));
        align([].slice.call(box.querySelectorAll('.m-repo')));
      });
    }, 120);
  }
  addEventListener('resize', realign);
  new MutationObserver(realign).observe(document.documentElement, { attributes: true, attributeFilter: ['data-rail'] });

  // ---------------------------------------------------------------- start
  // ---------------------------------------------------------------- contact: copy the e-mail address in one click
  function enhanceContact() {
    document.querySelectorAll('[data-content="contacts"] a[href^="mailto:"]').forEach(function (a) {
      var item = a.closest('.contact-item') || a.parentNode;   // the button sits at the card's top right, level with the label
      if (item.querySelector('.copy-btn')) return;
      var b = document.createElement('button'); b.type = 'button'; b.className = 'copy-btn'; b.textContent = 'Copy';
      b.setAttribute('aria-label', 'Copy e-mail address');
      b.addEventListener('click', function () { copy(a.getAttribute('href').replace(/^mailto:/, ''), b); });
      item.appendChild(b);
    });
  }
  // run on the pre-rendered page straight away (no jump after the first paint); if the content loader
  // re-renders the cards from content.txt, it fires content-ready and the new cards get the same treatment
  function start() { enhanceHome(); enhanceContact(); projectsPage(); }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
  document.addEventListener('content-ready', function () { enhanceHome(); enhanceContact(); });
})();
