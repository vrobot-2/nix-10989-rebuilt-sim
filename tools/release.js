'use strict';
// One command for a whole release (maintainer's Windows PC).
//   node tools/release.js X.Y.Z [--dry-run] [--no-site]
// Before running: add the X.Y.Z entry to the top of tools/changelog-data.js (it is copied to docs/ and becomes the release notes).
// Order: checks -> version bump -> extension -> load checks and smoke test -> commit and push -> Windows and Android in parallel ->
// sign -> GitHub release -> Linux/macOS CI -> site. It stops at the first failure; nothing is published before the smoke test has passed.
const { spawn, spawnSync } = require('child_process'), fs = require('fs'), os = require('os'), path = require('path');
const ROOT = path.join(__dirname, '..'), at = (...p) => path.join(ROOT, ...p);
const args = process.argv.slice(2), V = args.find(a => /^\d+\.\d+\.\d+$/.test(a)), DRY = args.includes('--dry-run'), NO_SITE = args.includes('--no-site');
const BT = path.join(os.homedir(), 'AppData', 'Local', 'Android', 'Sdk', 'build-tools', '36.0.0');
const KEYS = path.join(os.homedir(), '.frsmods-keys'), CERT = 'ba779e510dc84f13d35b071ddefbae974a112cab4c6be0b04fb98096f4ef63c6';
const SITE_PROJECT = 'prj_6s8GcpaCNQnQflO91isJmDoM2UxI';
const SITE_FILES = ['bots.html', 'brand', 'changelog-data.js', 'cursor.js', 'fonts', 'gpu-test.html', 'icon.png', 'img', 'index.html', 'intro.js', 'lens-options.html', 'logo-anim.js', 'm-logo.svg', 'models', 'privacy.html', 'terms.html', 'vendor', 'vercel.json'];

