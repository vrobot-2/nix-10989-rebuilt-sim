// FRS Mods cursor: hides the system pointer on mouse devices and draws a small dot plus a square that
// follows the mouse, snaps onto whatever you can click or press (buttons, links, cards, chips, pictures),
// turns into a yellow highlighter over lines of text, and presses in on click. Touch devices and "reduce motion" keep the normal pointer.
(function () {
  if (!matchMedia('(hover:hover) and (pointer:fine)').matches) return;
  var reduce = matchMedia('(prefers-reduced-motion:reduce)').matches;
  var css = document.createElement('style');
  css.textContent =
    'html.cu,html.cu *{cursor:none!important}' +
    '.ring{display:none!important}' +
    '.cu-d,.cu-s{position:fixed;left:0;top:0;z-index:2147483000;pointer-events:none;opacity:0;transition:opacity .25s}' +
    '.cu-d{width:7px;height:7px;margin:-3.5px 0 0 -3.5px;background:#facc15;border-radius:50%;box-shadow:0 0 0 2px rgba(12,12,13,.55)}' +
    '.cu-s{border:1.5px solid #facc15;transition:opacity .25s,background .2s,border-color .2s,transform .12s;will-change:transform,width,height}' +
    '::selection{background:#facc15;color:#0c0c0d}' +
    '.cu-s.snap{background:rgba(250,204,21,.07)}' +
    '.cu-s.hl{background:rgba(250,204,21,.38);border-color:transparent}' +
    '.cu-s.press{transform-origin:50% 50%}' +
    '.cu-on .cu-d,.cu-on .cu-s{opacity:1}';
  document.head.appendChild(css);
  var d = document.createElement('div'), s = document.createElement('div');
  d.className = 'cu-d'; s.className = 'cu-s'; d.setAttribute('aria-hidden', 'true'); s.setAttribute('aria-hidden', 'true');
  document.body.appendChild(s); document.body.appendChild(d);
  var root = document.documentElement; root.classList.add('cu');

  var SNAP = 'a,button,[role=button],summary,select,input,.cmd,.more,.bot,img.shot,.hlogo,.card img';
  var mx = -200, my = -200, x = -200, y = -200, w = 30, h = 30, tw = 30, th = 30, tx = -200, ty = -200;
  var target = null, mode = 'free', down = false, seen = false, raf = 0;

  function pad(el) { return el.matches('img.shot,.card img') ? 0 : 6; }
  var hlr = null;
  function lineAt(px, py) {
    var node = null;
    if (document.caretPositionFromPoint) { var cp = document.caretPositionFromPoint(px, py); node = cp && cp.offsetNode; }
    else if (document.caretRangeFromPoint) { var cr = document.caretRangeFromPoint(px, py); node = cr && cr.startContainer; }
    if (!node || node.nodeType !== 3 || !/\S/.test(node.nodeValue)) return null;
    var rg = document.createRange(); rg.selectNodeContents(node); var rs = rg.getClientRects();
    for (var i = 0; i < rs.length; i++) { var q = rs[i]; if (py >= q.top - 1 && py <= q.bottom + 1 && px >= q.left - 6 && px <= q.right + 6 && q.width > 4) return q; }
    return null;
  }
  function aim() {
    if (mode === 'snap' && target && document.contains(target)) {
      var r = target.getBoundingClientRect(), p = pad(target);
      tw = r.width + p * 2; th = r.height + p * 2; tx = r.left - p + tw / 2; ty = r.top - p + th / 2;
    } else if (mode === 'hl' && hlr) { tw = hlr.width + 8; th = hlr.height + 2; tx = hlr.left - 4 + tw / 2; ty = hlr.top - 1 + th / 2; }
    else { tw = th = down ? 22 : 30; tx = mx; ty = my; }
  }
  function frame() {
    aim();
    var k = reduce ? 1 : (mode === 'snap' ? .28 : .24);
    x += (tx - x) * k; y += (ty - y) * k; w += (tw - w) * k; h += (th - h) * k;
    s.style.width = w.toFixed(1) + 'px'; s.style.height = h.toFixed(1) + 'px';
    s.style.transform = 'translate(' + (x - w / 2).toFixed(1) + 'px,' + (y - h / 2).toFixed(1) + 'px)' + (down && mode === 'snap' ? ' scale(.985)' : '');
    d.style.transform = 'translate(' + mx + 'px,' + my + 'px)' + (down ? ' scale(.6)' : '');
    var moving = Math.abs(tx - x) > .2 || Math.abs(ty - y) > .2 || Math.abs(tw - w) > .2 || Math.abs(th - h) > .2;
    raf = (moving || mode === 'snap' || mode === 'hl') ? requestAnimationFrame(frame) : 0;
  }
  function kick() { if (!raf) raf = requestAnimationFrame(frame); }
  function classify(el) {
    target = null; mode = 'free';
    if (!el || !el.closest) return;
    var t = el.closest(SNAP);
    if (t) { target = t; mode = 'snap'; return; }
    var q = lineAt(mx, my); if (q) { hlr = q; mode = 'hl'; }
  }
  addEventListener('pointermove', function (e) {
    if (e.pointerType === 'touch') return;
    mx = e.clientX; my = e.clientY;
    if (!seen) { seen = true; x = mx; y = my; root.classList.add('cu-on'); }
    classify(e.target);
    s.classList.toggle('snap', mode === 'snap'); s.classList.toggle('hl', mode === 'hl');
    kick();
  }, { passive: true });
  addEventListener('pointerdown', function () { down = true; kick(); });
  addEventListener('pointerup', function () { down = false; kick(); });
  addEventListener('scroll', function () { if (mode === 'snap') { kick(); } else if (mx > -100) { classify(document.elementFromPoint(mx, my)); s.classList.toggle('hl', mode === 'hl'); s.classList.toggle('snap', mode === 'snap'); kick(); } }, { passive: true });
  document.addEventListener('pointerleave', function () { root.classList.remove('cu-on'); seen = false; });
  document.addEventListener('pointerenter', function () { root.classList.add('cu-on'); });
})();
