use serde::Serialize;
use tauri::{
    AppHandle, Emitter, Manager, WebviewUrl, WebviewWindow, WebviewWindowBuilder, WindowEvent,
};
use tauri_plugin_dialog::DialogExt;

const CANVAS_LABEL: &str = "canvas";
const MAIN_LABEL: &str = "main";
const EVENT_CANVAS_STATUS: &str = "canvas-status";

#[derive(Serialize, Clone)]
struct VerseRow {
    b: u32,
    c: u32,
    v: u32,
    t: String,
}

fn canvas_window(app: &AppHandle) -> Option<WebviewWindow> {
    app.get_webview_window(CANVAS_LABEL)
}

#[tauri::command]
fn open_canvas(app: AppHandle) -> Result<bool, String> {
    if let Some(win) = canvas_window(&app) {
        let _ = win.show();
        let _ = win.unminimize();
        let _ = win.set_focus();
        return Ok(true);
    }
    // Fallback: if the configured window is missing, create it and attach the
    // same hide-on-close handling used by the setup hook.
    let win = WebviewWindowBuilder::new(&app, CANVAS_LABEL, WebviewUrl::App("canvas.html".into()))
        .title("ServicePrompt - Canvas")
        .inner_size(1024.0, 640.0)
        .min_inner_size(480.0, 300.0)
        .build()
        .map_err(|e| e.to_string())?;
    let _ = win.show();
    let _ = win.set_focus();
    let _ = app.emit_to(MAIN_LABEL, EVENT_CANVAS_STATUS, true);
    Ok(true)
}

#[tauri::command]
fn canvas_status(app: AppHandle) -> bool {
    canvas_window(&app)
        .map(|w| w.is_visible().unwrap_or(false))
        .unwrap_or(false)
}

#[tauri::command]
fn toggle_canvas_fullscreen(app: AppHandle) -> Result<bool, String> {
    let win = canvas_window(&app).ok_or_else(|| "canvas window not open".to_string())?;
    let full = win.is_fullscreen().map_err(|e| e.to_string())?;
    win.set_fullscreen(!full).map_err(|e| e.to_string())?;
    Ok(!full)
}

#[tauri::command]
fn set_canvas_fullscreen(app: AppHandle, fullscreen: bool) -> Result<(), String> {
    if let Some(win) = canvas_window(&app) {
        win.set_fullscreen(fullscreen).map_err(|e| e.to_string())?;
    }
    Ok(())
}

#[tauri::command]
fn close_canvas(app: AppHandle) -> bool {
    if let Some(win) = canvas_window(&app) {
        // Hide rather than destroy so the webview (and its listeners) stay alive.
        let _ = win.hide();
        return true;
    }
    false
}

#[tauri::command]
fn pick_bible_file(app: AppHandle) -> Result<Option<String>, String> {
    let picked = app
        .dialog()
        .file()
        .set_title("Select a Bible database or text file")
        .add_filter("Bible files", &["json", "sqlite", "sqlite3", "db", "xml", "usfm", "txt"])
        .blocking_pick_file();
    Ok(picked.map(|p| p.to_string()))
}

#[tauri::command]
fn read_file_text(path: String) -> Result<String, String> {
    std::fs::read_to_string(&path).map_err(|e| e.to_string())
}

#[tauri::command]
fn save_text_file(path: String, content: String) -> Result<(), String> {
    std::fs::write(&path, content).map_err(|e| e.to_string())
}

#[tauri::command]
fn pick_save_path(app: AppHandle, default_name: String) -> Result<Option<String>, String> {
    let picked = app
        .dialog()
        .file()
        .set_title("Choose where to save")
        .set_file_name(default_name)
        .add_filter("JSON backup", &["json"])
        .blocking_save_file();
    Ok(picked.map(|p| p.to_string()))
}

#[tauri::command]
fn pick_open_path(app: AppHandle) -> Result<Option<String>, String> {
    let picked = app
        .dialog()
        .file()
        .set_title("Select a backup file")
        .add_filter("JSON backup", &["json"])
        .blocking_pick_file();
    Ok(picked.map(|p| p.to_string()))
}

