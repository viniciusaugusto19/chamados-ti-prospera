// Lê as notificações que o Windows JÁ mostrou na tela e manda a lista para a
// página do Pulse.
//
// O app NUNCA fala com o WhatsApp: ele olha a notificação, como o usuário
// olharia. Não há login, não há sessão, não há cliente não oficial — e por isso
// não há risco nenhum para a conta dele. A contrapartida é que só enxerga o que
// virou notificação, e só enquanto ela estiver na central.
//
// Essa limitação é justamente o que faz a coisa funcionar como lembrete: quando
// a pessoa lê a mensagem no WhatsApp, o Windows tira a notificação da central.
// O que continua lá é o que ela ainda não viu.
//
// AVISO CONHECIDO: a API foi desenhada para apps empacotados (MSIX). Um
// executável comum pode receber "Allowed" e mesmo assim receber lista vazia
// para sempre. Por isso a contagem de ciclos vazios abaixo: em vez de ficar
// mudo, o app avisa a página, que conta ao usuário o que está acontecendo.

#[cfg(windows)]
pub mod vigia {
    use serde::Serialize;
    use tauri::{AppHandle, Emitter};
    use windows::UI::Notifications::Management::{
        UserNotificationListener, UserNotificationListenerAccessStatus,
    };
    use windows::UI::Notifications::{KnownNotificationBindings, NotificationKinds};

    /// O relógio do WinRT conta de 1601; o do JavaScript, de 1970.
    const DE_1601_PARA_1970_MS: i64 = 11_644_473_600_000;
    /// De quanto em quanto tempo a lista é relida.
    const INTERVALO_S: u64 = 60;
    /// O Pulse e o PulseDesk também notificam, e aparecem nesta mesma lista.
    /// Avisar sobre o próprio aviso seria um laço: eles saem aqui, na origem,
    /// e não dependem do filtro que a página aplica depois.
    const NOSSOS: [&str; 3] = ["pulse", "chamados ti prospera", "prospera pulsedesk"];
    /// Depois de tantos ciclos vazios seguidos desde o começo, assume-se que o
    /// Windows não vai entregar a lista a este processo (falta identidade de pacote).
    const VAZIOS_ATE_DESISTIR: u32 = 15;

    #[derive(Serialize, Clone)]
    pub struct Aviso {
        pub id: String,
        pub app: String,
        pub titulo: String,
        pub texto: String,
        /// milissegundos desde 1970, como o Date.now() do navegador
        pub criada_em: i64,
    }

    fn ler() -> windows::core::Result<Vec<Aviso>> {
        let ouvinte = UserNotificationListener::Current()?;
        let lista = ouvinte
            .GetNotificationsAsync(NotificationKinds::Toast)?
            .join()?;
        let total = lista.Size()?;
        let mut saida = Vec::with_capacity(total as usize);
        for i in 0..total {
            let n = match lista.GetAt(i) {
                Ok(x) => x,
                Err(_) => continue,
            };
            // uma notificação quebrada não pode derrubar as outras
            let id = n.Id().map(|x| x.to_string()).unwrap_or_default(); // Id é número, não HSTRING
            let app = n
                .AppInfo()
                .and_then(|a| a.DisplayInfo())
                .and_then(|d| d.DisplayName())
                .map(|s| s.to_string_lossy())
                .unwrap_or_default();
            if NOSSOS.iter().any(|x| app.to_lowercase().contains(x)) {
                continue;
            }
            let criada_em = n
                .CreationTime()
                .map(|t| t.universal_time / 10_000 - DE_1601_PARA_1970_MS)
                .unwrap_or(0);
            let mut linhas: Vec<String> = Vec::new();
            if let Ok(visual) = n.Notification().and_then(|x| x.Visual()) {
                if let Ok(modelo) = KnownNotificationBindings::ToastGeneric() {
                    if let Ok(b) = visual.GetBinding(&modelo) {
                        if let Ok(textos) = b.GetTextElements() {
                            let qtd = textos.Size().unwrap_or(0);
                            for k in 0..qtd {
                                if let Ok(t) = textos.GetAt(k) {
                                    if let Ok(s) = t.Text() {
                                        let s = s.to_string_lossy();
                                        if !s.trim().is_empty() {
                                            linhas.push(s);
                                        }
                                    }
                                }
                            }
                        }
                    }
                }
            }
            // numa notificação de mensagem, a 1ª linha é quem mandou e o resto é o recado
            let titulo = linhas.first().cloned().unwrap_or_default();
            let texto = if linhas.len() > 1 {
                linhas[1..].join(" ")
            } else {
                String::new()
            };
            saida.push(Aviso {
                id,
                app,
                titulo,
                texto,
                criada_em,
            });
        }
        Ok(saida)
    }

    /// Começa a vigiar numa linha de execução própria. Nunca derruba o app:
    /// qualquer problema vira um aviso na página e o resto do Pulse segue igual.
    pub fn comecar(app: AppHandle) {
        std::thread::spawn(move || {
            let pedido = UserNotificationListener::Current()
                .and_then(|l| l.RequestAccessAsync())
                .and_then(|o| o.join());
            match pedido {
                Err(e) => {
                    eprintln!("[pulse] notificações: a API recusou ({e:?})");
                    let _ = app.emit("pulse://notificacoes-estado", "indisponivel");
                    return;
                }
                Ok(estado) if estado != UserNotificationListenerAccessStatus::Allowed => {
                    eprintln!("[pulse] notificações: permissão negada");
                    let _ = app.emit("pulse://notificacoes-estado", "negado");
                    return;
                }
                Ok(_) => {}
            }
            let mut vazios: u32 = 0;
            let mut ja_veio_algo = false;
            loop {
                match ler() {
                    Ok(l) => {
                        if l.is_empty() {
                            vazios += 1;
                            // só desconfia enquanto nunca veio nada: depois disso,
                            // lista vazia é só uma central de notificações limpa
                            if !ja_veio_algo && vazios == VAZIOS_ATE_DESISTIR {
                                eprintln!(
                                    "[pulse] notificações: {VAZIOS_ATE_DESISTIR} leituras vazias seguidas"
                                );
                                let _ = app.emit("pulse://notificacoes-estado", "sempre-vazio");
                            }
                        } else {
                            vazios = 0;
                            if !ja_veio_algo {
                                ja_veio_algo = true;
                                let _ = app.emit("pulse://notificacoes-estado", "ok");
                            }
                            let _ = app.emit("pulse://notificacoes", l);
                        }
                    }
                    Err(e) => eprintln!("[pulse] notificações: falha ao ler ({e:?})"),
                }
                std::thread::sleep(std::time::Duration::from_secs(INTERVALO_S));
            }
        });
    }
}

#[cfg(not(windows))]
pub mod vigia {
    use tauri::AppHandle;
    pub fn comecar(_app: AppHandle) {}
}
