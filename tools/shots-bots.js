'use strict';
// Takes the site/README screenshots that show the mod's newer features (bots panel, 3 v 3 setup map, a match with bots), straight from the
// live game with the mod's guard.js injected. Headless; nothing opens on screen.
// guard.js alone has no extension bridge, so custom-robot models cannot load and the status pill may say "error": the pill is hidden before
// every shot (the real extension shows "Mods loaded successfully").
//   node tools/shots-bots.js [outDir]        (default: cache/shots)
const fs = require('fs'), path = require('path');
const { launch } = require('./rebuilt-session');
const sleep = ms => new Promise(r => setTimeout(r, ms));
const EXT = path.join(__dirname, '..', 'mods', 'extension');
const out = process.argv[2] || path.join(__dirname, '..', 'cache', 'shots');
const HIDE = `(function(){ [].slice.call(document.querySelectorAll('div,button,span')).forEach(function(e){ if(/MODS (ERROR|LOADED)/i.test(e.textContent||'') && e.textContent.length<80){ var p=e; while(p.parentElement && p.parentElement!==document.body && getComputedStyle(p).position!=='fixed') p=p.parentElement; p.style.display='none'; } }); })()`;
(async () => {
  fs.mkdirSync(out, { recursive: true });
  const s = await launch({ size: '1400,800', cache: false });
  const shot = async n => { await s.ev(HIDE).catch(() => { }); await s.shot(path.join(out, n)); };
  try {
    await s.send('Page.addScriptToEvaluateOnNewDocument', { source: fs.readFileSync(path.join(EXT, 'guard.js'), 'utf8') });
    await s.goHome(); await sleep(1500);
    await s.ev('localStorage.setItem("nixBots",JSON.stringify({on:true,mine:[254,1678],theirs:[1323,971,2910],pos:{},diff:{}}))');
    await s.goHome(); await sleep(2500);
    await s.ev('__rb.click("^single.?player$")'); await sleep(4500);
    await shot('bots-setup.png');
    console.log('bots button:', JSON.stringify(await s.ev('__rb.click("^bots")').catch(e => 'err ' + e.message))); await sleep(1500);
    await shot('bots-panel.png');
    await s.goHome(); await sleep(2500);
    const m = await s.toMatch({ timeoutMs: 90000 }); console.log('match started:', m.ok);
    await sleep(9000); await shot('bots-match.png');   // past the countdown, robots moving
    await sleep(5000); await shot('bots-match2.png');
  } finally { s.close(); }
  console.log('saved to', out, fs.readdirSync(out).join(', '));
})().catch(e => { console.error(e); process.exit(1); });
