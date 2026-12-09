"use strict";
/* ---------------- acesso: entrar, cadastro de usuários ----------------
   Só é carregado quando o config.js aponta um servidor de acesso (SERVIDOR).
   Com ele, a página deixa de funcionar com o webhook guardado no navegador:

   - para usar, a pessoa entra com e-mail e senha;
   - o webhook do Bitrix de cada um fica guardado no servidor, e é o servidor
     que fala com o Bitrix, depois de conferir quem está pedindo;
   - quem administra cria os usuários aqui mesmo, na aba Usuários.
   - v61: o sistema passa a se chamar Nexo Prospera (v64: Prospera PulseDesk). Na aba Usuários sai um
     convite: um link de uso único (vale 7 dias) que a TI manda pelo Outlook ou
     copia; quem abre cria a própria senha, sem ninguém da TI vê-la.

   A senha é conferida no servidor, nunca aqui. O que esta página guarda é só a
   sessão (a chave que o servidor entrega depois do login).

   Em K.wh fica a palavra "servidor" quando a pessoa tem webhook cadastrado lá:
   é o que o resto da página consulta para saber se dá para falar com o Bitrix. */

K.sessao = "ctip.sessao";
K.whAntigo = "ctip.whAntigo";
var AC_NO_SERVIDOR = "servidor";
var AC_SENHA_MIN = 10;
var acSessao = load(K.sessao, null);   /* {acesso, renova, expira, email} */
var acEu = null;                       /* o que o servidor diz de quem entrou */
var acRenovando = null;
var acModo = "";
var AC_SISTEMA = "Prospera PulseDesk";
var acConvite = "", acConviteDados = null;   /* código do link de convite e o que o servidor disse dele */

function acBase(){ return String(SERVIDOR.url).replace(/\/+$/, ""); }

/* ---------------- sessão ---------------- */
function acGuardar(j, email){
  acSessao = {acesso: j.access_token, renova: j.refresh_token,
              expira: Date.now() + (Number(j.expires_in) || 3600) * 1000,
              email: email || (j.user && j.user.email) || (acSessao && acSessao.email) || ""};
  save(K.sessao, acSessao);
}
function acLogin(caminho, corpo){
  return fetch(acBase() + "/auth/v1/" + caminho, {
    method: "POST", headers: {"apikey": SERVIDOR.chave, "Content-Type": "application/json"},
    body: JSON.stringify(corpo)
  }).then(function(r){
    return r.json().then(function(j){ return {ok: r.ok, st: r.status, j: j}; }, function(){ return {ok: false, st: r.status, j: {}}; });
  });
}
/* a chave de acesso vence em uma hora; renova pouco antes, uma vez só por vez */
function acToken(){
  if(!acSessao) return Promise.reject(new Error("entre de novo"));
  if(acSessao.expira - Date.now() > 60000) return Promise.resolve(acSessao.acesso);
  if(!acRenovando){
    acRenovando = acLogin("token?grant_type=refresh_token", {refresh_token: acSessao.renova}).then(function(res){
      acRenovando = null;
      if(!res.ok || !res.j.access_token){ acEncerrar("Sua sessão venceu. Entre de novo."); throw new Error("entre de novo"); }
      acGuardar(res.j);
      return acSessao.acesso;
    }, function(e){ acRenovando = null; throw e; });
  }
  return acRenovando;
}
/* todo pedido ao servidor passa por aqui */
function acPedir(corpo){
  return acToken().then(function(token){
    return fetch(acBase() + "/functions/v1/chamados", {
      method: "POST",
      headers: {"apikey": SERVIDOR.chave, "Authorization": "Bearer " + token, "Content-Type": "application/json"},
      body: JSON.stringify(corpo)
    });
  }).then(function(r){
    return r.json().then(function(j){ return {st: r.status, j: j || {}}; }, function(){ return {st: r.status, j: {}}; });
  }).then(function(res){
    if(res.st === 401){ acEncerrar("Sua sessão venceu. Entre de novo."); throw new Error("entre de novo"); }
    if(res.st >= 400){
      var e = new Error(res.j.erro || ("o servidor respondeu " + res.st));
      e.status = res.st;
      throw e;
    }
    return res.j;
  });
}
/* pedido sem login (convite): vai só com a chave pública, como a avaliação */
function acPublico(corpo){
  return fetch(acBase() + "/functions/v1/chamados", {
    method: "POST", headers: {"apikey": SERVIDOR.chave, "Content-Type": "application/json"}, body: JSON.stringify(corpo)
  }).then(function(r){
    return r.json().then(function(j){ return {st: r.status, j: j || {}}; }, function(){ return {st: r.status, j: {}}; });
  }).then(function(res){
    if(res.st >= 400){ var e = new Error(res.j.erro || ("o servidor respondeu " + res.st)); e.status = res.st; throw e; }
    return res.j;
  });
}
/* é por aqui que o bitrix.js fala com o Bitrix quando há servidor */
function acessoBitrix(metodo, params){
  return acPedir({acao: "bitrix", metodo: metodo, params: params || {}});
}

