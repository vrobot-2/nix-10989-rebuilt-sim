// FRS Mods desktop (prototype): the FRC REBUILT simulator in its own window, with the mods injected before the game loads.
// The window loads the real site (https://rebuilt.frsim.com), so the page origin, saved preferences and multiplayer behave as in a browser.
// The mods are the same page script the browser extension uses (resources/guard.js, copied from mods/extension by prep.js); shim.js replaces the
// extension's bridge. Nothing of the game is bundled in this app.
#[cfg(windows)]
mod offline;
#[cfg(desktop)]
use discord_rich_presence::{activity, DiscordIpc, DiscordIpcClient};
#[cfg(desktop)]
use std::sync::Mutex;
use tauri::{Manager, WebviewUrl, WebviewWindowBuilder};

const SITE: &str = "https://rebuilt.frsim.com/";
// on Windows the window opens blank, the offline hook attaches, and only then does it go to the game (so even the first page can come from the cache)
#[cfg(windows)]
const START: &str = "about:blank";
#[cfg(not(windows))]
const START: &str = SITE;
const SHIM: &str = include_str!("shim.js");
const GUARD: &str = include_str!("../resources/guard.js");

// Application ID of the FRS Mods app in the Discord developer portal (public, no secret)
#[cfg(desktop)]
const DISCORD_APP: &str = "1578829690033012786";
#[cfg(desktop)]
static RPC: Mutex<Option<DiscordIpcClient>> = Mutex::new(None);

#[cfg(desktop)]
fn clean(s: &str) -> String { s.chars().filter(|c| c.is_ascii_alphanumeric() || " .-".contains(*c)).take(40).collect() }

#[cfg(desktop)]
fn presence(url: &tauri::Url) {
    let mut g = RPC.lock().unwrap();
    if url.host_str() == Some("presence-off") { if let Some(mut c) = g.take() { let _ = c.clear_activity(); let _ = c.close(); } return; }
    let (mut d, mut s, mut u) = (String::new(), String::new(), String::new());
    for (k, v) in url.query_pairs() { match &*k { "d" => d = clean(&v), "s" => s = clean(&v), _ => {} } }
    if g.is_none() { if let Ok(mut c) = DiscordIpcClient::new(DISCORD_APP) { if c.connect().is_ok() { *g = Some(c); } } }   // Discord not running: quietly nothing
    if let Some(c) = g.as_mut() { if { let mut a = activity::Activity::new().details(&d).state(&s); if !u.is_empty() { a = a.buttons(vec![activity::Button::new("Spectate", &u)]); } c.set_activity(a) }.is_err() { *g = None; } }
}

// Is Discord running? Its local IPC endpoint exists while it is (a named pipe on Windows, a socket file elsewhere). Nothing is connected to here.
#[cfg(desktop)]
fn discord_running() -> bool {
    (0..10).any(|i| {
        #[cfg(windows)]
        { std::path::Path::new(&format!(r"\\.\pipe\discord-ipc-{}", i)).exists() }
        #[cfg(not(windows))]
        {
            let mut dirs: Vec<String> = vec!["/tmp".into()];
            for k in ["XDG_RUNTIME_DIR", "TMPDIR"] { if let Ok(d) = std::env::var(k) { dirs.push(d.clone()); if k == "XDG_RUNTIME_DIR" { dirs.push(format!("{}/app/com.discordapp.Discord", d)); dirs.push(format!("{}/snap.discord", d)); } } }
            dirs.iter().any(|d| std::path::Path::new(&format!("{}/discord-ipc-{}", d.trim_end_matches('/'), i)).exists())
        }
    })
}

// Update check (Windows): looks for a newer desktop release on GitHub and tells the page's bar. Clicking the bar's update pill downloads that release's zip, swaps the exe and restarts (install_update); if that fails the release page opens instead.
#[cfg(windows)]
fn check_update(w: tauri::WebviewWindow) {
    std::thread::spawn(move || {
        let Ok(mut resp) = ureq::get("https://api.github.com/repos/vrobot-2/nix-10989-rebuilt-sim/releases?per_page=20").header("User-Agent", "frs-mods-desktop").call() else { return };
        let Ok(v) = resp.body_mut().read_json::<serde_json::Value>() else { return };
        let cur: Vec<u32> = env!("CARGO_PKG_VERSION").split('.').filter_map(|p| p.parse().ok()).collect();
        let best = v.as_array().into_iter().flatten().filter_map(|r| { let t = r["tag_name"].as_str()?; let n: Vec<u32> = t.strip_prefix("desktop-v").or_else(|| t.strip_prefix("v"))?.split('.').filter_map(|p| p.parse().ok()).collect(); if t.starts_with("v") && n.first().copied().unwrap_or(0) < 1 { return None; } let zip = r["assets"].as_array().into_iter().flatten().filter_map(|a| { let nm = a["name"].as_str()?; if nm.starts_with("frs-mods-desktop-windows-") && nm.ends_with(".zip") { a["browser_download_url"].as_str().map(|s| s.to_string()) } else { None } }).next().unwrap_or_default(); Some((n, t.to_string(), r["html_url"].as_str()?.to_string(), zip)) }).max_by(|a, b| a.0.cmp(&b.0));
        if let Ok(e) = std::env::current_exe() { let _ = std::fs::remove_file(e.with_file_name("frs-mods.old.exe")); }
        if let Some((n, tag, url, zip)) = best { if n > cur && url.starts_with("https://github.com/vrobot-2/") { std::thread::sleep(std::time::Duration::from_secs(8)); let _ = w.eval(&format!("window.__nixUpdate={{tag:{:?},url:{:?},zip:{:?}}}", tag.trim_start_matches("desktop-"), url, zip)); } }
    });
}

