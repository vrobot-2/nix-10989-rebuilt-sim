// FRS Mods cursor: hides the system pointer on mouse devices and draws a small dot plus a square that
// follows the mouse, snaps onto whatever you can click or press (buttons, links, cards, chips, pictures),
// turns into a plain yellow I-beam over lines of text (not animated), and presses in on click. Touch devices and "reduce motion" keep the normal pointer.
(function () {
  if (!matchMedia('(hover:hover) and (pointer:fine)').matches) return;
  var reduce = matchMedia('(prefers-reduced-motion:reduce)').matches;
  var css = document.createElement('style');
  css.textContent =
    'html.cu,html.cu *{cursor:none!important}' +
    '.ring{display:none!important}' +
    '.cu-d,.cu-s{position:fixed;left:0;top:0;z-index:2147483000;pointer-events:none;opacity:0;transition:opacity .25s}' +
    '.cu-d{width:7px;height:7px;margin:-3.5px 0 0 -3.5px;background:#facc15;border-radius:50%;box-shadow:0 0 0 2px rgba(12,12,13,.55)}' +
    '.cu-s{border:1.5px solid #facc15;transition:opacity .8s,background .5s,border-color .6s,transform .12s,border-radius 1.1s cubic-bezier(.16,1,.3,1);will-change:transform,width,height}' +
    '::selection{background:#facc15;color:#0c0c0d}' +
    '.cu-s.focus{border-radius:50%;border-color:rgba(250,204,21,.5);background:rgba(250,204,21,.03)}' +
    '.cu-on .cu-s.focus{opacity:.55}' +
    '.cu-s.snap{background:rgba(250,204,21,.07)}' +
    '.cu-s.glass{border-color:rgba(255,255,255,.35);background:radial-gradient(rgba(255,255,255,.6) 1px,transparent 1.5px) 0 0/12px 12px,linear-gradient(135deg,rgba(255,255,255,.16),rgba(255,255,255,.04));-webkit-backdrop-filter:blur(12px) saturate(1.6) brightness(1.15);backdrop-filter:blur(12px) saturate(1.6) brightness(1.15);box-shadow:inset 0 0 30px rgba(255,255,255,.1),0 12px 40px rgba(0,0,0,.35)}' +
    '.cu-s{box-sizing:border-box}.cu-s.caret{background:#facc15;border-color:#facc15;border-radius:1px}' +
    '.cu-text .cu-d{opacity:0!important;transition:opacity .12s}' +
    '.cu-s.press{transform-origin:50% 50%}' +
    '.cu-on .cu-d,.cu-on .cu-s{opacity:1}';
  document.head.appendChild(css);
  var d = document.createElement('div'), s = document.createElement('div');
  d.className = 'cu-d'; s.className = 'cu-s'; d.setAttribute('aria-hidden', 'true'); s.setAttribute('aria-hidden', 'true');
  document.body.appendChild(s); document.body.appendChild(d);
  var root = document.documentElement; root.classList.add('cu');

  var SNAP = 'a,button,[role=button],summary,select,input,.cmd,.more,.bot';
  var mx = -200, my = -200, x = -200, y = -200, w = 30, h = 30, tw = 30, th = 30, tx = -200, ty = -200;
  var target = null, mode = 'free', down = false, seen = false, raf = 0;

  function pad(el) { return 6; }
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
    }
    else if (mode === 'focus') { tw = th = 340; tx = mx; ty = my; }
    else if (mode === 'glass') { tw = th = 210; tx = mx; ty = my; }
    else if (mode === 'text') { tw = Math.max(1.5, Math.min(3, hlr ? hlr.height / 12 : 2)); th = hlr ? Math.max(12, Math.min(72, hlr.height)) : 20; tx = mx; ty = my; }
    else { tw = th = down ? 22 : 30; tx = mx; ty = my; }
  }
  function frame() {
    aim();
    var k = reduce ? 1 : (mode === 'snap' ? .28 : mode === 'focus' || s.classList.contains('focus') ? .09 : .24);
    x += (tx - x) * k; y += (ty - y) * k; w += (tw - w) * k; h += (th - h) * k;
    s.style.width = w.toFixed(1) + 'px'; s.style.height = h.toFixed(1) + 'px';
    s.style.transform = 'translate(' + (x - w / 2).toFixed(1) + 'px,' + (y - h / 2).toFixed(1) + 'px)' + (down ? (mode === 'snap' ? ' scale(.94)' : ' scale(.8)') : '');
    if (mode === 'glass' && target) { var gr = target.getBoundingClientRect(), gx = x - w / 2, gy = y - h / 2; s.style.clipPath = 'inset(' + Math.max(0, gr.top - gy) + 'px ' + Math.max(0, gx + w - gr.right) + 'px ' + Math.max(0, gy + h - gr.bottom) + 'px ' + Math.max(0, gr.left - gx) + 'px)'; } else s.style.clipPath = '';
    d.style.transform = 'translate(' + mx + 'px,' + my + 'px)' + (down ? ' scale(.6)' : '');
    var moving = Math.abs(tx - x) > .2 || Math.abs(ty - y) > .2 || Math.abs(tw - w) > .2 || Math.abs(th - h) > .2;
    raf = (moving || mode === 'snap' || mode === 'glass' || mode === 'focus') ? requestAnimationFrame(frame) : 0;
  }
  function kick() { if (!raf) raf = requestAnimationFrame(frame); }
  function classify(el) {
    var prev = target; target = null; mode = 'free';
    if (!el || !el.closest) return;
    var gi = el.closest('[data-glass]'); if (gi) { target = gi; mode = 'glass'; return; }
    var t = el.closest(SNAP);
    if (t) { target = t; mode = 'snap'; return; }
    // small grace so crossing the gap between two neighbouring controls does not drop the square back to free and re-snap
    if (prev && document.contains(prev)) { var pr = prev.getBoundingClientRect(); if (mx > pr.left - 14 && mx < pr.right + 14 && my > pr.top - 14 && my < pr.bottom + 14 && !(el.closest && el.closest('p,h1,h2,h3,li,span,b,.meta'))) { target = prev; mode = 'snap'; return; } }
    if (el.closest('.shot,.card img')) { mode = 'focus'; return; }
    var lq = lineAt(mx, my); if (lq) { mode = 'text'; hlr = lq; }
  }
  addEventListener('pointermove', function (e) {
    if (e.pointerType === 'touch') return;
    mx = e.clientX; my = e.clientY;
    if (!seen) { seen = true; x = mx; y = my; root.classList.add('cu-on'); }
    var before = target; classify(e.target);
    if (mode === 'snap' && target !== before) { aim(); if (Math.hypot(tx - x, ty - y) > 120 || Math.abs(tw - w) > 160) { x = tx; y = ty; w = tw; h = th; } }
    s.classList.toggle('snap', mode === 'snap'); root.classList.toggle('cu-text', mode === 'text'); s.classList.toggle('caret', mode === 'text'); s.classList.toggle('glass', mode === 'glass'); s.classList.toggle('focus', mode === 'focus');
    kick();
  }, { passive: true });
  function burst(px, py, snap) {
    if (reduce) return;
    if (!snap && mode !== 'focus') { var sq = document.createElement('div'); sq.setAttribute('aria-hidden', 'true'); sq.style.cssText = 'position:fixed;left:0;top:0;pointer-events:none;z-index:2147483002;width:26px;height:26px;margin:-13px 0 0 -13px;border:1.5px solid #facc15;'; document.body.appendChild(sq); var q = sq.animate([{ transform: 'translate(' + px + 'px,' + py + 'px) rotate(0deg) scale(.4)', opacity: .9 }, { transform: 'translate(' + px + 'px,' + py + 'px) rotate(135deg) scale(4.2)', opacity: 0 }], { duration: 900, easing: 'cubic-bezier(.16,1,.3,1)' }); q.onfinish = function () { sq.remove(); }; setTimeout(function () { sq.remove(); }, 1500); return; }
    function mk(css) { var e = document.createElement('div'); e.setAttribute('aria-hidden', 'true'); e.style.cssText = 'position:fixed;left:0;top:0;pointer-events:none;z-index:2147483002;border-radius:50%;' + css; document.body.appendChild(e); return e; }
    var ring = mk('width:20px;height:20px;margin:-10px 0 0 -10px;border:2px solid #facc15;');
    var a = ring.animate([{ transform: 'translate(' + px + 'px,' + py + 'px) scale(.3)', opacity: .95 }, { transform: 'translate(' + px + 'px,' + py + 'px) scale(' + (snap ? 3.6 : 4.6) + ')', opacity: 0 }], { duration: 520, easing: 'cubic-bezier(.16,1,.3,1)' });
    a.onfinish = function () { ring.remove(); }; setTimeout(function () { ring.remove(); }, 1500);
    for (var i = 0; i < 7; i++) {
      var ang = Math.random() * 6.283 + i, dist = 22 + Math.random() * 26, sz = 2 + Math.random() * 2.5;
      var p = mk('width:' + sz + 'px;height:' + sz + 'px;margin:' + (-sz / 2) + 'px 0 0 ' + (-sz / 2) + 'px;background:#facc15;');
      var b = p.animate([{ transform: 'translate(' + px + 'px,' + py + 'px) scale(1)', opacity: 1 }, { transform: 'translate(' + (px + Math.cos(ang) * dist) + 'px,' + (py + Math.sin(ang) * dist) + 'px) scale(0)', opacity: 0 }], { duration: 420 + Math.random() * 160, easing: 'cubic-bezier(.1,.7,.2,1)' });
      b.onfinish = (function (el) { return function () { el.remove(); }; })(p); setTimeout((function (el) { return function () { el.remove(); }; })(p), 1500);
    }
  }
  addEventListener('pointerdown', function (e) { if (e.pointerType === 'touch') return; down = true; burst(e.clientX, e.clientY, mode === 'snap'); kick(); });
  addEventListener('pointerup', function () { down = false; if (!reduce) s.animate([{ filter: 'brightness(1.8)' }, { filter: 'brightness(1)' }], { duration: 260, easing: 'ease-out' }); kick(); });
  addEventListener('scroll', function () { if (mx > -100) { classify(document.elementFromPoint(mx, my)); root.classList.toggle('cu-text', mode === 'text'); s.classList.toggle('caret', mode === 'text'); s.classList.toggle('glass', mode === 'glass'); s.classList.toggle('focus', mode === 'focus'); s.classList.toggle('snap', mode === 'snap'); kick(); } }, { passive: true });
  document.addEventListener('pointerleave', function () { root.classList.remove('cu-on'); seen = false; });
  document.addEventListener('pointerenter', function () { root.classList.add('cu-on'); });
})();