/* sair: some a sessão e tudo o que foi lido do Bitrix neste navegador */
function acLimpar(){
  acSessao = null; acEu = null;
  try{
    [K.sessao, K.wh, K.chamados, K.eu, K.usuarios].forEach(function(k){ localStorage.removeItem(k); });
  }catch(e){ /* segue */ }
}
function acEncerrar(motivo){
  acLimpar();
  acTela("entrar", motivo || "");
}
function acSair(){
  var s = acSessao;
  if(s) fetch(acBase() + "/auth/v1/logout", {method: "POST",
    headers: {"apikey": SERVIDOR.chave, "Authorization": "Bearer " + s.acesso}}).catch(function(){});
  acLimpar();
  location.reload();
}

/* ---------------- telas: entrar, trocar senha, conta ---------------- */
(function(){
  var st = document.createElement("style");
  st.textContent =
    "#acTela{position:fixed;inset:0;z-index:1000;display:flex;align-items:center;justify-content:center;" +
      "padding:20px;background:var(--bg);overflow:auto}" +
    "#acTela[hidden]{display:none}" +
    "#acTela.leve{background:rgba(0,0,0,.6)}" +
    "#acTela .card{width:100%;max-width:400px;margin:0}" +
    "#acTela .field{margin-top:12px}" +
    "#acMsg{min-height:1.2em;margin-top:12px;font-size:.85rem;color:var(--crit)}" +
    "body.ac-fechado > header, body.ac-fechado > main{display:none}" +
    "#acSenhaNova{font-family:var(--mono);font-size:1.05rem;letter-spacing:.04em;user-select:all}";
  document.head.appendChild(st);
  var d = document.createElement("div");
  d.id = "acTela"; d.hidden = true;
  d.innerHTML = '<form class="card" id="acForm" autocomplete="on">' +
    '<h3 id="acTitulo"></h3><div class="hint" id="acSub" style="margin:0"></div>' +
    '<div class="field" id="acCampoEmail"><label for="acEmail">E-mail</label>' +
      '<input type="text" inputmode="email" autocapitalize="off" spellcheck="false" id="acEmail" autocomplete="username"></div>' +
    '<div class="field" id="acCampoSenha"><label for="acSenha">Senha</label>' +
      '<input type="password" id="acSenha" autocomplete="current-password"></div>' +
    '<div class="field" id="acCampoNova"><label for="acNova">Nova senha</label>' +
      '<input type="password" id="acNova" autocomplete="new-password">' +
      '<div class="hint">Pelo menos ' + AC_SENHA_MIN + ' caracteres. Uma frase curta vale mais que símbolos.</div></div>' +
    '<div class="field" id="acCampoNova2"><label for="acNova2">Repita a nova senha</label>' +
      '<input type="password" id="acNova2" autocomplete="new-password"></div>' +
    '<div id="acMsg" role="alert"></div>' +
    '<div class="row-end">' +
      '<button class="ghost" type="button" id="acFechar">Fechar</button>' +
      '<button class="ghost" type="button" id="acBtnSair">Sair</button>' +
      '<button class="ghost" type="button" id="acBtnTrocar">Trocar senha</button>' +
      '<button class="primary" type="submit" id="acOk"></button>' +
    "</div></form>";
  document.body.appendChild(d);
})();

function acTela(modo, msg){
  acModo = modo;
  var t = $("acTela");
  var mostra = function(id, sim){ $(id).hidden = !sim; };
  var fechada = modo === "entrar" || modo === "obrigatoria" || modo === "convite";
  t.hidden = !modo;
  t.className = fechada ? "" : "leve";
  document.body.classList.toggle("ac-fechado", fechada);
  document.body.style.visibility = "";
  if(!modo) return;
  var convite = modo === "convite";
  mostra("acCampoEmail", modo === "entrar" || convite); mostra("acCampoSenha", modo === "entrar");
  $("acEmail").readOnly = convite;
  if(convite) $("acEmail").value = acConviteDados ? acConviteDados.email : "";
  mostra("acCampoNova", modo === "obrigatoria" || modo === "trocar" || convite);
  mostra("acCampoNova2", modo === "obrigatoria" || modo === "trocar" || convite);
  mostra("acFechar", modo === "conta" || modo === "trocar");
  mostra("acBtnSair", modo === "conta" || modo === "obrigatoria");
  mostra("acBtnTrocar", modo === "conta");
  mostra("acOk", modo !== "conta");
  $("acTitulo").textContent = {entrar: AC_SISTEMA, obrigatoria: "Defina a sua senha",
                               trocar: "Trocar senha", conta: "Sua conta", convite: "Bem-vindo ao " + AC_SISTEMA}[modo];
  $("acSub").textContent = {
    convite: !acConviteDados ? "Conferindo o seu convite…"
      : "Olá, " + String(acConviteDados.nome || "").split(" ")[0] + "! Crie a sua senha para entrar. " +
        "Daqui em diante você entra com este e-mail e a senha que escolher agora." +
        (acSessao && acSessao.email && acSessao.email !== acConviteDados.email ? " (Quem estava conectado neste navegador, " + acSessao.email + ", vai sair.)" : ""),
    entrar: "Entre com o e-mail e a senha que a TI cadastrou para você.",
    obrigatoria: "Você entrou com a senha provisória. Escolha a sua para continuar.",
    trocar: "A nova senha vale a partir do próximo acesso.",
    conta: acEu ? acEu.nome + " · " + acEu.email + " · " + (acEu.papel === "admin" ? "administrador" : "atendente") +
                  (acEu.tem_webhook ? " · Bitrix: " + (acEu.bitrix_nome || "ligado") : " · Bitrix ainda não ligado") : ""
  }[modo];
  $("acOk").textContent = modo === "entrar" ? "Entrar" : (convite ? "Criar senha e entrar" : "Salvar senha");
  $("acOk").disabled = convite && !acConviteDados;
  $("acMsg").textContent = msg || "";
  $("acSenha").value = ""; $("acNova").value = ""; $("acNova2").value = "";
  var foco = modo === "entrar" ? ($("acEmail").value ? "acSenha" : "acEmail") : (modo === "conta" ? "acFechar" : "acNova");
  if(convite && !acConviteDados) return;
  $(foco).focus();
}
function acOcupado(sim){ $("acOk").disabled = sim; }

