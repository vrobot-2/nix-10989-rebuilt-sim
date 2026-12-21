'use strict';
// Daily game-update check, run from this PC (a scheduled task at logon). Replaces the GitHub Actions watcher, which the game's server refuses.
//   node tools/watch-local.js          once per calendar day: asks the game's /version for its build id; if it changed since the last time we looked,
//                                      runs the visible smoke test once and opens ONE GitHub issue only when a check really fails
//   node tools/watch-local.js --force  ignore the once-a-day guard and the "already checked this build" memory
// One request to /version a day, one page load only when the build changes. Log: cache/watch-local.log, memory: cache/watch-state.json.
const { spawnSync } = require('child_process'), fs = require('fs'), path = require('path');
const ROOT = path.join(__dirname, '..'), CACHE = path.join(ROOT, 'cache'), STATE = path.join(CACHE, 'watch-state.json'), LOG = path.join(CACHE, 'watch-local.log');
const FORCE = process.argv.includes('--force'), sleep = ms => new Promise(r => setTimeout(r, ms));
fs.mkdirSync(CACHE, { recursive: true });
const log = s => { const l = new Date().toISOString() + ' ' + s; console.log(l); try { fs.appendFileSync(LOG, l + '\n'); } catch (e) { } };
let st = {}; try { st = JSON.parse(fs.readFileSync(STATE, 'utf8')); } catch (e) { }
const save = () => fs.writeFileSync(STATE, JSON.stringify(st, null, 1));
const today = new Date().toLocaleDateString('en-CA');   // local calendar day, yyyy-mm-dd

(async () => {
  if (!FORCE && st.day === today) { log('already checked today (' + today + '), nothing to do'); return; }
  // right after logon the network may not be up yet: try for a few minutes
  let r, out = '';
  for (let i = 0; i < 10; i++) {
    r = spawnSync(process.execPath, [path.join(__dirname, 'watch-build.js')], { cwd: ROOT, encoding: 'utf8', env: { ...process.env, GITHUB_OUTPUT: '' } });
    out = ((r.stdout || '') + (r.stderr || '')).trim();
    if (r.status === 0 || r.status === 10) break;
    await sleep(30000);
  }
  log('watch-build: ' + out.split('\n').pop() + ' (exit ' + r.status + ')');
  if (r.status !== 0 && r.status !== 10) { log('could not reach the game; will try again at the next logon'); return; }   // day not recorded, so the next start retries
  st.day = today;
  const live = (out.match(/live=([0-9a-f]+)/) || [])[1];
  if (r.status === 0 && !FORCE) { st.lastSeen = live; save(); log('build unchanged, done'); return; }
  if (!FORCE && live && st.tested === live) { save(); log('build ' + live + ' was already tested, done'); return; }

  log('build changed (' + live + '): running the visible smoke test');
  const s = spawnSync(process.execPath, [path.join(__dirname, 'smoke.js'), '--no-net'], { cwd: ROOT, encoding: 'utf8', timeout: 8 * 60 * 1000 });
  const txt = ((s.stdout || '') + (s.stderr || '')).trim(), tail = txt.split('\n').slice(-25).join('\n');
  fs.writeFileSync(path.join(CACHE, 'watch-last-smoke.txt'), txt);
  st.tested = live; st.lastSeen = live; save();
  if (s.status === 0) { log('smoke test passed on ' + live); return; }
  if (/did not open the game/.test(txt)) { log('the game would not load in the test browser; not a verdict on the mod, no issue opened'); return; }
  log('smoke test FAILED on ' + live + ' (exit ' + s.status + ')');
  const title = 'Game updated to build ' + live.slice(0, 8);
  const have = spawnSync('gh', ['issue', 'list', '--state', 'all', '--search', '"' + title + '" in:title', '--json', 'number', '-q', '.[].number'], { cwd: ROOT, encoding: 'utf8' });
  if ((have.stdout || '').trim()) { log('an issue for ' + live.slice(0, 8) + ' already exists'); return; }
  const body = '**The smoke test failed on this build** (run on the maintainer\'s PC). Patches probably need updating: node tools/fetch-live.js, node tools/build-all.js, then node tools/smoke.js.\n\nLive build: `' + live + '`\n\n```\n' + tail + '\n```\n';
  const bf = path.join(CACHE, 'watch-issue-body.md'); fs.writeFileSync(bf, body);
  const c = spawnSync('gh', ['issue', 'create', '--title', title, '--body-file', bf], { cwd: ROOT, encoding: 'utf8' });
  log('issue: ' + ((c.stdout || c.stderr || '').trim().split('\n').pop()));
})().catch(e => { log('error: ' + e.message); process.exit(1); });
