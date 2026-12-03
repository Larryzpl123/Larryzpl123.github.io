/* rail.js: the section rail on the right. On pages whose rail has data-spy, the link for the section
   currently on screen is marked as you scroll; the line fills down to the marked dot on every page. */
(function () {
  function rail() { return document.querySelector('.rail'); }
  function fill() {
    var r = rail(); if (!r) return;
    var f = r.querySelector('.rail-fill'), tr = r.querySelector('.rail-track'), cur = r.querySelector('a[aria-current] i');
    if (!f || !tr) return;
    if (!cur) { f.style.height = '0'; return; }
    var t = tr.getBoundingClientRect().top, d = cur.getBoundingClientRect();
    f.style.height = Math.max(0, d.top + d.height / 2 - t) + 'px';
  }
  function spy() {
    var r = rail(); if (!r || !r.hasAttribute('data-spy')) return fill();
    var links = [].slice.call(r.querySelectorAll('a[href^="#"]')); if (!links.length) return;
    var y = innerHeight * 0.4, cur = 0;
    links.forEach(function (a, i) { var s = document.getElementById(a.getAttribute('href').slice(1)); if (s && s.getBoundingClientRect().top <= y) cur = i; });
    // at the very bottom the last sections can never reach the 40% line: keep the one that was clicked, if it is on screen
    var atBottom = innerHeight + scrollY >= document.documentElement.scrollHeight - 2;
    if (atBottom && clicked >= 0) { var t = document.getElementById(links[clicked].getAttribute('href').slice(1)); if (t && t.getBoundingClientRect().top < innerHeight) cur = clicked; }
    links.forEach(function (a, i) { if (i === cur) a.setAttribute('aria-current', 'true'); else a.removeAttribute('aria-current'); });
    fill();
  }
  var clicked = -1;
  document.addEventListener('click', function (e) {
    var a = e.target.closest && e.target.closest('.rail a[href^="#"]'); if (!a) return;
    clicked = [].indexOf.call(document.querySelectorAll('.rail a[href^="#"]'), a);
  });
  ['wheel', 'touchstart', 'keydown'].forEach(function (ev) { addEventListener(ev, function () { clicked = -1; }, { passive: true }); });
  window.Rail = { spy: spy, fill: fill };
  addEventListener('scroll', spy, { passive: true });
  addEventListener('resize', spy);
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', spy); else spy();
})();
