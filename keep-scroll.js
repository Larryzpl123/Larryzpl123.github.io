// Reload and Back keep the reading position.
// The browser puts the scroll back before the web fonts (and, on the paper pages, the PDF pages) have
// loaded, while the page is still shorter than it will be, so it paints the top of the page first or
// stops short of where the visitor was. This saves the position when the page is left, puts it back
// before the first paint, and holds it while the page grows, until the visitor scrolls or 4 s pass.
(function () {
  var KEY = 'scroll:' + location.pathname;
  addEventListener('pagehide', function () {
    try {
      var h = document.documentElement.scrollHeight;
      sessionStorage.setItem(KEY, JSON.stringify({ y: scrollY, bottom: scrollY + innerHeight >= h - 2 }));
    } catch (e) {}
  });

  var nav = performance.getEntriesByType ? performance.getEntriesByType('navigation')[0] : null;
  if (!nav || (nav.type !== 'reload' && nav.type !== 'back_forward')) return;
  if (location.hash || !('scrollRestoration' in history)) return;   // a #link decides the position itself
  var s = null;
  try { s = JSON.parse(sessionStorage.getItem(KEY)); } catch (e) {}
  if (!s || typeof s.y !== 'number') return;

  history.scrollRestoration = 'manual';
  var stop = false, t0 = Date.now();
  ['wheel', 'touchstart', 'keydown', 'mousedown'].forEach(function (e) {
    addEventListener(e, function () { stop = true; }, { passive: true, capture: true });
  });
  (function hold() {
    if (stop) return;
    scrollTo(0, s.bottom ? document.documentElement.scrollHeight : s.y);
    if (Date.now() - t0 < 4000) requestAnimationFrame(hold);
  })();
})();
