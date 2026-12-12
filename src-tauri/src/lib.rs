use serde::{Deserialize, Serialize};
use serde_json::{Value, json};
use std::cmp::Ordering;
use std::collections::{HashMap, HashSet};
use std::fs;
use std::path::{Component, Path, PathBuf};
use std::sync::atomic::{AtomicBool, AtomicU64, Ordering as AtomicOrdering};
use std::sync::{Arc, Mutex};
use std::time::{Duration, SystemTime, UNIX_EPOCH};
use tauri::ipc::Response;
use tauri::{AppHandle, Emitter, Manager, State, WebviewWindow, WindowEvent};
use tauri_plugin_opener::OpenerExt;

const WS_MARKER: &str = "pemstd-workspace.json";
const PROJECT_DB: &str = "project.json";
const FCN_ROOT_NAME: &str = "file container";
const FCN_EXPORTS: &str = "exports";
const PROJECT_SUBDIRS: [&str; 6] = [
    "images",
    "videos",
    "sounds",
    "notes",
    "flowchart",
    "file container",
];

static UID_SEQ: AtomicU64 = AtomicU64::new(1);

struct WatcherEntry {
    dir: PathBuf,
    stop: Arc<AtomicBool>,
}

#[derive(Default)]
struct AppState {
    close_ok: Mutex<HashSet<String>>,
    proj_locks: Mutex<HashMap<String, String>>,
    watchers: Mutex<HashMap<String, WatcherEntry>>,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct WorkspaceInfo {
    path: String,
    name: String,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct ProjectSummary {
    id: String,
    name: String,
    dir: String,
    created_at: u64,
    pinned: bool,
    pin_at: u64,
    archived: bool,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct FcnFileEntry {
    name: String,
    size: u64,
    mod_ms: u64,
}

fn now_ms() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap_or_default()
        .as_millis() as u64
}

fn uid() -> String {
    let seq = UID_SEQ.fetch_add(1, AtomicOrdering::Relaxed);
    format!("{:x}-{:x}", now_ms(), seq)
}

fn sys_time_ms(t: SystemTime) -> u64 {
    t.duration_since(UNIX_EPOCH).unwrap_or_default().as_millis() as u64
}

fn validate_segment(name: &str) -> Result<&str, String> {
    if name.is_empty() || name == "." || name == ".." {
        return Err("Nama tidak valid.".to_string());
    }
    let mut comps = Path::new(name).components();
    match (comps.next(), comps.next()) {
        (Some(Component::Normal(_)), None) if !name.contains('/') && !name.contains('\\') => {
            Ok(name)
        }
        _ => Err("Nama path tidak valid.".to_string()),
    }
}

fn clean_dir_name(s: &str) -> String {
    let mapped: String = s
        .chars()
        .map(|c| {
            if matches!(c, '\\' | '/' | ':' | '*' | '?' | '"' | '<' | '>' | '|') || (c as u32) < 32
            {
                '-'
            } else {
                c
            }
        })
        .collect();
    let collapsed = mapped.split_whitespace().collect::<Vec<_>>().join(" ");
    let trimmed = collapsed
        .trim()
        .trim_start_matches('.')
        .trim_end_matches(|c| c == '.' || c == ' ');
    let limited: String = trimmed.chars().take(60).collect();
    let final_s = limited
        .trim_start_matches('.')
        .trim_end_matches(|c| c == '.' || c == ' ')
        .trim();
    if final_s.is_empty() {
        "Tanpa nama".to_string()
    } else {
        final_s.to_string()
    }
}

fn safe_file_name(s: &str) -> String {
    let filtered: String = s
        .chars()
        .filter(|&c| {
            !matches!(c, '\\' | '/' | ':' | '*' | '?' | '"' | '<' | '>' | '|') && (c as u32) >= 32
        })
        .collect();
    let trimmed = filtered
        .trim_start_matches('.')
        .trim_end_matches(|c| c == '.' || c == ' ')
        .trim();
    trimmed.chars().take(80).collect()
}

fn natural_cmp(a: &str, b: &str) -> Ordering {
    let ab: Vec<char> = a.chars().collect();
    let bb: Vec<char> = b.chars().collect();
    let (mut i, mut j) = (0, 0);
    while i < ab.len() && j < bb.len() {
        let ca = ab[i];
        let cb = bb[j];
        if ca.is_ascii_digit() && cb.is_ascii_digit() {
            let i0 = i;
            while i < ab.len() && ab[i].is_ascii_digit() {
                i += 1;
            }
            let j0 = j;
            while j < bb.len() && bb[j].is_ascii_digit() {
                j += 1;
            }
            let sa: String = ab[i0..i].iter().collect();
            let sb: String = bb[j0..j].iter().collect();
            let na: u128 = sa.parse().unwrap_or(0);
            let nb: u128 = sb.parse().unwrap_or(0);
            match na.cmp(&nb) {
                Ordering::Equal => {
                    if sa.len() != sb.len() {
                        return sa.len().cmp(&sb.len());
                    }
                }
                ord => return ord,
            }
        } else {
            let la = ca.to_lowercase().to_string();
            let lb = cb.to_lowercase().to_string();
            match la.cmp(&lb) {
                Ordering::Equal => {
                    i += 1;
                    j += 1;
                }
                ord => return ord,
            }
        }
    }
    ab.len().cmp(&bb.len())
}

fn decode_base64(input: &str) -> Result<Vec<u8>, String> {
    let mut out = Vec::with_capacity(input.len() * 3 / 4);
    let mut buf: u32 = 0;
    let mut bits: u8 = 0;
    for b in input.bytes() {
        if b.is_ascii_whitespace() || b == b'=' {
            continue;
        }
        let val = match b {
            b'A'..=b'Z' => b - b'A',
            b'a'..=b'z' => b - b'a' + 26,
            b'0'..=b'9' => b - b'0' + 52,
            b'+' => 62,
            b'/' => 63,
            _ => return Err("Data base64 tidak valid.".to_string()),
        };
        buf = (buf << 6) | (val as u32);
        bits += 6;
        if bits >= 8 {
            bits -= 8;
            out.push(((buf >> bits) & 0xff) as u8);
        }
    }
    Ok(out)
}

fn ensure_project_subfolders(project_dir: &Path) -> Result<(), String> {
    if !project_dir.exists() {
        fs::create_dir_all(project_dir)
            .map_err(|e| format!("Gagal membuat folder project: {e}"))?;
    }
    for sub in PROJECT_SUBDIRS {
        let p = project_dir.join(sub);
        if !p.exists() {
            fs::create_dir_all(&p).map_err(|e| format!("Gagal membuat subfolder '{sub}': {e}"))?;
        }
    }
    let exp = project_dir.join(FCN_ROOT_NAME).join(FCN_EXPORTS);
    if !exp.exists() {
        fs::create_dir_all(&exp).map_err(|e| format!("Gagal membuat folder exports: {e}"))?;
    }
    Ok(())
}

fn write_text_atomic(path: &Path, content: &str) -> Result<(), String> {
    let parent = path
        .parent()
        .ok_or_else(|| "Path file tidak valid.".to_string())?;
    let tmp = parent.join(format!(
        ".tmp-{}-{}",
        path.file_name().and_then(|s| s.to_str()).unwrap_or("file"),
        uid()
    ));
    if fs::write(&tmp, content).is_ok() {
        if fs::rename(&tmp, path).is_ok() {
            return Ok(());
        }
        let _ = fs::remove_file(&tmp);
    }
    fs::write(path, content).map_err(|e| format!("Gagal menulis file: {e}"))
}

fn copy_dir_recursive(src: &Path, dst: &Path) -> Result<(), String> {
    fs::create_dir_all(dst).map_err(|e| format!("Gagal membuat folder tujuan: {e}"))?;
    let entries = fs::read_dir(src).map_err(|e| format!("Gagal membaca folder sumber: {e}"))?;
    for ent in entries {
        let ent = ent.map_err(|e| format!("Gagal membaca entri: {e}"))?;
        let sp = ent.path();
        let dp = dst.join(ent.file_name());
        if sp.is_dir() {
            copy_dir_recursive(&sp, &dp)?;
        } else {
            fs::copy(&sp, &dp).map_err(|e| format!("Gagal menyalin file: {e}"))?;
        }
    }
    Ok(())
}

fn move_dir(src: &Path, dst: &Path) -> Result<(), String> {
    if fs::rename(src, dst).is_ok() {
        return Ok(());
    }
    copy_dir_recursive(src, dst).inspect_err(|_| {
        let _ = fs::remove_dir_all(dst);
    })?;
    fs::remove_dir_all(src).map_err(|e| format!("Gagal menghapus folder lama: {e}"))
}

fn unique_dir_name(parent: &Path, base: &str) -> String {
    let n = clean_dir_name(base);
    let mut cand = n.clone();
    let mut i = 2usize;
    while parent.join(&cand).exists() {
        cand = format!("{n} {i}");
        i += 1;
    }
    cand
}

fn split_name_ext(name: &str) -> (&str, Option<&str>) {
    if let Some(dot) = name.rfind('.') {
        if dot > 0 && dot < name.len() - 1 {
            return (&name[..dot], Some(&name[dot + 1..]));
        }
    }
    (name, None)
}

fn unique_file_name(dir: &Path, raw_name: &str, first_idx: usize) -> String {
    let (base, ext) = split_name_ext(raw_name);
    let mut cand = raw_name.to_string();
    let mut i = first_idx;
    while dir.join(&cand).exists() {
        i += 1;
        cand = match ext {
            Some(e) => format!("{base} ({i}).{e}"),
            None => format!("{base} ({i})"),
        };
    }
    cand
}

fn read_ws_marker(dir: &Path) -> Option<Value> {
    let txt = fs::read_to_string(dir.join(WS_MARKER)).ok()?;
    let val: Value = serde_json::from_str(&txt).ok()?;
    if val.get("type").and_then(|v| v.as_str()) == Some("pemstd-workspace") {
        Some(val)
    } else {
        None
    }
}

fn folder_display_name(dir: &Path) -> String {
    dir.file_name()
        .and_then(|s| s.to_str())
        .unwrap_or("Workspace")
        .to_string()
}

fn find_project_file(dir: &Path) -> Option<String> {
    let pj = dir.join(PROJECT_DB);
    if pj.is_file() {
        return Some(PROJECT_DB.to_string());
    }
    let entries = fs::read_dir(dir).ok()?;
    let mut jsons: Vec<String> = entries
        .filter_map(Result::ok)
        .filter(|e| e.path().is_file())
        .filter_map(|e| e.file_name().into_string().ok())
        .filter(|n| n.to_lowercase().ends_with(".json"))
        .collect();
    jsons.sort_by(|a, b| a.to_lowercase().cmp(&b.to_lowercase()));
    jsons.into_iter().next()
}

fn heal_missing_project_file(dir: &Path) -> Option<String> {
    let hits = PROJECT_SUBDIRS
        .iter()
        .filter(|sub| dir.join(sub).is_dir())
        .count();
    if hits < 3 {
        return None;
    }
    let name = folder_display_name(dir);
    let meta = json!({
        "app": "PEMSTD BOARD",
        "type": "pemstd-project",
        "version": 2,
        "id": uid(),
        "name": name,
        "createdAt": now_ms(),
        "tasks": []
    });
    let text = serde_json::to_string(&meta).ok()?;
    write_text_atomic(&dir.join(PROJECT_DB), &text).ok()?;
    Some(PROJECT_DB.to_string())
}

fn is_temp_file(name: &str) -> bool {
    let lo = name.to_lowercase();
    lo.starts_with("~$")
        || lo.starts_with(".~lock.")
        || lo.starts_with("~wrl")
        || lo.ends_with(".tmp")
        || lo.ends_with(".crdownload")
        || lo.ends_with(".part")
        || lo == "thumbs.db"
        || lo == "desktop.ini"
}

fn fcn_sig(dir: &Path) -> String {
    fn walk(d: &Path, rel: &str, out: &mut Vec<String>) {
        let Ok(ents) = fs::read_dir(d) else {
            return;
        };
        for ent in ents.flatten() {
            let Ok(name) = ent.file_name().into_string() else {
                continue;
            };
            let p = ent.path();
            let r = format!("{rel}/{name}");
            if p.is_dir() {
                out.push(format!("d:{r}"));
                walk(&p, &r, out);
            } else if !is_temp_file(&name) {
                if let Ok(md) = fs::metadata(&p) {
                    let mtime = md.modified().map(sys_time_ms).unwrap_or(0);
                    out.push(format!("f:{r}:{}:{mtime}", md.len()));
                }
            }
        }
    }
    let mut out = Vec::new();
    walk(dir, "", &mut out);
    out.sort();
    out.join("|")
}

fn broadcast_locks(app: &AppHandle, state: &AppState) {
    let map = state.proj_locks.lock().unwrap();
    for (label, win) in app.webview_windows() {
        let keys: Vec<String> = map
            .iter()
            .filter_map(|(k, owner)| {
                if owner != &label {
                    Some(k.clone())
                } else {
                    None
                }
            })
            .collect();
        let _ = win.emit("proj:locks", keys);
    }
}

fn release_locks_for_window(app: &AppHandle, state: &AppState, label: &str) {
    let changed = {
        let mut map = state.proj_locks.lock().unwrap();
        let before = map.len();
        map.retain(|_, v| v != label);
        map.len() != before
    };
    if changed {
        broadcast_locks(app, state);
    }
}

fn stop_watcher_for_window(state: &AppState, label: &str) {
    let mut watchers = state.watchers.lock().unwrap();
    if let Some(entry) = watchers.remove(label) {
        entry.stop.store(true, AtomicOrdering::Relaxed);
    }
}

fn fs_like(w: &WebviewWindow) -> (bool, bool) {
    let real = w.is_fullscreen().unwrap_or(false);
    let max = w.is_maximized().unwrap_or(false);
    (real || max, real)
}

/* ==========================================================
 * WORKSPACE & PROJECT COMMANDS
 * ========================================================== */

#[tauri::command]
fn create_workspace(parent_dir: String, name: String) -> Result<WorkspaceInfo, String> {
    let parent = PathBuf::from(&parent_dir);
    if !parent.is_dir() {
        return Err("Folder tujuan tidak ditemukan.".to_string());
    }
    let folder = unique_dir_name(&parent, &name);
    let ws_dir = parent.join(&folder);
    fs::create_dir_all(&ws_dir).map_err(|e| format!("Gagal membuat folder workspace: {e}"))?;
    let ws_str = ws_dir.to_string_lossy().to_string();
    let marker = json!({
        "app": "PEMSTD BOARD",
        "type": "pemstd-workspace",
        "version": 1,
        "id": uid(),
        "path": ws_str,
        "createdAt": now_ms(),
        "note": "File penanda workspace PEMSTD BOARD. Jangan dihapus atau diganti namanya: tanpa file ini folder tidak bisa dibuka sebagai workspace. Setiap subfolder yang berisi file .json dianggap sebuah project."
    });
    let serialized = serde_json::to_string(&marker).map_err(|e| e.to_string())?;
    write_text_atomic(&ws_dir.join(WS_MARKER), &serialized)?;
    Ok(WorkspaceInfo {
        path: ws_str,
        name: folder,
    })
}

#[tauri::command]
fn open_workspace(dir: String) -> Result<WorkspaceInfo, String> {
    let ws_dir = PathBuf::from(&dir);
    if !ws_dir.is_dir() {
        return Err("Folder tidak ditemukan.".to_string());
    }
    let mut marker = read_ws_marker(&ws_dir).ok_or_else(|| {
        format!(
            "“{}” bukan workspace PEMSTD (file {WS_MARKER} tidak ditemukan).",
            folder_display_name(&ws_dir)
        )
    })?;
    let ws_str = ws_dir.to_string_lossy().to_string();
    if marker.get("path").and_then(|v| v.as_str()) != Some(ws_str.as_str()) {
        if let Some(obj) = marker.as_object_mut() {
            obj.insert("path".to_string(), Value::String(ws_str.clone()));
            if let Ok(s) = serde_json::to_string(&marker) {
                let _ = write_text_atomic(&ws_dir.join(WS_MARKER), &s);
            }
        }
    }
    Ok(WorkspaceInfo {
        path: ws_str,
        name: folder_display_name(&ws_dir),
    })
}

#[tauri::command]
fn verify_workspace(dir: String) -> Option<WorkspaceInfo> {
    let ws_dir = PathBuf::from(&dir);
    if !ws_dir.is_dir() {
        return None;
    }
    read_ws_marker(&ws_dir)?;
    Some(WorkspaceInfo {
        path: ws_dir.to_string_lossy().to_string(),
        name: folder_display_name(&ws_dir),
    })
}

#[tauri::command]
fn scan_projects(ws_dir: String) -> Result<Vec<ProjectSummary>, String> {
    let root = PathBuf::from(&ws_dir);
    if !root.is_dir() {
        return Err("Folder workspace tidak ditemukan.".to_string());
    }
    let entries = fs::read_dir(&root).map_err(|e| format!("Gagal membaca workspace: {e}"))?;
    let mut out = Vec::new();
    for ent in entries.flatten() {
        let path = ent.path();
        if !path.is_dir() {
            continue;
        }
        let Ok(folder_name) = ent.file_name().into_string() else {
            continue;
        };
        if folder_name.starts_with('.') {
            continue;
        }
        let Some(file_name) = find_project_file(&path).or_else(|| heal_missing_project_file(&path))
        else {
            continue;
        };
        let fp = path.join(&file_name);
        let mut name = folder_name.clone();
        let mut created_at = fs::metadata(&fp)
            .and_then(|m| m.modified())
            .map(sys_time_ms)
            .unwrap_or(0);
        let mut pinned = false;
        let mut pin_at = 0u64;
        let mut archived = false;

        if let Ok(txt) = fs::read_to_string(&fp) {
            let trimmed = if txt.trim().is_empty() {
                "[]"
            } else {
                txt.as_str()
            };
            if let Ok(val) = serde_json::from_str::<Value>(trimmed) {
                if let Some(obj) = val.as_object() {
                    if let Some(n) = obj.get("name").and_then(|v| v.as_str()) {
                        if !n.trim().is_empty() {
                            name = n.to_string();
                        }
                    }
                    if let Some(c) = obj.get("createdAt").and_then(|v| v.as_u64()) {
                        created_at = c;
                    }
                    pinned = obj.get("pinned").and_then(|v| v.as_bool()).unwrap_or(false);
                    pin_at = obj.get("pinAt").and_then(|v| v.as_u64()).unwrap_or(0);
                    archived = obj
                        .get("archived")
                        .and_then(|v| v.as_bool())
                        .unwrap_or(false);
                }
            }
        }

        out.push(ProjectSummary {
            id: folder_name,
            name,
            dir: path.to_string_lossy().to_string(),
            created_at,
            pinned,
            pin_at,
            archived,
        });
    }

    out.sort_by(|a, b| {
        b.pinned
            .cmp(&a.pinned)
            .then_with(|| {
                if a.pinned {
                    a.pin_at.cmp(&b.pin_at)
                } else {
                    Ordering::Equal
                }
            })
            .then_with(|| b.created_at.cmp(&a.created_at))
            .then_with(|| natural_cmp(&a.name, &b.name))
    });

    Ok(out)
}

#[tauri::command]
fn create_project(ws_dir: String, name: String) -> Result<ProjectSummary, String> {
    let root = PathBuf::from(&ws_dir);
    if !root.is_dir() {
        return Err("Folder workspace tidak ditemukan.".to_string());
    }
    let folder = unique_dir_name(&root, &name);
    let pdir = root.join(&folder);
    ensure_project_subfolders(&pdir)?;
    let display = name.trim();
    let display = if display.is_empty() {
        folder.clone()
    } else {
        display.to_string()
    };
    let created = now_ms();
    let data = json!({
        "app": "PEMSTD BOARD",
        "type": "pemstd-project",
        "version": 2,
        "id": uid(),
        "name": display,
        "createdAt": created,
        "tasks": []
    });
    let text = serde_json::to_string(&data).map_err(|e| e.to_string())?;
    write_text_atomic(&pdir.join(PROJECT_DB), &text)?;
    Ok(ProjectSummary {
        id: folder,
        name: display,
        dir: pdir.to_string_lossy().to_string(),
        created_at: created,
        pinned: false,
        pin_at: 0,
        archived: false,
    })
}

#[tauri::command]
fn load_project(ws_dir: String, project_id: String) -> Result<Value, String> {
    validate_segment(&project_id)?;
    let pdir = PathBuf::from(&ws_dir).join(&project_id);
    if !pdir.is_dir() {
        return Err("Folder project tidak ditemukan.".to_string());
    }
    let file_name = find_project_file(&pdir)
        .ok_or_else(|| "File .json project tidak ditemukan.".to_string())?;
    ensure_project_subfolders(&pdir)?;
    let fp = pdir.join(&file_name);
    let mod_ms = fs::metadata(&fp)
        .and_then(|m| m.modified())
        .map(sys_time_ms)
        .unwrap_or_else(|_| now_ms());
    let txt = fs::read_to_string(&fp).map_err(|e| format!("Gagal membaca {file_name}: {e}"))?;
    let trimmed = if txt.trim().is_empty() {
        "[]"
    } else {
        txt.as_str()
    };
    let data: Value =
        serde_json::from_str(trimmed).map_err(|e| format!("Format JSON tidak valid: {e}"))?;
    Ok(json!({
        "dirPath": pdir.to_string_lossy().to_string(),
        "fileName": file_name,
        "folderName": project_id,
        "modifiedMs": mod_ms,
        "data": data
    }))
}

#[tauri::command]
fn save_project(project_dir: String, file_name: String, data: Value) -> Result<(), String> {
    validate_segment(&file_name)?;
    let pdir = PathBuf::from(&project_dir);
    if !pdir.is_dir() {
        return Err("Folder project tidak ditemukan.".to_string());
    }
    let serialized = serde_json::to_string(&data).map_err(|e| e.to_string())?;
    write_text_atomic(&pdir.join(&file_name), &serialized)
}

#[tauri::command]
fn backup_project(project_dir: String, file_name: String) -> Result<(), String> {
    validate_segment(&file_name)?;
    let pdir = PathBuf::from(&project_dir);
    let fp = pdir.join(&file_name);
    if let Ok(txt) = fs::read_to_string(&fp) {
        if txt.len() >= 3 {
            let _ = write_text_atomic(&pdir.join("project.bak"), &txt);
        }
    }
    Ok(())
}

#[tauri::command]
fn read_project_raw(project_dir: String) -> Result<Value, String> {
    let pdir = PathBuf::from(&project_dir);
    let file_name = find_project_file(&pdir)
        .ok_or_else(|| "File .json project tidak ditemukan.".to_string())?;
    let fp = pdir.join(&file_name);
    let mod_ms = fs::metadata(&fp)
        .and_then(|m| m.modified())
        .map(sys_time_ms)
        .unwrap_or_else(|_| now_ms());
    let txt = fs::read_to_string(&fp).map_err(|e| format!("Gagal membaca {file_name}: {e}"))?;
    let trimmed = if txt.trim().is_empty() {
        "[]"
    } else {
        txt.as_str()
    };
    let data: Value =
        serde_json::from_str(trimmed).map_err(|e| format!("Format JSON tidak valid: {e}"))?;
    Ok(json!({
        "fileName": file_name,
        "modifiedMs": mod_ms,
        "data": data
    }))
}

#[tauri::command]
fn rename_project(ws_dir: String, old_id: String, new_name: String) -> Result<Value, String> {
    validate_segment(&old_id)?;
    let root = PathBuf::from(&ws_dir);
    let old_dir = root.join(&old_id);
    if !old_dir.is_dir() {
        return Err("Folder project tidak ditemukan.".to_string());
    }
    let file_name = find_project_file(&old_dir)
        .ok_or_else(|| "File .json project tidak ditemukan.".to_string())?;
    let fp = old_dir.join(&file_name);
    let mod_ms = fs::metadata(&fp)
        .and_then(|m| m.modified())
        .map(sys_time_ms)
        .unwrap_or_else(|_| now_ms());
    let txt = fs::read_to_string(&fp).map_err(|e| format!("Gagal membaca project: {e}"))?;
    let trimmed = if txt.trim().is_empty() {
        "[]"
    } else {
        txt.as_str()
    };
    let raw: Value =
        serde_json::from_str(trimmed).map_err(|e| format!("Format JSON tidak valid: {e}"))?;
    let mut obj = match raw {
        Value::Array(arr) => json!({
            "app": "PEMSTD BOARD",
            "type": "pemstd-project",
            "version": 2,
            "id": uid(),
            "name": new_name,
            "createdAt": mod_ms,
            "tasks": arr
        }),
        Value::Object(mut m) => {
            m.insert("name".to_string(), Value::String(new_name.clone()));
            Value::Object(m)
        }
        _ => return Err("Format project tidak valid.".to_string()),
    };
    if let Some(m) = obj.as_object_mut() {
        m.insert("name".to_string(), Value::String(new_name.clone()));
    }
    let serialized = serde_json::to_string(&obj).map_err(|e| e.to_string())?;
    write_text_atomic(&fp, &serialized)?;

    let desired = clean_dir_name(&new_name);
    let mut final_id = old_id.clone();
    if desired != old_id {
        let new_id = if desired.eq_ignore_ascii_case(&old_id) {
            desired.clone()
        } else {
            unique_dir_name(&root, &new_name)
        };
        let new_dir = root.join(&new_id);
        if desired.eq_ignore_ascii_case(&old_id) {
            let tmp_dir = root.join(format!(".rename-{}", uid()));
            move_dir(&old_dir, &tmp_dir)?;
            move_dir(&tmp_dir, &new_dir)?;
        } else {
            move_dir(&old_dir, &new_dir)?;
        }
        final_id = new_id;
    }

    Ok(json!({
        "newId": final_id,
        "newName": new_name
    }))
}

#[tauri::command]
fn save_title_image(
    project_dir: String,
    ext: String,
    data_base64: String,
) -> Result<String, String> {
    let clean_ext = match ext.to_lowercase().as_str() {
        "jpg" | "jpeg" => "jpg",
        "gif" => "gif",
        "webp" => "webp",
        _ => "png",
    };
    let bytes = decode_base64(&data_base64)?;
    let img_dir = PathBuf::from(&project_dir).join("images");
    fs::create_dir_all(&img_dir).map_err(|e| format!("Gagal membuat folder images: {e}"))?;
    let fname = format!("img_{}.{clean_ext}", uid().replace('-', ""));
    fs::write(img_dir.join(&fname), bytes).map_err(|e| format!("Gagal menyimpan gambar: {e}"))?;
    Ok(fname)
}

#[tauri::command]
fn read_title_image(project_dir: String, file_name: String) -> Result<Response, String> {
    validate_segment(&file_name)?;
    let path = PathBuf::from(&project_dir).join("images").join(&file_name);
    let bytes = fs::read(&path).map_err(|e| format!("Gagal membaca gambar: {e}"))?;
    Ok(Response::new(bytes))
}

/* ==========================================================
 * FLOWCHART COMMANDS
 * ========================================================== */

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct FlowSaveItem {
    id: String,
    content: String,
}

fn flow_file_name(id: &str) -> String {
    let cleaned: String = id
        .chars()
        .map(|c| {
            if c.is_ascii_alphanumeric() || c == '_' || c == '.' || c == '-' {
                c
            } else {
                '_'
            }
        })
        .collect();
    let base = cleaned.trim_matches('.');
    let stem = if base.is_empty() { "flow" } else { base };
    format!("{stem}.json")
}

#[tauri::command]
fn flow_load_dir(project_dir: String) -> Result<Vec<Value>, String> {
    let pdir = PathBuf::from(&project_dir);
    if !pdir.is_dir() {
        return Err("Folder project tidak ditemukan.".to_string());
    }
    let dir = pdir.join("flowchart");
    fs::create_dir_all(&dir).map_err(|e| format!("Gagal membuat folder flowchart: {e}"))?;
    let mut out = Vec::new();
    let entries = fs::read_dir(&dir).map_err(|e| format!("Gagal membaca folder flowchart: {e}"))?;
    for ent in entries.flatten() {
        let p = ent.path();
        if !p.is_file() {
            continue;
        }
        let is_json = p
            .extension()
            .and_then(|s| s.to_str())
            .map(|e| e.eq_ignore_ascii_case("json"))
            .unwrap_or(false);
        if !is_json {
            continue;
        }
        let Ok(raw_str) = fs::read_to_string(&p) else {
            continue;
        };
        let Ok(val) = serde_json::from_str::<Value>(&raw_str) else {
            continue;
        };
        let has_id = val
            .as_object()
            .and_then(|m| m.get("id"))
            .and_then(|v| v.as_str())
            .map(|s| !s.is_empty())
            .unwrap_or(false);
        if has_id {
            out.push(val);
        }
    }
    Ok(out)
}

#[tauri::command]
fn flow_save_files(
    project_dir: String,
    saves: Vec<FlowSaveItem>,
    deletes: Vec<String>,
) -> Result<(), String> {
    let pdir = PathBuf::from(&project_dir);
    if !pdir.is_dir() {
        return Err("Folder project tidak ditemukan.".to_string());
    }
    let dir = pdir.join("flowchart");
    fs::create_dir_all(&dir).map_err(|e| format!("Gagal membuat folder flowchart: {e}"))?;
    for item in saves {
        let fname = flow_file_name(&item.id);
        validate_segment(&fname)?;
        write_text_atomic(&dir.join(fname), &item.content)?;
    }
    for id in deletes {
        let fname = flow_file_name(&id);
        if validate_segment(&fname).is_ok() {
            let p = dir.join(fname);
            if p.exists() {
                let _ = fs::remove_file(&p);
            }
        }
    }
    Ok(())
}

#[tauri::command]
fn flow_read_rel_file(project_dir: String, rel_path: String) -> Result<Response, String> {
    let mut path = PathBuf::from(&project_dir);
    let mut depth = 0usize;
    for part in rel_path.split(['/', '\\']) {
        if part.is_empty() {
            continue;
        }
        validate_segment(part)?;
        path.push(part);
        depth += 1;
    }
    if depth == 0 {
        return Err("Path file tidak valid.".to_string());
    }
    let bytes = fs::read(&path).map_err(|e| format!("Gagal membaca asset: {e}"))?;
    Ok(Response::new(bytes))
}

/* ==========================================================
 * NOTES / DOCUMENTS COMMANDS
 * ========================================================== */

fn notes_dir(project_dir: &str) -> Result<PathBuf, String> {
    let pdir = PathBuf::from(project_dir);
    if !pdir.is_dir() {
        return Err("Folder project tidak ditemukan.".to_string());
    }
    let root = pdir.join("notes");
    fs::create_dir_all(&root).map_err(|e| format!("Gagal menyiapkan folder notes: {e}"))?;
    Ok(root)
}

fn notes_safe_name(title: &str) -> String {
    let cleaned: String = title
        .chars()
        .map(|c| {
            if matches!(c, '<' | '>' | ':' | '"' | '/' | '\\' | '|' | '?' | '*') || c <= '\x1f' {
                ' '
            } else {
                c
            }
        })
        .collect();
    let collapsed = cleaned.split_whitespace().collect::<Vec<_>>().join(" ");
    let trimmed = collapsed.trim().trim_end_matches(['.', ' ']);
    if trimmed.is_empty() {
        "Untitled".to_string()
    } else {
        trimmed.chars().take(80).collect()
    }
}

fn notes_unique_file(dir: &Path, title: &str, taken: &[String], current: Option<&str>) -> String {
    let base = notes_safe_name(title);
    let mut i = 1usize;
    loop {
        let cand = if i == 1 {
            format!("{base}.html")
        } else {
            format!("{base} ({i}).html")
        };
        let taken_clash = taken.iter().any(|t| t == &cand);
        let disk_clash = current != Some(cand.as_str()) && dir.join(&cand).exists();
        if !taken_clash && !disk_clash {
            return cand;
        }
        i += 1;
    }
}

#[tauri::command]
fn notes_read_file(project_dir: String, file_name: String) -> Result<Option<String>, String> {
    validate_segment(&file_name)?;
    let pdir = PathBuf::from(&project_dir);
    if !pdir.is_dir() {
        return Ok(None);
    }
    let path = pdir.join("notes").join(&file_name);
    match fs::read_to_string(&path) {
        Ok(txt) => Ok(Some(txt)),
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => Ok(None),
        Err(e) => Err(format!("Gagal membaca dokumen: {e}")),
    }
}

#[tauri::command]
fn notes_write_file(
    project_dir: String,
    title: String,
    preferred_file: Option<String>,
    content: String,
    taken_files: Vec<String>,
) -> Result<String, String> {
    let ndir = notes_dir(&project_dir)?;
    let fname = match preferred_file.as_deref() {
        Some(f) if !f.is_empty() => {
            validate_segment(f)?;
            f.to_string()
        }
        _ => notes_unique_file(&ndir, &title, &taken_files, None),
    };
    write_text_atomic(&ndir.join(&fname), &content)?;
    Ok(fname)
}

#[tauri::command]
fn notes_rename_file(
    project_dir: String,
    old_file: String,
    title: String,
    taken_files: Vec<String>,
) -> Result<String, String> {
    validate_segment(&old_file)?;
    let ndir = notes_dir(&project_dir)?;
    let new_file = notes_unique_file(&ndir, &title, &taken_files, Some(&old_file));
    if new_file == old_file {
        return Ok(old_file);
    }
    let old_path = ndir.join(&old_file);
    if old_path.exists() {
        let new_path = ndir.join(&new_file);
        if fs::rename(&old_path, &new_path).is_err() {
            let content = fs::read_to_string(&old_path)
                .map_err(|e| format!("Gagal membaca dokumen lama: {e}"))?;
            write_text_atomic(&new_path, &content)?;
            let _ = fs::remove_file(&old_path);
        }
    }
    Ok(new_file)
}

#[tauri::command]
fn notes_delete_file(
    project_dir: String,
    file_name: Option<String>,
    source_file: Option<String>,
) -> Result<(), String> {
    let pdir = PathBuf::from(&project_dir);
    let ndir = pdir.join("notes");
    if let Some(f) = file_name.as_deref() {
        if !f.is_empty() {
            validate_segment(f)?;
            let p = ndir.join(f);
            if p.exists() {
                fs::remove_file(&p).map_err(|e| format!("Gagal menghapus dokumen: {e}"))?;
            }
        }
    }
    if let Some(sf) = source_file.as_deref() {
        if !sf.is_empty() {
            validate_segment(sf)?;
            let sp = ndir.join("files").join(sf);
            if sp.exists() {
                let _ = fs::remove_file(&sp);
            }
        }
    }
    Ok(())
}

#[tauri::command]
fn notes_save_source(
    project_dir: String,
    file_name: String,
    data_base64: String,
) -> Result<String, String> {
    let ndir = notes_dir(&project_dir)?;
    let fdir = ndir.join("files");
    fs::create_dir_all(&fdir).map_err(|e| format!("Gagal membuat folder notes/files: {e}"))?;
    let cleaned: String = file_name
        .chars()
        .map(|c| {
            if matches!(c, '<' | '>' | ':' | '"' | '/' | '\\' | '|' | '?' | '*') || c <= '\x1f' {
                '_'
            } else {
                c
            }
        })
        .collect();
    let base = cleaned.trim().trim_start_matches('.').to_string();
    let safe = if base.is_empty() || base == "." || base == ".." {
        "file".to_string()
    } else {
        base
    };
    validate_segment(&safe)?;
    let unique = unique_file_name(&fdir, &safe, 0);
    let bytes = decode_base64(&data_base64)?;
    fs::write(fdir.join(&unique), bytes)
        .map_err(|e| format!("Gagal menyimpan file sumber: {e}"))?;
    Ok(unique)
}

/* ==========================================================
 * FILE CONTAINER COMMANDS
 * ========================================================== */

fn fcn_root(project_dir: &str) -> Result<PathBuf, String> {
    let pdir = PathBuf::from(project_dir);
    if !pdir.is_dir() {
        return Err("Folder project tidak ditemukan.".to_string());
    }
    let root = pdir.join(FCN_ROOT_NAME);
    fs::create_dir_all(root.join(FCN_EXPORTS))
        .map_err(|e| format!("Gagal menyiapkan File Container: {e}"))?;
    Ok(root)
}

#[tauri::command]
fn fcn_scan_folders(project_dir: String) -> Result<Vec<String>, String> {
    let root = fcn_root(&project_dir)?;
    let entries = fs::read_dir(&root).map_err(|e| format!("Gagal membaca File Container: {e}"))?;
    let mut folders = Vec::new();
    for ent in entries.flatten() {
        if ent.path().is_dir() {
            if let Ok(name) = ent.file_name().into_string() {
                folders.push(name);
            }
        }
    }
    folders.sort_by(|a, b| {
        if a == FCN_EXPORTS && b != FCN_EXPORTS {
            Ordering::Less
        } else if b == FCN_EXPORTS && a != FCN_EXPORTS {
            Ordering::Greater
        } else {
            natural_cmp(a, b)
        }
    });
    Ok(folders)
}

#[tauri::command]
fn fcn_scan_files(project_dir: String, folder_name: String) -> Result<Vec<FcnFileEntry>, String> {
    validate_segment(&folder_name)?;
    let dir = fcn_root(&project_dir)?.join(&folder_name);
    if !dir.is_dir() {
        return Err("Folder tidak ditemukan.".to_string());
    }
    let entries = fs::read_dir(&dir).map_err(|e| format!("Gagal membaca folder: {e}"))?;
    let mut files = Vec::new();
    for ent in entries.flatten() {
        let p = ent.path();
        if !p.is_file() {
            continue;
        }
        let Ok(name) = ent.file_name().into_string() else {
            continue;
        };
        if is_temp_file(&name) {
            continue;
        }
        if let Ok(md) = fs::metadata(&p) {
            let mod_ms = md.modified().map(sys_time_ms).unwrap_or(0);
            files.push(FcnFileEntry {
                name,
                size: md.len(),
                mod_ms,
            });
        }
    }
    files.sort_by(|a, b| natural_cmp(&a.name, &b.name));
    Ok(files)
}

#[tauri::command]
fn fcn_create_folder(project_dir: String, name: String) -> Result<String, String> {
    let safe = safe_file_name(&name);
    validate_segment(&safe)?;
    let root = fcn_root(&project_dir)?;
    if let Ok(ents) = fs::read_dir(&root) {
        for ent in ents.flatten() {
            if let Ok(existing) = ent.file_name().into_string() {
                if existing.eq_ignore_ascii_case(&safe) {
                    return Err(format!("Folder “{safe}” sudah ada."));
                }
            }
        }
    }
    fs::create_dir_all(root.join(&safe)).map_err(|e| format!("Gagal membuat folder: {e}"))?;
    Ok(safe)
}

#[tauri::command]
fn fcn_rename_folder(
    project_dir: String,
    old_name: String,
    new_name: String,
) -> Result<String, String> {
    validate_segment(&old_name)?;
    if old_name == FCN_EXPORTS {
        return Err("Folder “exports” bawaan, tidak bisa diubah namanya.".to_string());
    }
    let safe = safe_file_name(&new_name);
    validate_segment(&safe)?;
    let root = fcn_root(&project_dir)?;
    let old_dir = root.join(&old_name);
    if !old_dir.is_dir() {
        return Err("Folder asal tidak ditemukan.".to_string());
    }
    if safe != old_name && !safe.eq_ignore_ascii_case(&old_name) {
        if let Ok(ents) = fs::read_dir(&root) {
            for ent in ents.flatten() {
                if let Ok(existing) = ent.file_name().into_string() {
                    if existing.eq_ignore_ascii_case(&safe) {
                        return Err(format!("Folder “{safe}” sudah ada."));
                    }
                }
            }
        }
    }
    let new_dir = root.join(&safe);
    if safe.eq_ignore_ascii_case(&old_name) && safe != old_name {
        let tmp = root.join(format!(".ren-{}", uid()));
        move_dir(&old_dir, &tmp)?;
        move_dir(&tmp, &new_dir)?;
    } else if safe != old_name {
        move_dir(&old_dir, &new_dir)?;
    }
    Ok(safe)
}

#[tauri::command]
fn fcn_delete_folder(project_dir: String, name: String) -> Result<(), String> {
    validate_segment(&name)?;
    if name == FCN_EXPORTS {
        return Err("Folder “exports” bawaan, tidak bisa dihapus.".to_string());
    }
    let target = fcn_root(&project_dir)?.join(&name);
    if target.is_dir() {
        fs::remove_dir_all(&target).map_err(|e| format!("Gagal menghapus folder: {e}"))?;
    }
    Ok(())
}

#[tauri::command]
fn fcn_write_file_base64(
    project_dir: String,
    folder_name: String,
    file_name: String,
    data_base64: String,
) -> Result<String, String> {
    validate_segment(&folder_name)?;
    let safe = safe_file_name(&file_name);
    let safe = if safe.is_empty() {
        "file".to_string()
    } else {
        safe
    };
    validate_segment(&safe)?;
    let dir = fcn_root(&project_dir)?.join(&folder_name);
    fs::create_dir_all(&dir).map_err(|e| format!("Gagal membuat folder tujuan: {e}"))?;
    let bytes = decode_base64(&data_base64)?;
    let final_name = unique_file_name(&dir, &safe, 1);
    fs::write(dir.join(&final_name), bytes).map_err(|e| format!("Gagal menulis file: {e}"))?;
    Ok(final_name)
}

#[tauri::command]
fn fcn_copy_files(
    project_dir: String,
    folder_name: String,
    src_paths: Vec<String>,
) -> Result<Vec<String>, String> {
    validate_segment(&folder_name)?;
    let dir = fcn_root(&project_dir)?.join(&folder_name);
    fs::create_dir_all(&dir).map_err(|e| format!("Gagal membuat folder tujuan: {e}"))?;
    let mut added = Vec::new();
    for raw in src_paths {
        let src = PathBuf::from(&raw);
        if !src.is_file() {
            continue;
        }
        let orig = src.file_name().and_then(|s| s.to_str()).unwrap_or("file");
        let safe = safe_file_name(orig);
        let safe = if safe.is_empty() {
            "file".to_string()
        } else {
            safe
        };
        let final_name = unique_file_name(&dir, &safe, 1);
        fs::copy(&src, dir.join(&final_name))
            .map_err(|e| format!("Gagal menyalin “{orig}”: {e}"))?;
        added.push(final_name);
    }
    Ok(added)
}

#[tauri::command]
fn fcn_read_file(
    project_dir: String,
    folder_name: String,
    file_name: String,
) -> Result<Response, String> {
    validate_segment(&folder_name)?;
    validate_segment(&file_name)?;
    let path = fcn_root(&project_dir)?.join(&folder_name).join(&file_name);
    let bytes = fs::read(&path).map_err(|e| format!("Gagal membaca file: {e}"))?;
    Ok(Response::new(bytes))
}

#[tauri::command]
fn fcn_rename_file(
    project_dir: String,
    folder_name: String,
    old_name: String,
    new_name: String,
) -> Result<String, String> {
    validate_segment(&folder_name)?;
    validate_segment(&old_name)?;
    let mut nm = safe_file_name(&new_name);
    if nm.is_empty() || nm == old_name {
        return Ok(old_name);
    }
    if let (_, Some(old_ext)) = split_name_ext(&old_name) {
        if split_name_ext(&nm).1.is_none() {
            nm = format!("{nm}.{old_ext}");
        }
    }
    validate_segment(&nm)?;
    let dir = fcn_root(&project_dir)?.join(&folder_name);
    let old_path = dir.join(&old_name);
    if !old_path.is_file() {
        return Err("File tidak ditemukan.".to_string());
    }
    let same_ci = nm.eq_ignore_ascii_case(&old_name);
    let new_path = dir.join(&nm);
    if !same_ci && new_path.exists() {
        return Err(format!("Sudah ada file bernama “{nm}”."));
    }
    if same_ci {
        let tmp = dir.join(format!(".ren-{}", uid()));
        fs::rename(&old_path, &tmp).map_err(|e| format!("Gagal mengubah nama file: {e}"))?;
        fs::rename(&tmp, &new_path).map_err(|e| format!("Gagal mengubah nama file: {e}"))?;
    } else {
        fs::rename(&old_path, &new_path).map_err(|e| format!("Gagal mengubah nama file: {e}"))?;
    }
    Ok(nm)
}

#[tauri::command]
fn fcn_delete_file(
    project_dir: String,
    folder_name: String,
    file_name: String,
) -> Result<(), String> {
    validate_segment(&folder_name)?;
    validate_segment(&file_name)?;
    let path = fcn_root(&project_dir)?.join(&folder_name).join(&file_name);
    if path.is_file() {
        fs::remove_file(&path).map_err(|e| format!("Gagal menghapus file: {e}"))?;
    }
    Ok(())
}

fn reveal_path_os(path: &Path) -> bool {
    #[cfg(target_os = "windows")]
    {
        use std::os::windows::process::CommandExt;
        return std::process::Command::new("explorer")
            .raw_arg(format!("/select,\"{}\"", path.display()))
            .spawn()
            .is_ok();
    }
    #[cfg(target_os = "macos")]
    {
        return std::process::Command::new("open")
            .args(["-R", &path.to_string_lossy()])
            .spawn()
            .is_ok();
    }
    #[cfg(all(not(target_os = "windows"), not(target_os = "macos")))]
    {
        if let Some(parent) = path.parent() {
            return std::process::Command::new("xdg-open")
                .arg(parent)
                .spawn()
                .is_ok();
        }
        false
    }
}

#[tauri::command]
fn fcn_open_file(
    app: AppHandle,
    project_dir: String,
    folder_name: String,
    file_name: String,
) -> String {
    let Ok(_) = validate_segment(&folder_name) else {
        return "blocked".to_string();
    };
    let Ok(_) = validate_segment(&file_name) else {
        return "blocked".to_string();
    };
    let Ok(root) = fcn_root(&project_dir) else {
        return "notfound".to_string();
    };
    let full = root.join(&folder_name).join(&file_name);
    if !full.is_file() {
        return "notfound".to_string();
    }
    let ext = full
        .extension()
        .and_then(|s| s.to_str())
        .unwrap_or("")
        .to_lowercase();
    let danger = matches!(
        ext.as_str(),
        "exe"
            | "bat"
            | "cmd"
            | "com"
            | "msi"
            | "scr"
            | "vbs"
            | "vbe"
            | "wsf"
            | "ps1"
            | "psm1"
            | "lnk"
            | "jar"
            | "reg"
            | "hta"
            | "cpl"
            | "pif"
            | "msc"
            | "dll"
    );
    if danger {
        reveal_path_os(&full);
        return "revealed".to_string();
    }
    match app
        .opener()
        .open_path(full.to_string_lossy().to_string(), None::<&str>)
    {
        Ok(_) => "ok".to_string(),
        Err(e) => e.to_string(),
    }
}

#[tauri::command]
fn fcn_reveal_file(project_dir: String, folder_name: String, file_name: String) -> bool {
    if validate_segment(&folder_name).is_err() || validate_segment(&file_name).is_err() {
        return false;
    }
    let Ok(root) = fcn_root(&project_dir) else {
        return false;
    };
    let full = root.join(&folder_name).join(&file_name);
    if !full.is_file() {
        return false;
    }
    reveal_path_os(&full)
}

/* ==========================================================
 * NATIVE WINDOWS: DRAG KELUAR APP + COPY FILE KE CLIPBOARD
 * (tanpa plugin tambahan; memakai OLE / shell data object Windows)
 * ========================================================== */

#[cfg(windows)]
mod winshell {
    use std::os::windows::ffi::OsStrExt;
    use std::path::Path;
    use windows::Win32::Foundation::{
        BOOL, DRAGDROP_S_CANCEL, DRAGDROP_S_DROP, DRAGDROP_S_USEDEFAULTCURSORS, S_OK,
    };
    use windows::Win32::System::Com::{IBindCtx, IDataObject};
    use windows::Win32::System::Ole::{
        DROPEFFECT, DROPEFFECT_COPY, DoDragDrop, IDropSource, IDropSource_Impl, OleFlushClipboard,
        OleInitialize, OleSetClipboard,
    };
    use windows::Win32::System::SystemServices::{MK_LBUTTON, MODIFIERKEYS_FLAGS};
    use windows::Win32::UI::Shell::{BHID_DataObject, IShellItem, SHCreateItemFromParsingName};
    use windows::core::{HRESULT, PCWSTR, implement};

    #[implement(IDropSource)]
    struct DropSource;

    #[allow(non_snake_case)]
    impl IDropSource_Impl for DropSource_Impl {
        fn QueryContinueDrag(
            &self,
            fescapepressed: BOOL,
            grfkeystate: MODIFIERKEYS_FLAGS,
        ) -> HRESULT {
            if fescapepressed.as_bool() {
                DRAGDROP_S_CANCEL
            } else if (grfkeystate.0 & MK_LBUTTON.0) == 0 {
                DRAGDROP_S_DROP
            } else {
                S_OK
            }
        }
        fn GiveFeedback(&self, _dweffect: DROPEFFECT) -> HRESULT {
            DRAGDROP_S_USEDEFAULTCURSORS
        }
    }

    fn data_object_for(path: &Path) -> Result<IDataObject, String> {
        let wide: Vec<u16> = path
            .as_os_str()
            .encode_wide()
            .chain(std::iter::once(0))
            .collect();
        unsafe {
            let _ = OleInitialize(None);
            let item: IShellItem =
                SHCreateItemFromParsingName(PCWSTR(wide.as_ptr()), None::<&IBindCtx>)
                    .map_err(|e| format!("Gagal membaca file: {e}"))?;
            item.BindToHandler::<_, IDataObject>(None::<&IBindCtx>, &BHID_DataObject)
                .map_err(|e| format!("Gagal menyiapkan data file: {e}"))
        }
    }

    /// Drag native: file bisa dilepas ke WhatsApp, Explorer, browser, email, dll sebagai file asli.
    pub fn start_drag(path: &Path) -> Result<(), String> {
        let data = data_object_for(path)?;
        let source: IDropSource = DropSource.into();
        let mut effect = DROPEFFECT(0);
        unsafe {
            let _ = DoDragDrop(&data, &source, DROPEFFECT_COPY, &mut effect);
        }
        Ok(())
    }

    /// Taruh file ke clipboard Windows (bisa di-paste sebagai lampiran / ke Explorer).
    pub fn copy_to_clipboard(path: &Path) -> Result<(), String> {
        let data = data_object_for(path)?;
        unsafe {
            OleSetClipboard(&data).map_err(|e| format!("Gagal mengisi clipboard: {e}"))?;
            let _ = OleFlushClipboard();
        }
        Ok(())
    }
}

#[cfg(windows)]
fn run_powershell(script: &str) -> Option<String> {
    use std::os::windows::process::CommandExt;
    let utf16: Vec<u8> = script
        .encode_utf16()
        .flat_map(|u| u.to_le_bytes())
        .collect();
    let encoded = encode_base64(&utf16);
    let out = std::process::Command::new("powershell")
        .args([
            "-NoProfile",
            "-NonInteractive",
            "-STA",
            "-WindowStyle",
            "Hidden",
            "-EncodedCommand",
            &encoded,
        ])
        .creation_flags(0x0800_0000)
        .output()
        .ok()?;
    Some(String::from_utf8_lossy(&out.stdout).to_string())
}

#[cfg(windows)]
fn encode_base64(data: &[u8]) -> String {
    const T: &[u8; 64] = b"ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
    let mut out = String::with_capacity((data.len() + 2) / 3 * 4);
    for ch in data.chunks(3) {
        let b = [ch[0], *ch.get(1).unwrap_or(&0), *ch.get(2).unwrap_or(&0)];
        let n = ((b[0] as u32) << 16) | ((b[1] as u32) << 8) | (b[2] as u32);
        out.push(T[((n >> 18) & 63) as usize] as char);
        out.push(T[((n >> 12) & 63) as usize] as char);
        out.push(if ch.len() > 1 {
            T[((n >> 6) & 63) as usize] as char
        } else {
            '='
        });
        out.push(if ch.len() > 2 {
            T[(n & 63) as usize] as char
        } else {
            '='
        });
    }
    out
}

fn fcn_file_path(project_dir: &str, folder_name: &str, file_name: &str) -> Result<PathBuf, String> {
    validate_segment(folder_name)?;
    validate_segment(file_name)?;
    let full = fcn_root(project_dir)?.join(folder_name).join(file_name);
    if !full.is_file() {
        return Err("File tidak ditemukan.".to_string());
    }
    Ok(full)
}

/// Mulai drag native OS untuk satu file (dipanggil saat kartu diseret keluar dari app).
#[tauri::command]
fn fcn_native_drag(
    project_dir: String,
    folder_name: String,
    file_name: String,
) -> Result<bool, String> {
    let full = fcn_file_path(&project_dir, &folder_name, &file_name)?;
    #[cfg(windows)]
    {
        winshell::start_drag(&full)?;
        Ok(true)
    }
    #[cfg(not(windows))]
    {
        let _ = full;
        Err("Drag native hanya didukung di Windows.".to_string())
    }
}

/// Copy file (sebagai file asli) ke clipboard sistem.
#[tauri::command]
fn fcn_clipboard_copy_file(
    project_dir: String,
    folder_name: String,
    file_name: String,
) -> Result<bool, String> {
    let full = fcn_file_path(&project_dir, &folder_name, &file_name)?;
    #[cfg(windows)]
    {
        winshell::copy_to_clipboard(&full)?;
        Ok(true)
    }
    #[cfg(not(windows))]
    {
        let _ = full;
        Err("Copy file ke clipboard hanya didukung di Windows.".to_string())
    }
}

/// Baca daftar path file yang sedang ada di clipboard (hasil Copy dari Explorer / app ini).
#[tauri::command]
fn fcn_clipboard_files() -> Vec<String> {
    #[cfg(windows)]
    {
        let script = "[Console]::OutputEncoding=[Text.Encoding]::UTF8; \
                      Add-Type -AssemblyName System.Windows.Forms; \
                      if ([Windows.Forms.Clipboard]::ContainsFileDropList()) { \
                        foreach ($f in [Windows.Forms.Clipboard]::GetFileDropList()) { [Console]::Out.WriteLine($f) } }";
        let Some(txt) = run_powershell(script) else {
            return Vec::new();
        };
        txt.lines()
            .map(|l| l.trim().trim_start_matches('\u{feff}').to_string())
            .filter(|l| !l.is_empty() && Path::new(l).is_file())
            .collect()
    }
    #[cfg(not(windows))]
    {
        Vec::new()
    }
}

/// Path lengkap file (untuk "Copy path").
#[tauri::command]
fn fcn_file_full_path(
    project_dir: String,
    folder_name: String,
    file_name: String,
) -> Result<String, String> {
    let full = fcn_file_path(&project_dir, &folder_name, &file_name)?;
    let s = full.to_string_lossy().to_string();
    Ok(s.strip_prefix(r"\\?\").map(|x| x.to_string()).unwrap_or(s))
}

#[tauri::command]
fn fcn_watch(
    app: AppHandle,
    window: WebviewWindow,
    state: State<'_, AppState>,
    project_dir: String,
) -> Result<bool, String> {
    let full = fcn_root(&project_dir)?;
    let label = window.label().to_string();
    {
        let mut watchers = state.watchers.lock().unwrap();
        if let Some(cur) = watchers.get(&label) {
            if cur.dir == full {
                return Ok(true);
            }
            cur.stop.store(true, AtomicOrdering::Relaxed);
        }
        let stop = Arc::new(AtomicBool::new(false));
        let stop_bg = Arc::clone(&stop);
        let dir_bg = full.clone();
        let app_bg = app.clone();
        let label_bg = label.clone();

        watchers.insert(label, WatcherEntry { dir: full, stop });

        std::thread::spawn(move || {
            let mut last_sig = fcn_sig(&dir_bg);
            while !stop_bg.load(AtomicOrdering::Relaxed) {
                std::thread::sleep(Duration::from_millis(800));
                if stop_bg.load(AtomicOrdering::Relaxed) {
                    break;
                }
                if !dir_bg.is_dir() {
                    break;
                }
                let next = fcn_sig(&dir_bg);
                if next != last_sig {
                    last_sig = next;
                    let _ = app_bg.emit_to(label_bg.as_str(), "fcn:changed", ());
                }
            }
        });
    }
    Ok(true)
}

#[tauri::command]
fn fcn_unwatch(window: WebviewWindow, state: State<'_, AppState>) -> bool {
    stop_watcher_for_window(&state, window.label());
    true
}

/* ==========================================================
 * MULTI-WINDOW PROJECT LOCKS
 * ========================================================== */

#[tauri::command]
fn proj_claim(
    app: AppHandle,
    window: WebviewWindow,
    state: State<'_, AppState>,
    key: String,
) -> bool {
    let label = window.label().to_string();
    {
        let mut map = state.proj_locks.lock().unwrap();
        if let Some(owner) = map.get(&key) {
            if owner != &label && app.get_webview_window(owner).is_some() {
                return false;
            }
        }
        map.retain(|_, v| v != &label);
        map.insert(key, label);
    }
    broadcast_locks(&app, &state);
    true
}

#[tauri::command]
fn proj_release(app: AppHandle, window: WebviewWindow, state: State<'_, AppState>) {
    release_locks_for_window(&app, &state, window.label());
}

#[tauri::command]
fn proj_list(window: WebviewWindow, state: State<'_, AppState>) -> Vec<String> {
    let label = window.label();
    let map = state.proj_locks.lock().unwrap();
    map.iter()
        .filter_map(|(k, owner)| {
            if owner != label {
                Some(k.clone())
            } else {
                None
            }
        })
        .collect()
}

#[tauri::command]
fn proj_focus(app: AppHandle, state: State<'_, AppState>, key: String) {
    let owner = {
        let map = state.proj_locks.lock().unwrap();
        map.get(&key).cloned()
    };
    if let Some(label) = owner {
        if let Some(w) = app.get_webview_window(&label) {
            let _ = w.unminimize();
            let _ = w.show();
            let _ = w.set_focus();
        }
    }
}

/* ==========================================================
 * WINDOW CONTROLS, ZOOM & SHELL HELPERS
 * ========================================================== */

#[tauri::command]
fn app_version(app: AppHandle) -> String {
    app.package_info().version.to_string()
}

#[tauri::command]
fn open_external(app: AppHandle, url: String) {
    let lower = url.to_lowercase();
    let ok = lower.starts_with("https://pemstd.my.id")
        || (lower.starts_with("https://") && lower.contains(".pemstd.my.id"));
    if ok {
        let _ = app.opener().open_url(url, None::<&str>);
    }
}

#[tauri::command]
fn show_folder(app: AppHandle, path: String) -> bool {
    let p = PathBuf::from(&path);
    if !p.is_dir() {
        return false;
    }
    app.opener()
        .open_path(p.to_string_lossy().to_string(), None::<&str>)
        .is_ok()
}

#[tauri::command]
fn win_minimize(window: WebviewWindow) {
    let _ = window.minimize();
}

#[tauri::command]
fn win_start_dragging(window: WebviewWindow) {
    let _ = window.start_dragging();
}

#[tauri::command]
fn win_toggle_fullscreen(window: WebviewWindow) {
    if window.is_fullscreen().unwrap_or(false) {
        let _ = window.set_fullscreen(false);
    } else if window.is_maximized().unwrap_or(false) {
        let _ = window.unmaximize();
    } else {
        let _ = window.set_fullscreen(true);
    }
    let (like, real) = fs_like(&window);
    let _ = window.emit("win:fullscreen-changed", (like, real));
}

#[tauri::command]
fn win_fullscreen_state(window: WebviewWindow) -> (bool, bool) {
    fs_like(&window)
}

#[tauri::command]
fn win_close_confirmed(app: AppHandle, window: WebviewWindow, state: State<'_, AppState>) {
    let label = window.label().to_string();
    {
        let mut ok = state.close_ok.lock().unwrap();
        ok.insert(label.clone());
    }
    stop_watcher_for_window(&state, &label);
    release_locks_for_window(&app, &state, &label);
    let _ = window.close();
}

#[tauri::command]
fn set_zoom(window: WebviewWindow, factor: f64) -> Result<(), String> {
    window
        .set_zoom(factor.clamp(0.5, 1.5))
        .map_err(|e| e.to_string())
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
/// Notifikasi native Windows (toast di pojok kanan bawah + suara sistem) untuk timer fokus.
#[tauri::command]
fn notify_native(app: AppHandle, title: String, body: String) -> Result<(), String> {
    use tauri_plugin_notification::NotificationExt;
    app.notification()
        .builder()
        .title(title)
        .body(body)
        .sound("Default")
        .show()
        .map_err(|e| e.to_string())
}

#[tauri::command]
fn get_free_disk_space(path: Option<String>) -> Result<u64, String> {
    #[cfg(windows)]
    {
        use std::os::windows::ffi::OsStrExt;
        #[link(name = "kernel32")]
        unsafe extern "system" {
            fn GetDiskFreeSpaceExW(
                lpDirectoryName: *const u16,
                lpFreeBytesAvailableToCaller: *mut u64,
                lpTotalNumberOfBytes: *mut u64,
                lpTotalNumberOfFreeBytes: *mut u64,
            ) -> i32;
        }
        let target = path.unwrap_or_else(|| {
            std::env::var("LOCALAPPDATA").unwrap_or_else(|_| "C:\\".to_string())
        });
        let wide: Vec<u16> = std::ffi::OsStr::new(&target)
            .encode_wide()
            .chain(std::iter::once(0))
            .collect();
        let mut free_bytes: u64 = 0;
        let ok = unsafe {
            GetDiskFreeSpaceExW(
                wide.as_ptr(),
                &mut free_bytes,
                std::ptr::null_mut(),
                std::ptr::null_mut(),
            )
        };
        if ok != 0 {
            return Ok(free_bytes);
        }
        return Err("Gagal membaca sisa kapasitas disk.".to_string());
    }
    #[cfg(not(windows))]
    {
        let _ = path;
        Ok(u64::MAX)
    }
}

pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_updater::Builder::new().build())
        .manage(AppState::default())
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_process::init())
        .plugin(tauri_plugin_notification::init())
        .on_window_event(|window, event| {
            let app = window.app_handle();
            let state = app.state::<AppState>();
            match event {
                WindowEvent::CloseRequested { api, .. } => {
                    let allowed = {
                        let ok = state.close_ok.lock().unwrap();
                        ok.contains(window.label())
                    };
                    if !allowed {
                        api.prevent_close();
                        let _ = window.emit("win:close-request", ());
                    }
                }
                WindowEvent::Resized(_) | WindowEvent::Moved(_) => {
                    if let Some(w) = app.get_webview_window(window.label()) {
                        let (like, real) = fs_like(&w);
                        let _ = w.emit("win:fullscreen-changed", (like, real));
                    }
                }
                WindowEvent::DragDrop(ev) => {
                    use tauri::DragDropEvent;
                    match ev {
                        DragDropEvent::Enter { paths, position } => {
                            let p: Vec<String> = paths
                                .iter()
                                .map(|x| x.to_string_lossy().to_string())
                                .collect();
                            let _ = window.emit(
                                "fcn:os-drag",
                                json!({ "x": position.x, "y": position.y, "paths": p }),
                            );
                        }
                        DragDropEvent::Over { position } => {
                            let _ = window
                                .emit("fcn:os-drag", json!({ "x": position.x, "y": position.y }));
                        }
                        DragDropEvent::Drop { paths, position } => {
                            let p: Vec<String> = paths
                                .iter()
                                .map(|x| x.to_string_lossy().to_string())
                                .collect();
                            let _ = window.emit(
                                "fcn:os-drop",
                                json!({ "x": position.x, "y": position.y, "paths": p }),
                            );
                        }
                        DragDropEvent::Leave => {
                            let _ = window.emit("fcn:os-drag-leave", ());
                        }
                        _ => {}
                    }
                }
                WindowEvent::Destroyed => {
                    let label = window.label().to_string();
                    state.close_ok.lock().unwrap().remove(&label);
                    stop_watcher_for_window(&state, &label);
                    release_locks_for_window(app, &state, &label);
                }
                _ => {}
            }
        })
        .invoke_handler(tauri::generate_handler![
            notify_native,
            create_workspace,
            open_workspace,
            verify_workspace,
            scan_projects,
            create_project,
            load_project,
            save_project,
            backup_project,
            read_project_raw,
            rename_project,
            save_title_image,
            read_title_image,
            flow_load_dir,
            flow_save_files,
            flow_read_rel_file,
            notes_read_file,
            notes_write_file,
            notes_rename_file,
            notes_delete_file,
            notes_save_source,
            fcn_scan_folders,
            fcn_scan_files,
            fcn_create_folder,
            fcn_rename_folder,
            fcn_delete_folder,
            fcn_write_file_base64,
            fcn_copy_files,
            fcn_read_file,
            fcn_rename_file,
            fcn_delete_file,
            fcn_open_file,
            fcn_reveal_file,
            fcn_native_drag,
            fcn_clipboard_copy_file,
            fcn_clipboard_files,
            fcn_file_full_path,
            fcn_watch,
            fcn_unwatch,
            proj_claim,
            proj_release,
            proj_list,
            proj_focus,
            app_version,
            open_external,
            show_folder,
            win_minimize,
            win_start_dragging,
            win_toggle_fullscreen,
            win_fullscreen_state,
            win_close_confirmed,
            set_zoom,
            win_close_confirmed,
            get_free_disk_space
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
