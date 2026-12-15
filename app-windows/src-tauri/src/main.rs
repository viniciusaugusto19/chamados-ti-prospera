// Pulse — o app do Windows do assistente particular do Prospera PulseDesk.
//
// É só a moldura: uma janela flutuante (sempre por cima, sem barra de título,
// fora da barra de tarefas) que abre a página do assistente no site do
// PulseDesk. Tudo o que o assistente faz está na página e no servidor; o app
// acrescenta o que uma aba de navegador não consegue:
//   - ícone na bandeja, com menu;
//   - Ctrl+Espaço de qualquer lugar mostra / esconde a janela;
//   - segurar Ctrl+Shift+Espaço grava a voz (solta = envia);
//   - abre junto com o Windows (já escondido, só o ícone na bandeja);
//   - notificação do Windows para lembretes;
//   - lê as notificações que outros apps mostraram (WhatsApp), para o Pulse
//     cobrar o que ficou sem resposta.
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

use tauri::menu::{CheckMenuItem, Menu, MenuItem, PredefinedMenuItem};
use tauri::tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent};
use tauri::{AppHandle, Emitter, Manager, PhysicalPosition, WebviewWindow, WindowEvent};
use tauri_plugin_autostart::{MacosLauncher, ManagerExt};
use tauri_plugin_global_shortcut::{Code, GlobalShortcutExt, Modifiers, Shortcut, ShortcutState};

// lê as notificações que o Windows já mostrou (WhatsApp e outros) e manda para a página
mod notificacoes;

const ARG_OCULTO: &str = "--oculto";

fn janela(app: &AppHandle) -> Option<WebviewWindow> {
    app.get_webview_window("main")
}

/// canto inferior direito da tela onde a janela está, acima da barra de tarefas
fn posicionar(w: &WebviewWindow) {
    let (Ok(Some(m)), Ok(tam)) = (w.current_monitor(), w.outer_size()) else { return };
    let esc = m.scale_factor();
    let area = m.work_area();
    let margem = (16.0 * esc) as i32;
    let x = area.position.x + area.size.width as i32 - tam.width as i32 - margem;
    let y = area.position.y + area.size.height as i32 - tam.height as i32 - margem;
    let _ = w.set_position(PhysicalPosition::new(x.max(area.position.x), y.max(area.position.y)));
}

fn mostrar(app: &AppHandle) {
    if let Some(w) = janela(app) {
        let _ = w.unminimize();
        let _ = w.show();
        let _ = w.set_focus();
        let _ = app.emit("pulse://mostrar", ());
    }
}

fn alternar(app: &AppHandle) {
    if let Some(w) = janela(app) {
        let visivel = w.is_visible().unwrap_or(false);
        let focada = w.is_focused().unwrap_or(false);
        if visivel && focada {
            let _ = w.hide();
        } else {
            mostrar(app);
        }
    }
}

fn main() {
    let atalho_mostrar = Shortcut::new(Some(Modifiers::CONTROL), Code::Space);
    let atalho_falar = Shortcut::new(Some(Modifiers::CONTROL | Modifiers::SHIFT), Code::Space);

    tauri::Builder::default()
        // abrir o Pulse de novo (menu Iniciar) só traz a janela que já está aberta
        .plugin(tauri_plugin_single_instance::init(|app, _args, _cwd| mostrar(app)))
        .plugin(tauri_plugin_notification::init())
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_autostart::init(MacosLauncher::LaunchAgent, Some(vec![ARG_OCULTO])))
        .plugin(
            tauri_plugin_global_shortcut::Builder::new()
                .with_handler(move |app, atalho, evento| {
                    if atalho == &atalho_mostrar {
                        if evento.state() == ShortcutState::Pressed {
                            alternar(app);
                        }
                    } else if atalho == &atalho_falar {
                        match evento.state() {
                            ShortcutState::Pressed => {
                                mostrar(app);
                                let _ = app.emit("pulse://falar", "inicio");
                            }
                            ShortcutState::Released => {
                                let _ = app.emit("pulse://falar", "fim");
                            }
                        }
                    }
                })
                .build(),
        )
        .setup(move |app| {
            let h = app.handle().clone();

            // atalhos: se outro programa já usa um deles, o app segue sem ele
            for a in [atalho_mostrar, atalho_falar] {
                if let Err(e) = h.global_shortcut().register(a) {
                    eprintln!("atalho indisponível: {e}");
                }
            }

            // abre com o Windows: liga na primeira vez; depois vale o que estiver no menu
            let auto = h.autolaunch();
            let primeira = h.path().app_config_dir().map(|d| !d.join("iniciou").exists()).unwrap_or(true);
            if primeira {
                let _ = auto.enable();
                if let Ok(d) = h.path().app_config_dir() {
                    let _ = std::fs::create_dir_all(&d);
                    let _ = std::fs::write(d.join("iniciou"), b"1");
                }
            }

            // menu da bandeja
            let m_mostrar = MenuItem::with_id(app, "mostrar", "Mostrar o Pulse (Ctrl+Espaço)", true, None::<&str>)?;
            let m_recarregar = MenuItem::with_id(app, "recarregar", "Recarregar", true, None::<&str>)?;
            let m_auto = CheckMenuItem::with_id(app, "auto", "Iniciar com o Windows", true, auto.is_enabled().unwrap_or(false), None::<&str>)?;
            let m_sair = MenuItem::with_id(app, "sair", "Sair", true, None::<&str>)?;
            let menu = Menu::with_items(app, &[&m_mostrar, &m_recarregar, &PredefinedMenuItem::separator(app)?, &m_auto, &PredefinedMenuItem::separator(app)?, &m_sair])?;
            let m_auto2 = m_auto.clone();
            TrayIconBuilder::with_id("pulse")
                .icon(app.default_window_icon().cloned().expect("ícone do app"))
                .tooltip("Pulse — Ctrl+Espaço")
                .menu(&menu)
                .show_menu_on_left_click(false)
                .on_menu_event(move |app, ev| match ev.id.as_ref() {
                    "mostrar" => mostrar(app),
                    "recarregar" => {
                        if let Some(w) = janela(app) {
                            let _ = w.eval("location.reload()");
                            mostrar(app);
                        }
                    }
                    "auto" => {
                        let a = app.autolaunch();
                        let ligado = a.is_enabled().unwrap_or(false);
                        let _ = if ligado { a.disable() } else { a.enable() };
                        let _ = m_auto2.set_checked(a.is_enabled().unwrap_or(!ligado));
                    }
                    "sair" => app.exit(0),
                    _ => {}
                })
                .on_tray_icon_event(|tray, ev| {
                    if let TrayIconEvent::Click { button: MouseButton::Left, button_state: MouseButtonState::Up, .. } = ev {
                        alternar(tray.app_handle());
                    }
                })
                .build(app)?;

            if let Some(w) = janela(&h) {
                posicionar(&w);
                // aberto pelo Windows ao ligar: fica só na bandeja até o atalho
                if !std::env::args().any(|a| a == ARG_OCULTO) {
                    let _ = w.show();
                    let _ = w.set_focus();
                }
            }
            // vigia as notificações de outros apps; se o Windows não deixar,
            // avisa a página e o resto do Pulse segue igual
            notificacoes::vigia::comecar(h.clone());

            Ok(())
        })
        // fechar (Alt+F4) só esconde; para sair de vez, menu da bandeja
        .on_window_event(|w, ev| {
            if let WindowEvent::CloseRequested { api, .. } = ev {
                api.prevent_close();
                let _ = w.hide();
            }
        })
        .run(tauri::generate_context!())
        .expect("erro ao iniciar o Pulse");
}