function acEntrar(){
  var email = $("acEmail").value.trim(), senha = $("acSenha").value;
  if(!email || !senha){ $("acMsg").textContent = "Preencha o e-mail e a senha."; return; }
  acOcupado(true);
  acLogin("token?grant_type=password", {email: email, password: senha}).then(function(res){
    if(!res.ok || !res.j.access_token){
      acOcupado(false);
      $("acMsg").textContent = res.st === 429 ? "Muitas tentativas seguidas. Espere um minuto e tente de novo."
                                              : "E-mail ou senha não conferem.";
      $("acSenha").value = ""; $("acSenha").focus();
      return;
    }
    acGuardar(res.j, email);
    return acChegar().then(function(){ acOcupado(false); });
  }, function(){
    acOcupado(false);
    $("acMsg").textContent = "Não consegui falar com o servidor de acesso. Confira a internet e tente de novo.";
  });
}
function acTrocar(){
  var a = $("acNova").value, b = $("acNova2").value;
  if(a.length < AC_SENHA_MIN){ $("acMsg").textContent = "A senha precisa de pelo menos " + AC_SENHA_MIN + " caracteres."; return; }
  if(a !== b){ $("acMsg").textContent = "As duas senhas não são iguais."; return; }
  var obrigatoria = acModo === "obrigatoria";
  acOcupado(true);
  acPedir({acao: "senha.trocar", nova: a}).then(function(){
    acOcupado(false);
    if(acEu) acEu.trocar_senha = false;
    toast("Senha trocada.");
    if(obrigatoria) acChegar(); else acTela("");
  }, function(e){
    acOcupado(false);
    if(acSessao) $("acMsg").textContent = e.message;
  });
}
/* ---------------- v61: convite (link de uso único para criar a senha) ---------------- */
function acAbrirConvite(){
  acConviteDados = null;
  acTela("convite");
  acPublico({acao: "convite.ver", token: acConvite}).then(function(r){
    acConviteDados = r;
    acTela("convite");
  }, function(e){
    acConvite = "";
    if(acSessao && acSessao.acesso){ acTela(""); acPintarConta(); acChegar(); toast(e.message); return; }
    acTela("entrar", e.message);
  });
}
function acAceitarConvite(){
  var a = $("acNova").value, b = $("acNova2").value;
  if(a.length < AC_SENHA_MIN){ $("acMsg").textContent = "A senha precisa de pelo menos " + AC_SENHA_MIN + " caracteres."; return; }
  if(a !== b){ $("acMsg").textContent = "As duas senhas não são iguais."; return; }
  acOcupado(true);
  acPublico({acao: "convite.aceitar", token: acConvite, senha: a}).then(function(r){
    acConvite = "";
    /* quem estava conectado neste navegador sai; entra a pessoa do convite */
    acLimpar();
    $("acEmail").readOnly = false; $("acEmail").value = r.email;
    return acLogin("token?grant_type=password", {email: r.email, password: a}).then(function(res){
      if(!res.ok || !res.j.access_token){ acOcupado(false); acTela("entrar", "Senha criada. Entre com ela."); return; }
      acGuardar(res.j, r.email);
      return acChegar().then(function(){ acOcupado(false); toast("Senha criada. Bem-vindo ao " + AC_SISTEMA + "!"); });
    });
  }, function(e){
    acOcupado(false);
    $("acMsg").textContent = e.message;
    if(e.status === 410 || e.status === 404 || e.status === 403){ acConvite = ""; acConviteDados = null; setTimeout(function(){ acTela("entrar", e.message); }, 2500); }
  });
}
$("acForm").addEventListener("submit", function(e){
  e.preventDefault();
  if(acModo === "entrar") acEntrar(); else if(acModo === "obrigatoria" || acModo === "trocar") acTrocar();
  else if(acModo === "convite" && acConviteDados) acAceitarConvite();
});
$("acFechar").addEventListener("click", function(){ acTela(""); });
$("acBtnSair").addEventListener("click", acSair);
$("acBtnTrocar").addEventListener("click", function(){ acTela("trocar"); });