const die = m => { console.error('release stopped: ' + m); process.exit(1); };
const step = m => console.log('\n== ' + m);
const quote = a => /[\s"&|<>^]/.test(a) ? '"' + a.replace(/"/g, '\\"') + '"' : a;
// .cmd and .bat files need a shell on Windows; everything else runs without one
function run(cmd, a, opt = {}) {
  const shell = /\.(cmd|bat)$/i.test(cmd) || cmd === 'vercel';
  const r = spawnSync(shell ? quote(cmd) : cmd, shell ? a.map(quote) : a, { cwd: opt.cwd || ROOT, env: { ...process.env, ...opt.env }, encoding: 'utf8', shell, maxBuffer: 64 * 1024 * 1024 });
  const out = (r.stdout || '') + (r.stderr || '');
  if (r.status !== 0 && !opt.allowFail) die(path.basename(cmd) + ' ' + a.join(' ') + '\n' + out.split('\n').slice(-25).join('\n'));
  return out.trim();
}
const later = (cmd, a, opt, log) => new Promise((ok, no) => {
  const fd = fs.openSync(log, 'w');
  spawn(cmd, a, { cwd: opt.cwd, env: { ...process.env, ...opt.env }, stdio: ['ignore', fd, fd] }).on('error', no).on('exit', c => c === 0 ? ok() : no(new Error(cmd + ' failed, see ' + log)));
});
function edit(file, from, to) {
  const s = fs.readFileSync(at(file), 'utf8'), n = s.replace(from, to);
  if (n === s && !from.test(s)) die('could not set the version in ' + file);
  if (!DRY) fs.writeFileSync(at(file), n);
}

(async () => {
  if (!V) die('give a version, for example: node tools/release.js 1.6.0');

  step('checks');
  const log = require(at('tools', 'changelog-data.js'));
  if (!log || !Array.isArray(log.entries)) die('tools/changelog-data.js did not load');
  const entry = log.entries.find(e => e.v === V);
  if (!entry) die('tools/changelog-data.js has no entry for ' + V);
  if (run('git', ['rev-parse', '--abbrev-ref', 'HEAD']) !== 'master') die('not on master');
  if (run('git', ['tag', '-l', 'v' + V]) || run('git', ['ls-remote', '--tags', 'origin', 'refs/tags/v' + V])) die('v' + V + ' already exists');
  for (const f of [path.join(KEYS, 'frsmods-release.jks'), path.join(KEYS, 'PASSWORDS.txt'), path.join(BT, 'apksigner.bat')]) if (!fs.existsSync(f)) die('missing ' + f);
  console.log(run('node', ['tools/watch-build.js'], { allowFail: true }));
  if (DRY) console.log('dry run: nothing will be written or published');

  step('version ' + V);
  edit('tools/changelog-data.js', /version: '[\d.]+'/, "version: '" + V + "'");
  if (!DRY) fs.copyFileSync(at('tools', 'changelog-data.js'), at('docs', 'changelog-data.js'));
  edit('desktop/Cargo.toml', /^version = "[\d.]+"/m, 'version = "' + V + '"');
  edit('desktop/tauri.conf.json', /"version": "[\d.]+"/, '"version": "' + V + '"');
  edit('desktop/Cargo.lock', /(name = "frs-mods"\r?\nversion = )"[\d.]+"/, '$1"' + V + '"');
  if (DRY) { console.log('would: build, smoke test, commit, push, build apps, sign, release, CI' + (NO_SITE ? '' : ', deploy site')); return; }

  step('fetch the live game and build the extension');
  run('node', ['tools/fetch-live.js'], { env: { FRC_HEADED: '1' } });
  console.log(run('node', ['tools/build-all.js', '--release', V]).split('\n').slice(-2).join('\n'));

  step('load checks');   // a syntax error here once shipped a whole release that did not load
  for (const f of ['mods/extension/guard.js', 'mods/extension/changelog-data.js', 'docs/changelog-data.js']) run('node', ['--check', f]);
  const smoke = run('node', ['tools/smoke.js', '--no-net']);
  console.log(smoke.split('\n').slice(-1)[0]);

  step('commit and push');   // release builds load the robot models from master, so master has to be up first
  run('git', ['add', '-A', 'tools', 'desktop', 'dist', 'docs']);
  run('git', ['commit', '-m', V + ': ' + entry.t], { allowFail: true });
  run('git', ['push', '-q', 'origin', 'master']);

  step('Windows and Android, in parallel');
  run('node', ['prep.js'], { cwd: at('desktop') });
  run('node', ['prep-android.js'], { cwd: at('desktop') });
  fs.mkdirSync(at('cache'), { recursive: true });
  await Promise.all([
    later('cargo', ['build', '--release'], { cwd: at('desktop'), env: { CARGO_TARGET_DIR: 'target' } }, at('cache', 'cargo-win.log')),
    later('cargo', ['tauri', 'android', 'build', '--apk', '--target', 'aarch64'], { cwd: at('desktop'), env: { CARGO_TARGET_DIR: 'target-android' } }, at('cache', 'cargo-android.log'))
  ]);

  step('sign and pack');
  const txt = fs.readFileSync(path.join(KEYS, 'PASSWORDS.txt'), 'utf8'), get = k => (txt.match(new RegExp(k + '=(\\S+)')) || [])[1] || die('no ' + k + ' in PASSWORDS.txt');
  const dd = at('dist-desktop'), apk = path.join(dd, 'frs-mods-android-v' + V + '.apk'), aligned = path.join(dd, 'aligned.apk'), zip = path.join(dd, 'frs-mods-desktop-windows-v' + V + '.zip');
  fs.mkdirSync(dd, { recursive: true });
  run(path.join(BT, 'zipalign.exe'), ['-f', '-p', '4', at('desktop', 'gen', 'android', 'app', 'build', 'outputs', 'apk', 'universal', 'release', 'app-universal-release-unsigned.apk'), aligned]);
  // passwords go to apksigner through the environment: never on the command line, never in a file
  run(path.join(BT, 'apksigner.bat'), ['sign', '--ks', path.join(KEYS, 'frsmods-release.jks'), '--ks-key-alias', get('alias'), '--ks-pass', 'env:FRS_SP', '--key-pass', 'env:FRS_KP', '--out', apk, aligned], { env: { FRS_SP: get('storepass'), FRS_KP: get('keypass') } });
  fs.rmSync(aligned, { force: true }); fs.rmSync(apk + '.idsig', { force: true });
  if (!run(path.join(BT, 'apksigner.bat'), ['verify', '--print-certs', apk]).includes(CERT)) die('the APK is not signed with the usual key');
  fs.copyFileSync(at('desktop', 'target', 'release', 'frs-mods.exe'), path.join(dd, 'frs-mods.exe'));
  run('powershell', ['-NoProfile', '-Command', 'Compress-Archive -Force -Path dist-desktop/frs-mods.exe,desktop/README.md,desktop/SIGNING.md -DestinationPath dist-desktop/frs-mods-desktop-windows-v' + V + '.zip']);

  step('GitHub release');
  const notes = at('cache', 'notes-' + V + '.md');
  fs.writeFileSync(notes, ['FRS Mods ' + V + ': ' + entry.t, '', '**What\'s new**', ...entry.items.map(i => '- ' + i), '', '**Download**',
    '- Browser extension (Edge, Chrome, Brave): `nix-extension.zip`',
    '- Windows app: `frs-mods-desktop-windows-v' + V + '.zip`, or run `install.ps1` (the exe is not code-signed yet)',
    '- macOS and Linux: the `.tar.gz` files below (built by CI, not tested on real hardware, no offline mode)',
    '- Android: `frs-mods-android-v' + V + '.apk` (same signing key as before; install over the old one)', '',
    'Do not submit scores to the real game\'s leaderboard with a modded robot or with bots on. Not affiliated with FIRST or FRS.', ''].join('\n'));
  console.log(run('gh', ['release', 'create', 'v' + V, '--target', 'master', '--title', 'FRS Mods ' + V, '--notes-file', notes, at('mods', 'nix-extension.zip'), zip, at('desktop', 'install.ps1'), apk]));
  console.log(run('gh', ['workflow', 'run', 'desktop-unix.yml', '-f', 'tag=v' + V]));

  if (!NO_SITE) {
    step('site');
    const site = fs.mkdtempSync(path.join(os.tmpdir(), 'frs-site-'));
    for (const f of SITE_FILES) fs.cpSync(at('docs', f), path.join(site, f), { recursive: true });
    run('vercel', ['link', '--yes', '--project', 'frsmods'], { cwd: site });
    const p = JSON.parse(fs.readFileSync(path.join(site, '.vercel', 'project.json'), 'utf8'));
    if (p.projectId !== SITE_PROJECT) die('vercel linked the wrong project (' + p.projectName + '); nothing deployed');
    for (const f of ['.env.local', '.gitignore']) fs.rmSync(path.join(site, f), { force: true });
    run('vercel', ['deploy', '--prod', '--yes'], { cwd: site });
    process.chdir(ROOT); try { fs.rmSync(site, { recursive: true, force: true, maxRetries: 5, retryDelay: 1000 }); } catch (e) { console.log('left the temporary folder behind: ' + site); }   // Windows can hold it a moment
    console.log('site deployed');
  }
  console.log('\nreleased v' + V + '. Linux and macOS files arrive when CI finishes: gh run list --workflow desktop-unix.yml');
})().catch(e => die(e.message));
