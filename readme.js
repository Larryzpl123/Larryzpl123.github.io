/* readme.js: shows a README of one of my repositories at larryzpl123.github.io/<repo>/, in this site's look.
   It fetches the Markdown from GitHub when the page opens, so nothing has to be built or stored in the repository.
     /<repo>/            README.md
     /<repo>/some/dir/   some/dir/README.md
     /<repo>/some/file   some/file.md (also with .md or .html at the end)
   Pages: readme.html, its copies in <repo>/index.html, and 404.html for every other address. */
(function () {
  var USER = 'Larryzpl123', md = document.querySelector('.md'), root = document.documentElement;
  var parts = location.pathname.split('/').filter(Boolean).map(function (x) { try { return decodeURIComponent(x); } catch (e) { return x; } });
  if (parts[0] === 'readme.html') parts.shift();
  var repo = parts.shift() || '', last = parts[parts.length - 1] || '', file;
  if (/^(readme|index)\.(md|html?)$/i.test(last)) { parts.pop(); last = ''; }
  if (!parts.length || !last || /\/$/.test(location.pathname)) file = parts.concat('README.md').join('/');
  else file = parts.join('/').replace(/\.(md|html?)$/i, '') + '.md';
  var dir = file.indexOf('/') < 0 ? '' : file.slice(0, file.lastIndexOf('/') + 1);      // '' or 'some/dir/'
  var enc = function (p) { return p.split('/').map(encodeURIComponent).join('/'); };
  var GH = 'https://github.com/' + USER + '/' + repo, RAW = 'https://raw.githubusercontent.com/' + USER + '/' + repo + '/HEAD/';
  var esc = function (s) { return s.replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); };
  if (!repo) { location.replace('/projects.html'); return; }

  // ---------------------------------------------------------------- fetch: GitHub first, a mirror of it if that fails
  function get(url, ms) {
    var c = new AbortController(), t = setTimeout(function () { c.abort(); }, ms);
    return fetch(url, { signal: c.signal }).then(function (r) {
      if (r.status === 404) return null;                 // there is no such file
      if (!r.ok) throw new Error(r.status);
      return r.text();
    }).finally(function () { clearTimeout(t); });
  }
  function load() {
    return get(RAW + enc(file), 6000).catch(function () {
      return get('https://cdn.jsdelivr.net/gh/' + USER + '/' + repo + '@main/' + enc(file), 8000);
    });
  }

  // ---------------------------------------------------------------- Markdown, by GitHub's rules
  var slugs = {};
  function slug(text) {
    var s = text.trim().toLowerCase().replace(/[^\p{L}\p{M}\p{N}\p{Pc}\- ]/gu, '').replace(/ /g, '-'), n = slugs[s];
    slugs[s] = n === undefined ? 0 : n + 1; return n === undefined ? s : s + '-' + (n + 1);
  }
  var tex = function (s, display) { return '<span class="tex" data-display="' + (display ? 1 : 0) + '">' + esc(s) + '</span>'; };
  marked.use({
    gfm: true,
    extensions: [
      { name: 'mathBlock', level: 'block', start: function (s) { var m = s.match(/(^|\n) {0,3}\$\$/); return m ? m.index + m[1].length : undefined; },
        tokenizer: function (s) { var m = s.match(/^ {0,3}\$\$([\s\S]+?)\$\$[ \t]*(?:\n|$)/); if (m) return { type: 'mathBlock', raw: m[0], text: m[1].trim() }; },
        renderer: function (t) { return '<p>' + tex(t.text, true) + '</p>\n'; } },
      // $x$: a space or an opening mark before it, no space just inside, no letter or digit after; "$5 and $10" is money
      { name: 'math', level: 'inline', start: function (s) { var m = s.match(/(^|[\s(\[{*_|>,;:\-'"])\$(?!\s)/); return m ? m.index + m[1].length : undefined; },
        tokenizer: function (s) {
          var m = s.match(/^\$\$([^$]+?)\$\$/); if (m) return { type: 'math', raw: m[0], text: m[1].trim(), display: true };
          m = s.match(/^\$((?:\\[\s\S]|[^\\$\n])+?)\$(?![\p{L}\p{N}])/u);
          if (m && !/^\s|\s$/.test(m[1])) return { type: 'math', raw: m[0], text: m[1], display: false };
        },
        renderer: function (t) { return tex(t.text, t.display); } }
    ]
  });

  // ---------------------------------------------------------------- links and pictures: they are written for the repository
  function resolve(u) {                                   // a path inside the repository -> ['a/b.png', '?x#y']
    var m = u.match(/^([^?#]*)(.*)$/), p = m[1], out = p[0] === '/' ? [] : dir.split('/').filter(Boolean);
    try { p = decodeURIComponent(p); } catch (e) {}
    p.split('/').forEach(function (x) { if (x === '..') out.pop(); else if (x && x !== '.') out.push(x); });
    return [out.join('/') + (/\/$/.test(p) && out.length ? '/' : ''), m[2]];
  }
  function inside(u) { return u && u[0] !== '#' && u.slice(0, 2) !== '//' && !/^[a-z][a-z0-9+.\-]*:/i.test(u); }
  function links() {
    md.querySelectorAll('img[src],video[src],audio[src],source[src],video[poster]').forEach(function (el) {
      ['src', 'poster'].forEach(function (k) {
        var u = el.getAttribute(k); if (!inside(u)) return;
        el.crossOrigin = 'anonymous';                     // lets the figure button read the picture
        el.setAttribute(k, RAW + enc(resolve(u)[0]));
      });
    });
    md.querySelectorAll('a[href]').forEach(function (a) {
      var u = a.getAttribute('href'); if (!inside(u)) return;
      var r = resolve(u), p = r[0], m;
      if ((m = p.match(/^(.*\/)?readme\.md$/i))) a.href = '/' + enc(repo + '/' + (m[1] || '')) + r[1];        // another README: here
      else if (/\.md$/i.test(p)) a.href = '/' + enc(repo + '/' + p.slice(0, -3)) + r[1];                        // another Markdown file: here
      else a.href = GH + (p ? '/' + (/\/$/.test(p) || !/\.[^\/]+$|(^|\/)LICENSE$/i.test(p) ? 'tree' : 'blob') + '/HEAD/' + enc(p.replace(/\/$/, '')) : '') + r[1];
    });
  }

  // ---------------------------------------------------------------- what a README may contain besides text
  function script(src, next) { var s = document.createElement('script'); s.src = src; s.onload = next; document.head.appendChild(s); }
  function style(href) { var l = document.createElement('link'); l.rel = 'stylesheet'; l.href = href; document.head.appendChild(l); }
  function alerts() {       // a quote whose first line is [!NOTE], [!TIP], [!IMPORTANT], [!WARNING] or [!CAUTION]
    md.querySelectorAll('blockquote > p:first-child').forEach(function (p) {
      var t = p.firstChild, m = t && t.nodeType === 3 && t.nodeValue.match(/^\s*\[!(NOTE|TIP|IMPORTANT|WARNING|CAUTION)\]\s*/i);
      if (!m) return;
      t.nodeValue = t.nodeValue.slice(m[0].length);
      while (p.firstChild && (p.firstChild.nodeName === 'BR' || (p.firstChild.nodeType === 3 && !p.firstChild.nodeValue.trim()))) p.removeChild(p.firstChild);
      var h = document.createElement('p'); h.className = 'alert-title'; h.textContent = m[1];
      p.parentNode.classList.add('alert', 'alert-' + m[1].toLowerCase()); p.parentNode.insertBefore(h, p);
      if (!p.firstChild) p.remove();
    });
  
  }
  function maths() {
    md.querySelectorAll('pre > code.language-math').forEach(function (c) { var s = document.createElement('p'); s.innerHTML = tex(c.textContent.trim(), true); c.parentNode.replaceWith(s); });
    var all = md.querySelectorAll('.tex'); if (!all.length) return;
    var base = 'https://cdn.jsdelivr.net/npm/katex@0.16.11/dist/'; style(base + 'katex.min.css');
    script(base + 'katex.min.js', function () { all.forEach(function (s) { katex.render(s.textContent, s, { displayMode: s.dataset.display === '1', throwOnError: false }); }); });
  }
  function colours() {      // code blocks that name their language
    var all = [].filter.call(md.querySelectorAll('pre > code[class*="language-"]'), function (c) { return !/language-(math|mermaid|text|plaintext|txt)\b/.test(c.className); });
    if (!all.length) return;
    script('https://cdn.jsdelivr.net/npm/@highlightjs/cdn-assets@11.11.1/highlight.min.js', function () {
      all.forEach(function (c) { var l = c.className.match(/language-([\w+#\-]+)/)[1]; if (hljs.getLanguage(l)) c.innerHTML = hljs.highlight(c.textContent, { language: l, ignoreIllegals: true }).value; });
    });
  }
  function diagrams() {     // ```mermaid, in the page's theme; if it fails the code block stays as it is
    function blocks(lang) { return [].map.call(md.querySelectorAll('pre > code.language-' + lang), function (c) { return { el: c.parentNode, src: c.textContent.trim() }; }); }
    var figs = blocks('mermaid'); if (!figs.length) return;
    var n = 0, last = null;
    function draw() {
      var light = root.getAttribute('data-theme') === 'light'; if (light === last) return; last = light;
      mermaid.initialize({ startOnLoad: false, securityLevel: 'strict', suppressErrorRendering: true, theme: light ? 'neutral' : 'dark' });
      figs.reduce(function (p, b) {
        return p.then(function () { return mermaid.render('mermaid-' + (++n), b.src); }).then(function (r) {
          var d = document.createElement('div'); d.className = 'mermaid-fig'; d.innerHTML = r.svg; b.el.replaceWith(d); b.el = d;
        }).catch(function () {});
      }, Promise.resolve());
    }
    var s = document.createElement('script'); s.src = 'https://cdn.jsdelivr.net/npm/mermaid@13.0.0/dist/mermaid.min.js';
    s.onload = function () { draw(); new MutationObserver(draw).observe(root, { attributes: true, attributeFilter: ['data-theme'] }); };
    document.head.appendChild(s);
  
  }
  // figures on a white page can be shown in dark colours; one button on each switches them all
  function figures() {
    var KEY = 'figure-theme', figs = [];
    var SUN = '<svg class="icon-sun" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="4"/><path d="M12 2v2"/><path d="M12 20v2"/><path d="M4.93 4.93l1.41 1.41"/><path d="M17.66 17.66l1.41 1.41"/><path d="M2 12h2"/><path d="M20 12h2"/><path d="M6.34 17.66l-1.41 1.41"/><path d="M19.07 4.93l-1.41 1.41"/></svg>';
    var MOON = '<svg class="icon-moon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"/></svg>';
    function dark() { try { return localStorage.getItem(KEY) === 'dark'; } catch (e) { return false; } }
    function apply() {
      var d = dark(); root.classList.toggle('figs-dark', d);
      figs.forEach(function (b) { var t = d ? 'Show figures in light colours' : 'Show figures in dark colours'; b.title = t; b.setAttribute('aria-label', t); });
    }
    function whiteBorder(img) {
      try {
        var w = img.naturalWidth, h = img.naturalHeight; if (w < 80 || h < 60) return false;
        var c = document.createElement('canvas'), k = Math.min(1, 400 / w); c.width = Math.round(w * k); c.height = Math.round(h * k);
        var g = c.getContext('2d'); g.drawImage(img, 0, 0, c.width, c.height);
        var d = g.getImageData(0, 0, c.width, c.height).data, n = 0, white = 0;
        function px(x, y) { var i = 4 * (y * c.width + x); n++; var lo = Math.min(d[i], d[i + 1], d[i + 2]), hi = Math.max(d[i], d[i + 1], d[i + 2]); if (d[i + 3] < 20 || (lo > 205 && hi - lo < 12)) white++; }
        for (var x = 0; x < c.width; x += 2) { px(x, 0); px(x, c.height - 1); }
        for (var y = 0; y < c.height; y += 2) { px(0, y); px(c.width - 1, y); }
        return white / n > 0.85;
      } catch (e) { return false; }   // another site's image: the browser does not let the page read it
    }
    function check(img) {
      if (img.closest('.fig-wrap') || !whiteBorder(img)) return;
      var wrap = document.createElement('span'); wrap.className = 'fig-wrap';
      img.parentNode.insertBefore(wrap, img); wrap.appendChild(img);
      var b = document.createElement('button'); b.type = 'button'; b.className = 'fig-mode'; b.innerHTML = SUN + MOON;
      b.addEventListener('click', function (e) {
        e.preventDefault(); e.stopPropagation();    // a figure inside a link must not follow it
        try { localStorage.setItem(KEY, dark() ? 'light' : 'dark'); } catch (er) {}
        apply();
      });
      wrap.appendChild(b); figs.push(b); apply();
    }
    document.querySelectorAll('.md img').forEach(function (img) {
      if (img.complete && img.naturalWidth) check(img); else img.addEventListener('load', function () { check(img); }, { once: true });
    });
    addEventListener('storage', function (e) { if (e.key === KEY) apply(); });
    apply();
  
  }
  function rail() {         // one entry per h2; fewer than two -> no rail, and the column is centred
    var hs = [].filter.call(document.querySelectorAll('.md h2'), function (h) { return h.id; });
    if (hs.length < 2) return;
    function roman(n) { var v = [10, 9, 5, 4, 1], r = ['X', 'IX', 'V', 'IV', 'I'], o = ''; v.forEach(function (x, i) { while (n >= x) { o += r[i]; n -= x; } }); return o; }
    var nav = document.createElement('nav');
    nav.className = 'rail'; nav.setAttribute('aria-label', 'Sections'); nav.setAttribute('data-spy', ''); nav.style.setProperty('--n', hs.length);
    nav.innerHTML = '<span class="rail-track" aria-hidden="true"><span class="rail-fill"></span></span>';
    hs.forEach(function (h, i) {
      var a = document.createElement('a'); a.href = '#' + h.id;
      var b = document.createElement('b'); b.textContent = h.textContent.trim(); a.title = b.textContent;
      var s = document.createElement('span'); s.textContent = roman(i + 1);
      a.appendChild(b); a.appendChild(s); a.appendChild(document.createElement('i')); nav.appendChild(a);
    });
    document.body.classList.remove('no-rail');
    document.body.insertBefore(nav, document.body.firstChild);
  
  }

  // ---------------------------------------------------------------- the page
  var k = document.querySelector('.kicker');
  k.innerHTML = '<span>GitHub &middot; ' + USER + '/' + (file === 'README.md' ? esc(repo) : '<a class="up" href="/' + enc(repo) + '/">' + esc(repo) + '</a>/' + esc(file.replace(/\/?README\.md$/, ''))) +
    '</span><a class="repo-btn" href="' + GH + (file === 'README.md' ? '' : '/blob/HEAD/' + enc(file)) + '" title="On GitHub">Repo &rarr;</a>';
  function show(text) {
    md.innerHTML = marked.parse(text.replace(/^\uFEFF/, '').replace(/^---\n[\s\S]*?\n---\n/, ''));
    md.querySelectorAll('h1,h2,h3,h4,h5,h6').forEach(function (h) { var s = slug(h.textContent); if (!h.id) h.id = s; });
    md.querySelectorAll('li > input[type=checkbox],li > p:first-child > input[type=checkbox]').forEach(function (i) { i.closest('li').classList.add('task'); });
    links(); alerts(); maths(); colours(); diagrams(); figures(); rail();
    var h1 = md.querySelector('h1'), name = file === 'README.md' ? repo : (h1 ? h1.textContent.trim() : file) + ' · ' + repo;
    document.title = name + ' · Peilin Larry Zhong';
    script('/rail.js', function () { var r = document.querySelector('.rail'); if (r) requestAnimationFrame(function () { r.classList.remove('rail-init'); }); });
    script('/keep-scroll.js');
    var id = decodeURIComponent(location.hash.slice(1)), nav = performance.getEntriesByType('navigation')[0];
    var t = id && document.getElementById(id); if (t && !(nav && nav.type !== 'navigate')) t.scrollIntoView();
  }
  function missing(offline) {
    if (!offline) return fetch('/404.html').then(function (r) { return r.text(); }).then(function (h) { window.NO_README = true; document.open(); document.write(h); document.close(); });
    md.innerHTML = '<p>GitHub can’t be reached right now. <a href="' + GH + '">Open this README on GitHub</a>.</p>';
  }
  // Back and Forward show the text kept in this tab at once; opening or reloading the page always asks GitHub
  var KEY = 'readme:' + repo + '/' + file, nav0 = performance.getEntriesByType('navigation')[0], had = null;
  try { if (nav0 && nav0.type === 'back_forward') had = sessionStorage.getItem(KEY); } catch (e) {}
  if (had) show(had);
  else load().then(function (text) {
    if (text === null) {                                 // perhaps a folder whose address lacks its last "/"
      if (!parts.length || !/\.md$/.test(file) || /(^|\/)README\.md$/.test(file)) return missing();
      return get(RAW + enc(parts.join('/') + '/README.md'), 6000).then(function (t) { if (t === null) missing(); else location.replace(location.pathname + '/' + location.hash); });
    }
    try { sessionStorage.setItem(KEY, text); } catch (e) {}
    show(text);
  }, function () { missing(true); });
})();