/* ---------------- depois de entrar ---------------- */
/* v66: ninguém cola webhook. O servidor fala com o Bitrix pelo webhook do
   sistema (o administrador cadastra uma vez) e acha cada pessoa no Bitrix pelo
   e-mail do login. */
function acMarcarBitrix(){
  var tem = !!(acEu && acEu.tem_webhook), admin = !!(acEu && acEu.papel === "admin");
  save(K.wh, tem ? AC_NO_SERVIDOR : "");
  try{ localStorage.removeItem(K.whAntigo); }catch(e){ /* segue */ }
  $("wh").value = "";
  if(typeof marcarConn === "function") marcarConn(tem);
  $("statusCarga").textContent = tem ? "Bitrix ligado. Clique em Carregar do Bitrix."
    : (admin ? "Falta cadastrar o webhook do sistema na aba Bitrix (uma vez, vale para todos)."
             : "O Bitrix ainda não foi ligado pelo administrador. Avise a TI.");
  acPintarConexao();
}
function acPintarConexao(){
  var aba = $("tab-conexao"); if(!aba || !acEu) return;
  var admin = acEu.papel === "admin", tem = !!acEu.tem_webhook;
  var cartao = $("wh").closest(".card"), nota = aba.querySelector(".note");
  if(nota) nota.hidden = true;
  var lead = aba.querySelector("p.lead");
  if(lead) lead.textContent = "O PulseDesk fala com o Bitrix pelo servidor, com uma ligação só, do sistema. Ninguém precisa colar webhook: entrou, funciona.";
  var st = $("acBxStatus");
  if(!st){
    st = document.createElement("div"); st.className = "card"; st.id = "acBxStatus";
    cartao.parentNode.insertBefore(st, cartao);
  }
  var eu = acEu.bitrix_achado
    ? "No Bitrix você é <b>" + esc(acEu.bitrix_nome) + "</b> (achado pelo e-mail " + esc(acEu.bitrix_email || acEu.email) + "): é você que aparece como responsável nos chamados que abrir e no \u201cMeus\u201d."
    : "Não achamos você no Bitrix pelo e-mail <b>" + esc(acEu.bitrix_email || acEu.email) + "</b>. Tudo funciona, mas o \u201cMeus\u201d e o responsável dos chamados que você abrir ficam sem o seu nome. " +
      (admin ? "Na aba Usuários dá para informar outro e-mail do Bitrix." : "Peça ao administrador para ligar o seu e-mail do Bitrix.");
  st.innerHTML = "<h3>" + (tem ? "Ligado ao Bitrix" : "Bitrix ainda não ligado") + "</h3>" +
    '<div class="hint" style="margin:0">' + (tem ? eu : (admin ? "Cadastre abaixo o webhook do sistema. É uma vez só e vale para todo mundo." : "O administrador ainda não cadastrou a ligação do sistema. Avise a TI.")) + "</div>";
  /* o campo do webhook só aparece para o administrador, e agora é o do sistema */
  cartao.hidden = !admin;
  if(admin){
    cartao.querySelector("h3").textContent = "Webhook do sistema (vale para todos)";
    var dica = cartao.querySelector(".field .hint");
    if(dica) dica.innerHTML = "No Bitrix: <b>Aplicativos \u2192 Webhooks \u2192 Webhook de entrada</b>, com permissão de <b>CRM</b>, " +
      "<b>Usuários (user)</b>, <b>Tarefas (task)</b> e <b>Chat (im)</b>. De preferência, crie com um <b>usuário de serviço</b> do Bitrix (ex.: \u201cTI Prospera\u201d): " +
      "o que o Bitrix preenche sozinho (\u201ccriado por\u201d, \u201cmodificado por\u201d) fica com o dono do webhook. A URL vai só para o servidor; não fica neste navegador." +
      (acEu.sistema_dono ? "<br><b>Hoje:</b> webhook de " + esc(acEu.sistema_dono) + "." : "");
    $("btnTestar").textContent = tem ? "Trocar o webhook do sistema" : "Guardar webhook do sistema";
    $("btnEsquecer").textContent = "Desligar o sistema do Bitrix";
  }
}
function acChegar(){
  return acPedir({acao: "eu"}).then(function(eu){
    acEu = eu;
    if(eu.trocar_senha){ acTela("obrigatoria"); return; }
    acTela("");
    acPintarConta();
    acMarcarBitrix();
  }, function(e){
    if(!acSessao) return;                       /* já voltou para a tela de entrar */
    if(e.status === 403){ acEncerrar(e.message); return; }
    /* sem rede: a sessão guardada vale para abrir a página e usar a Captura */
    acTela("");
    acPintarConta();
  });
}

