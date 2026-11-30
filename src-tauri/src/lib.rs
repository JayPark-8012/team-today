use std::{thread, time::Duration};
use tauri::{
    image::Image,
    menu::{Menu, MenuItem, PredefinedMenuItem},
    tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent},
    AppHandle, Emitter, Manager, PhysicalPosition, WebviewUrl, WebviewWindowBuilder, WindowEvent,
};
use tauri_plugin_global_shortcut::{GlobalShortcutExt, ShortcutState};

fn show_main(app: &AppHandle) {
    if let Some(w) = app.get_webview_window("main") {
        let _ = w.unminimize();
        let _ = w.show();
        let _ = w.set_focus();
    }
}

fn place_widget(w: &tauri::WebviewWindow) {
    if let (Ok(Some(m)), Ok(size)) = (w.current_monitor(), w.outer_size()) {
        let area = m.work_area();
        let x = area.position.x + area.size.width as i32 - size.width as i32 - 16;
        let y = area.position.y + area.size.height as i32 - size.height as i32 - 16;
        let _ = w.set_position(PhysicalPosition::new(x, y));
    }
}

fn toggle_widget(app: &AppHandle) {
    if let Some(w) = app.get_webview_window("widget") {
        if w.is_visible().unwrap_or(false) {
            let _ = w.hide();
        } else {
            place_widget(&w);
            let _ = w.show();
            let _ = w.set_focus();
        }
    }
}

#[tauri::command]
fn cmd_show_main(app: AppHandle) {
    show_main(&app);
}

#[tauri::command]
fn cmd_toggle_widget(app: AppHandle) {
    toggle_widget(&app);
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

// Windows(WebView2)에서는 창을 만드는 명령이 동기면 새 창이 하얗게 멈춤 → async 필수
#[tauri::command]
async fn cmd_open_settings(app: AppHandle) -> Result<(), String> {
    open_settings(&app)
}

/// 확인할 때까지: 메인 창을 맨 앞으로 띄움
#[tauri::command]
fn cmd_nag_window(app: AppHandle) {
    if let Some(w) = app.get_webview_window("main") {
        let _ = w.unminimize();
        let _ = w.show();
        let _ = w.set_always_on_top(true);
        let _ = w.set_focus();
        let _ = w.request_user_attention(Some(tauri::UserAttentionType::Critical));
        thread::spawn(move || {
            thread::sleep(Duration::from_millis(1500));
            let _ = w.set_always_on_top(false);
        });
    }
}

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
                .with_handler(|app, _shortcut, event| {
                    if event.state == ShortcutState::Pressed {
                        toggle_widget(app);
                    }
                })
                .build(),
        )
        .invoke_handler(tauri::generate_handler![
            cmd_show_main,
            cmd_toggle_widget,
            cmd_open_settings,
            cmd_nag_window,
            cmd_set_tray
        ])
        .setup(|app| {
            let handle = app.handle().clone();

            // 미니 위젯 (항상 위, 작업표시줄 숨김)
            WebviewWindowBuilder::new(app, "widget", WebviewUrl::App("widget.html".into()))
                .title("오늘 할 일")
                .inner_size(400.0, 600.0)
                .min_inner_size(340.0, 360.0)
                .always_on_top(true)
                .skip_taskbar(true)
                .disable_drag_drop_handler()
                .visible(false)
                .build()?;

            // 트레이
            let menu = Menu::with_items(
                app,
                &[
                    &MenuItem::with_id(app, "open", "열기", true, None::<&str>)?,
                    &MenuItem::with_id(app, "widget", "미니 위젯  (Alt+Shift+T)", true, None::<&str>)?,
                    &MenuItem::with_id(app, "settings", "설정", true, None::<&str>)?,
                    &PredefinedMenuItem::separator(app)?,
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
                    "widget" => toggle_widget(app),
                    "settings" => {
                        let _ = open_settings(app);
                    }
                    "quit" => app.exit(0),
                    _ => {}
                })
                .on_tray_icon_event(|tray, ev| {
                    if let TrayIconEvent::Click { button: MouseButton::Left, button_state: MouseButtonState::Up, .. } = ev {
                        toggle_widget(tray.app_handle());
                    }
                })
                .build(app)?;

            // 전역 단축키
            if let Err(e) = app.global_shortcut().register("alt+shift+t") {
                eprintln!("shortcut register failed: {e}");
            }

            // 자동 실행으로 켜졌으면 메인 창 숨긴 채 시작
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
            // 메인/위젯은 닫아도 트레이에 남음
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
