/* pdfview.js: shows a PDF inside a page of the site (the CV and the essays use it).
   The PDF is drawn page by page at the width of the column, with the PDF's text laid invisibly over each
   page so it can be selected and copied, and its links kept clickable. Headings found in the PDF become
   the links of the section rail on the right. If pdf.js cannot load, the browser's own viewer is used.

   <div id="pdfPages" data-pdf="/cv.pdf" data-name="CV" data-heads="caps" data-prefix="cv" data-title="...">
     data-heads="caps"  headings are all-caps lines in the larger type (the CV)
     data-heads="bold"  headings are lines set entirely in a bold font (essays and papers)  */
(function () {
  var box = document.getElementById('pdfPages');
  if (!box) return;
  var src = box.getAttribute('data-pdf'), name = box.getAttribute('data-name') || 'Document';
  var mode = box.getAttribute('data-heads') || 'bold', prefix = box.getAttribute('data-prefix') || 's';
  var norm = function (s) { return s.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim(); };
  var title = norm(box.getAttribute('data-title') || '');
  var doc = null, lastW = 0, jumped = false, gen = 0;   // gen: only the newest draw may replace the pages
  function fallback() {
    box.innerHTML = '<div class="pdf-frame"><iframe src="' + src + '" title="' + name + ' (PDF)"></iframe></div>';
    var b = document.querySelector('.pdf-mode'); if (b) b.hidden = true;   // the browser's own viewer has its own colours
  }
  if (!window.pdfjsLib) return fallback();
  pdfjsLib.GlobalWorkerOptions.workerSrc = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js';

  // the CV: all-caps lines at or above the median type size; the label is the first word
  function capsHeads(tc, v, i, add) {
    var sizes = tc.items.map(function (t) { return Math.abs(t.transform[0]); }).sort(function (a, b) { return a - b; });
    var med = sizes[Math.floor(sizes.length / 2)] || 0;
    tc.items.forEach(function (t) {
      var s = t.str.trim();
      if (s.length < 5 || !/^[A-Z][A-Z &]+$/.test(s) || Math.abs(t.transform[0]) < med) return;
      var w = s.split(' ')[0];
      add(s, w.charAt(0) + w.slice(1).toLowerCase(), 1 - (t.transform[5] + Math.abs(t.transform[0])) / v.height);
    });
  }
  // essays: a line (items on one baseline) whose text is all in a bold font; not the title itself
  function boldHeads(tc, v, pg, add) {
    var lines = [];
    tc.items.forEach(function (t) {
      if (!t.str.trim()) return;
      var y = t.transform[5], l = lines.filter(function (x) { return Math.abs(x.y - y) < 1.5; })[0];
      if (!l) { l = { y: y, size: Math.abs(t.transform[0]), items: [] }; lines.push(l); }
      l.items.push(t);
    });
    // a heading is a short line; a bold sentence inside a paragraph runs (nearly) the full width of the text block
    var extent = function (l) {
      var x0 = Math.min.apply(null, l.items.map(function (t) { return t.transform[4]; }));
      var x1 = Math.max.apply(null, l.items.map(function (t) { return t.transform[4] + t.width; }));
      return x1 - x0;
    };
    var full = Math.max.apply(null, lines.map(extent).concat([1]));
    lines.forEach(function (l) {
      if (extent(l) > 0.8 * full) return;
      var bold = l.items.every(function (t) {
        var f = pg.commonObjs.has(t.fontName) ? pg.commonObjs.get(t.fontName) : null;
        return f && (f.bold || /bold|black|heavy/i.test(f.name || ''));
      });
      if (!bold) return;
      l.items.sort(function (a, b) { return a.transform[4] - b.transform[4]; });
      var s = l.items.map(function (t) { return t.str; }).join('').replace(/\s+/g, ' ').trim();
      var n = norm(s);
      if (s.length < 3 || s.length > 90 || !/[a-z]/i.test(s) || (n.length > 6 && title.indexOf(n) >= 0)) return;
      var label = s.replace(/[:.]$/, '');
      add(s, label, 1 - (l.y + l.size) / v.height);
    });
  }

  // Page colours. In the dark theme the pages are drawn in the site's colours (light text on the raised background)
  // instead of as a white sheet; the button beside "Open in new tab" switches the pages alone between the two, for
  // readers who want a white page in the dark theme (or the reverse). That choice is kept in localStorage.
  var KEY = 'pdf-theme', modeBtn = document.querySelector('.pdf-mode'), shownMode = null;
  function pdfMode() {
    var s = null; try { s = localStorage.getItem(KEY); } catch (e) {}
    if (s === 'light' || s === 'dark') return s;
    return document.documentElement.getAttribute('data-theme') === 'light' ? 'light' : 'dark';
  }
  function applyMode() {
    var m = pdfMode();
    box.classList.toggle('pdf-dark', m === 'dark');
    if (modeBtn) {
      var t = m === 'dark' ? 'Show the pages in light colours' : 'Show the pages in dark colours';
      modeBtn.setAttribute('data-mode', m); modeBtn.title = t; modeBtn.setAttribute('aria-label', t);
    }
    return m;
  }
  function pageColors() {
    if (pdfMode() !== 'dark') return null;
    var cs = getComputedStyle(document.documentElement);
    return { background: cs.getPropertyValue('--bg-elev').trim() || '#161B22', foreground: cs.getPropertyValue('--ink').trim() || '#E6EDF3' };
  }
  // pdf.js recolours images too, so in dark colours each picture is copied back from a normal rendering of the page:
  // its place on the page is found by following the drawing operations' transforms up to each image.
  function imageRects(ol, vp) {
    var O = pdfjsLib.OPS, U = pdfjsLib.Util, m = [1, 0, 0, 1, 0, 0], st = [], out = [], img = {};
    [O.paintImageXObject, O.paintInlineImageXObject, O.paintImageXObjectRepeat, O.paintJpegXObject].forEach(function (k) { if (k !== undefined) img[k] = 1; });
    for (var i = 0; i < ol.fnArray.length; i++) {
      var f = ol.fnArray[i], a = ol.argsArray[i];
      if (f === O.save) st.push(m.slice());
      else if (f === O.restore) m = st.pop() || m;
      else if (f === O.transform) m = U.transform(m, a);
      else if (f === O.paintFormXObjectBegin) { st.push(m.slice()); if (a && a[0]) m = U.transform(m, a[0]); }
      else if (f === O.paintFormXObjectEnd) m = st.pop() || m;
      else if (img[f]) {
        var t = U.transform(vp.transform, m);
        var pts = [[0, 0], [1, 0], [0, 1], [1, 1]].map(function (p) { return U.applyTransform(p, t); });
        var xs = pts.map(function (p) { return p[0]; }), ys = pts.map(function (p) { return p[1]; });
        out.push([Math.min.apply(null, xs), Math.min.apply(null, ys), Math.max.apply(null, xs), Math.max.apply(null, ys)]);
      }
    }
    return out;
  }
  function renderPage(pg, c, vp, colors) {
    var plainParams = { canvasContext: c.getContext('2d'), viewport: vp };
    if (!colors) return pg.render(plainParams).promise;
    return pg.getOperatorList().then(function (ol) { return imageRects(ol, vp); }, function () { return []; }).then(function (rects) {
      var main = pg.render({ canvasContext: c.getContext('2d'), viewport: vp, pageColors: colors }).promise;
      if (!rects.length) return main;
      var o = document.createElement('canvas'); o.width = c.width; o.height = c.height;
      var plain = pg.render({ canvasContext: o.getContext('2d'), viewport: vp }).promise;
      return Promise.all([main, plain]).then(function () {
        var ctx = c.getContext('2d');
        rects.forEach(function (r) {
          var x = Math.max(0, Math.floor(r[0])), y = Math.max(0, Math.floor(r[1]));
          var x2 = Math.min(c.width, Math.ceil(r[2])), y2 = Math.min(c.height, Math.ceil(r[3]));
          if (x2 > x && y2 > y) ctx.drawImage(o, x, y, x2 - x, y2 - y, x, y, x2 - x, y2 - y);
        });
      });
    });
  }

  function draw() {
    var w = box.clientWidth; if (!doc || Math.abs(w - lastW) < 2) return; lastW = w;
    var colors = pageColors(), my = ++gen; shownMode = applyMode();
    var dpr = Math.min(window.devicePixelRatio || 1, 3), jobs = [];
    for (var n = 1; n <= doc.numPages; n++) jobs.push(doc.getPage(n));
    Promise.all(jobs).then(function (pages) {
      var frag = document.createDocumentFragment(), heads = [];
      return Promise.all(pages.map(function (pg, i) {
        var v = pg.getViewport({ scale: 1 }), vp = pg.getViewport({ scale: w / v.width * dpr });
        var wrap = document.createElement('div'); wrap.className = 'pdf-page';
        var c = document.createElement('canvas'); c.width = Math.round(vp.width); c.height = Math.round(vp.height);
        c.setAttribute('role', 'img'); c.setAttribute('aria-label', name + ' page ' + (i + 1));
        wrap.appendChild(c); frag.appendChild(wrap);
        // selectable text: pdf.js lays the page's text, invisible, exactly over the drawn page
        var css = pg.getViewport({ scale: w / v.width });
        var tl = document.createElement('div'); tl.className = 'textLayer';
        tl.style.setProperty('--scale-factor', css.scale); wrap.appendChild(tl);
        var text = pg.getTextContent();
        var tlp = text.then(function (tc) {
          return pdfjsLib.renderTextLayer({ textContentSource: tc, container: tl, viewport: css, textDivs: [] }).promise;
        }).catch(function () {});
        // keep the PDF's links clickable: one transparent link over each link area, placed in % of the page
        pg.getAnnotations().then(function (anns) {
          anns.forEach(function (a) {
            if (a.subtype !== 'Link' || !a.url) return;
            var r = v.convertToViewportRectangle(a.rect), x = Math.min(r[0], r[2]), y = Math.min(r[1], r[3]);
            var l = document.createElement('a'); l.href = a.url; l.target = '_blank'; l.rel = 'noopener'; l.title = a.url;
            l.style.left = 100 * x / v.width + '%'; l.style.top = 100 * y / v.height + '%';
            l.style.width = 100 * Math.abs(r[2] - r[0]) / v.width + '%'; l.style.height = 100 * Math.abs(r[3] - r[1]) / v.height + '%';
            wrap.appendChild(l);
          });
        });
        function add(text, label, top) {
          var id = prefix + '-' + norm(text).replace(/ /g, '-');
          var mark = document.createElement('span'); mark.className = 'pdf-anchor'; mark.style.top = 100 * top + '%';
          wrap.appendChild(mark);
          heads.push({ id: id, label: label, page: i, top: top, mark: mark });
        }
        var render = renderPage(pg, c, vp, colors);
        // the fonts are known once the page is drawn, so bold headings are read after rendering
        var hp = Promise.all([text, render]).then(function (r) {
          if (mode === 'caps') capsHeads(r[0], v, i, add); else boldHeads(r[0], v, pg, add);
        });
        return Promise.all([render, hp, tlp]);
      })).then(function () {
        if (my !== gen) return;
        box.innerHTML = ''; box.appendChild(frag);
        var rail = document.querySelector('.rail'), R = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI', 'XII', 'XIII', 'XIV', 'XV', 'XVI', 'XVII', 'XVIII', 'XIX', 'XX'];
        heads.sort(function (a, b) { return a.page - b.page || a.top - b.top; });
        var seen = {};
        heads.forEach(function (h) { var id = h.id, k = 2; while (seen[id]) id = h.id + '-' + k++; seen[id] = 1; h.id = id; h.mark.id = id; });
        if (rail && heads.length) {
          rail.querySelectorAll('a').forEach(function (a) { a.remove(); });
          rail.style.setProperty('--n', heads.length);
          rail.insertAdjacentHTML('beforeend', heads.map(function (h, k) {
            var esc = h.label.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;');
            return '<a href="#' + h.id + '" title="' + esc + '"><b>' + esc + '</b><span>' + (R[k] || k + 1) + '</span><i></i></a>';
          }).join(''));
          if (window.Rail) Rail.spy();
        }
        if (!jumped && location.hash) { var t = document.getElementById(location.hash.slice(1)); if (t) t.scrollIntoView(); }
        jumped = true;
      });
    }).catch(fallback);
  }
  pdfjsLib.getDocument(src).promise.then(function (d) { doc = d; draw(); }).catch(fallback);
  var t; addEventListener('resize', function () { clearTimeout(t); t = setTimeout(draw, 200); });
  // redraw when the page colours change: the site theme switched (and no choice of the pages' own), the pages' button,
  // or the choice made in another tab
  function recolour() { if (pdfMode() !== shownMode) { lastW = 0; draw(); } }
  new MutationObserver(recolour).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
  addEventListener('storage', function (e) { if (e.key === KEY) recolour(); });
  if (modeBtn) modeBtn.addEventListener('click', function () {
    try { localStorage.setItem(KEY, pdfMode() === 'dark' ? 'light' : 'dark'); } catch (e) {}
    recolour();
  });
  applyMode();
})();