/* ---------------- cabeçalho e aba Bitrix ---------------- */
function acPintarConta(){
  var b = $("acConta");
  if(!b){
    b = document.createElement("button");
    b.className = "ghost"; b.id = "acConta"; b.type = "button";
    $("btnTema").parentNode.insertBefore(b, $("btnTema"));
    b.addEventListener("click", function(){ acTela("conta"); });
  }
  var nome = (acEu && acEu.nome) || (acSessao && acSessao.email) || "Conta";
  b.textContent = String(nome).split(" ")[0];
  b.title = "Sua conta: trocar senha ou sair";
  acPintarAbaUsuarios();
}
/* na aba Bitrix, o campo do webhook passa a mandar para o servidor. O clique é
   interceptado antes de chegar ao código antigo, que guardaria a URL aqui. */
document.addEventListener("click", function(e){
  var b = e.target && e.target.closest ? e.target.closest("#btnTestar, #btnEsquecer") : null;
  if(!b) return;
  e.stopPropagation(); e.preventDefault();
  var d = $("diag");
  if(b.id === "btnEsquecer"){
    /* desligar vale para todos: dois toques */
    if(b.dataset.confirma !== "1"){
      b.dataset.confirma = "1"; b.textContent = "Confirmar: desligar para todos";
      setTimeout(function(){ b.dataset.confirma = ""; b.textContent = "Desligar o sistema do Bitrix"; }, 4000);
      return;
    }
    b.dataset.confirma = "";
    acPedir({acao: "webhook.esquecer"}).then(function(){
      if(acEu){ acEu.tem_webhook = false; acEu.sistema_dono = ""; }
      acMarcarBitrix();
      d.textContent = "O sistema foi desligado do Bitrix. Ninguém lê nem grava no Bitrix até um novo webhook ser cadastrado.";
    }, function(err){ d.textContent = "Não consegui desligar: " + err.message; });
    return;
  }
  var url = $("wh").value.trim().replace(/\/+$/, "");
  if(!url){
    d.textContent = acEu && acEu.tem_webhook
      ? "O sistema já está ligado ao Bitrix" + (acEu.sistema_dono ? " (webhook de " + acEu.sistema_dono + ")" : "") +
        ". Para trocar, cole outro webhook aqui."
      : "Cole a URL do webhook do sistema primeiro.";
    return;
  }
  d.textContent = "Mandando para o servidor, que testa no Bitrix…";
  b.disabled = true;
  acPedir({acao: "webhook.definir", url: url}).then(function(r){
    b.disabled = false;
    try{ localStorage.removeItem(K.whAntigo); }catch(x){ /* segue */ }
    if(acEu){ acEu.tem_webhook = true; acEu.sistema_dono = r.sistema_dono; if(r.bitrix_nome){ acEu.bitrix_nome = r.bitrix_nome; acEu.bitrix_achado = true; } }
    acMarcarBitrix();
    d.textContent = "Guardado no servidor como webhook do sistema (Bitrix de " + r.sistema_dono + "). Vale para todos a partir de agora.\n" +
      "A URL não ficou neste navegador, e o campo acima foi limpo de propósito.";
  }, function(err){
    b.disabled = false;
    d.textContent = "Não foi aceito: " + err.message;
  });
}, true);
/* v66: o texto da aba Bitrix é montado em acPintarConexao, depois de saber quem entrou */

