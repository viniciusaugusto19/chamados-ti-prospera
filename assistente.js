"use strict";
/* ---------------- v68: Pulse, o assistente particular ----------------
   A tela fala com a função "assistente" do servidor (Supabase), que tem as IAs
   grátis e as ferramentas de tarefas, lembretes, rotina e Bitrix.

   Outlook e Teams NÃO passam pelo servidor do PulseDesk: o login Microsoft é
   feito aqui (MSAL), o token fica neste computador e é esta página que lê
   agenda, e-mail e Teams quando a IA pede. O que for lido vai como texto para a
   IA montar a resposta.

   Enviar e-mail ou mensagem no Teams sempre abre um cartão "Confirmar envio":
   nada sai sem o clique. Isso é garantido aqui, não depende da IA obedecer. */

/* ---- registro do app no Entra (Azure). Os dois valores não são segredo. ---- */
var MS_APP = {cliente: "15799904-4c1c-4764-a3fc-833a3359ade8", tenant: "b210cad8-b2d3-41e8-a200-2a9f728c7a93"};
var MS_ESCOPOS = ["User.Read", "Mail.ReadWrite", "Mail.Send", "Calendars.Read", "Chat.ReadWrite", "ChatMessage.Send"];

var PD = {
  sessao: "ctip.sessao", falar: "pulse.falar", avisados: "pulse.avisados", conversa: "pulse.conversa"
};
var NOME_ASSIST = "Pulse";
var VOLTAS_MAX = 6;
var GRAPH = "https://graph.microsoft.com/v1.0";
var TZ_OUTLOOK = 'outlook.timezone="E. South America Standard Time"';

function $(id){ return document.getElementById(id); }
function carregar(k, p){ try{ var v = localStorage.getItem(k); return v ? JSON.parse(v) : p; }catch(e){ return p; } }
function guardar(k, v){ try{ localStorage.setItem(k, JSON.stringify(v)); }catch(e){ /* segue */ } }
function esc(s){ return String(s === null || s === undefined ? "" : s).replace(/[&<>"']/g, function(c){ return {"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]; }); }
/* texto da IA: escapa tudo e só então entende negrito e listas simples */
function formatar(t){
  var linhas = esc(t).replace(/\*\*([^*]+)\*\*/g, "<b>$1</b>").split("\n");
  var out = [], lista = false;
  linhas.forEach(function(l){
    var m = /^\s*[-•*]\s+(.*)$/.exec(l);
    if(m){ if(!lista){ out.push("<ul>"); lista = true; } out.push("<li>" + m[1] + "</li>"); return; }
    if(lista){ out.push("</ul>"); lista = false; }
    out.push(l.trim() ? l + "<br>" : "<br>");
  });
  if(lista) out.push("</ul>");
  return out.join("").replace(/(<br>)+$/, "");
}
function semHtml(s){
  var d = document.createElement("div"); d.innerHTML = String(s || "");
  return (d.textContent || "").replace(/\s+/g, " ").trim();
}
/* "2026-12-11 15:10" (hora de São Paulo, como o servidor manda) → "hoje 15:10" */
function hojeLocal(){ return new Date(Date.now() - 3 * 3600000).toISOString().slice(0, 10); }
function quando(s){
  if(!s) return "";
  var d = s.slice(0, 10), h = s.slice(11, 16);
  var hoje = hojeLocal();
  var amanha = new Date(Date.parse(hoje + "T12:00:00Z") + 86400000).toISOString().slice(0, 10);
  var ontem = new Date(Date.parse(hoje + "T12:00:00Z") - 86400000).toISOString().slice(0, 10);
  var dia = d === hoje ? "hoje" : d === amanha ? "amanhã" : d === ontem ? "ontem" : d.slice(8, 10) + "/" + d.slice(5, 7);
  return dia + (h && h !== "18:00" ? " " + h : "");
}
function situacaoPrazo(s){
  if(!s) return "";
  var agora = new Date(Date.now() - 3 * 3600000).toISOString().slice(0, 16).replace("T", " ");
  if(s < agora) return "atr";
  if(s.slice(0, 10) === hojeLocal()) return "hoje";
  return "";
}
/* o campo datetime-local já está em hora local, que é a de São Paulo neste computador */
function campoParaLocal(v){ return v ? v.replace("T", " ").slice(0, 16) : ""; }

/* ---------------- o app do Windows (Tauri), quando houver ---------------- */
var TAURI = window.__TAURI__ || null;
var PULSE_VERSAO = "v76";   // a página; o app do Windows informa a dele
var APP_VERSAO = "";
function versaoTexto(){ return "Pulse " + PULSE_VERSAO + (APP_VERSAO ? " · app " + APP_VERSAO : (TAURI ? "" : " · navegador")); }
function mostrarVersao(){ var n = document.getElementById("nome"); if(n) n.title = versaoTexto(); }
try{ if(TAURI && TAURI.app && TAURI.app.getVersion) TAURI.app.getVersion().then(function(v){ APP_VERSAO = String(v || ""); mostrarVersao(); }, function(){}); }catch(e){}
function janela(){ try{ return TAURI && TAURI.window && TAURI.window.getCurrentWindow(); }catch(e){ return null; } }
function notificar(titulo, texto){
  try{
    if(TAURI && TAURI.notification){ TAURI.notification.sendNotification({title: titulo, body: texto}); return; }
    if(window.Notification && Notification.permission === "granted") new Notification(titulo, {body: texto});
  }catch(e){ /* sem notificação, fica o aviso na janela */ }
}
function abrirLink(url){
  if(TAURI && TAURI.opener){ TAURI.opener.openUrl(url).catch(function(){}); return; }
  window.open(url, "_blank", "noopener");
}
document.addEventListener("click", function(ev){
  var a = ev.target.closest("a[target=_blank]");
  if(a && TAURI){ ev.preventDefault(); abrirLink(a.href); }
  var fb = ev.target.closest("[data-ver-feedback]");
  if(fb){ var l = fb.parentNode.querySelector("[data-feedback-lista]"); if(l) verFeedback(l); }
});
function mostrarJanela(){ var w = janela(); if(w){ w.show().catch(function(){}); w.setFocus().catch(function(){}); } }
/* v75: chamado novo vem para a frente de verdade. A janela do app já fica por
   cima de tudo; o Windows às vezes ignora o primeiro pedido de foco, então pede
   de novo. Na tela: o aviso pisca em laranja e toca um bipe curto (som próprio,
   sem depender da voz estar ligada). No navegador, o título da aba pisca. */
var frenteCss = false, tituloOrig = "", tituloPisca = null;
function trazerParaFrente(){
  mostrarJanela(); setTimeout(mostrarJanela, 900);
  if(!frenteCss){
    frenteCss = true;
    var st = document.createElement("style");
    st.textContent = ".av.av-chamado{border:2px solid var(--warn);background:linear-gradient(0deg,rgba(227,161,58,.12),rgba(227,161,58,.12)),var(--surface-2);animation:avPisca 1s ease-in-out 4}" +
      ".av.av-chamado b{color:var(--warn);font-size:12px}" +
      "@keyframes avPisca{50%{box-shadow:0 0 0 6px rgba(227,161,58,.35),0 8px 24px rgba(0,0,0,.45)}}";
    document.head.appendChild(st);
  }
  bipe();
  if(!TAURI && document.hidden && !tituloPisca){
    tituloOrig = document.title; var n = 0;
    tituloPisca = setInterval(function(){
      document.title = (n++ % 2) ? tituloOrig : "🔔 Chamado novo";
      if(!document.hidden || n > 40){ clearInterval(tituloPisca); tituloPisca = null; document.title = tituloOrig; }
    }, 1000);
  }
}
function bipe(){
  try{
    var C = window.AudioContext || window.webkitAudioContext; if(!C) return;
    var ctx = new C(), t = ctx.currentTime;
    [[880, 0], [1175, .18]].forEach(function(n){
      var o = ctx.createOscillator(), g = ctx.createGain();
      o.type = "sine"; o.frequency.value = n[0];
      g.gain.setValueAtTime(0, t + n[1]); g.gain.linearRampToValueAtTime(.18, t + n[1] + .02); g.gain.exponentialRampToValueAtTime(.001, t + n[1] + .16);
      o.connect(g); g.connect(ctx.destination); o.start(t + n[1]); o.stop(t + n[1] + .17);
    });
    setTimeout(function(){ try{ ctx.close(); }catch(e){} }, 600);
  }catch(e){ /* sem som, fica o aviso */ }
}

/* ---------------- sessão do PulseDesk ---------------- */
var sessao = carregar(PD.sessao, null), renovando = null;
function base(){ return String(SERVIDOR.url).replace(/\/+$/, ""); }
function authPost(caminho, corpo){
  return fetch(base() + "/auth/v1/" + caminho, {method: "POST", headers: {"apikey": SERVIDOR.chave, "Content-Type": "application/json"}, body: JSON.stringify(corpo)})
    .then(function(r){ return r.json().then(function(j){ return {ok: r.ok, j: j}; }, function(){ return {ok: false, j: {}}; }); });
}
function guardarSessao(j, email){
  sessao = {acesso: j.access_token, renova: j.refresh_token, expira: Date.now() + (Number(j.expires_in) || 3600) * 1000,
            email: email || (j.user && j.user.email) || (sessao && sessao.email) || ""};
  guardar(PD.sessao, sessao);
}
function token(){
  if(!sessao) return Promise.reject(new Error("entre de novo"));
  if(sessao.expira - Date.now() > 60000) return Promise.resolve(sessao.acesso);
  if(!renovando){
    renovando = authPost("token?grant_type=refresh_token", {refresh_token: sessao.renova}).then(function(r){
      renovando = null;
      if(!r.ok || !r.j.access_token){ pedirLogin("Sua sessão venceu. Entre de novo."); throw new Error("entre de novo"); }
      guardarSessao(r.j); return sessao.acesso;
    }, function(e){ renovando = null; throw e; });
  }
  return renovando;
}
function pedir(corpo, jaTentou){
  return token().then(function(t){
    return fetch(base() + "/functions/v1/assistente", {method: "POST",
      headers: {"apikey": SERVIDOR.chave, "Authorization": "Bearer " + t, "Content-Type": "application/json"}, body: JSON.stringify(corpo)});
  }).then(function(r){
    return r.json().then(function(j){ return {st: r.status, j: j || {}}; }, function(){ return {st: r.status, j: {}}; });
  }).then(function(res){
    if(res.st === 401){ pedirLogin("Sua sessão venceu. Entre de novo."); var l = new Error("entre de novo"); l.login = true; throw l; }
    if(res.st >= 400){ var e = new Error(res.j.erro || ("o servidor respondeu " + res.st)); e.status = res.st; throw e; }
    return res.j;
  }, function(e){
    /* Aqui só cai o que nem chegou ao servidor: Wi-Fi oscilando, VPN, a função reiniciando.
       O navegador chama isso de "Failed to fetch", que não diz nada a quem está lendo.
       Tenta mais uma vez antes de desistir: repetir é seguro porque o servidor tranca
       ação repetida (md_execucoes), então nada é feito duas vezes. */
    if(e && (e.status || e.login || e.rede)) throw e;
    if(jaTentou){ var n = new Error("Sem conexão com o servidor. Verifique a rede e peça de novo."); n.rede = true; throw n; }
    return new Promise(function(ok){ setTimeout(ok, 1500); }).then(function(){ return pedir(corpo, true); });
  });
}
function pedirLogin(msg){
  sessao = null; try{ localStorage.removeItem(PD.sessao); }catch(e){}
  $("entrar").hidden = false; $("eMsg").textContent = msg || "";
  setTimeout(function(){ ($("eEmail").value ? $("eSenha") : $("eEmail")).focus(); }, 30);
}
$("fEntrar").addEventListener("submit", function(ev){
  ev.preventDefault();
  var email = $("eEmail").value.trim().toLowerCase(), senha = $("eSenha").value;
  if(!email || !senha){ $("eMsg").textContent = "Preencha o e-mail e a senha."; return; }
  $("eMsg").textContent = "Entrando…";
  authPost("token?grant_type=password", {email: email, password: senha}).then(function(r){
    if(!r.ok || !r.j.access_token){ $("eMsg").textContent = "E-mail ou senha não conferem."; return; }
    guardarSessao(r.j, email); $("eSenha").value = "";
    $("entrar").hidden = true; iniciar();
  }, function(){ $("eMsg").textContent = "Sem conexão com o servidor."; });
});

