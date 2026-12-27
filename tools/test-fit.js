'use strict';
// Does the mod really expose the game's start-pose clamp, and does it move illegal start poses? (needs a window: run with FRC_HEADED=1)
//   FRC_HEADED=1 node tools/test-fit.js
const path = require('path');
const { launch } = require('./rebuilt-session');
(async () => {
  const s = await launch({ extension: path.resolve(__dirname, '..', 'mods', 'extension'), size: '1100,760', cache: false });
  try {
    await s.toMatch({ stopAt: 'setup', timeoutMs: 90000 });
    await new Promise(r => setTimeout(r, 2500));
    const out = await s.ev(`(function(){
      var g = window.__nixFit, r = window.__nixRoster || [];
      var res = { fit: typeof g, clamp: g && typeof g.clamp, box: g && typeof g.box, roster: r.length, cases: [] };
      if (!g) return JSON.stringify(res);
      var teams = [254, 1678, 10989, 484].filter(function (n) { return r.some(function (x) { return x && x.number === n; }); });
      var cases = [
        { name: 'legal spot near own wall', p: { fx: 1.2, fy: 4.0, headingDeg: 0 } },
        { name: 'outside the field', p: { fx: -1, fy: 4.0, headingDeg: 0 } },
        { name: 'inside the hub', p: { fx: 4.24, fy: 4.03, headingDeg: 0 } },
        { name: 'beyond the wall (top)', p: { fx: 1.5, fy: 99, headingDeg: 0 } },
        { name: 'far into the field', p: { fx: 8.2, fy: 4.0, headingDeg: 0 } }
      ];
      teams.forEach(function (n) {
        var sp = r.filter(function (x) { return x && x.number === n; })[0];
        ['blue', 'red'].forEach(function (al) {
          cases.forEach(function (c) {
            var o, st = null; try { var q = g.clamp(al, sp, c.p); o = { fx: +q.fx.toFixed(2), fy: +q.fy.toFixed(2), h: +q.headingDeg.toFixed(1) }; var q2 = g.clamp(al, sp, q); st = Math.abs(q2.fx - q.fx) < 0.005 && Math.abs(q2.fy - q.fy) < 0.005; } catch (e) { o = 'ERR ' + e.message; }
            res.cases.push({ team: n, alliance: al, name: c.name, in: c.p, out: o, stable: st, moved: typeof o === 'object' && (Math.abs(o.fx - c.p.fx) > 0.005 || Math.abs(o.fy - c.p.fy) > 0.005) });
          });
        });
        try { res['box_' + n] = g.box(sp, 0); } catch (e) { res['box_' + n] = 'ERR ' + e.message; }
      });
      return JSON.stringify(res);
    })()`);
    const o = JSON.parse(out);
    console.log('__nixFit:', o.fit, '| clamp:', o.clamp, '| box:', o.box, '| roster entries:', o.roster);
    for (const c of (o.cases || [])) console.log((c.stable ? 'stable ' : 'UNSTABLE ') + (c.moved ? 'MOVED ' : 'same  ') + c.team + ' ' + c.alliance + ' ' + c.name + ': ' + JSON.stringify(c.in) + ' -> ' + JSON.stringify(c.out));
    for (const k of Object.keys(o)) if (k.startsWith('box_')) console.log(k, JSON.stringify(o[k]));
    const ok = o.fit === 'object' && o.clamp === 'function' && (o.cases || []).some(c => c.moved) && !(o.cases || []).some(c => typeof c.out === 'string') && (o.cases || []).every(c => c.stable);   // a legal pose must come back unchanged (clamping twice changes nothing)
    console.log(ok ? 'RESULT: the game\'s clamp is exposed and it moves illegal poses' : 'RESULT: FAILED');
    process.exitCode = ok ? 0 : 1;
  } finally { s.close(); }
})().catch(e => { console.error(e); process.exit(1); });