/* ---------------- aba Usuários (só administrador) ---------------- */
function acPintarAbaUsuarios(){
  var admin = !!(acEu && acEu.papel === "admin");
  var bt = $("acAbaUsuarios");
  if(!admin){
    if(bt){ bt.hidden = true; $("tab-usuarios").hidden = true; }
    return;
  }
  if(bt){ bt.hidden = false; return; }
  var nav = document.querySelector("nav.tabs");
  bt = document.createElement("button");
  bt.id = "acAbaUsuarios"; bt.setAttribute("role", "tab"); bt.setAttribute("aria-selected", "false");
  bt.textContent = "Usuários";
  nav.appendChild(bt);
  var sec = document.createElement("section");
  sec.id = "tab-usuarios"; sec.hidden = true;
  sec.innerHTML = "<h2>Usuários</h2>" +
    '<p class="lead">Quem pode entrar no ' + AC_SISTEMA + '. Não há cadastro aberto: só entra quem for criado aqui.</p>' +
    '<div class="card"><h3>Novo usuário</h3><div class="grid g3">' +
      '<div class="field"><label for="acNovoNome">Nome</label><input type="text" id="acNovoNome" maxlength="80" autocomplete="off"></div>' +
      '<div class="field"><label for="acNovoEmail">E-mail</label><input type="text" inputmode="email" autocapitalize="off" spellcheck="false" id="acNovoEmail" autocomplete="off"></div>' +
      '<div class="field"><label for="acNovoPapel">Papel</label><select id="acNovoPapel">' +
        '<option value="atendente">Atendente</option><option value="admin">Administrador</option></select></div>' +
    '</div><label class="hint" style="display:flex;gap:8px;align-items:center;margin:10px 0 0;cursor:pointer">' +
      '<input type="checkbox" id="acNovoConvite" style="width:auto" checked> Mandar convite: a pessoa recebe um link e cria a própria senha</label>' +
    '<div class="row-end"><span class="hint" id="acNovoAviso" style="flex:1;margin:0"></span>' +
      '<button class="primary" id="acNovoCriar" type="button">Criar usuário</button></div>' +
    '<div class="aviso" id="acSenhaCaixa" hidden></div>' +
    '<div class="hint">Atendente usa o programa inteiro. Administrador também cria e desativa usuários. ' +
      "O convite vale 7 dias e serve uma vez só; convite novo cancela o anterior. Sem convite, aparece uma senha provisória " +
      "uma vez só, e no primeiro acesso a pessoa é obrigada a trocar.</div></div>" +
    '<div class="tablewrap"><table><thead><tr><th>Nome</th><th>E-mail</th><th>Papel</th><th title="Achado pelo e-mail do login">No Bitrix</th>' +
      "<th>Situação</th><th></th></tr></thead><tbody id=\"acLista\"></tbody></table></div>" +
    '<div class="card" style="margin-top:16px"><h3>Registro</h3>' +
      '<div class="hint" style="margin:0 0 10px">Cadastros, trocas de senha e tudo o que gravou no Bitrix por aqui. ' +
      'As 100 linhas mais recentes.</div><button class="ghost" id="acVerRegistro" type="button">Ver registro</button>' +
      '<ul class="hist" id="acRegistro" style="margin-top:12px"></ul></div>';
  document.querySelector("main").appendChild(sec);

  /* as outras abas não conhecem esta: ao clicar nelas, esta se esconde */
  Array.prototype.forEach.call(nav.querySelectorAll("button"), function(o){
    if(o === bt) return;
    o.addEventListener("click", function(){ bt.setAttribute("aria-selected", "false"); sec.hidden = true; });
  });
  bt.addEventListener("click", function(){
    Array.prototype.forEach.call(nav.querySelectorAll("button"), function(o){
      o.setAttribute("aria-selected", o === bt ? "true" : "false");
      var s = $("tab-" + o.dataset.tab); if(s) s.hidden = true;
    });
    sec.hidden = false;
    acListarUsuarios();
  });
  $("acNovoCriar").addEventListener("click", acCriarUsuario);
  $("acLista").addEventListener("click", acAcaoNaLista);
  $("acLista").addEventListener("change", acAcaoNaLista);
  $("acVerRegistro").addEventListener("click", function(){
    acPedir({acao: "registro.listar"}).then(function(r){
      $("acRegistro").innerHTML = (r.linhas || []).map(function(l){
        return "<li><b>" + esc(dataHora(l.em)) + "</b> · " + esc(l.email) + " · " + esc(l.acao) +
               (l.detalhe ? " · " + esc(l.detalhe) : "") + "</li>";
      }).join("") || "<li>Nada registrado ainda.</li>";
    }, function(e){ toast(e.message); });
  });
}
function acMostrarSenha(nome, senha){
  var c = $("acSenhaCaixa");
  c.hidden = false;
  c.innerHTML = "Senha provisória de <b>" + esc(nome) + '</b>: <span id="acSenhaNova">' + esc(senha) + "</span> " +
    '<button class="mini" type="button" id="acSenhaCopiar">copiar</button> <button class="mini" type="button" id="acSenhaOk">já entreguei</button>' +
    '<div class="hint">Só aparece agora. Entregue pessoalmente ou por ligação; no primeiro acesso a página pede uma senha nova.</div>';
  $("acSenhaCopiar").addEventListener("click", function(){
    if(navigator.clipboard && navigator.clipboard.writeText)
      navigator.clipboard.writeText(senha).then(function(){ toast("Senha copiada."); }, function(){ fallbackCopy(senha); });
    else fallbackCopy(senha);
  });
  $("acSenhaOk").addEventListener("click", function(){ c.hidden = true; c.innerHTML = ""; });
}
/* v61: o convite pronto para mandar (Outlook ou copiar). O link é a senha até ser usado:
   vai só para a própria pessoa. */