/* ---------------- Microsoft (Outlook e Teams) ---------------- */
var msApp = null, msConta = null, msPronto = Promise.resolve();
function msConfigurado(){ return !!(MS_APP.cliente && MS_APP.tenant && window.msal); }
function msIniciar(){
  if(!msConfigurado()){ msMostrar(); return Promise.resolve(); }
  msApp = new window.msal.PublicClientApplication({
    auth: {clientId: MS_APP.cliente, authority: "https://login.microsoftonline.com/" + MS_APP.tenant,
           redirectUri: location.origin + location.pathname, navigateToLoginRequestUrl: false},
    cache: {cacheLocation: "localStorage"}
  });
  msPronto = msApp.initialize().then(function(){ return msApp.handleRedirectPromise(); }).then(function(r){
    if(r && r.account) msApp.setActiveAccount(r.account);
    msConta = msApp.getActiveAccount() || msApp.getAllAccounts()[0] || null;
    if(msConta) msApp.setActiveAccount(msConta);
    msMostrar();
  }).catch(function(e){ msMostrar(); falaSistema("Login Microsoft: " + (e && e.message || e), true); });
  return msPronto;
}
function msMostrar(){
  var b = $("ms");
  b.classList.toggle("ok", !!msConta);
  b.textContent = msConta ? "✓ Microsoft" : "Conectar Microsoft";
  b.title = !msConfigurado() ? "Falta registrar o app no Entra (MS_APP em assistente.js)" : msConta ? msConta.username + " — clique para desconectar" : "Entrar com a conta Microsoft para ver agenda, e-mail e Teams";
}
$("ms").addEventListener("click", function(){
  if(!msConfigurado()){ falaSistema("A ligação com Outlook e Teams ainda não foi configurada: falta o registro do app no Entra.", true); irAba("conv"); return; }
  if(msConta){
    if(!confirm("Desconectar a conta Microsoft " + msConta.username + " deste assistente?")) return;
    var c = msConta; msConta = null; msMostrar();
    msApp.clearCache({account: c}).catch(function(){});
    return;
  }
  msApp.loginRedirect({scopes: MS_ESCOPOS, prompt: "select_account"});
});
function msToken(){
  if(!msApp || !msConta) return Promise.reject(new Error("conta Microsoft não conectada"));
  return msApp.acquireTokenSilent({scopes: MS_ESCOPOS, account: msConta}).then(function(r){ return r.accessToken; }, function(e){
    if(e && /interaction_required|consent_required|login_required/i.test(e.errorCode || e.message || "")){
      msApp.acquireTokenRedirect({scopes: MS_ESCOPOS, account: msConta});
      throw new Error("a Microsoft pediu para entrar de novo");
    }
    throw e;
  });
}
function graph(metodo, caminho, corpo, extra){
  return msToken().then(function(t){
    var h = {"Authorization": "Bearer " + t, "Prefer": TZ_OUTLOOK};
    if(corpo !== undefined) h["Content-Type"] = "application/json";
    Object.keys(extra || {}).forEach(function(k){ h[k] = extra[k]; });
    return fetch(caminho.indexOf("http") === 0 ? caminho : GRAPH + caminho, {method: metodo, headers: h, body: corpo !== undefined ? JSON.stringify(corpo) : undefined});
  }).then(function(r){
    if(r.status === 202 || r.status === 204) return {};
    return r.json().then(function(j){
      if(!r.ok) throw new Error((j && j.error && j.error.message) || ("Microsoft respondeu " + r.status));
      return j;
    });
  });
}
var meuIdMs = null;
function euMs(){ return meuIdMs ? Promise.resolve(meuIdMs) : graph("GET", "/me?$select=id").then(function(j){ return (meuIdMs = j.id); }); }
function pessoa(x){ var e = x && x.emailAddress; return e ? (e.name && e.name !== e.address ? e.name + " <" + e.address + ">" : e.address) : ""; }
function destinatarios(l){ return (l || []).filter(Boolean).map(function(a){ return {emailAddress: {address: String(a).trim()}}; }); }
function dia(s){ return /^\d{4}-\d{2}-\d{2}$/.test(String(s || "")) ? s : hojeLocal(); }