fn column_for(table: &str, conn: &rusqlite::Connection, candidates: &[&str]) -> Option<String> {
    let mut stmt = conn
        .prepare(&format!("PRAGMA table_info({})", table))
        .map_err(|e| e.to_string())
        .ok()?;
    let names: Vec<String> = stmt
        .query_map([], |row| row.get(1))
        .ok()?
        .filter_map(|r| r.ok())
        .collect();
    drop(stmt);
    for c in candidates {
        let lower = c.to_lowercase();
        if names.iter().any(|n| n.to_lowercase() == lower) {
            return Some(c.to_string());
        }
    }
    None
}

fn table_candidates(conn: &rusqlite::Connection) -> Result<Vec<String>, String> {
    let mut stmt = conn
        .prepare("SELECT name FROM sqlite_master WHERE type='table'")
        .map_err(|e| e.to_string())?;
    let names: Vec<String> = stmt
        .query_map([], |row| row.get(0))
        .map_err(|e| e.to_string())?
        .filter_map(|r| r.ok())
        .collect();
    Ok(names)
}

#[tauri::command]
fn parse_sqlite_bible(path: String) -> Result<Vec<VerseRow>, String> {
    let conn = rusqlite::Connection::open(&path).map_err(|e| e.to_string())?;
    let tables = table_candidates(&conn)?;

    for table in &tables {
        let lower = table.to_lowercase();
        if lower.contains("verse") || lower.contains("bible") || lower == "t" {
            if let (Some(bcol), Some(ccol), Some(vcol), Some(tcol)) = (
                column_for(table, &conn, &["b", "book", "booknum", "book_nr", "book_no"]),
                column_for(table, &conn, &["c", "chapter", "chap", "ch"]),
                column_for(table, &conn, &["v", "verse", "verse_nr", "versenum"]),
                column_for(table, &conn, &["t", "text", "verse_text", "content"]),
            ) {
                let sql = format!(
                    "SELECT \"{}\" as b, \"{}\" as c, \"{}\" as v, \"{}\" as t FROM \"{}\" ORDER BY b, c, v",
                    bcol, ccol, vcol, tcol, table
                );
                let mut stmt = conn.prepare(&sql).map_err(|e| e.to_string())?;
                let rows = stmt
                    .query_map([], |row| {
                        let b: i64 = row.get(0).unwrap_or(0);
                        let c: i64 = row.get(1).unwrap_or(0);
                        let v: i64 = row.get(2).unwrap_or(0);
                        let t: String = row.get(3).unwrap_or_default();
                        Ok(VerseRow {
                            b: b.max(0) as u32,
                            c: c.max(0) as u32,
                            v: v.max(0) as u32,
                            t,
                        })
                    })
                    .map_err(|e| e.to_string())?;
                let out: Vec<VerseRow> = rows.filter_map(|r| r.ok()).filter(|r| !r.t.is_empty()).collect();
                if !out.is_empty() {
                    return Ok(out);
                }
            }
        }
    }
    Err("No recognizable verse table found in this sqlite file".to_string())
}

pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .setup(|app| {
            if let Some(canvas) = app.get_webview_window(CANVAS_LABEL) {
                let handle = app.handle().clone();
                let win = canvas.clone();
                canvas.on_window_event(move |event| match event {
                    WindowEvent::CloseRequested { api, .. } => {
                        // Hide instead of destroy so End Live and manual close
                        // both work, and the window can be reopened reliably.
                        api.prevent_close();
                        let _ = win.hide();
                        let _ = handle.emit_to(MAIN_LABEL, EVENT_CANVAS_STATUS, false);
                    }
                    WindowEvent::Destroyed => {
                        let _ = handle.emit_to(MAIN_LABEL, EVENT_CANVAS_STATUS, false);
                    }
                    _ => {}
                });
            }
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            open_canvas,
            close_canvas,
            canvas_status,
            toggle_canvas_fullscreen,
            set_canvas_fullscreen,
            pick_bible_file,
            read_file_text,
            save_text_file,
            pick_save_path,
            pick_open_path,
            parse_sqlite_bible
        ])
        .run(tauri::generate_context!())
        .expect("error while running ServicePrompt");
}
