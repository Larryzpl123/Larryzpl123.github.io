/* rail.js: the section rail on the right. On pages whose rail has data-spy, the link for the section
   currently on screen is marked as you scroll; the line fills down to the marked dot on every page. */
(function () {
  function rail() { return document.querySelector('.rail'); }
  function fill() {
    var r = rail(); if (!r) return;
    var f = r.querySelector('.rail-fill'), tr = r.querySelector('.rail-track'), cur = r.querySelector('a[aria-current] i');
    if (!f || !tr) return;
    var dots = r.querySelectorAll('a i');     // the line runs from the first dot to the last, which are centred on one- or two-line labels
    if (dots.length && dots[0].offsetWidth) {
      var box = r.getBoundingClientRect(), a0 = dots[0].getBoundingClientRect(), a1 = dots[dots.length - 1].getBoundingClientRect();
      tr.style.top = (a0.top + a0.height / 2 - box.top) + 'px'; tr.style.bottom = (box.bottom - a1.top - a1.height / 2) + 'px';
    }
    if (!cur) { f.style.height = '0'; return; }
    var t = tr.getBoundingClientRect().top, d = cur.getBoundingClientRect();
    f.style.height = Math.max(0, d.top + d.height / 2 - t) + 'px';
  }
  // long labels wrap in full if the rail has the height, up to four lines; with many sections fewer lines, at worst one each
  function fit() {
    var r = rail(); if (!r) return;
    var as = [].slice.call(r.querySelectorAll('a'));
    function fits() { return as.reduce(function (h, a) { return h + a.offsetHeight + 8; }, -8) <= r.clientHeight; }
    r.classList.remove('dense');
    for (var n = 4; n > 1; n--) { r.style.setProperty('--lines', n); if (fits()) return; }
    r.classList.add('dense');
  }
  function spy() {
    var r = rail(); if (!r || !r.hasAttribute('data-spy')) return fill();
    var links = [].slice.call(r.querySelectorAll('a[href^="#"]')); if (!links.length) return;
    // the marker line sits at 40% of the window; over the last screen of scrolling it slides down to the bottom edge,
    // so sections near the end of the page (which can never reach 40%) still get their turn
    var max = document.documentElement.scrollHeight - innerHeight, left = max - scrollY, zone = Math.max(1, Math.min(innerHeight * 0.6, max));
    var y = innerHeight * (0.4 + 0.6 * Math.max(0, Math.min(1, 1 - left / zone))) - 1, cur = 0;
    var tops = links.map(function (a) { var s = document.getElementById(a.getAttribute('href').slice(1)); return s ? s.getBoundingClientRect().top : null; });
    var end = document.documentElement.scrollHeight - scrollY;
    links.forEach(function (a, i) {
      var top = tops[i]; if (top == null) return;
      if (top <= y) cur = i;
      var next = tops.slice(i + 1).filter(function (t) { return t != null; })[0], bottom = next != null ? next : end;
      a.classList.toggle('inview', top < innerHeight && bottom > 0);   // part of this section is on screen: a shade lighter
    });
    // at the very bottom the last sections can never reach the 40% line: keep the one that was clicked, if it is on screen
    var atBottom = innerHeight + scrollY >= document.documentElement.scrollHeight - 2;
    if (atBottom && clicked >= 0) { var t = document.getElementById(links[clicked].getAttribute('href').slice(1)); if (t && t.getBoundingClientRect().top < innerHeight) cur = clicked; }
    links.forEach(function (a, i) { if (i === cur) a.setAttribute('aria-current', 'true'); else a.removeAttribute('aria-current'); });
    fill();
  }
  // smooth scroll for clicks on in-page links only; the page itself has no scroll-behavior:smooth, because that
  // made a reload slide from the top back to where you were
  document.addEventListener('click', function (e) {
    var a = e.target.closest && e.target.closest('a[href^="#"]'); if (!a || e.defaultPrevented || e.metaKey || e.ctrlKey) return;
    var id = a.getAttribute('href').slice(1), t = id && document.getElementById(id); if (!t) return;
    e.preventDefault(); t.scrollIntoView({ behavior: 'smooth', block: 'start' });
    if (history.pushState) history.pushState(null, '', '#' + id);
    moved = false;
  });
  // the #section stays in the address while the visitor is at that section, so the link can be copied, and goes once they
  // scroll on to another one. Only the visitor's own scrolling counts, not the smooth scroll above or the jump on arrival.
  var moved = false;
  ['wheel', 'touchmove'].forEach(function (ev) { addEventListener(ev, function () { moved = true; }, { passive: true }); });
  addEventListener('keydown', function (e) { if (/^(Arrow(Up|Down)|Page(Up|Down)|Home|End| )$/.test(e.key)) moved = true; });
  addEventListener('mousedown', function (e) { if (e.clientX >= document.documentElement.clientWidth) moved = true; });   // the scroll bar
  function dropHash() {
    var id = location.hash.slice(1), t = moved && id && document.getElementById(id); if (!t) return;   // lab.html's #demo?settings never match
    // still there: part of it is on screen. A rail section runs to the next one's heading (a README's target is only the heading)
    var r = rail(), ls = r ? [].slice.call(r.querySelectorAll('a[href^="#"]')) : [], k = ls.map(function (x) { return x.getAttribute('href'); }).indexOf('#' + id);
    var b = t.getBoundingClientRect(), next = k >= 0 && ls[k + 1] && document.getElementById(ls[k + 1].getAttribute('href').slice(1));
    var end = next ? next.getBoundingClientRect().top : k >= 0 ? innerHeight : b.bottom;
    if (b.top < innerHeight && end > 0) return;
    try { history.replaceState(history.state, '', location.pathname + location.search); } catch (e) {}
  }
  var clicked = -1;
  document.addEventListener('click', function (e) {
    var a = e.target.closest && e.target.closest('.rail a[href^="#"]'); if (!a) return;
    clicked = [].indexOf.call(document.querySelectorAll('.rail a[href^="#"]'), a);
  });
  ['wheel', 'touchstart', 'keydown'].forEach(function (ev) { addEventListener(ev, function () { clicked = -1; }, { passive: true }); });
  // narrow screens: one button opens the rail as a panel; picking a link (or tapping elsewhere) closes it
  var btn = null;
  function setupButton() {
    var r = rail(); if (!r || btn) return;
    btn = document.createElement('button'); btn.type = 'button'; btn.className = 'rail-btn';
    btn.setAttribute('aria-expanded', 'false'); btn.innerHTML = '&#9776; ' + (r.getAttribute('aria-label') || 'Sections');
    document.body.appendChild(btn);
    function close() { r.classList.remove('open'); btn.setAttribute('aria-expanded', 'false'); }
    btn.addEventListener('click', function (e) { e.stopPropagation(); var on = !r.classList.contains('open'); r.classList.toggle('open', on); btn.setAttribute('aria-expanded', String(on)); });
    r.addEventListener('click', function (e) { if (e.target.closest('a')) setTimeout(close, 0); });
    document.addEventListener('click', function (e) { if (!e.target.closest('.rail') && e.target !== btn) close(); });
    addEventListener('keydown', function (e) { if (e.key === 'Escape') close(); });
  }
  function showButton() { var r = rail(); if (btn && r) btn.hidden = !r.querySelector('a'); }
  window.Rail = { spy: function () { fit(); spy(); showButton(); }, fill: fill };
  // the button beside the theme toggle hides the rail and centres the page, or brings the rail back;
  // the choice is kept in localStorage, so every page (and every open tab) follows it
  var tog = document.querySelector('.rail-toggle'), root = document.documentElement;
  function railLabel() {
    if (!tog) return;
    var t = root.getAttribute('data-rail') === 'off' ? 'Show section rail' : 'Hide section rail';
    tog.title = t; tog.setAttribute('aria-label', t);
  }
  function setRail(off) { if (off) root.setAttribute('data-rail', 'off'); else root.removeAttribute('data-rail'); railLabel(); spy(); }
  if (tog) tog.addEventListener('click', function () {
    var off = root.getAttribute('data-rail') !== 'off';
    setRail(off); try { localStorage.setItem('rail', off ? 'off' : 'on'); } catch (e) {}
  });
  addEventListener('storage', function (e) { if (e.key === 'rail') setRail(e.newValue === 'off'); });
  railLabel();
  addEventListener('scroll', function () { spy(); dropHash(); }, { passive: true });
  addEventListener('resize', function () { fit(); spy(); });
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(function () { fit(); spy(); });
  function start() { setupButton(); showButton(); fit(); spy(); }
  // this script sits at the end of <body>, so the rail already exists: mark it now, before the first paint,
  // with transitions off; mark it again once the browser has restored the scroll position on reload
  var r0 = rail(); if (r0) r0.classList.add('rail-init');
  start();
  function settle() { spy(); requestAnimationFrame(function () { requestAnimationFrame(function () { var r = rail(); if (r) r.classList.remove('rail-init'); }); }); }
  addEventListener('load', settle);
  addEventListener('pageshow', spy);
})();
