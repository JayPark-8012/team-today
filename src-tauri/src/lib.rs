use std::{thread, time::Duration};
use tauri::{
    image::Image,
    menu::{Menu, MenuItem, PredefinedMenuItem},
    tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent},
    AppHandle, Emitter, LogicalSize, Manager, PhysicalPosition, WebviewUrl, WebviewWindow, WebviewWindowBuilder, WindowEvent,
};
use tauri_plugin_global_shortcut::{GlobalShortcutExt, Shortcut, ShortcutState};

const QUICK_KEY: &str = "ctrl+alt+space";
const BAR_KEY: &str = "alt+shift+t";

fn show_main(app: &AppHandle) {
    if let Some(w) = app.get_webview_window("main") {
        let _ = w.unminimize();
        let _ = w.show();
        let _ = w.set_focus();
    }
}

/// 작업 영역(작업표시줄 제외) 기준으로 창 위치 잡기
fn work_area(w: &WebviewWindow) -> Option<(i32, i32, u32, u32)> {
    let m = w.current_monitor().ok().flatten().or_else(|| w.primary_monitor().ok().flatten())?;
    let a = m.work_area();
    Some((a.position.x, a.position.y, a.size.width, a.size.height))
}

fn place_bar(w: &WebviewWindow) {
    if let (Some((x, y, aw, _)), Ok(size)) = (work_area(w), w.outer_size()) {
        let _ = w.set_position(PhysicalPosition::new(x + aw as i32 - size.width as i32 - 16, y + 16));
    }
}

fn show_bar(app: &AppHandle) {
    if let Some(w) = app.get_webview_window("bar") {
        if !w.is_visible().unwrap_or(false) {
            place_bar(&w);
        }
        let _ = w.show();
    }
}

fn toggle_bar(app: &AppHandle) {
    if let Some(w) = app.get_webview_window("bar") {
        if w.is_visible().unwrap_or(false) {
            let _ = w.hide();
        } else {
            place_bar(&w);
            let _ = w.show();
            let _ = w.set_focus();
        }
    }
}

fn show_quick(app: &AppHandle) {
    if let Some(w) = app.get_webview_window("quick") {
        if let (Some((x, y, aw, ah)), Ok(size)) = (work_area(&w), w.outer_size()) {
            let _ = w.set_position(PhysicalPosition::new(x + (aw as i32 - size.width as i32) / 2, y + (ah as i32) / 5));
        }
        let _ = w.show();
        let _ = w.set_focus();
        let _ = app.emit_to("quick", "quick-open", ());
    }
}

fn open_settings(app: &AppHandle) -> Result<(), String> {
    if let Some(w) = app.get_webview_window("settings") {
        let _ = w.show();
        let _ = w.set_focus();
        return Ok(());
    }
    WebviewWindowBuilder::new(app, "settings", WebviewUrl::App("options.html".into()))
        .title("설정 — 오늘 할 일")
        .inner_size(700.0, 900.0)
        .center()
        .build()
        .map(|_| ())
        .map_err(|e| e.to_string())
}

/// 메인 창을 맨 앞으로 띄우고 아침 계획/저녁 마무리 열기
fn open_phase(app: &AppHandle, event: &str) {
    if let Some(w) = app.get_webview_window("main") {
        let _ = w.unminimize();
        let _ = w.show();
        let _ = w.set_always_on_top(true);
        let _ = w.set_focus();
        let w2 = w.clone();
        thread::spawn(move || {
            thread::sleep(Duration::from_millis(1200));
            let _ = w2.set_always_on_top(false);
        });
    }
    let _ = app.emit_to("main", event, ());
}

// Windows(WebView2)에서는 창을 만들거나 띄우는 명령은 async여야 멈추지 않음
#[tauri::command]
async fn cmd_show_main(app: AppHandle) { show_main(&app); }
#[tauri::command]
async fn cmd_show_bar(app: AppHandle) { show_bar(&app); }
#[tauri::command]
async fn cmd_hide_bar(app: AppHandle) {
    if let Some(w) = app.get_webview_window("bar") { let _ = w.hide(); }
}
#[tauri::command]
async fn cmd_toggle_bar(app: AppHandle) { toggle_bar(&app); }
#[tauri::command]
async fn cmd_bar_height(app: AppHandle, h: f64) {
    if let Some(w) = app.get_webview_window("bar") {
        let _ = w.set_size(LogicalSize::new(360.0, h.clamp(56.0, 900.0)));
    }
}
#[tauri::command]
async fn cmd_show_quick(app: AppHandle) { show_quick(&app); }
#[tauri::command]
async fn cmd_quick_height(app: AppHandle, h: f64) {
    if let Some(w) = app.get_webview_window("quick") {
        let _ = w.set_size(LogicalSize::new(620.0, h.clamp(120.0, 560.0)));
    }
}
#[tauri::command]
async fn cmd_hide_quick(app: AppHandle) {
    if let Some(w) = app.get_webview_window("quick") { let _ = w.hide(); }
}
#[tauri::command]
async fn cmd_open_settings(app: AppHandle) -> Result<(), String> { open_settings(&app) }
#[tauri::command]
async fn cmd_open_plan(app: AppHandle) { open_phase(&app, "open-plan"); }
#[tauri::command]
async fn cmd_open_wrap(app: AppHandle) { open_phase(&app, "open-wrap"); }
#[tauri::command]
fn cmd_set_tray(app: AppHandle, rgba: Vec<u8>, w: u32, h: u32, tooltip: String) -> Result<(), String> {
    if let Some(tray) = app.tray_by_id("main") {
        tray.set_icon(Some(Image::new_owned(rgba, w, h))).map_err(|e| e.to_string())?;
        tray.set_tooltip(Some(tooltip)).map_err(|e| e.to_string())?;
    }
    Ok(())
}

pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_single_instance::init(|app, _args, _cwd| show_main(app)))
        .plugin(tauri_plugin_http::init())
        .plugin(tauri_plugin_notification::init())
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_updater::Builder::new().build())
        .plugin(tauri_plugin_process::init())
        .plugin(tauri_plugin_autostart::init(
            tauri_plugin_autostart::MacosLauncher::LaunchAgent,
            Some(vec!["--minimized"]),
        ))
        .plugin(
            tauri_plugin_global_shortcut::Builder::new()
                .with_handler(|app, shortcut, event| {
                    if event.state != ShortcutState::Pressed {
                        return;
                    }
                    if let Ok(q) = QUICK_KEY.parse::<Shortcut>() {
                        if shortcut == &q {
                            return show_quick(app);
                        }
                    }
                    if let Ok(b) = BAR_KEY.parse::<Shortcut>() {
                        if shortcut == &b {
                            toggle_bar(app);
                        }
                    }
                })
                .build(),
        )
        .invoke_handler(tauri::generate_handler![
            cmd_show_main,
            cmd_show_bar,
            cmd_hide_bar,
            cmd_toggle_bar,
            cmd_bar_height,
            cmd_show_quick,
            cmd_hide_quick,
            cmd_quick_height,
            cmd_open_settings,
            cmd_open_plan,
            cmd_open_wrap,
            cmd_set_tray
        ])
        .setup(|app| {
            let handle = app.handle().clone();

            // 투데이 바: 항상 위 · 테두리 없음 · 작업표시줄에 안 보임
            WebviewWindowBuilder::new(app, "bar", WebviewUrl::App("bar.html".into()))
                .title("투데이 바")
                .inner_size(360.0, 520.0)
                .min_inner_size(300.0, 56.0)
                .decorations(false)
                .shadow(true)
                .always_on_top(true)
                .skip_taskbar(true)
                .resizable(true)
                .visible(false)
                .disable_drag_drop_handler()
                .build()?;

            // 어디서나 입력: 화면 위쪽 가운데, 포커스 잃으면 숨김
            WebviewWindowBuilder::new(app, "quick", WebviewUrl::App("quick.html".into()))
                .title("빠른 입력")
                .inner_size(620.0, 170.0)
                .decorations(false)
                .shadow(true)
                .always_on_top(true)
                .skip_taskbar(true)
                .resizable(false)
                .visible(false)
                .build()?;

            // 트레이
            let menu = Menu::with_items(
                app,
                &[
                    &MenuItem::with_id(app, "open", "열기", true, None::<&str>)?,
                    &MenuItem::with_id(app, "bar", "투데이 바  (Alt+Shift+T)", true, None::<&str>)?,
                    &MenuItem::with_id(app, "quick", "할 일 추가  (Ctrl+Alt+Space)", true, None::<&str>)?,
                    &PredefinedMenuItem::separator(app)?,
                    &MenuItem::with_id(app, "plan", "☀ 아침 계획", true, None::<&str>)?,
                    &MenuItem::with_id(app, "wrap", "🌙 저녁 마무리", true, None::<&str>)?,
                    &PredefinedMenuItem::separator(app)?,
                    &MenuItem::with_id(app, "settings", "설정", true, None::<&str>)?,
                    &MenuItem::with_id(app, "update", "업데이트 확인", true, None::<&str>)?,
                    &MenuItem::with_id(app, "quit", "종료", true, None::<&str>)?,
                ],
            )?;
            TrayIconBuilder::with_id("main")
                .icon(app.default_window_icon().cloned().expect("icon"))
                .tooltip("오늘 할 일")
                .menu(&menu)
                .show_menu_on_left_click(false)
                .on_menu_event(|app, e| match e.id.as_ref() {
                    "open" => show_main(app),
                    "bar" => toggle_bar(app),
                    "quick" => show_quick(app),
                    "plan" => open_phase(app, "open-plan"),
                    "wrap" => open_phase(app, "open-wrap"),
                    "settings" => {
                        let _ = open_settings(app);
                    }
                    "update" => {
                        show_main(app);
                        let _ = app.emit_to("main", "check-update", ());
                    }
                    "quit" => app.exit(0),
                    _ => {}
                })
                .on_tray_icon_event(|tray, ev| {
                    if let TrayIconEvent::Click { button: MouseButton::Left, button_state: MouseButtonState::Up, .. } = ev {
                        toggle_bar(tray.app_handle());
                    }
                })
                .build(app)?;

            // 전역 단축키
            for key in [QUICK_KEY, BAR_KEY] {
                if let Err(e) = app.global_shortcut().register(key) {
                    eprintln!("shortcut {key} register failed: {e}");
                }
            }

            // 자동 실행으로 켜졌으면 메인 창은 숨긴 채 시작 (투데이 바만)
            if std::env::args().any(|a| a == "--minimized") {
                if let Some(w) = app.get_webview_window("main") {
                    let _ = w.hide();
                }
            }

            // 1분 tick → 프론트엔드 백그라운드 로직
            thread::spawn(move || {
                thread::sleep(Duration::from_secs(3));
                loop {
                    let _ = handle.emit("tick", ());
                    thread::sleep(Duration::from_secs(60));
                }
            });
            Ok(())
        })
        .on_window_event(|w, e| {
            // 메인/바/입력 창은 닫아도 트레이에 남음
            if let WindowEvent::CloseRequested { api, .. } = e {
                if w.label() != "settings" {
                    api.prevent_close();
                    let _ = w.hide();
                }
            }
        })
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