// Self-update (Windows): downloads the release zip, unpacks it, renames the running exe aside (Windows allows that), puts the new one in its place and starts it.
#[cfg(windows)]
fn install_update(url: &str) -> Result<(), String> {
    use std::os::windows::process::CommandExt;
    if !url.starts_with("https://github.com/vrobot-2/nix-10989-rebuilt-sim/releases/download/") { return Err("unexpected address".into()); }
    let exe = std::env::current_exe().map_err(|e| e.to_string())?;
    let dir = std::env::temp_dir().join("frsmods-update");
    let _ = std::fs::remove_dir_all(&dir);
    std::fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    let zip = dir.join("update.zip");
    let mut resp = ureq::get(url).header("User-Agent", "frs-mods-desktop").call().map_err(|e| e.to_string())?;
    { let mut f = std::fs::File::create(&zip).map_err(|e| e.to_string())?; std::io::copy(&mut resp.body_mut().as_reader(), &mut f).map_err(|e| e.to_string())?; }
    let out = dir.join("x");
    let q = |p: &std::path::Path| p.display().to_string().replace('\'', "''");
    let st = std::process::Command::new("powershell").creation_flags(0x0800_0000)
        .args(["-NoProfile", "-NonInteractive", "-Command", &format!("Expand-Archive -LiteralPath '{}' -DestinationPath '{}' -Force", q(&zip), q(&out))]).status().map_err(|e| e.to_string())?;
    if !st.success() { return Err("could not unpack".into()); }
    let newexe = out.join("frs-mods.exe");
    if std::fs::metadata(&newexe).map(|m| m.len()).unwrap_or(0) < 1_000_000 { return Err("download looks wrong".into()); }
    let old = exe.with_file_name("frs-mods.old.exe");
    let _ = std::fs::remove_file(&old);
    std::fs::rename(&exe, &old).map_err(|e| e.to_string())?;
    if let Err(e) = std::fs::copy(&newexe, &exe) { let _ = std::fs::rename(&old, &exe); return Err(e.to_string()); }
    std::process::Command::new(&exe).spawn().map_err(|e| e.to_string())?;
    let _ = std::fs::remove_dir_all(&dir);
    Ok(())
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .setup(|app| {
            let script = format!("{}\n{}", SHIM, GUARD);
            let b = WebviewWindowBuilder::new(app, "main", WebviewUrl::External(START.parse().unwrap())).title("FRS Mods").initialization_script(&script);
            #[cfg(desktop)]
            let b = {
                let handle = app.handle().clone();
                b.inner_size(1280.0, 800.0).decorations(false).min_inner_size(640.0, 400.0).on_navigation(move |url| {
                    if url.scheme() != "frsmods-cmd" { return true; }
                    if let Some(w) = handle.get_webview_window("main") {
                        if url.host_str().map_or(false, |h| h.starts_with("presence")) { presence(&url); return false; }
                        if url.host_str() == Some("install-update") { #[cfg(windows)] { let z = url.query_pairs().find(|(k, _)| k == "u").map(|(_, v)| v.to_string()).unwrap_or_default(); let rel = url.query_pairs().find(|(k, _)| k == "r").map(|(_, v)| v.to_string()).unwrap_or_default(); let h2 = handle.clone(); std::thread::spawn(move || { match install_update(&z) { Ok(()) => { h2.exit(0); } Err(_) => { if rel.starts_with("https://github.com/vrobot-2/") { let _ = std::process::Command::new("explorer").arg(rel).spawn(); } if let Some(w) = h2.get_webview_window("main") { let _ = w.eval("window.__nixUpdateFailed=true"); } } } }); } return false; }
                        if url.host_str() == Some("open-update") { for (k, v) in url.query_pairs() { if k == "u" && v.starts_with("https://github.com/vrobot-2/") { #[cfg(windows)] { let _ = std::process::Command::new("explorer").arg(v.to_string()).spawn(); } } } return false; }
                        match url.host_str().unwrap_or("") {
                            "drag" => { let _ = w.start_dragging(); }
                            "min" => { let _ = w.minimize(); }
                            "max" => { if w.is_maximized().unwrap_or(false) { let _ = w.unmaximize(); } else { let _ = w.maximize(); } }
                            "close" => { let _ = w.close(); }
                            _ => {}
                        }
                    }
                    false
                })
            };
            #[allow(unused_variables)]
            let w = b.build()?;
            // tell the page whether Discord is running (it turns Rich Presence on by default only then); repeated because a page load clears it
            #[cfg(desktop)]
            { let w2 = w.clone(); std::thread::spawn(move || loop { let _ = w2.eval(&format!("window.__nixDiscord={}", discord_running())); std::thread::sleep(std::time::Duration::from_secs(2)); }); }
            #[cfg(windows)]
            { check_update(w.clone()); offline::setup(&w); let _ = w.navigate(SITE.parse().unwrap()); }
            Ok(())
        })
        .run(tauri::generate_context!())
        .expect("error while running FRS Mods");
}