function acMostrarConvite(r){
  var c = $("acSenhaCaixa"), cv = r.convite || {}, primeiro = String(r.nome || "").split(" ")[0] || "tudo bem";
  var meu = acEu && acEu.nome ? acEu.nome : "Equipe de TI";
  var assunto = "Seu acesso ao " + AC_SISTEMA;
  var corpo = "Olá, " + primeiro + "!\n\n" +
    "Você foi cadastrado(a) no " + AC_SISTEMA + ", o sistema da TI do Grupo Prospera.\n\n" +
    "Para criar a sua senha e entrar, abra o link abaixo:\n" + cv.link + "\n\n" +
    "O link vale até " + cv.expira_txt + " e só pode ser usado uma vez. Depois, você entra com este e-mail (" + r.email + ") e a senha que criar.\n\n" +
    "Qualquer dúvida, fale com a TI.\n" + meu;
  var mailto = "mailto:" + encodeURIComponent(r.email) + "?subject=" + encodeURIComponent(assunto) + "&body=" + encodeURIComponent(corpo);
  var web = "https://outlook.office.com/mail/deeplink/compose?to=" + encodeURIComponent(r.email) +
    "&subject=" + encodeURIComponent(assunto) + "&body=" + encodeURIComponent(corpo);
  c.hidden = false;
  c.innerHTML = "Convite de <b>" + esc(r.nome || r.email) + "</b> (" + esc(r.email) + "), vale até <b>" + esc(cv.expira_txt) + "</b>:" +
    '<input type="text" readonly id="acConviteLink" style="margin:8px 0;font-family:var(--mono);font-size:.85rem" value="' + esc(cv.link) + '">' +
    '<div style="display:flex;flex-wrap:wrap;gap:8px">' +
      '<a class="mini" id="acConviteOutlook" href="' + esc(mailto) + '">enviar pelo Outlook</a>' +
      '<a class="mini" target="_blank" rel="noopener" href="' + esc(web) + '">Outlook na web</a>' +
      '<button class="mini" type="button" id="acConviteCopiar">copiar link</button>' +
      '<button class="mini" type="button" id="acConviteMsg">copiar mensagem</button>' +
      '<button class="mini" type="button" id="acSenhaOk">já mandei</button></div>' +
    '<div class="hint">O e-mail abre pronto no seu Outlook, só falta clicar em Enviar. Quem tiver o link cria a senha, ' +
      "então mande só para a própria pessoa. Para Teams ou WhatsApp, use copiar mensagem.</div>";
  var copiar = function(txt, ok){
    if(navigator.clipboard && navigator.clipboard.writeText)
      navigator.clipboard.writeText(txt).then(function(){ toast(ok); }, function(){ fallbackCopy(txt); });
    else fallbackCopy(txt);
  };
  $("acConviteCopiar").addEventListener("click", function(){ copiar(cv.link, "Link copiado."); });
  $("acConviteMsg").addEventListener("click", function(){ copiar(corpo, "Mensagem copiada."); });
  $("acConviteLink").addEventListener("focus", function(){ this.select(); });
  $("acSenhaOk").addEventListener("click", function(){ c.hidden = true; c.innerHTML = ""; });
  if(c.scrollIntoView) c.scrollIntoView({block: "center", behavior: "smooth"});
}
function acCriarUsuario(){
  var nome = $("acNovoNome").value.trim(), email = $("acNovoEmail").value.trim();
  if(!nome || !email){ $("acNovoAviso").textContent = "Preencha o nome e o e-mail."; return; }
  $("acNovoCriar").disabled = true; $("acNovoAviso").textContent = "Criando…";
  var comConvite = $("acNovoConvite").checked;
  acPedir({acao: "usuarios.criar", nome: nome, email: email, papel: $("acNovoPapel").value, convite: comConvite}).then(function(r){
    $("acNovoCriar").disabled = false; $("acNovoAviso").textContent = "";
    $("acNovoNome").value = ""; $("acNovoEmail").value = "";
    if(r.convite) acMostrarConvite(r); else acMostrarSenha(nome, r.senha_provisoria);
    acListarUsuarios();
  }, function(e){
    $("acNovoCriar").disabled = false; $("acNovoAviso").textContent = e.message;
  });
}
function acListarUsuarios(){
  acPedir({acao: "usuarios.listar"}).then(function(r){
    $("acLista").innerHTML = (r.usuarios || []).map(function(u){
      var eu = acEu && u.email === acEu.email;
      var sit = !u.ativo ? '<span class="tag neutral">desativado</span>'
        : (u.trocar_senha ? (u.convite_ate ? '<span class="tag warn" title="O convite vale até ' + esc(u.convite_ate) + '">convite enviado</span>'
                                           : '<span class="tag warn">senha provisória</span>')
                          : '<span class="tag ok">ativo</span>' + (u.convite_ate ? ' <span class="tag neutral" title="Vale até ' + esc(u.convite_ate) + '">convite aberto</span>' : ""));
      return '<tr data-id="' + esc(u.id) + '" data-nome="' + esc(u.nome || u.email) + '">' +
        "<td>" + esc(u.nome || "—") + (eu ? ' <span class="tag neutral">você</span>' : "") + "</td>" +
        "<td>" + esc(u.email) + "</td>" +
        '<td><select data-papel aria-label="Papel">' +
          '<option value="atendente"' + (u.papel === "atendente" ? " selected" : "") + ">Atendente</option>" +
          '<option value="admin"' + (u.papel === "admin" ? " selected" : "") + ">Administrador</option></select></td>" +
        "<td>" + (u.bitrix ? esc(u.bitrix) : '<span style="color:var(--muted)">não achado pelo e-mail</span>') +
          (u.ativo ? ' <button class="mini" type="button" data-bxemail title="Se o e-mail do Bitrix é outro, informe aqui">' + (u.bitrix ? "trocar" : "outro e-mail") + "</button>" : "") + "</td>" +
        "<td>" + sit + "</td>" +
        '<td style="text-align:right;white-space:nowrap">' +
          (u.ativo ? '<button class="mini" type="button" data-convite title="Gera um link novo para a pessoa criar a senha (o anterior deixa de valer)">' +
            (u.convite_ate || u.trocar_senha ? "reenviar convite" : "convite") + "</button> " : "") +
          '<button class="mini" type="button" data-senha>nova senha</button> ' +
          '<button class="mini' + (u.ativo ? " danger" : "") + '" type="button" data-ativo="' + (u.ativo ? "0" : "1") + '">' +
            (u.ativo ? "desativar" : "reativar") + "</button></td></tr>";
    }).join("");
  }, function(e){
    toast(e.message);
    if(e.status === 403) acChegar();     /* deixou de ser administrador: a aba some */
  });
}
function acAcaoNaLista(e){
  var tr = e.target.closest ? e.target.closest("tr") : null;
  if(!tr) return;
  var id = tr.dataset.id, nome = tr.dataset.nome, t = e.target, pedido = null;
  if(e.type === "change" && t.hasAttribute("data-papel")) pedido = {acao: "usuarios.mudar", id: id, papel: t.value};
  if(e.type === "click" && t.hasAttribute("data-ativo")){
    /* dois toques para desativar: tira o acesso e apaga o webhook guardado da pessoa */
    if(t.dataset.ativo === "0" && t.dataset.confirma !== "1"){
      t.dataset.confirma = "1"; t.textContent = "confirmar";
      setTimeout(function(){ t.dataset.confirma = ""; t.textContent = "desativar"; }, 4000);
      return;
    }
    pedido = {acao: "usuarios.mudar", id: id, ativo: t.dataset.ativo === "1"};
  }
  /* v66: e-mail do Bitrix diferente do e-mail do login */
  if(e.type === "click" && t.hasAttribute("data-bxemail")){
    var td = t.parentNode;
    td.innerHTML = '<input type="text" inputmode="email" placeholder="e-mail no Bitrix" style="width:180px;padding:4px 8px;font-size:.8rem"> ' +
      '<button class="mini" type="button" data-bxok>procurar</button>';
    var inp = td.querySelector("input"); inp.focus();
    var ir = function(){
      td.querySelector("[data-bxok]").disabled = true;
      acPedir({acao: "usuarios.bitrix", id: id, email: inp.value.trim()}).then(function(r){
        toast("Ligado: no Bitrix é " + r.bitrix_nome + "."); acListarUsuarios();
      }, function(err){ toast(err.message); acListarUsuarios(); });
    };
    td.querySelector("[data-bxok]").addEventListener("click", ir);
    inp.addEventListener("keydown", function(ev){ if(ev.key === "Enter") ir(); });
    return;
  }
  if(e.type === "click" && t.hasAttribute("data-convite")){
    t.disabled = true;
    acPedir({acao: "usuarios.convite", id: id}).then(function(r){
      t.disabled = false; acMostrarConvite(r); acListarUsuarios();
    }, function(err){ t.disabled = false; toast(err.message); });
    return;
  }
  if(e.type === "click" && t.hasAttribute("data-senha")){
    if(t.dataset.confirma !== "1"){
      t.dataset.confirma = "1"; t.textContent = "confirmar";
      setTimeout(function(){ t.dataset.confirma = ""; t.textContent = "nova senha"; }, 4000);
      return;
    }
    acPedir({acao: "usuarios.senha", id: id}).then(function(r){
      acMostrarSenha(nome, r.senha_provisoria); acListarUsuarios();
    }, function(err){ toast(err.message); });
    return;
  }
  if(!pedido) return;
  acPedir(pedido).then(acListarUsuarios, function(err){ toast(err.message); acListarUsuarios(); });
}

/* ---------------- início ---------------- */
(function(){
  var w = load(K.wh, "");
  if(/^https:\/\//.test(w)){ save(K.whAntigo, w); save(K.wh, ""); }
})();
(function(){
  var m = /[?&]convite=([A-Za-z0-9]{20,64})/.exec(location.search);
  if(!m) return;
  acConvite = m[1];
  /* tira o código do endereço: não fica no histórico nem aparece num print da tela */
  var resto = location.search.replace(/[?&]convite=[^&]*/, "").replace(/^&/, "?");
  try{ history.replaceState(null, "", location.pathname + resto + location.hash); }catch(e){ /* segue */ }
})();
if(acConvite){
  acAbrirConvite();
} else if(acSessao && acSessao.acesso){
  /* abre já, para a página servir sem rede; o servidor confirma em seguida */
  acTela("");
  acPintarConta();
  acChegar();
} else {
  acTela("entrar");
}