/* as ferramentas que rodam aqui, com o login Microsoft deste computador */
var FERR = {
  /* roda na tela, como as da Microsoft, mas não depende delas: quem tem as
     notificações é a página, não o servidor */
  whatsapp_recentes: function(a){
    var horas = Math.max(1, Math.min(ZAP_HORAS, Number(a.horas) || 12));
    var max = Math.max(1, Math.min(50, Number(a.max) || 20));
    var corte = Date.now() - horas * 3600000;
    var l = zapGuardados().filter(function(n){ return n.quando >= corte; }).slice(0, max);
    return Promise.resolve({
      mensagens: l.map(function(n){
        return {de: n.de || "(sem nome)", texto: n.texto,
                minutos_atras: Math.max(0, Math.round((Date.now() - n.quando) / 60000))};
      }),
      nota: l.length ? "Lidas das notificações que o Windows mostrou. É a prévia da notificação, não a conversa inteira, e mensagem já lida no celular não aparece aqui."
                     : "Nada no período. Pode ser que não tenha chegado nada, ou que ele tenha lido no celular antes de a notificação aparecer no computador."
    });
  },
  agenda: function(a){
    var ini = dia(a.inicio), n = Math.max(1, Math.min(14, Number(a.dias) || 1));
    var fim = new Date(Date.parse(ini + "T00:00:00-03:00") + n * 86400000).toISOString();
    return graph("GET", "/me/calendarView?startDateTime=" + encodeURIComponent(ini + "T00:00:00-03:00") + "&endDateTime=" + encodeURIComponent(fim) +
      "&$select=subject,start,end,location,isAllDay,isCancelled,organizer,onlineMeeting,showAs&$orderby=start/dateTime&$top=60").then(function(j){
      return {compromissos: (j.value || []).filter(function(e){ return !e.isCancelled; }).map(function(e){
        return {assunto: e.subject, inicio: (e.start.dateTime || "").slice(0, 16).replace("T", " "), fim: (e.end.dateTime || "").slice(11, 16),
                dia_todo: !!e.isAllDay, local: e.location && e.location.displayName || "", organizador: pessoa(e.organizer), online: !!e.onlineMeeting};
      })};
    });
  },
  emails_buscar: function(a){
    var n = Math.max(1, Math.min(25, Number(a.max) || 10));
    var sel = "$select=id,subject,from,receivedDateTime,isRead,flag,importance,bodyPreview,hasAttachments";
    var q;
    if(a.consulta){
      q = "/me/messages?$search=" + encodeURIComponent('"' + String(a.consulta).replace(/"/g, "") + '"') + "&$top=" + n + "&" + sel;
    } else {
      var f = [];
      if(a.so_nao_lidos) f.push("isRead eq false");
      if(a.so_sinalizados) f.push("flag/flagStatus eq 'flagged'");
      q = "/me/mailFolders/inbox/messages?$top=" + n + "&" + sel + (f.length ? "&$filter=" + encodeURIComponent(f.join(" and ")) : "&$orderby=receivedDateTime desc");
    }
    return graph("GET", q).then(function(j){
      var l = (j.value || []).map(function(m){
        return {id: m.id, de: pessoa(m.from), assunto: m.subject, recebido: (m.receivedDateTime || "") , lido: m.isRead,
                sinalizado: m.flag && m.flag.flagStatus === "flagged", importante: m.importance === "high", anexo: m.hasAttachments,
                previa: String(m.bodyPreview || "").slice(0, 240)};
      });
      l.sort(function(x, y){ return x.recebido < y.recebido ? 1 : -1; });
      l.forEach(function(m){ m.recebido = isoLocal(m.recebido); });
      return {emails: l};
    });
  },
  email_ler: function(a){
    return graph("GET", "/me/messages/" + encodeURIComponent(a.id) + "?$select=subject,from,toRecipients,ccRecipients,receivedDateTime,body,webLink",
      undefined, {"Prefer": 'outlook.body-content-type="text", ' + TZ_OUTLOOK}).then(function(m){
      return {assunto: m.subject, de: pessoa(m.from), para: (m.toRecipients || []).map(pessoa), cc: (m.ccRecipients || []).map(pessoa),
              recebido: String(m.receivedDateTime || "").slice(0, 16).replace("T", " "), texto: String(m.body && m.body.content || "").slice(0, 8000)};
    });
  },
  email_rascunhar: function(a){
    if(a.responder_a_id){
      return graph("POST", "/me/messages/" + encodeURIComponent(a.responder_a_id) + "/createReply", {comment: String(a.corpo || "")}).then(function(m){
        return {ok: true, rascunho: true, assunto: m.subject, link: m.webLink};
      });
    }
    return graph("POST", "/me/messages", {subject: String(a.assunto || ""), body: {contentType: "Text", content: String(a.corpo || "")},
      toRecipients: destinatarios(a.para), ccRecipients: destinatarios(a.cc)}).then(function(m){ return {ok: true, rascunho: true, link: m.webLink}; });
  },
  email_enviar: function(a){
    var resumo = a.responder_a_id ? null : {para: (a.para || []).join(", "), cc: (a.cc || []).join(", "), assunto: a.assunto || ""};
    var origem = a.responder_a_id ? graph("GET", "/me/messages/" + encodeURIComponent(a.responder_a_id) + "?$select=subject,from").then(function(m){
      return {para: pessoa(m.from), cc: "", assunto: "RE: " + (m.subject || "")};
    }) : Promise.resolve(resumo);
    return origem.then(function(r){
      return confirmarEnvio("E-mail", r, String(a.corpo || ""));
    }).then(function(texto){
      if(texto === null) return {enviado: false, motivo: "ele não confirmou o envio"};
      var vai = a.responder_a_id
        ? graph("POST", "/me/messages/" + encodeURIComponent(a.responder_a_id) + "/reply", {comment: texto})
        : graph("POST", "/me/sendMail", {message: {subject: String(a.assunto || ""), body: {contentType: "Text", content: texto},
            toRecipients: destinatarios(a.para), ccRecipients: destinatarios(a.cc)}, saveToSentItems: true});
      return vai.then(function(){ return {enviado: true, editado: texto !== String(a.corpo || "")}; });
    });
  },
  teams_conversas: function(a){
    var n = Math.max(1, Math.min(25, Number(a.max) || 10));
    return euMs().then(function(eu){
      return graph("GET", "/me/chats?$expand=members,lastMessagePreview&$orderby=" + encodeURIComponent("lastMessagePreview/createdDateTime desc") + "&$top=" + n).then(function(j){
        return {conversas: (j.value || []).map(function(c){
          var outros = (c.members || []).filter(function(m){ return m.userId !== eu; }).map(function(m){ return m.displayName; });
          var u = c.lastMessagePreview || {};
          var de = u.from && u.from.user;
          return {chat_id: c.id, nome: c.topic || outros.join(", ") || "conversa", tipo: c.chatType,
                  ultima: semHtml(u.body && u.body.content).slice(0, 200), ultima_de: de ? (de.id === eu ? "você" : de.displayName) : "",
                  quando: isoLocal(u.createdDateTime)};
        })};
      });
    });
  },
  teams_ler: function(a){
    var n = Math.max(1, Math.min(30, Number(a.max) || 15));
    return graph("GET", "/chats/" + encodeURIComponent(a.chat_id) + "/messages?$top=" + n).then(function(j){
      var l = (j.value || []).filter(function(m){ return m.messageType === "message"; }).map(function(m){
        return {de: m.from && m.from.user ? m.from.user.displayName : "", quando: isoLocal(m.createdDateTime), texto: semHtml(m.body && m.body.content).slice(0, 800)};
      });
      return {mensagens: l.reverse()};
    });
  },
  teams_enviar: function(a){
    var alvo;
    if(a.chat_id){
      alvo = graph("GET", "/chats/" + encodeURIComponent(a.chat_id) + "?$expand=members").then(function(c){
        return {id: c.id, nome: c.topic || (c.members || []).map(function(m){ return m.displayName; }).join(", ")};
      });
    } else if(a.pessoa_email){
      alvo = euMs().then(function(eu){
        return graph("POST", "/chats", {chatType: "oneOnOne", members: [
          {"@odata.type": "#microsoft.graph.aadUserConversationMember", roles: ["owner"], "user@odata.bind": GRAPH + "/users('" + eu + "')"},
          {"@odata.type": "#microsoft.graph.aadUserConversationMember", roles: ["owner"], "user@odata.bind": GRAPH + "/users('" + encodeURIComponent(String(a.pessoa_email).trim()) + "')"}]});
      }).then(function(c){ return {id: c.id, nome: a.pessoa_email}; });
    } else return Promise.resolve({erro: "preciso do chat_id ou do e-mail da pessoa"});
    return alvo.then(function(c){
      return confirmarEnvio("Teams", {para: c.nome}, String(a.texto || "")).then(function(texto){
        if(texto === null) return {enviado: false, motivo: "ele não confirmou o envio"};
        return graph("POST", "/chats/" + encodeURIComponent(c.id) + "/messages", {body: {contentType: "text", content: texto}})
          .then(function(){ return {enviado: true, para: c.nome}; });
      });
    });
  }
};
function isoLocal(iso){
  var t = Date.parse(iso || ""); if(!isFinite(t)) return "";
  return new Date(t - 3 * 3600000).toISOString().slice(0, 16).replace("T", " ");
}

/* ---------------- confirmar envio ---------------- */
function confirmarEnvio(canal, r, corpo){
  return new Promise(function(fim){
    var d = document.createElement("div");
    d.className = "conf";
    d.innerHTML = "<h4>Confirmar envio · " + esc(canal) + "</h4>" +
      (r && r.para ? '<div class="lin">Para: <b>' + esc(r.para) + "</b></div>" : "") +
      (r && r.cc ? '<div class="lin">Cc: <b>' + esc(r.cc) + "</b></div>" : "") +
      (r && r.assunto ? '<div class="lin">Assunto: <b>' + esc(r.assunto) + "</b></div>" : "") +
      '<textarea aria-label="Texto que vai ser enviado"></textarea>' +
      '<div class="bts"><button class="bt" type="button" data-r="nao">Não enviar</button><button class="bt pri" type="button" data-r="sim">Enviar</button></div>';
    d.querySelector("textarea").value = corpo;
    d.addEventListener("click", function(ev){
      var b = ev.target.closest("button[data-r]"); if(!b) return;
      var texto = d.querySelector("textarea").value.trim();
      if(b.dataset.r === "sim" && !texto) return;
      d.querySelectorAll("button,textarea").forEach(function(x){ x.disabled = true; });
      d.querySelector("h4").textContent = b.dataset.r === "sim" ? canal + " · enviando…" : canal + " · não enviado";
      d.style.opacity = ".7";
      fim(b.dataset.r === "sim" ? texto : null);
    });
    irAba("conv"); mostrarJanela();
    $("falas").appendChild(d); rolar();
    if(document.hidden) notificar(NOME_ASSIST, "Confirme o envio do " + canal + ".");
  });
}

/* ---------------- conversa ---------------- */
var historico = [];   /* o que vai para o servidor: user / assistant / tool */
var ocupado = false, ultimaPorVoz = false;
function rolar(){ var f = $("falas"); f.scrollTop = f.scrollHeight; }
function fala(quem, html){
  var d = document.createElement("div"); d.className = "f " + quem; d.innerHTML = html;
  $("falas").appendChild(d); rolar(); return d;
}
function falaSistema(t, erro){ fala(erro ? "erro" : "sis", esc(t)); }
var NOMES_ACAO = {tarefa_criar: "tarefa anotada", tarefa_atualizar: "tarefa atualizada", lembrete_criar: "lembrete agendado", lembrete_cancelar: "lembrete cancelado",
  rotina_marcar: "rotina marcada", rotina_criar: "rotina criada", chamado_abrir: "chamado aberto", chamado_anotar: "chamado atualizado", preferencia_salvar: "guardei isso",
  email_rascunhar: "rascunho criado no Outlook", email_enviar: "e-mail", teams_enviar: "Teams"};
function conversar(texto, porVoz){
  texto = String(texto || "").trim();
  var img = anexo;
  if((!texto && !img) || ocupado) return;
  if(!texto) texto = "O que tem nesta imagem?";
  ocupado = true; ultimaPorVoz = !!porVoz; $("enviar").disabled = true; $("sugestoes").innerHTML = "";
  fala("eu", esc(texto) + (img ? '<img class="anexo" alt="imagem enviada" src="' + img + '">' : ""));
  historico.push(img ? {role: "user", content: texto, imagem: img} : {role: "user", content: texto});
  tirarAnexo();
  var espera = fala("ele", '<span class="pensando"><i></i><i></i><i></i></span>');
  var voltas = 0;
  var rodada = function(){
    return pedir({acao: "conversar", microsoft: !!msConta, app: !!TAURI, mensagens: historico.slice(-40)}).then(function(r){
      historico = r.mensagens || historico;
      if(r.mudou && r.mudou.length){
        atualizarListas();
        var ROT = {tarefas: "tarefas", lembretes: "lembretes", rotina: "rotina", chamados: "Bitrix"};
        var u = r.mudou.filter(function(x, i, a){ return a.indexOf(x) === i; }).map(function(x){ return ROT[x] || x; });
        espera.insertAdjacentHTML("beforebegin", '<div class="f sis">✓ atualizou: ' + esc(u.join(", ")) + "</div>");
      }
      if(r.estado === "pronto") return r;
      if(++voltas > VOLTAS_MAX) throw new Error("a conversa deu voltas demais");
      /* ferramentas do Outlook/Teams: rodam aqui, uma de cada vez (envio pede confirmação) */
      return (r.chamadas || []).reduce(function(p, c){
        return p.then(function(){
          var f = FERR[c.nome];
          var exec = f ? Promise.resolve().then(function(){ return f(c.args || {}); }) : Promise.resolve({erro: "ferramenta desconhecida"});
          return exec.catch(function(e){ return {erro: String(e && e.message || e).slice(0, 200)}; }).then(function(res){
            if(NOMES_ACAO[c.nome] && res && (res.ok || res.enviado)) espera.insertAdjacentHTML("beforebegin", '<div class="f sis">✓ ' + esc(c.nome === "email_enviar" ? "e-mail enviado" : c.nome === "teams_enviar" ? "mensagem enviada no Teams" : NOMES_ACAO[c.nome]) + "</div>");
            historico.push({role: "tool", tool_call_id: c.id, name: c.nome, content: JSON.stringify(res).slice(0, 20000)});
          });
        });
      }, Promise.resolve()).then(rodada);
    });
  };
  rodada().then(function(r){
    espera.innerHTML = formatar(r.resposta);
    if(r.reserva) espera.insertAdjacentHTML("beforeend", '<span class="acao">respondido pela reserva (' + esc(r.provedor) + ")</span>");
    polegar(espera, texto, r, rastroDaVolta(texto));
    rolar();
    if(ultimaPorVoz || carregar(PD.falar, false)) dizer(r.resposta);
  }, function(e){
    espera.remove();
    falaSistema(e && e.message || "Falhou.", true);
    /* tira a pergunta sem resposta, para não confundir a próxima volta */
    while(historico.length && historico[historico.length - 1].role !== "user") historico.pop();
    if(historico.length && historico[historico.length - 1].content === texto) historico.pop();
    if(img && !anexo){   /* a imagem volta para a caixa: dá para tentar de novo sem colar outra vez */
      anexo = img; $("anexoImg").src = img; $("anexoPrevia").hidden = false;
      $("anexoInfo").textContent = "a imagem continua aqui para tentar de novo";
    }
  }).then(function(){
    ocupado = false; $("enviar").disabled = false;
    guardar(PD.conversa, {dia: hojeLocal(), h: semImagens(historico.slice(-40))});
  });
}
/* ---------------- polegar para baixo (v76) ----------------
   Camada 1 da melhoria contínua: um clique grava a resposta ruim com o rastro
   técnico (modelo, ferramentas que a IA tinha e as que usou). O motivo é um
   segundo clique, opcional; o comentário, um terceiro, também opcional. */
var FB_MOTIVOS = [["nao_fez", "Não fez o que pedi"], ["fez_errado", "Fez errado"], ["inventou", "Disse que fez e não fez"],
                  ["formato", "Resposta confusa ou longa"], ["falta", "Não sabe fazer isso"], ["outro", "Outro"]];
var fbCss = false;
function rastroDaVolta(pergunta){
  var i = historico.length - 1;
  while(i >= 0 && !(historico[i] && historico[i].role === "user" && historico[i].content === pergunta)) i--;
  var usadas = [], voltas = 0;
  for(var j = i + 1; j < historico.length; j++){
    var m = historico[j];
    if(m && m.role === "assistant" && m.tool_calls && m.tool_calls.length){
      voltas++;
      m.tool_calls.forEach(function(t){ var n = t && t.function && t.function.name; if(n && usadas.indexOf(n) === -1) usadas.push(n); });
    }
  }
  return {usadas: usadas, voltas: voltas};
}
function polegar(el, pergunta, r, rastro){
  if(!fbCss){
    fbCss = true;
    var st = document.createElement("style");
    st.textContent = ".pl{display:flex;flex-wrap:wrap;gap:5px;align-items:center;margin-top:6px;font-size:11px;color:var(--muted)}" +
      ".pl-b{background:none;border:0;padding:2px 4px;font-size:13px;opacity:.5;cursor:pointer;filter:grayscale(1)}" +
      ".pl-b:hover,.pl-b:focus-visible{opacity:1;filter:none}" +
      ".pl-m{background:var(--surface-2);border:1px solid var(--line,#24324a);color:var(--fg);border-radius:999px;padding:2px 9px;font-size:11px;cursor:pointer}" +
      ".pl-m:hover{border-color:var(--accent)}" +
      ".pl input{flex:1;min-width:140px;background:var(--surface-2);border:1px solid var(--line,#24324a);color:var(--fg);border-radius:8px;padding:3px 7px;font-size:11px}";
    document.head.appendChild(st);
  }
  var box = document.createElement("div");
  box.className = "pl";
  box.innerHTML = '<button type="button" class="pl-b" title="Resposta ruim? Um clique registra para melhorar o Pulse" aria-label="Marcar esta resposta como ruim">👎</button>';
  el.appendChild(box);
  var id = null;
  box.querySelector(".pl-b").addEventListener("click", function(){
    box.innerHTML = "registrando…";
    pedir({acao: "feedback", pergunta: pergunta, resposta: r.resposta, versao: PULSE_VERSAO,
           rastro: {modelo: r.provedor || "", reserva: !!r.reserva, oferecidas: r.oferecidas || [], usadas: rastro.usadas, voltas: rastro.voltas}}).then(function(j){
      id = j.id;
      box.innerHTML = "<span>Registrado. Por quê? (opcional)</span>" + FB_MOTIVOS.map(function(m){
        return '<button type="button" class="pl-m" data-m="' + m[0] + '">' + esc(m[1]) + "</button>";
      }).join("");
    }, function(e){ box.innerHTML = "<span>não consegui registrar: " + esc(e && e.message || e) + "</span>"; });
  });
  box.addEventListener("click", function(ev){
    var b = ev.target.closest && ev.target.closest(".pl-m"); if(!b || !id) return;
    var nome = b.textContent;
    box.innerHTML = "registrando…";
    pedir({acao: "feedback", id: id, motivo: b.getAttribute("data-m")}).then(function(){
      box.innerHTML = "<span>Anotado: " + esc(nome) + ".</span>" + '<input type="text" maxlength="500" placeholder="Quer dizer mais? (Enter salva, opcional)">';
      var inp = box.querySelector("input");
      inp.addEventListener("keydown", function(k){
        if(k.key !== "Enter" || !inp.value.trim()) return;
        k.preventDefault(); var t = inp.value.trim(); inp.disabled = true;
        pedir({acao: "feedback", id: id, comentario: t}).then(function(){ box.innerHTML = "<span>Anotado: " + esc(nome) + ". Obrigado.</span>"; },
          function(){ inp.disabled = false; });
      });
    }, function(e){ box.innerHTML = "<span>não consegui registrar: " + esc(e && e.message || e) + "</span>"; });
  });
}
function verFeedback(alvo){
  alvo.innerHTML = "lendo…";
  pedir({acao: "feedback.listar", dias: 7}).then(function(j){
    var l = j.feedback || [];
    if(!l.length){ alvo.innerHTML = "Nenhuma resposta marcada com 👎 nos últimos 7 dias."; return; }
    var nome = {}; FB_MOTIVOS.forEach(function(m){ nome[m[0]] = m[1]; });
    alvo.innerHTML = "<b>" + l.length + " marcada" + (l.length > 1 ? "s" : "") + " com 👎 em 7 dias</b>" + l.slice(0, 20).map(function(f){
      return '<div style="margin-top:6px;border-top:1px solid var(--line,#24324a);padding-top:5px">' +
        '<div style="opacity:.75">' + esc(String(f.em || "").slice(0, 16).replace("T", " ")) + " · " + esc(f.motivo ? nome[f.motivo] || f.motivo : "sem motivo") + " · " + esc(f.modelo || "?") + "</div>" +
        "<div>“" + esc(String(f.pergunta || "").slice(0, 140)) + "”</div>" +
        (f.comentario ? '<div style="opacity:.8">' + esc(f.comentario) + "</div>" : "") +
        '<div style="opacity:.6">usou: ' + esc((f.usadas || []).join(", ") || "nenhuma ferramenta") + "</div></div>";
    }).join("");
  }, function(e){ alvo.innerHTML = "não consegui ler: " + esc(e && e.message || e); });
}
/* a conversa salva no aparelho não leva a imagem: estouraria o espaço do navegador */
function semImagens(h){
  return h.map(function(m){
    if(!m || !m.imagem) return m;
    var c = {}; for(var k in m) if(k !== "imagem") c[k] = m[k];
    c.teveImagem = true; return c;
  });
}
function enviarTexto(){
  var t = $("texto").value; if((!t.trim() && !anexo) || ocupado) return;
  $("texto").value = ""; ajustarTexto(); conversar(t, false);
}
/* ---------------- imagem anexada (v72) ---------------- */
/* reduz para no máximo 1600 px: texto de print continua legível e o pedido fica leve */
var anexo = null, ANEXO_LADO = 1600, ANEXO_MAX = 1900000;
function reduzirImagem(arquivo){
  return new Promise(function(ok, falha){
    if(!arquivo || !/^image\//.test(arquivo.type)) return falha(new Error("isso não é uma imagem"));
    var url = URL.createObjectURL(arquivo), im = new Image();
    im.onload = function(){
      URL.revokeObjectURL(url);
      var tentar = function(lado, q){
        var k = Math.min(1, lado / Math.max(im.width, im.height));
        var c = document.createElement("canvas"); c.width = Math.round(im.width * k); c.height = Math.round(im.height * k);
        var g = c.getContext("2d"); g.fillStyle = "#fff"; g.fillRect(0, 0, c.width, c.height); g.drawImage(im, 0, 0, c.width, c.height);
        return c.toDataURL("image/jpeg", q);
      };
      var d = tentar(ANEXO_LADO, .85);
      if(d.length > ANEXO_MAX) d = tentar(1200, .75);
      if(d.length > ANEXO_MAX) d = tentar(900, .65);
      d.length > ANEXO_MAX ? falha(new Error("imagem grande demais")) : ok(d);
    };
    im.onerror = function(){ URL.revokeObjectURL(url); falha(new Error("não consegui abrir essa imagem")); };
    im.src = url;
  });
}
function usarArquivo(arquivo){
  reduzirImagem(arquivo).then(function(d){
    anexo = d;
    $("anexoImg").src = d;
    $("anexoInfo").textContent = Math.round(d.length * .75 / 1024) + " KB · escreva a pergunta ou só envie";
    $("anexoPrevia").hidden = false;
    irAba("conv"); $("texto").focus();
  }, function(e){ falaSistema("Imagem: " + e.message, true); });
}
function tirarAnexo(){ anexo = null; $("anexoPrevia").hidden = true; $("anexoImg").removeAttribute("src"); $("anexoArquivo").value = ""; }
$("anexar").addEventListener("click", function(){ $("anexoArquivo").click(); });
$("anexoArquivo").addEventListener("change", function(){ if(this.files && this.files[0]) usarArquivo(this.files[0]); });
$("anexoTirar").addEventListener("click", tirarAnexo);
document.addEventListener("paste", function(ev){
  var itens = (ev.clipboardData && ev.clipboardData.items) || [];
  for(var i = 0; i < itens.length; i++){
    if(itens[i].kind === "file" && /^image\//.test(itens[i].type)){ ev.preventDefault(); usarArquivo(itens[i].getAsFile()); return; }
  }
});
(function(){
  var zona = $("aba-conv");
  ["dragenter", "dragover"].forEach(function(t){ zona.addEventListener(t, function(ev){ ev.preventDefault(); zona.classList.add("soltar"); }); });
  ["dragleave", "drop"].forEach(function(t){ zona.addEventListener(t, function(){ zona.classList.remove("soltar"); }); });
  zona.addEventListener("drop", function(ev){
    ev.preventDefault();
    var a = ev.dataTransfer && ev.dataTransfer.files && ev.dataTransfer.files[0];
    if(a) usarArquivo(a);
  });
})();
function ajustarTexto(){ var t = $("texto"); t.style.height = "auto"; t.style.height = Math.min(110, t.scrollHeight) + "px"; }
$("texto").addEventListener("input", ajustarTexto);
$("texto").addEventListener("keydown", function(ev){ if(ev.key === "Enter" && !ev.shiftKey){ ev.preventDefault(); enviarTexto(); } });
$("enviar").addEventListener("click", enviarTexto);
function sugestoes(){
  var s = ["O que tenho para hoje?", "Anota uma tarefa…", "Me lembra às 16h de…", "Meus chamados em aberto"];
  if(msConta) s.splice(1, 0, "E-mails que pedem resposta");
  $("sugestoes").innerHTML = s.map(function(x){ return '<button type="button">' + esc(x) + "</button>"; }).join("");
}
$("sugestoes").addEventListener("click", function(ev){
  var b = ev.target.closest("button"); if(!b) return;
  var t = b.textContent;
  if(/…$/.test(t)){ $("texto").value = t.replace("…", " "); $("texto").focus(); return; }
  conversar(t, false);
});

/* ---------------- voz ---------------- */
var gravador = null, pedacos = [], inicioGrav = 0;
function gravar(){
  if(gravador || ocupado) return;
  if(!navigator.mediaDevices || !window.MediaRecorder){ falaSistema("Este navegador não grava áudio.", true); return; }
  navigator.mediaDevices.getUserMedia({audio: true}).then(function(st){
    pedacos = []; inicioGrav = Date.now();
    gravador = new MediaRecorder(st);
    gravador.ondataavailable = function(e){ if(e.data && e.data.size) pedacos.push(e.data); };
    gravador.onstop = function(){
      st.getTracks().forEach(function(t){ t.stop(); });
      $("mic").classList.remove("gravando");
      var blob = new Blob(pedacos, {type: gravador.mimeType || "audio/webm"}); gravador = null;
      if(Date.now() - inicioGrav < 600) return;
      var aviso = fala("sis", "transcrevendo…");
      paraWav(blob).then(b64).then(function(audio){ return pedir({acao: "transcrever", audio: audio}); }).then(function(r){
        aviso.remove();
        if(!r.texto){ falaSistema("Não entendi o áudio. Tente de novo, mais perto do microfone."); return; }
        conversar(r.texto, true);
      }, function(e){ aviso.remove(); falaSistema(e && e.message || "A transcrição falhou.", true); });
    };
    gravador.start(); $("mic").classList.add("gravando");
    setTimeout(function(){ if(gravador && gravador.state === "recording") gravador.stop(); }, 120000);
  }, function(){ falaSistema("O microfone não foi liberado.", true); });
}
function pararGravar(){ if(gravador && gravador.state === "recording") gravador.stop(); }
$("mic").addEventListener("click", function(){ if(gravador) pararGravar(); else { irAba("conv"); gravar(); } });
/* o Whisper recebe WAV 16 kHz mono (o mesmo que o PulseDesk já usa) */
function paraWav(blob){
  return blob.arrayBuffer().then(function(buf){
    var C = window.AudioContext || window.webkitAudioContext, ctx = new C();
    return ctx.decodeAudioData(buf).then(function(ab){
      try{ ctx.close(); }catch(e){}
      var off = new OfflineAudioContext(1, Math.max(1, Math.ceil(ab.duration * 16000)), 16000);
      var s = off.createBufferSource(); s.buffer = ab; s.connect(off.destination); s.start();
      return off.startRendering();
    });
  }).then(function(r){
    var d = r.getChannelData(0), n = d.length, o = new DataView(new ArrayBuffer(44 + n * 2));
    var w = function(p, s){ for(var i = 0; i < s.length; i++) o.setUint8(p + i, s.charCodeAt(i)); };
    w(0, "RIFF"); o.setUint32(4, 36 + n * 2, true); w(8, "WAVE"); w(12, "fmt "); o.setUint32(16, 16, true); o.setUint16(20, 1, true); o.setUint16(22, 1, true);
    o.setUint32(24, 16000, true); o.setUint32(28, 32000, true); o.setUint16(32, 2, true); o.setUint16(34, 16, true); w(36, "data"); o.setUint32(40, n * 2, true);
    for(var i = 0; i < n; i++){ var x = Math.max(-1, Math.min(1, d[i])); o.setInt16(44 + i * 2, x < 0 ? x * 0x8000 : x * 0x7fff, true); }
    return new Blob([o.buffer], {type: "audio/wav"});
  });
}
function b64(blob){
  return new Promise(function(ok, falha){
    var r = new FileReader(); r.onload = function(){ ok(String(r.result).split(",")[1] || ""); }; r.onerror = falha; r.readAsDataURL(blob);
  });
}
/* ---------------- voz das respostas ----------------
   Duas fontes, as duas grátis:
   - vozes neurais da Microsoft (Azure Speech, plano F0: 500 mil caracteres por mês), geradas pelo servidor;
   - vozes do navegador e do Windows (sem limite), usadas também quando a neural falha ou a cota acaba.
   O 🔊 abre o painel: escolher a voz (com ▶ para ouvir), velocidade, tom e se lê sempre. Fica salvo neste computador. */
var vozBR = null, vozesTodas = [];
var VOZ = {nome: "pulse.voz", vel: "pulse.velocidade", tom: "pulse.tom", avisoCota: "pulse.vozAviso"};
var vozAz = {ligada: false, vozes: [], usado: 0, limite: 500000, carregado: false};
var audioAtual = null, vozAzFalhou = "";
var VOZES_AZ_PADRAO = [["pt-BR-FranciscaNeural", "Francisca", "f"], ["pt-BR-ThalitaMultilingualNeural", "Thalita", "f"], ["pt-BR-BrendaNeural", "Brenda", "f"],
  ["pt-BR-GiovannaNeural", "Giovanna", "f"], ["pt-BR-LeticiaNeural", "Letícia", "f"], ["pt-BR-ElzaNeural", "Elza", "f"], ["pt-BR-ManuelaNeural", "Manuela", "f"],
  ["pt-BR-YaraNeural", "Yara", "f"], ["pt-BR-AntonioNeural", "Antonio", "m"], ["pt-BR-DonatoNeural", "Donato", "m"], ["pt-BR-FabioNeural", "Fábio", "m"],
  ["pt-BR-HumbertoNeural", "Humberto", "m"], ["pt-BR-JulioNeural", "Júlio", "m"], ["pt-BR-NicolauNeural", "Nicolau", "m"], ["pt-BR-ValerioNeural", "Valério", "m"]]
  .map(function(v){ return {id: v[0], nome: v[1], genero: v[2]}; });
function notaVoz(v){ return /Natural|Online|Neural/i.test(v.name) ? (/Francisca|Thalita/i.test(v.name) ? 0 : 1) : /Google/i.test(v.name) ? 2 : 3; }
function vozesPt(){
  var br = vozesTodas.filter(function(v){ return /^pt[-_]BR/i.test(v.lang); });
  if(!br.length) br = vozesTodas.filter(function(v){ return /^pt/i.test(v.lang); });
  return br.slice().sort(function(a, b){ return notaVoz(a) - notaVoz(b) || a.name.localeCompare(b.name); });
}
function nomeCurto(v){
  return String(v.name).replace(/^Microsoft\s+/i, "").replace(/\s*-\s*Portuguese.*$/i, "").replace(/\s*\(Brazil\)/i, "").replace(/\s*Online \(Natural\)/i, "").trim();
}
function vozAzEscolhida(){
  if(!vozAz.ligada) return null;
  var salva = String(carregar(VOZ.nome, "") || "");
  if(salva.indexOf("azure:") === 0){ var id = salva.slice(6); return (vozAz.vozes.length ? vozAz.vozes : VOZES_AZ_PADRAO).filter(function(v){ return v.id === id; })[0] || null; }
  return salva ? null : VOZES_AZ_PADRAO[0];          /* sem escolha: a neural é a padrão */
}
function acharVoz(){
  vozesTodas = (window.speechSynthesis && speechSynthesis.getVoices()) || [];
  var br = vozesPt(), salva = carregar(VOZ.nome, "");
  vozBR = br.filter(function(v){ return v.name === salva; })[0] || br[0] || null;
  if($("falar")) mostrarFalar();
  if($("painelVoz") && !$("painelVoz").hidden) desenharPainelVoz();
}
if(window.speechSynthesis){ acharVoz(); speechSynthesis.onvoiceschanged = acharVoz; }
/* o módulo da voz neural é ESM e carrega depois deste arquivo; o ouvinte cobre
   as duas ordens possíveis sem precisar saber qual aconteceu */
function ligarVozNeural(){
  if(!window.vozNeural) return;
  window.vozNeural.aoMudar = function(){
    if($("painelVoz") && !$("painelVoz").hidden) desenharPainelVoz();
  };
}
window.addEventListener("voz-neural-carregada", ligarVozNeural);
ligarVozNeural();
function velocidade(){ var n = Number(carregar(VOZ.vel, 1)); return n >= 0.7 && n <= 1.6 ? n : 1; }
function tom(){ var n = Number(carregar(VOZ.tom, 0)); return n >= -20 && n <= 20 ? n : 0; }
var falaN = 0;   /* cada fala nova (ou calar) invalida a anterior que ainda está sendo gerada */
function calar(){
  falaN++;
  if(window.speechSynthesis) speechSynthesis.cancel();
  if(audioAtual){ try{ audioAtual.pause(); }catch(e){} audioAtual = null; }
}
function textoFala(t){ return String(t || "").replace(/\*\*/g, "").replace(/https?:\/\/\S+/g, "o link").replace(/^\s*[-•]\s*/gm, "").slice(0, 900); }
function dizerNavegador(t, voz){
  if(!window.speechSynthesis) return;
  var u = new SpeechSynthesisUtterance(textoFala(t)); u.lang = "pt-BR";
  var v = voz || vozBR; if(v){ u.voice = v; u.lang = v.lang; }
  u.rate = velocidade(); u.pitch = Math.max(0.5, Math.min(1.5, 1 + tom() / 40));
  speechSynthesis.speak(u);
}
/* voz: objeto do navegador, {id} de voz neural, ou nada (a escolhida) */
/* v70: voz neural offline (voz-neural.js). Vem antes da Azure porque não gasta
   cota nenhuma; se falhar, cai na voz do navegador igual às outras. */
function vozNeuralEscolhida(voz){
  if(voz) return !!voz.neural;
  return String(carregar(VOZ.nome, "") || "") === "neural";
}
function dizerNeural(t, n){
  if(!window.vozNeural){ dizerNavegador(t); return; }
  window.vozNeural.falar(textoFala(t)).then(function(blob){
    if(n !== falaN) return;                        /* calou ou veio outra fala enquanto gerava */
    audioAtual = new Audio(URL.createObjectURL(blob));
    /* o modelo fala num ritmo só; a velocidade é dada na reprodução */
    audioAtual.playbackRate = velocidade();
    audioAtual.play().catch(function(){ if(n === falaN) dizerNavegador(t); });
  }, function(){
    if($("painelVoz") && !$("painelVoz").hidden) desenharPainelVoz();
    if(n === falaN) dizerNavegador(t);
  });
}
function dizer(t, voz){
  calar();
  var n = falaN;
  if(vozNeuralEscolhida(voz)){ dizerNeural(t, n); return; }
  var az = voz ? (voz.id ? voz : null) : vozAzEscolhida();
  if(!az){ dizerNavegador(t, voz); return; }
  pedir({acao: "falar", texto: textoFala(t), voz: az.id, velocidade: velocidade(), tom: tom()}).then(function(r){
    vozAz.usado = r.usado || vozAz.usado; vozAz.limite = r.limite || vozAz.limite; vozAzFalhou = "";
    if($("painelVoz") && !$("painelVoz").hidden) desenharPainelVoz();
    avisoCota();
    if(n !== falaN) return;                        /* calou ou veio outra fala enquanto gerava */
    audioAtual = new Audio("data:" + (r.formato || "audio/mpeg") + ";base64," + r.audio);
    audioAtual.play().catch(function(){ if(n === falaN) dizerNavegador(t); });
  }, function(e){
    vozAzFalhou = e && e.message || "falhou";
    if($("painelVoz") && !$("painelVoz").hidden) desenharPainelVoz();
    if(n === falaN) dizerNavegador(t);             /* a voz grátis do navegador cobre */
  });
}
function avisoCota(){
  if(!vozAz.limite || vozAz.usado < vozAz.limite * 0.9) return;
  var mes = hojeLocal().slice(0, 7);
  if(carregar(VOZ.avisoCota, "") === mes) return;
  guardar(VOZ.avisoCota, mes);
  falaSistema("A voz neural já usou 90% da cota grátis do mês. Quando acabar, o Pulse fala com a voz do navegador até o mês virar.");
}
function milhar(n){ n = Number(n) || 0; return n >= 1000 ? Math.round(n / 1000) + " mil" : String(n); }
function mostrarFalar(){
  var on = carregar(PD.falar, false), az = vozAzEscolhida();
  $("falar").classList.toggle("on", on); $("falar").textContent = on ? "🔊" : "🔈";
  $("falar").title = "Voz: " + (az ? az.nome + " (neural)" : vozBR ? nomeCurto(vozBR) : "nenhuma") + (on ? " · lendo sempre" : " · lê quando você fala") + " (clique para mudar)";
}
function linhaVoz(sel, chave, nome, tipo, corTipo, ouvir){
  return '<div style="display:flex;align-items:center;gap:6px;padding:4px 6px;border-radius:8px;' + (sel ? "background:var(--accent-soft);" : "") + '">' +
    '<label style="flex:1;display:flex;align-items:center;gap:7px;cursor:pointer;font-size:12.5px"><input type="radio" name="vozEsc" data-chave="' + esc(chave) + '"' + (sel ? " checked" : "") + '>' +
    esc(nome) + ' <span style="font-size:10.5px;color:' + corTipo + '">' + tipo + '</span></label>' +
    '<button class="bt" type="button" data-ouvir="' + esc(ouvir) + '" title="Ouvir esta voz" style="padding:3px 8px">▶</button></div>';
}
/* A voz neural é a única da lista que precisa ser baixada, então a linha dela
   não é só um rádio: mostra o estado e o que fazer a seguir. */
function blocoVozNeural(){
  var VN = window.vozNeural;
  var tit = '<div style="font-size:11px;color:var(--muted);margin:8px 0 4px">VOZ NEURAL · offline, sem limite</div>';
  if(!VN) return tit + '<div style="font-size:11.5px;color:var(--muted);margin:0 6px">Não disponível neste navegador.</div>';
  var sel = String(carregar(VOZ.nome, "") || "") === "neural";
  if(VN.estado === "baixando" || VN.estado === "abrindo"){
    var baixando = VN.estado === "baixando";
    return tit + '<div style="margin:0 6px"><div style="font-size:12px">' +
      (baixando ? "Baixando " + esc(VN.nome) + " · " + VN.pct + "%" : "Preparando " + esc(VN.nome) + "…") + "</div>" +
      '<div style="height:4px;border-radius:3px;background:var(--line);margin-top:4px"><div style="height:4px;border-radius:3px;width:' +
      (baixando ? VN.pct : 100) + '%;background:var(--accent)"></div></div>' +
      '<div style="font-size:11px;color:var(--muted);margin-top:3px">' +
      (baixando ? "São " + VN.mb + " MB, uma vez só. Pode fechar o painel." : "") + "</div></div>";
  }
  if(VN.estado === "erro"){
    return tit + '<div style="font-size:11.5px;color:var(--warn);margin:0 6px">Não consegui preparar a voz: ' + esc(VN.erro) + "</div>" +
      '<button class="bt" type="button" data-neural="baixar" style="margin:6px">Tentar de novo</button>';
  }
  if(VN.estado === "ausente"){
    return tit + '<div style="font-size:11.5px;color:var(--muted);margin:0 6px">' + esc(VN.nome) +
      ', voz brasileira que roda na sua máquina. Baixa ' + VN.mb + ' MB uma vez e depois funciona sem internet.</div>' +
      '<button class="bt pri" type="button" data-neural="baixar" style="margin:6px">Baixar voz neural</button>';
  }
  /* no_disco ou pronta: já dá para escolher */
  return tit + linhaVoz(sel, "neural", VN.nome, "neural, offline", "var(--good)", "neural") +
    '<div style="font-size:11px;color:var(--muted);margin:2px 6px">No disco. O controle de tom não vale para esta voz.</div>';
}
function desenharPainelVoz(){
  var p = $("painelVoz"), br = vozesPt(), on = carregar(PD.falar, false), az = vozAzEscolhida();
  var h = '<div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:6px"><b style="font-size:13px">Voz do Pulse</b>' +
    '<button type="button" data-fechar title="Fechar" style="background:none;border:0;color:var(--muted);font-size:15px;cursor:pointer">✕</button></div>';
  var controles = '<div style="display:grid;grid-template-columns:auto 1fr auto;align-items:center;gap:6px 8px;margin:2px 0 6px;font-size:12px;color:var(--muted)">' +
    'Velocidade<input type="range" id="vozVel" min="0.8" max="1.4" step="0.05" value="' + velocidade() + '"><span id="vozVelN">' + velocidade().toFixed(2).replace(".", ",") + 'x</span>' +
    'Tom<input type="range" id="vozTom" min="-20" max="20" step="1" value="' + tom() + '"><span id="vozTomN">' + (tom() > 0 ? "+" : "") + tom() + '</span></div>' +
    '<label style="display:flex;align-items:center;gap:7px;margin-top:8px;font-size:12.5px;cursor:pointer"><input type="checkbox" id="vozSempre"' + (on ? " checked" : "") + '> Ler todas as respostas em voz alta</label>' +
    '<div style="font-size:11px;color:var(--muted);margin-top:4px">' + (on ? "" : "Desligado: só lê quando você pergunta falando.") + '</div><div style="height:1px;background:var(--line);margin:4px 0 8px"></div>';
  h += controles;
  if(vozAz.ligada){
    var pct = vozAz.limite ? Math.min(100, Math.round(vozAz.usado * 100 / vozAz.limite)) : 0;
    h += '<div style="font-size:11px;color:var(--muted);margin:2px 0 4px">VOZES NEURAIS · Microsoft</div>' +
      (vozAz.vozes.length ? vozAz.vozes : VOZES_AZ_PADRAO).map(function(v){
        return linhaVoz(az && az.id === v.id, "azure:" + v.id, v.nome, v.genero === "m" ? "masculina" : "feminina", "var(--good)", "azure:" + v.id);
      }).join("") +
      '<div style="font-size:11px;color:' + (pct >= 90 ? "var(--warn)" : "var(--muted)") + ';margin:5px 6px 2px">Uso do mês: ' + milhar(vozAz.usado) + " de " + milhar(vozAz.limite) + " caracteres (" + pct + "%)" +
      '<div style="height:4px;border-radius:3px;background:var(--line);margin-top:3px"><div style="height:4px;border-radius:3px;width:' + pct + '%;background:' + (pct >= 90 ? "var(--warn)" : "var(--accent)") + '"></div></div></div>' +
      (vozAzFalhou ? '<div style="font-size:11px;color:var(--warn);margin:3px 6px">Última fala neural falhou (' + esc(vozAzFalhou) + '); usei a voz do navegador.</div>' : "") +
      '<div style="font-size:11px;color:var(--muted);margin:8px 0 4px">VOZES DESTE NAVEGADOR · sem limite</div>';
  }
  h += blocoVozNeural();
  h += br.length ? br.map(function(v, i){
      var tipo = notaVoz(v) < 2 ? "natural" : notaVoz(v) === 2 ? "Google" : "Windows";
      return linhaVoz(!az && vozBR && v.name === vozBR.name, "nav:" + v.name, nomeCurto(v), tipo, tipo === "natural" ? "var(--good)" : "var(--muted)", "nav:" + i);
    }).join("") : '<div class="vazio">Nenhuma voz em português neste navegador.</div>';
  if(!vozAz.ligada && !br.some(function(v){ return notaVoz(v) < 2; })) h += '<div style="font-size:11.5px;color:var(--warn);margin-top:8px">As vozes mais humanas aparecem quando o Pulse é aberto no Microsoft Edge.</div>';
  p.innerHTML = h;
}
function carregarVozAz(){
  if(!vozAz.ligada) return;
  pedir({acao: "voz.uso"}).then(function(r){
    vozAz.ligada = !!r.ligada; vozAz.usado = r.usado || 0; vozAz.limite = r.limite || vozAz.limite; vozAz.vozes = r.vozes || []; vozAz.carregado = true;
    mostrarFalar(); if($("painelVoz") && !$("painelVoz").hidden) desenharPainelVoz();
  }, function(){});
}
function painelVoz(abrir){
  var p = $("painelVoz");
  if(!p){
    p = document.createElement("div"); p.id = "painelVoz"; p.hidden = true;
    p.setAttribute("role", "dialog"); p.setAttribute("aria-label", "Voz do Pulse");
    p.style.cssText = "position:fixed;top:52px;right:10px;z-index:50;width:min(300px,calc(100vw - 20px));max-height:calc(100vh - 70px);overflow:auto;" +
      "background:var(--surface);border:1px solid var(--line);border-radius:12px;padding:10px 11px;box-shadow:0 10px 30px rgba(0,0,0,.45)";
    document.body.appendChild(p);
    var achar = function(chave){
      if(chave === "neural") return {neural: true, nome: (window.vozNeural || {}).nome || "neural"};
      if(chave.indexOf("azure:") === 0){ var id = chave.slice(6); return (vozAz.vozes.length ? vozAz.vozes : VOZES_AZ_PADRAO).filter(function(v){ return v.id === id; })[0] || null; }
      var nm = chave.slice(4); return vozesPt().filter(function(v){ return v.name === nm; })[0] || null;
    };
    p.addEventListener("click", function(ev){
      if(ev.target.closest("[data-fechar]")){ painelVoz(false); return; }
      if(ev.target.closest("[data-neural]")){
        if(window.vozNeural) window.vozNeural.preparar().then(function(){
          guardar(VOZ.nome, "neural");            /* quem baixou quis usar */
          desenharPainelVoz(); mostrarFalar();
          dizer("Pronto. É assim que eu vou falar com você agora.", {neural: true});
        }, function(){});
        desenharPainelVoz();
        return;
      }
      var o = ev.target.closest("[data-ouvir]");
      if(o){
        var k = o.dataset.ouvir, v = k.indexOf("nav:") === 0 ? vozesPt()[Number(k.slice(4))] : achar(k);
        if(v) dizer("Olá, eu sou o Pulse. É assim que vou te responder.", v);
      }
    });
    p.addEventListener("change", function(ev){
      var t = ev.target;
      if(t.name === "vozEsc"){
        var ch = t.dataset.chave, v = achar(ch);
        if(v){
          if(ch === "neural") guardar(VOZ.nome, "neural");
          else if(ch.indexOf("azure:") === 0) guardar(VOZ.nome, ch);
          else { vozBR = v; guardar(VOZ.nome, v.name); }
          mostrarFalar(); desenharPainelVoz(); dizer("Combinado, vou usar esta voz.");
        }
      }
      if(t.id === "vozSempre"){ guardar(PD.falar, t.checked); if(!t.checked) calar(); mostrarFalar(); desenharPainelVoz(); }
      if(t.id === "vozVel"){ guardar(VOZ.vel, Number(t.value)); dizer("Assim está bom?"); }
      if(t.id === "vozTom"){ guardar(VOZ.tom, Number(t.value)); dizer("Assim está bom?"); }
    });
    p.addEventListener("input", function(ev){
      if(ev.target.id === "vozVel") $("vozVelN").textContent = Number(ev.target.value).toFixed(2).replace(".", ",") + "x";
      if(ev.target.id === "vozTom") $("vozTomN").textContent = (Number(ev.target.value) > 0 ? "+" : "") + ev.target.value;
    });
    document.addEventListener("click", function(ev){ if(!p.hidden && !p.contains(ev.target) && ev.target !== $("falar")) painelVoz(false); });
    document.addEventListener("keydown", function(ev){ if(ev.key === "Escape" && !p.hidden){ ev.stopPropagation(); painelVoz(false); } }, true);
  }
  p.hidden = !abrir;
  if(abrir){ if(window.speechSynthesis && !vozesTodas.length) acharVoz(); desenharPainelVoz(); carregarVozAz(); }
}
$("falar").addEventListener("click", function(){ painelVoz($("painelVoz") ? $("painelVoz").hidden : true); });

/* ---------------- abas ---------------- */
function irAba(a){
  document.querySelectorAll("nav button").forEach(function(b){ b.classList.toggle("on", b.dataset.aba === a); });
  document.querySelectorAll("main > section").forEach(function(s){ s.hidden = s.id !== "aba-" + a; });
  if(a === "hoje") carregarHoje(false);
  if(a === "conv") setTimeout(function(){ $("texto").focus(); }, 20);
}
document.querySelector("nav").addEventListener("click", function(ev){ var b = ev.target.closest("button[data-aba]"); if(b) irAba(b.dataset.aba); });

/* ---------------- tarefas, rotina, lembretes ---------------- */
var painel = null;
function atualizarListas(){
  return pedir({acao: "painel"}).then(function(p){ painel = p; desenhar(); }, function(e){ if(!/entre de novo/.test(e.message)) falaSistema(e.message, true); });
}
function desenhar(){
  if(!painel) return;
  var t = painel.tarefas || [];
  $("nTarefas").hidden = !t.length; $("nTarefas").textContent = t.length;
  $("tarefas").innerHTML = t.length ? t.map(function(x){
    var sp = situacaoPrazo(x.prazo);
    return '<div class="it" data-t="' + x.id + '"><input type="checkbox" title="Concluir"><span class="tx"><span class="tt">' + esc(x.titulo) +
      (x.prioridade === "alta" ? '<span class="tag alta">alta</span>' : "") + "</span>" +
      '<span class="meta">' + (x.prazo ? '<span class="tag ' + sp + '" style="margin:0">' + (sp === "atr" ? "venceu " : "") + esc(quando(x.prazo)) + "</span> " : "") +
      (x.situacao !== "aberta" ? esc(x.situacao) + " · " : "") + (x.origem && x.origem !== "manual" ? "via " + esc(x.origem) : "") + "</span></span>" +
      '<button class="x" type="button" data-adiar title="Passar para amanhã">⇥</button><button class="x" type="button" data-cancelar title="Tirar da lista">✕</button></div>';
  }).join("") : '<div class="vazio">Nada aberto. Para anotar, escreva acima ou peça na conversa.</div>';
  $("feitas").innerHTML = (painel.feitas || []).map(function(x){
    return '<div class="it feito" data-t="' + x.id + '"><input type="checkbox" checked title="Reabrir"><span class="tx"><span class="tt">' + esc(x.titulo) + '</span><span class="meta">feita ' + esc(quando(x.feita_em)) + "</span></span></div>";
  }).join("") || '<div class="vazio">—</div>';
  var r = (painel.rotina || []).filter(function(x){ return x.vale_hoje; });
  var pend = r.filter(function(x){ return !x.feito; }).length;
  $("nRotina").hidden = !pend; $("nRotina").textContent = pend;
  var FREQ = {diaria: "todo dia", dias_uteis: "dias úteis", semanal: "semanal", mensal: "mensal"};
  var DS = ["", "seg", "ter", "qua", "qui", "sex", "sáb", "dom"];
  $("rotina").innerHTML = r.length ? r.map(function(x){
    return '<div class="it' + (x.feito ? " feito" : "") + '" data-r="' + x.id + '"><input type="checkbox"' + (x.feito ? " checked" : "") + '><span class="tx"><span class="tt">' + esc(x.titulo) + '</span><span class="meta">' +
      FREQ[x.frequencia] + (x.dia ? " · " + (x.frequencia === "semanal" ? DS[x.dia] || x.dia : "dia " + x.dia) : "") + (x.hora ? " · " + esc(x.hora) : "") + (x.feito ? " · feito " + esc(x.feito_em.slice(11)) : "") +
      '</span></span><button class="x" type="button" data-apagar title="Tirar da rotina">✕</button></div>';
  }).join("") : '<div class="vazio">Sem rotina ainda. Ex.: "Conferir backups", dias úteis, 09:00.</div>';
  $("lembretes").innerHTML = (painel.lembretes || []).length ? painel.lembretes.map(function(l){
    return '<div class="it" data-l="' + l.id + '"><span class="tx"><span class="tt">' + esc(l.texto) + '</span><span class="meta">' + esc(quando(l.quando)) + '</span></span><button class="x" type="button" data-cancelar-l title="Cancelar">✕</button></div>';
  }).join("") : '<div class="vazio">Nenhum lembrete marcado.</div>';
}
function acao(corpo){ return pedir(corpo).then(function(r){ if(r && r.erro) falaSistema(r.erro, true); return atualizarListas(); }, function(e){ falaSistema(e.message, true); }); }
$("aba-tarefas").addEventListener("click", function(ev){
  var it = ev.target.closest("[data-t]"); if(!it) return;
  var id = Number(it.dataset.t);
  if(ev.target.matches("input[type=checkbox]")) acao({acao: "tarefa.mudar", id: id, situacao: ev.target.checked ? "feita" : "aberta"});
  else if(ev.target.closest("[data-cancelar]")) acao({acao: "tarefa.mudar", id: id, situacao: "cancelada"});
  else if(ev.target.closest("[data-adiar]")){
    var am = new Date(Date.parse(hojeLocal() + "T12:00:00Z") + 86400000).toISOString().slice(0, 10);
    var t = (painel.tarefas || []).filter(function(x){ return x.id === id; })[0];
    acao({acao: "tarefa.mudar", id: id, prazo: am + (t && t.prazo ? " " + t.prazo.slice(11, 16) : " 09:00")});
  }
});
$("aba-rotina").addEventListener("click", function(ev){
  var it = ev.target.closest("[data-r]"); if(!it) return;
  if(ev.target.matches("input[type=checkbox]")) acao({acao: "rotina.marcar", id: Number(it.dataset.r), feito: ev.target.checked});
  else if(ev.target.closest("[data-apagar]") && confirm("Tirar este item da rotina?")) acao({acao: "rotina.apagar", id: Number(it.dataset.r)});
});
$("aba-hoje").addEventListener("click", function(ev){
  var it = ev.target.closest("[data-l]");
  if(it && ev.target.closest("[data-cancelar-l]")) acao({acao: "lembrete.cancelar", id: Number(it.dataset.l)});
});
$("fTarefa").addEventListener("submit", function(ev){
  ev.preventDefault();
  var t = $("tTitulo").value.trim(); if(!t) return;
  acao({acao: "tarefa.criar", titulo: t, prazo: campoParaLocal($("tPrazo").value)});
  $("tTitulo").value = ""; $("tPrazo").value = "";
});
$("rFreq").addEventListener("change", function(){ $("rDia").hidden = ["semanal", "mensal"].indexOf($("rFreq").value) === -1; });
$("fRotina").addEventListener("submit", function(ev){
  ev.preventDefault();
  var t = $("rTitulo").value.trim(); if(!t) return;
  acao({acao: "rotina.criar", titulo: t, frequencia: $("rFreq").value, hora: $("rHora").value, dia: $("rDia").hidden ? null : Number($("rDia").value) || null});
  $("rTitulo").value = ""; $("rHora").value = ""; $("rDia").value = "";
});
$("bxCarregar").addEventListener("click", function(){
  $("bitrix").textContent = "Carregando…";
  Promise.all([pedir({acao: "chamados"}).catch(function(e){ return {erro: e.message}; }), pedir({acao: "bitrix.tarefas"}).catch(function(e){ return {erro: e.message}; })]).then(function(rs){
    var c = rs[0], t = rs[1], h = "";
    h += "<b>Chamados em andamento</b>" + (c.erro ? '<div class="vazio">' + esc(c.erro) + "</div>" : (c.chamados || []).length ? c.chamados.map(function(x){
      return '<div class="it"><span class="tx"><span class="tt"><a href="https://straylight.bitrix24.com.br/crm/type/1032/details/' + x.id + '/" target="_blank" rel="noopener">#' + x.id + "</a> " + esc(x.titulo) + '</span><span class="meta">' + esc(x.etapa) + " · aberto " + esc(quando(x.aberto_em)) + "</span></span></div>";
    }).join("") : '<div class="vazio">Nenhum chamado em andamento com você.</div>');
    h += '<b style="display:block;margin-top:8px">Tarefas</b>' + (t.erro ? '<div class="vazio">' + esc(t.erro) + "</div>" : (t.tarefas || []).length ? t.tarefas.map(function(x){
      return '<div class="it"><span class="tx"><span class="tt"><a href="https://straylight.bitrix24.com.br/company/personal/user/0/tasks/task/view/' + encodeURIComponent(x.id) + '/" target="_blank" rel="noopener">' + esc(x.titulo) + '</a></span><span class="meta">' + esc(x.situacao) + (x.prazo ? " · prazo " + esc(quando(x.prazo)) : "") + "</span></span></div>";
    }).join("") : '<div class="vazio">Nenhuma tarefa aberta.</div>');
    $("bitrix").className = ""; $("bitrix").innerHTML = h;
  });
});

/* ---------------- hoje: briefing e agenda ---------------- */
/* A fila da Captura rápida do PulseDesk fica no armazenamento deste navegador
   (chave "ctip.fila"), e o Pulse é a mesma origem, então dá para contar daqui sem
   pedir nada ao servidor. Vai só o NÚMERO para o briefing: nenhum texto de pedido
   entra no prompt. No app do Windows a conta não aparece, porque o WebView dele tem
   armazenamento próprio e o PulseDesk não roda lá dentro. */
function filaCaptura(){
  try{
    var bruto = localStorage.getItem("ctip.fila");
    if(!bruto) return null;
    var l = JSON.parse(bruto);
    if(!Array.isArray(l) || !l.length) return null;
    var naoFeitos = l.filter(function(x){ return x && !x.criado && !x.feito && !x.descartado; });
    return {na_fila: naoFeitos.length || l.length};
  }catch(e){ return null; }
}
var briefCarregado = false;
function fontesMicrosoft(){
  if(!msConta) return Promise.resolve(null);
  var falhou = function(){ return null; };
  return Promise.all([
    FERR.agenda({}).then(function(r){ return r.compromissos; }, falhou),
    FERR.emails_buscar({so_nao_lidos: true, max: 15}).then(function(r){ return r.emails.map(function(m){ return {de: m.de, assunto: m.assunto, recebido: m.recebido, previa: m.previa.slice(0, 160), sinalizado: m.sinalizado, importante: m.importante}; }); }, falhou),
    FERR.teams_conversas({max: 8}).then(function(r){ return r.conversas.filter(function(c){ return c.ultima_de && c.ultima_de !== "você"; }).map(function(c){ return {conversa: c.nome, ultima: c.ultima, de: c.ultima_de, quando: c.quando}; }); }, falhou)
  ]).then(function(r){ return {agenda: r[0], emails: r[1], teams: r[2]}; });
}
function desenharAgenda(l){
  $("agenda").innerHTML = !msConta ? '<div class="vazio">Conecte a conta Microsoft para ver a agenda.</div>' : !l ? '<div class="vazio">Não consegui ler a agenda.</div>' : l.length ? l.map(function(e){
    return '<div class="it"><span class="tx"><span class="tt">' + esc(e.assunto || "(sem assunto)") + '</span><span class="meta">' + (e.dia_todo ? "dia todo" : esc(e.inicio.slice(11)) + "–" + esc(e.fim)) + (e.local ? " · " + esc(e.local) : "") + (e.online ? " · Teams" : "") + "</span></span></div>";
  }).join("") : '<div class="vazio">Nada na agenda hoje.</div>';
}
function carregarHoje(refazer){
  if(briefCarregado && !refazer) return;
  briefCarregado = true;
  $("brief").className = "vazio"; $("brief").textContent = refazer ? "Refazendo o briefing…" : "Carregando…";
  var agenda = msConta ? FERR.agenda({}).then(function(r){ return r.compromissos; }, function(){ return null; }) : Promise.resolve(null);
  agenda.then(desenharAgenda);
  var pega = refazer ? Promise.resolve({texto: null}) : pedir({acao: "briefing", so_guardado: true});
  pega.then(function(r){
    if(r.texto) return r;
    $("brief").textContent = "Lendo agenda, e-mails e Teams e escrevendo o briefing…";
    return fontesMicrosoft().then(function(f){
      var fontes = f || {};
      var cap = filaCaptura();
      if(cap) fontes.captura = cap;   /* só a contagem, não o texto dos pedidos */
      return pedir({acao: "briefing", atualizar: true, microsoft: !!f, fontes: fontes});
    });
  }).then(function(r){
    $("brief").className = ""; $("brief").innerHTML = formatar(r.texto || "");
    $("briefEm").textContent = r.em ? "às " + r.em.slice(11) : "";
  }, function(e){ $("brief").className = "vazio"; $("brief").textContent = e.message; briefCarregado = false; });
}
$("briefAtualizar").addEventListener("click", function(){ carregarHoje(true); });

/* ---------------- avisos (lembretes, rotina, prazos) ---------------- */
var avisados = carregar(PD.avisados, {});
function avisar(a){
  if(avisados[a.chave]) return;
  avisados[a.chave] = Date.now();
  var lim = Date.now() - 3 * 86400000;
  Object.keys(avisados).forEach(function(k){ if(avisados[k] < lim) delete avisados[k]; });
  guardar(PD.avisados, avisados);
  var d = document.createElement("div"); d.className = "av";
  var bts = '<button class="bt" type="button" data-ok>Ok</button>';
  if(a.tipo === "lembrete") bts = '<button class="bt" type="button" data-adiar>+15 min</button>' + (a.tarefa ? '<button class="bt" type="button" data-concluir>Concluir tarefa</button>' : "") + bts;
  if(a.tipo === "rotina") bts = '<button class="bt pri" type="button" data-feito>Feito</button>' + bts;
  if(a.tipo === "prazo") bts = '<button class="bt pri" type="button" data-concluir>Concluir</button>' + bts;
  if(a.tipo === "chamado") bts = '<button class="bt pri" type="button" data-chamado="' + esc(a.id) + '">Abrir chamado</button>' + bts;
  if(a.tipo === "reuniao" || a.tipo === "teams" || a.tipo === "email") bts = '<button class="bt" type="button" data-silenciar>Silenciar 1 h</button>' + bts;
  /* o que fecha o ciclo: a demanda chegou, vira trabalho sem ele copiar nada.
     Tarefa é ação direta (instantânea, não gasta IA); chamado passa pela conversa
     porque título, categoria e detalhes merecem uma cabeça pensando. */
  if(a.tipo === "zap" || a.tipo === "zapNovo") bts = '<button class="bt pri" type="button" data-zap-chamado>Abrir chamado</button>' +
    '<button class="bt" type="button" data-zap-tarefa>Criar tarefa</button>' + bts;
  if(a.tipo === "chamado") d.className = "av av-chamado";
  d.innerHTML = "<b>" + esc(a.titulo) + "</b>" + esc(a.texto) + '<div class="bts">' + bts + "</div>";
  d.addEventListener("click", function(ev){
    var b = ev.target.closest("button"); if(!b) return;
    if(b.hasAttribute("data-adiar")){
      var q = new Date(Date.now() - 3 * 3600000 + 15 * 60000).toISOString().slice(0, 16).replace("T", " ");
      acao({acao: "lembrete.criar", texto: a.texto, quando: q});
    }
    if(b.hasAttribute("data-concluir")) acao({acao: "tarefa.mudar", id: a.tarefa, situacao: "feita"});
    if(b.hasAttribute("data-feito")) acao({acao: "rotina.marcar", id: a.id, feito: true});
    if(b.hasAttribute("data-silenciar")){ guardar(AV.silencio, Date.now() + 3600000); calar(); falaSistema("Voz silenciada por 1 hora."); }
    if(b.hasAttribute("data-zap-tarefa")){
      acao({acao: "tarefa.criar", titulo: ("WhatsApp" + (a.de ? " de " + a.de : "") + ": " + String(a.msg || a.texto)).slice(0, 80),
            notas: String(a.msg || a.texto).slice(0, 1000), origem: "whatsapp"});
      falaSistema("Anotado como tarefa.");
    }
    if(b.hasAttribute("data-zap-chamado")){
      irAba("conversa");
      conversar("Abra um chamado com esta demanda que chegou no WhatsApp" + (a.de ? " do " + a.de : "") + ": " + String(a.msg || a.texto));
    }
    var ch = b.getAttribute("data-chamado");
    if(ch) abrirLink(new URL("./?chamado=" + encodeURIComponent(ch), location.href).href);
    d.remove();
  });
  $("avisos").appendChild(d);
  mostrarJanela();
  if(a.tipo === "chamado") trazerParaFrente();
  notificar(NOME_ASSIST + " · " + a.titulo, a.texto);
  if(podeFalar(a.tipo)) dizer(a.titulo + ": " + a.texto);
}
function verAvisos(){
  if(!sessao) return;
  /* v75: a fila do Bitrix é olhada a cada minuto (antes, 3): chamado simples é
     fechado em poucos minutos e sumia da fila antes de o Pulse ver */
  var querChamados = cfgAvisos().chamados && Date.now() - VIG.chamadosEm > 55000;
  if(querChamados) VIG.chamadosEm = Date.now();
  pedir({acao: "avisos", chamados: querChamados}).then(function(r){
    /* servidor novo manda a fila e cada aparelho decide o que é novo para ELE;
       servidor antigo manda só os novos, com a marca única no banco */
    var chs = Array.isArray(r.fila) ? filaNovos(r.fila) : (r.chamados || []);
    chs.forEach(function(x){ x.tipo = "chamado"; avisar(x); });
    (r.lembretes || []).forEach(function(x){ x.tipo = "lembrete"; avisar(x); });
    (r.rotina || []).forEach(function(x){ x.tipo = "rotina"; avisar(x); });
    (r.prazos || []).forEach(function(x){ x.tipo = "prazo"; avisar(x); });
    if((r.lembretes || []).length) atualizarListas();
  }, function(){ /* sem rede: tenta no próximo minuto */ });
}

/* ---------------- o vigia: avisa sem gastar IA ----------------
   Reunião que vai começar, mensagem de Teams parada, chamado novo na fila e
   e-mail esperando resposta são conta de relógio, não raciocínio. Nada disso
   passa pela IA, então a cota diária continua inteira para a conversa — e o
   Pulse pode vigiar o dia todo sem queimar nada.

   Cada fonte tem seu ritmo e o relógio de um minuto decide a vez de cada uma.
   O que já foi avisado fica na mesma marca dos lembretes ("avisados"), então
   ninguém leva o mesmo aviso duas vezes. */
var AV = {cfg: "pulse.avisos", silencio: "pulse.silencio", filaVista: "pulse.filaVista", filaDesde: "pulse.filaDesde"};
/* v75: o que é chamado novo é decidido em CADA aparelho. Antes a marca era uma
   só, no servidor: com o Pulse aberto no app e numa aba do navegador, quem
   olhava primeiro "consumia" o chamado e o outro nunca avisava. Na primeira vez
   num aparelho só guarda onde a fila está (não despeja a fila inteira). */
function filaNovos(fila){
  var l = (fila || []).filter(function(c){ return c && Number(c.id) > 0; });
  var vista = Number(carregar(AV.filaVista, 0)) || 0;
  var maior = l.reduce(function(m, c){ return Math.max(m, Number(c.id)); }, vista);
  var novo;
  if(vista) novo = function(c){ return Number(c.id) > vista; };
  else {
    /* sem marca: a primeira olhada só registra a hora. Se a fila estava vazia,
       o que abrir depois dessa hora é novo (senão o 1º chamado seria engolido) */
    var desde = Number(carregar(AV.filaDesde, 0)) || 0;
    if(!desde){ guardar(AV.filaDesde, Date.now()); if(maior) guardar(AV.filaVista, maior); return []; }
    var minDesde = (Date.now() - desde) / 60000;
    novo = function(c){ var m = minutosDesde(c.aberto_em); return m !== null && m <= minDesde + 1; };
  }
  if(maior > vista) guardar(AV.filaVista, maior);
  return l.filter(novo)
    .sort(function(a, b){ return Number(a.id) - Number(b.id); })
    .slice(-5)
    .map(function(c){
      return {chave: "c" + c.id, id: c.id, meu: !!c.meu,
              titulo: c.meu ? "Chamado novo para você" : "Chamado novo na fila",
              texto: "#" + c.id + " " + String(c.titulo || "(sem título)") + (c.etapa ? " · " + c.etapa : "")};
    });
}
var AV_PADRAO = {
  reuniao: true, teams: true, chamados: true, email: false, zap: true, zapNovo: true,
  voz_reuniao: true, voz_prazo: true, voz_teams: true, voz_lembrete: true, voz_rotina: true,
  voz_chamado: true, voz_email: false, voz_zap: true, voz_zapnovo: false,
  minutos: 10,        /* quanto antes avisar da reunião */
  teamsMin: 30,       /* mensagem parada por este tempo vira aviso */
  zapMin: 25,         /* notificação de WhatsApp que não sumiu da central */
  emailHoras: 4,
  de: 8, ate: 18, uteis: true
};
function cfgAvisos(){
  var c = carregar(AV.cfg, null) || {}, o = {};
  Object.keys(AV_PADRAO).forEach(function(k){ o[k] = c[k] === undefined ? AV_PADRAO[k] : c[k]; });
  return o;
}
function salvarCfg(c){ guardar(AV.cfg, c); }
var VIG = {agenda: null, agendaEm: 0, teamsEm: 0, emailEm: 0, chamadosEm: 0};
/* v70: as fontes da Microsoft falhavam em silêncio. A chamada ao Graph caía num
   handler vazio e a pessoa ficava esperando um aviso que nunca vinha — foi
   exatamente isso que aconteceu de 15 a 21/12/2026: o WhatsApp avisou 49 vezes e
   agenda, Teams e e-mail, nenhuma. O leitor de notificações já contava o que
   acontecia com ele; estas passam a contar também. Fica em memória de propósito:
   é estado de agora, não vale guardar entre reinícios. */
var VIG_EST = {};
function fonteOk(f){
  var e = VIG_EST[f];
  VIG_EST[f] = {ok: true, em: Date.now()};
  if(e && !e.ok) falaSistema(f.charAt(0).toUpperCase() + f.slice(1) + ": voltou a responder.");
}
function fonteFalhou(f, err){
  var msg = String((err && (err.message || err.errorCode)) || err || "erro desconhecido").slice(0, 160);
  var e = VIG_EST[f];
  /* uma queixa por erro, não uma por ciclo: repetir a mesma reclamação de minuto
     em minuto é o jeito mais rápido de a pessoa parar de ler os avisos */
  var repetido = e && !e.ok && e.msg === msg;
  VIG_EST[f] = {ok: false, em: Date.now(), msg: msg};
  if(repetido) return;
  falaSistema("Não consegui ler " + f + ": " + msg + ". Os avisos dessa fonte ficam parados até destravar.", true);
}
/* fonte (o que se liga no painel) → tipo do aviso que ela gera (o que decide a voz) */
var AV_TIPO = {reuniao: "reuniao", teams: "teams", chamados: "chamado", email: "email", zap: "zap", zapNovo: "zapnovo"};

/* "2026-12-15 14:30" (hora de São Paulo) → minutos desde então; negativo é futuro */
function minutosDesde(s){
  /* o app do Windows manda milissegundos direto do relógio do sistema: assim o
     lado Rust não precisa fazer conta de calendário, que é onde erraria */
  if(typeof s === "number") return isFinite(s) && s > 0 ? Math.round((Date.now() - s) / 60000) : null;
  /* Date.parse aceita quase qualquer coisa: "qualquerTcoisa:00-03:00" vira o ano
     2000 em vez de dar erro. Confere o formato primeiro, para campo estranho da
     Microsoft virar null e não uma data absurda. */
  s = String(s === null || s === undefined ? "" : s);
  if(!/^\d{4}-\d{2}-\d{2}[ T]\d{2}:\d{2}/.test(s)) return null;
  var t = Date.parse(s.replace(" ", "T").slice(0, 16) + ":00-03:00");
  return isNaN(t) ? null : Math.round((Date.now() - t) / 60000);
}
/* está dentro de um compromisso da agenda agora? (para não falar por cima de ninguém) */
function emReuniao(){
  return (VIG.agenda || []).some(function(e){
    if(e.dia_todo || !e.inicio) return false;
    var ini = minutosDesde(e.inicio);
    var fim = minutosDesde(e.inicio.slice(0, 11) + e.fim);
    return ini !== null && fim !== null && ini >= 0 && fim < 0;
  });
}
function silenciado(){ return Date.now() < (Number(carregar(AV.silencio, 0)) || 0); }
/* a voz tem mais regras que o aviso escrito: o cartão sempre aparece, a fala é que se cala */
function podeFalar(tipo){
  if(!carregar(PD.falar, false)) return false;
  var c = cfgAvisos();
  if(c["voz_" + tipo] === false) return false;
  if(silenciado()) return false;
  var d = new Date(Date.now() - 3 * 3600000), dow = d.getUTCDay(), h = d.getUTCHours();
  if(c.uteis && (dow === 0 || dow === 6)) return false;
  if(h < c.de || h >= c.ate) return false;
  if(emReuniao()) return false;      /* falar durante reunião é pior que não avisar */
  return true;
}
function olharAgenda(c){
  (VIG.agenda || []).forEach(function(e){
    if(e.dia_todo || !e.inicio) return;
    var faltam = -minutosDesde(e.inicio);
    /* a janela vai um pouco para trás de propósito: reunião que começou há três
       minutos ainda vale aviso (o arredondamento sozinho já tira o zero do lugar,
       e quem acabou de abrir o Pulse não pode perder a reunião que está rolando) */
    if(faltam === null || faltam < -5 || faltam > c.minutos) return;
    avisar({tipo: "reuniao", chave: "re:" + e.inicio,
      titulo: faltam <= 1 ? "Reunião agora" : "Reunião em " + faltam + " min",
      texto: (e.assunto || "(sem assunto)") + (e.local ? " · " + e.local : "") + (e.online ? " · Teams" : "")});
  });
}
function olharTeams(c){
  FERR.teams_conversas({max: 15}).then(function(r){
    fonteOk("o Teams");
    (r.conversas || []).forEach(function(x){
      if(!x.ultima_de || x.ultima_de === "você" || !x.quando) return;
      var min = minutosDesde(x.quando);
      /* nem recente demais (deixa a pessoa responder), nem velha demais (já passou) */
      if(min === null || min < c.teamsMin || min > 1440) return;
      avisar({tipo: "teams", chave: "tm:" + x.chat_id + ":" + x.quando,
        titulo: "Teams esperando há " + horasMin(min),
        texto: x.ultima_de + ": " + String(x.ultima || "").slice(0, 140)});
    });
  }, function(e){ fonteFalhou("o Teams", e); });
}
function olharEmail(c){
  FERR.emails_buscar({so_nao_lidos: true, max: 15}).then(function(r){
    fonteOk("o e-mail");
    (r.emails || []).forEach(function(m){
      var min = minutosDesde(m.recebido);
      if(min === null || min < c.emailHoras * 60 || min > 7 * 1440) return;
      if(!m.sinalizado && !m.importante) return;    /* só o que foi marcado: o resto é ruído */
      avisar({tipo: "email", chave: "em:" + m.id,
        titulo: "E-mail parado há " + horasMin(min),
        texto: (m.de || "") + " · " + String(m.assunto || "(sem assunto)").slice(0, 120)});
    });
  }, function(e){ fonteFalhou("o e-mail", e); });
}
/* ---- notificações do Windows (só no app, não no navegador) ----
   O app lê o que o Windows JÁ mostrou na tela e manda a lista para cá. O Pulse
   não fala com o WhatsApp em momento nenhum: ele olha a notificação, como você
   olharia. Por isso não há risco nenhum para a conta.

   E o truque que faz isso virar lembrete em vez de eco: quando você lê a
   mensagem no WhatsApp, o Windows TIRA a notificação da central. Então uma
   notificação que continua lá depois de um tempo é mensagem que você ainda não
   viu — é essa que vale cutucar, e não a que acabou de chegar. */
var ZAP_APPS = /whatsapp/i;
/* v71: as notificações passam a ser guardadas, não só usadas para cutucar.
   Boa parte das demandas dele chega por WhatsApp, e um aviso que some sem deixar
   rastro não vira trabalho. Guardado aqui, dá para perguntar na conversa e para
   transformar em chamado ou tarefa depois.
   Fica no armazenamento da tela porque é o que o app já tem: o servidor nunca vê
   essas mensagens, e fechar o Pulse não apaga o dia. */
var ZAP_CHAVE = "pulse.zapLista", ZAP_HORAS = 48, ZAP_MAX = 120;
function zapGuardados(){
  var l = carregar(ZAP_CHAVE, []) || [];
  if(!Array.isArray(l)) return [];
  var corte = Date.now() - ZAP_HORAS * 3600000;
  return l.filter(function(n){ return n && Number(n.quando) >= corte; });
}
function zapGuardar(n){
  var l = zapGuardados();
  if(l.some(function(x){ return x.id === n.id; })) return false;   /* a mesma notificação volta em toda leitura */
  l.push(n);
  l.sort(function(a, b){ return b.quando - a.quando; });
  guardar(ZAP_CHAVE, l.slice(0, ZAP_MAX));
  return true;
}
/* O pior desfecho possível aqui é o silêncio: o Windows responde "pode ler",
   entrega lista vazia para sempre, e a pessoa fica esperando um aviso que nunca
   vem. Então o app conta o que está acontecendo, e isso vira um recado visível
   uma única vez — não um erro repetido a cada minuto. */
function estadoNotificacoes(e){
  var vistos = carregar("pulse.zapEstado", {}) || {};
  if(vistos[e]) return;
  vistos[e] = Date.now(); guardar("pulse.zapEstado", vistos);
  if(e === "ok") return;
  var c = cfgAvisos();
  if(e === "negado"){
    falaSistema("Não consigo ler as notificações: a permissão foi negada. Para ligar: Configurações do Windows › Privacidade e segurança › Notificações, e permita o Pulse.");
  } else if(e === "sempre-vazio"){
    falaSistema("O Windows aceitou o pedido, mas não está me entregando as notificações de outros apps — isso acontece com programa instalado fora da Loja. O aviso de WhatsApp não vai funcionar nesta máquina; o resto do Pulse segue normal.");
    c.zap = false; c.zapNovo = false; salvarCfg(c);   /* os dois avisos dependem da mesma leitura */        /* desliga, para não prometer o que não cumpre */
  } else if(e === "indisponivel"){
    falaSistema("Este Windows não oferece a leitura de notificações de outros apps. O aviso de WhatsApp fica indisponível; o resto do Pulse segue normal.");
    c.zap = false; c.zapNovo = false; salvarCfg(c);   /* os dois avisos dependem da mesma leitura */
  }
}
function olharNotificacoes(lista){
  var c = cfgAvisos();
  if(!Array.isArray(lista)) return;
  lista.forEach(function(n){
    if(!n || !ZAP_APPS.test(String(n.app || ""))) return;
    var min = minutosDesde(n.criada_em);
    var texto = String(n.texto || "").trim();
    if(min === null || min > 1440 || !texto) return;
    var id = String(n.id || (n.app + n.criada_em));
    var de = String(n.titulo || "").trim();
    /* guardar vem antes de qualquer aviso: mesmo com os avisos desligados, o dia
       fica registrado para a conversa e para virar chamado depois */
    var novo = zapGuardar({id: id, de: de, texto: texto.slice(0, 400), quando: Date.now() - min * 60000});
    if(novo && c.zapNovo){
      avisar({tipo: "zapNovo", chave: "zc:" + id, de: de, msg: texto,
        titulo: de ? "WhatsApp de " + de : "WhatsApp",
        texto: texto.slice(0, 140)});
    }
    if(c.zap && min >= c.zapMin){
      avisar({tipo: "zap", chave: "zp:" + id, de: de, msg: texto,
        titulo: "WhatsApp esperando há " + horasMin(min),
        texto: (de ? de + ": " : "") + texto.slice(0, 140)});
    }
  });
}
function horasMin(min){
  if(min < 60) return min + " min";
  var h = Math.floor(min / 60);
  return h < 24 ? h + " h" : Math.floor(h / 24) + " dia(s)";
}
function vigiar(){
  if(!sessao) return;
  var c = cfgAvisos(), agora = Date.now();
  if(msConta && c.reuniao && agora - VIG.agendaEm > 600000){
    VIG.agendaEm = agora;
    FERR.agenda({}).then(function(r){ VIG.agenda = r.compromissos || []; fonteOk("a agenda"); },
                         function(e){ fonteFalhou("a agenda", e); });
  }
  if(c.reuniao) olharAgenda(c);
  if(msConta && c.teams && agora - VIG.teamsEm > 180000){ VIG.teamsEm = agora; olharTeams(c); }
  if(msConta && c.email && agora - VIG.emailEm > 300000){ VIG.emailEm = agora; olharEmail(c); }
}

/* ---------------- painel dos avisos ----------------
   Fica ao lado do painel de voz, no mesmo molde: criado aqui, para o HTML não
   precisar saber de nada. Cada fonte liga e desliga sozinha, e a coluna da
   direita diz se aquela fonte pode falar alto ou se fica só no cartão. */
function painelAvisos(abrir){
  var p = $("painelAvisos");
  if(!p){
    p = document.createElement("div"); p.id = "painelAvisos"; p.hidden = true;
    p.setAttribute("role", "dialog"); p.setAttribute("aria-label", "Avisos do Pulse");
    p.style.cssText = "position:fixed;top:52px;right:10px;z-index:50;width:min(330px,calc(100vw - 20px));max-height:calc(100vh - 70px);overflow:auto;" +
      "background:var(--surface);border:1px solid var(--line);border-radius:12px;padding:10px 11px;box-shadow:0 10px 30px rgba(0,0,0,.45)";
    document.body.appendChild(p);
    p.addEventListener("change", function(ev){
      var el = ev.target, c = cfgAvisos(), k = el.getAttribute("data-av");
      if(!k) return;
      c[k] = el.type === "checkbox" ? el.checked : Number(el.value);
      salvarCfg(c); desenharAvisosCfg();
    });
    p.addEventListener("click", function(ev){
      var b = ev.target.closest("button[data-sil]"); if(!b) return;
      guardar(AV.silencio, b.getAttribute("data-sil") === "0" ? 0 : Date.now() + 3600000);
      if(b.getAttribute("data-sil") !== "0") calar();
      desenharAvisosCfg();
    });
    document.addEventListener("click", function(ev){
      if(p.hidden) return;
      if(!p.contains(ev.target) && ev.target.id !== "btAvisos") p.hidden = true;
    });
  }
  if(abrir === false){ p.hidden = true; return; }
  desenharAvisosCfg(); p.hidden = false;
}
function desenharAvisosCfg(){
  var p = $("painelAvisos"); if(!p) return;
  var c = cfgAvisos(), sil = silenciado();
  var linha = function(k, nome, det){
    return '<div class="avc"><label class="avn"><input type="checkbox" data-av="' + k + '"' + (c[k] ? " checked" : "") + "> " + nome +
      (det ? '<i>' + det + "</i>" : "") + "</label>" +
      '<label class="avv" title="Falar em voz alta"><input type="checkbox" data-av="voz_' + AV_TIPO[k] + '"' +
      (c["voz_" + AV_TIPO[k]] ? " checked" : "") + (c[k] ? "" : " disabled") + "> 🔈</label></div>";
  };
  var horas = function(k, rot){
    var o = "";
    for(var i = 0; i <= 23; i++) o += '<option value="' + i + '"' + (c[k] === i ? " selected" : "") + ">" + (i < 10 ? "0" + i : i) + ":00</option>";
    return rot + ' <select data-av="' + k + '">' + o + "</select>";
  };
  p.innerHTML = '<div class="avt">O que me avisar</div>' +
    linha("reuniao", "Reuniões", "avisa " + c.minutos + " min antes") +
    linha("teams", "Teams parado", "sem resposta há " + c.teamsMin + " min") +
    linha("chamados", "Chamados novos", "a fila inteira") +
    linha("email", "E-mail parado", "só sinalizado ou importante") +
    (TAURI ? linha("zapNovo", "WhatsApp na hora", "assim que a mensagem chega") : "") +
    (TAURI ? linha("zap", "WhatsApp cobrado", "mensagem que você ainda não abriu") : "") +
    '<div class="avt" style="margin-top:12px">Quando posso falar</div>' +
    '<div class="avl">' + horas("de", "das") + " " + horas("ate", "às") + "</div>" +
    '<label class="avl"><input type="checkbox" data-av="uteis"' + (c.uteis ? " checked" : "") + "> só em dias úteis</label>" +
    '<div class="avh">Calado durante reunião, sempre. O cartão continua aparecendo.</div>' +
    (sil ? '<button class="bt pri" type="button" data-sil="0" style="width:100%;margin-top:8px">Voltar a falar</button>'
         : '<button class="bt" type="button" data-sil="1" style="width:100%;margin-top:8px">Silenciar por 1 hora</button>') +
    '<div class="avt" style="margin-top:12px">Ajuste fino</div>' +
    '<div class="avl">reunião: <input type="number" data-av="minutos" min="1" max="60" value="' + c.minutos + '" style="width:58px"> min antes</div>' +
    '<div class="avl">Teams: parado há <input type="number" data-av="teamsMin" min="5" max="480" value="' + c.teamsMin + '" style="width:58px"> min</div>' +
    '<div class="avl">e-mail: parado há <input type="number" data-av="emailHoras" min="1" max="72" value="' + c.emailHoras + '" style="width:58px"> h</div>' +
    (TAURI ? '<div class="avl">WhatsApp: não aberto há <input type="number" data-av="zapMin" min="5" max="240" value="' + c.zapMin + '" style="width:58px"> min</div>' : "") +
    estadoFontes();
}
/* Sem isto, uma fonte quebrada é indistinguível de uma fonte sem nada a dizer:
   nos dois casos não chega aviso nenhum. Aqui dá para ver qual é qual. */
function estadoFontes(){
  var fora = !msConta
    ? '<div class="avh">Conta Microsoft desconectada — reunião, Teams e e-mail não estão sendo checados. Use o botão Microsoft no topo.</div>'
    : "";
  var linhas = [["a agenda", "Agenda"], ["o Teams", "Teams"], ["o e-mail", "E-mail"]].map(function(f){
    var e = VIG_EST[f[0]];
    if(!e) return '<div class="avl">' + f[1] + ": ainda não li</div>";
    var hm = new Date(e.em - 3 * 3600000).toISOString().slice(11, 16);
    return '<div class="avl">' + f[1] + ": " + (e.ok ? "ok às " + hm : "falhou às " + hm + " — " + esc(e.msg)) + "</div>";
  }).join("");
  return '<div class="avt" style="margin-top:12px">Última leitura</div>' + fora + linhas +
    (TAURI ? '<div class="avl">Notificações do Windows: ' +
      (Object.keys(carregar("pulse.zapEstado", {}) || {}).join(", ") || "ainda não li") + "</div>" : "") +
    '<div class="avl" style="opacity:.7">Versão: ' + esc(versaoTexto()) + "</div>" +
    '<div class="avl"><button type="button" class="bt" data-ver-feedback>Respostas marcadas com 👎</button><div data-feedback-lista></div></div>';
}

/* ---------------- app do Windows: atalhos ---------------- */
if(TAURI){
  $("ocultar").hidden = false;
  $("ocultar").addEventListener("click", function(){ var w = janela(); if(w) w.hide(); });
  document.addEventListener("keydown", function(ev){ if(ev.key === "Escape" && !gravador){ var w = janela(); if(w) w.hide(); } });
  try{
    TAURI.event.listen("pulse://falar", function(ev){
      if(ev.payload === "inicio"){ irAba("conv"); gravar(); } else pararGravar();
    });
    TAURI.event.listen("pulse://mostrar", function(){ irAba("conv"); });
    TAURI.event.listen("pulse://notificacoes", function(ev){ olharNotificacoes(ev.payload); });
    TAURI.event.listen("pulse://notificacoes-estado", function(ev){ estadoNotificacoes(ev.payload); });
  }catch(e){ /* versão do app sem eventos */ }
}
$("abrirPD").addEventListener("click", function(){ abrirLink(new URL("./", location.href).href); });

/* ---------------- começo ---------------- */
mostrarVersao();
var iniciado = false;
function iniciar(){
  if(iniciado) return; iniciado = true;
  pedir({acao: "eu"}).then(function(eu){
    guardar("pulse.ativo", 1);   /* mostra o botão "Meu Dia" no PulseDesk */
    vozAz.ligada = !!eu.voz_azure; mostrarFalar(); carregarVozAz();
    $("nome").textContent = eu.assistente || NOME_ASSIST;
    $("sub").textContent = "de " + String(eu.nome || "").split(" ")[0];
    var c = carregar(PD.conversa, null);
    if(c && c.dia === hojeLocal() && c.h && c.h.length){
      historico = c.h;
      historico.forEach(function(m){
        if(m.role === "user") fala("eu", esc(m.content) + (m.teveImagem ? ' <span class="acao">🖼 imagem</span>' : ""));
        else if(m.role === "assistant" && m.content && !m.tool_calls) fala("ele", formatar(m.content));
      });
      falaSistema("conversa de hoje");
    } else {
      var h = Number(new Date(Date.now() - 3 * 3600000).toISOString().slice(11, 13));
      fala("ele", formatar((h < 12 ? "Bom dia" : h < 18 ? "Boa tarde" : "Boa noite") + ", " + String(eu.nome || "").split(" ")[0] + ". Em que posso ajudar?"));
    }
    sugestoes();
    atualizarListas();
    verAvisos(); setInterval(verAvisos, 60000);
    vigiar(); setInterval(vigiar, 60000);
    if(TAURI && TAURI.notification) TAURI.notification.isPermissionGranted().then(function(ok){ if(!ok) return TAURI.notification.requestPermission(); }).catch(function(){});
    else if(window.Notification && Notification.permission === "default") try{ Notification.requestPermission(); }catch(e){}
  }, function(e){
    iniciado = false;
    if(/entre de novo/.test(e.message)) return;
    if(e.status === 403) try{ localStorage.removeItem("pulse.ativo"); }catch(x){}
    fala("erro", esc(e.message));
  });
}
/* o botão nasce aqui, ao lado do de voz */
(function(){
  var b = document.createElement("button");
  b.className = "ib"; b.id = "btAvisos"; b.type = "button"; b.textContent = "🔔";
  b.title = "O que o Pulse me avisa";
  b.addEventListener("click", function(ev){ ev.stopPropagation(); painelAvisos($("painelAvisos") && !$("painelAvisos").hidden ? false : true); });
  var ref = $("falar");
  if(ref && ref.parentNode) ref.parentNode.insertBefore(b, ref.nextSibling);
})();
mostrarFalar();
msIniciar().then(function(){
  if(!sessao) pedirLogin(""); else iniciar();
});
