"use strict";
/* ---------------- termo de responsabilidade assinado no gov.br (v51, v53) ----------------
   No editar do equipamento (aba Parque): escolhe o modelo de termo do Bitrix
   (os mesmos do botão Documento de lá), quem vai assinar e o e-mail. O
   servidor gera o termo no Bitrix e devolve um link individual
   (assinar.html?t=...), que vai por e-mail (abre o Outlook com o texto pronto)
   ou copiado. A pessoa baixa o termo, assina no gov.br e devolve o PDF
   assinado pelo link; o servidor confere a assinatura e anexa o arquivo no
   campo Anexo do equipamento. Aqui aparece a situação de cada termo enviado. */

var TRM = {modelos: null, carregando: null, erro: "", lista: {}, item: null};
var TRM_MODELO_K = "ctip.termoModelo";
/* v53: o termo é assinado no gov.br (assinador do ITI) e devolvido pela página do link */
var TRM_GOVBR = "https://assinador.iti.br/assinatura/index.xhtml", TRM_VALIDAR = "https://validar.iti.gov.br/";

function trmLink(token){ return location.origin + location.pathname.replace(/[^/]*$/, "") + "assinar.html?t=" + token; }
function trmData(iso){
  if(!iso) return "";
  var d = new Date(iso); if(isNaN(d)) return "";
  var z = function(n){ return ("0" + n).slice(-2); };
  return z(d.getDate()) + "/" + z(d.getMonth() + 1) + " " + z(d.getHours()) + ":" + z(d.getMinutes());
}
function trmModelos(){
  if(TRM.modelos) return Promise.resolve(TRM.modelos);
  if(TRM.carregando) return TRM.carregando;
  TRM.carregando = acPedir({acao: "termo.modelos"}).then(function(j){
    TRM.modelos = j.modelos || []; TRM.carregando = null; TRM.erro = ""; return TRM.modelos;
  }, function(e){ TRM.carregando = null; TRM.erro = e.message; throw e; });
  return TRM.carregando;
}
/* modelo sugerido: o último usado para esse tipo; senão o primeiro com o tipo no nome (fora o de devolução) */
function trmSugerir(it){
  var tipo = semAcento(it.tipo || ""), lembr = load(TRM_MODELO_K, {}) || {};
  if(lembr[tipo] && (TRM.modelos || []).some(function(m){ return String(m.id) === String(lembr[tipo]); })) return String(lembr[tipo]);
  var c = (TRM.modelos || []).filter(function(m){ var n = semAcento(m.nome); return tipo && n.indexOf(tipo) !== -1 && n.indexOf("devolu") === -1; });
  return c.length ? String(c[0].id) : "";
}
/* e-mail do colaborador, pelo cadastro de usuários do Bitrix */
function trmEmailDe(nome){
  if(typeof solAchar !== "function") return Promise.resolve("");
  var c = (typeof solPorRotulo === "function" && solPorRotulo(nome)) || solAchar(nome);
  if(!c || !c.id) return Promise.resolve("");
  return bitrixCall("user.get", {ID: c.id}).then(function(j){
    var u = j && j.result && j.result[0]; return u && u.EMAIL ? String(u.EMAIL) : "";
  }, function(){ return ""; });
}
function trmMailto(t, it){
  var primeiro = String(t.pessoa_nome || "").split(" ")[0];
  var eu = (typeof acEu !== "undefined" && acEu && acEu.nome) || "Equipe de TI";
  var equip = (it ? invNome(it) + (it.serie ? " (S/N " + it.serie + ")" : "") : (t.titulo || "equipamento"));
  var corpo = "Olá, " + primeiro + "!\n\n" +
    "Segue o termo de responsabilidade do equipamento " + equip + ", que está com você.\n\n" +
    "A assinatura é pelo gov.br (precisa de conta gov.br nível prata ou ouro). É só seguir os 3 passos da página:\n" + trmLink(t.token) + "\n\n" +
    "1. Leia e baixe o termo em PDF.\n" +
    "2. Assine no assinador do gov.br (" + TRM_GOVBR + "), com a assinatura sobre a linha \"Assinatura do Funcionário\", e baixe o arquivo assinado.\n" +
    "3. Volte à página do link e envie o arquivo assinado.\n\n" +
    "O link é só seu e vale por 30 dias. Depois de assinado, o mesmo link abre o termo assinado. Qualquer dúvida, fale com a TI.\n\n" + eu;
  return "mailto:" + encodeURIComponent(t.pessoa_email) + "?subject=" + encodeURIComponent("Termo de responsabilidade - " + equip) + "&body=" + encodeURIComponent(corpo);
}
/* v52: a via assinada para quem aceitou (o mesmo link, que depois do aceite abre a via) */
function trmMailtoVia(t, it){
  var primeiro = String(t.pessoa_nome || "").split(" ")[0];
  var eu = (typeof acEu !== "undefined" && acEu && acEu.nome) || "Equipe de TI";
  var equip = (it ? invNome(it) + (it.serie ? " (S/N " + it.serie + ")" : "") : (t.titulo || "equipamento"));
  var corpo = "Olá, " + primeiro + "!\n\n" +
    "Segue a sua via do termo de responsabilidade do equipamento " + equip + ", aceito em " + trmData(t.assinado_em) + ".\n\n" +
    "Para baixar o PDF assinado, com o comprovante do aceite, abra o link e clique em \"Baixar minha via assinada\":\n" + trmLink(t.token) + "\n\n" +
    "Guarde o arquivo. Qualquer dúvida, fale com a TI.\n\n" + eu;
  return "mailto:" + encodeURIComponent(t.pessoa_email) + "?subject=" + encodeURIComponent("Sua via do termo de responsabilidade - " + equip) + "&body=" + encodeURIComponent(corpo);
}
function trmAbrirEmail(t, it, via){
  var a = document.createElement("a"); a.href = via ? trmMailtoVia(t, it) : trmMailto(t, it); a.style.display = "none";
  document.body.appendChild(a); a.click(); a.remove();
}
function trmCopiar(texto){
  var ok = function(){ toast("Link copiado. Mande para quem vai assinar."); };
  try{ navigator.clipboard.writeText(texto).then(ok, function(){ prompt("Copie o link:", texto); }); }catch(e){ prompt("Copie o link:", texto); }
}
function trmSituacao(t){
  if(t.cancelado_em) return ["neutral", "cancelado"];
  if(t.assinado_em && t.metodo === "govbr") return ["ok", "assinado no gov.br em " + trmData(t.assinado_em) + " · anexado ao equipamento"];
  if(t.assinado_em && t.anexado_em) return ["ok", "aceito em " + trmData(t.assinado_em) + " (aceite simples) · anexado ao equipamento"];
  if(t.assinado_em) return ["crit", "aceito em " + trmData(t.assinado_em) + " · falta anexar" + (t.erro ? ": " + t.erro : "")];
  if(t.vencido) return ["warn", "link vencido sem assinatura"];
  if(t.visto_em) return ["warn", "aberto em " + trmData(t.visto_em) + ", ainda sem assinatura"];
  return ["neutral", "aguardando a pessoa abrir"];
}
function trmPintarLista(){
  var ul = $("trmLista"); if(!ul || !TRM.item) return;
  var it = TRM.item, l = TRM.lista[it.id];
  if(!l){ ul.innerHTML = '<li class="hint">Lendo os termos deste equipamento…</li>'; return; }
  if(!l.length){ ul.innerHTML = '<li class="hint">Nenhum termo enviado por aqui para este equipamento.</li>'; return; }
  ul.innerHTML = l.map(function(t){
    var s = trmSituacao(t), aberto = !t.assinado_em && !t.cancelado_em && !t.vencido;
    return '<li><div class="trm-l1"><b>' + esc(t.doc_titulo || t.modelo_nome || "Termo") + "</b> · " + esc(t.pessoa_nome) +
      ' <span class="trm-mail">&lt;' + esc(t.pessoa_email) + "&gt;</span></div>" +
      '<div class="trm-l2"><span class="tag ' + s[0] + '">' + esc(s[1]) + "</span>" +
      '<span class="hint" style="margin:0">enviado ' + esc(trmData(t.criado_em)) + (t.criado_nome ? " por " + esc(String(t.criado_nome).split(" ")[0]) : "") + "</span>" +
      (aberto ? '<button type="button" class="mini" data-trm-mail="' + t.id + '">e-mail</button><button type="button" class="mini" data-trm-copia="' + t.id + '">copiar link</button>' +
        '<button type="button" class="mini" data-trm-cancela="' + t.id + '">cancelar</button>' : "") +
      (t.assinado_em ? '<button type="button" class="mini" data-trm-ver="' + t.id + '">' + trmRotuloVer(t) + '</button>' : "") +
      (t.assinado_em && t.metodo === "govbr" ? '<a class="mini" href="' + TRM_VALIDAR + '" target="_blank" rel="noopener" title="Abra o termo assinado, baixe e envie no validador oficial do ITI">validar no ITI</a>' : "") +
      (t.assinado_em && t.metodo !== "govbr" ? '<button type="button" class="mini" data-trm-via="' + t.id + '" title="Abre o Outlook com o link da via assinada para ' + esc(t.pessoa_email) + '">mandar via</button>' : "") +
      (t.assinado_em && !t.anexado_em ? '<button type="button" class="mini" data-trm-anexa="' + t.id + '">anexar de novo</button>' : "") +
      "</div></li>";
  }).join("");
}
function trmRotuloVer(t){ return t.metodo === "govbr" ? "ver termo assinado" : "ver termo aceito"; }
function trmCarregarLista(id){
  return acPedir({acao: "termo.listar", item: Number(id)}).then(function(j){
    TRM.lista[id] = j.termos || []; trmPintarLista();
  }, function(e){ var ul = $("trmLista"); if(ul) ul.innerHTML = '<li class="hint" style="color:var(--crit)">Não consegui ler os termos: ' + esc(e.message) + "</li>"; });
}
/* abre o termo aceito numa aba nova (a aba abre já no clique, para o navegador não bloquear) */
function trmVer(t, botao){
  var w = window.open("", "_blank");
  if(w) try{ w.document.write('<p style="font:14px sans-serif;padding:20px">Abrindo o termo…</p>'); }catch(x){}
  botao.disabled = true; botao.textContent = "abrindo…";
  acPedir({acao: "termo.pdf", id: t.id}).then(function(j){
    var bin = atob(j.pdf), u = new Uint8Array(bin.length);
    for(var i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i);
    var url = URL.createObjectURL(new Blob([u], {type: "application/pdf"}));
    if(w && !w.closed) w.location.href = url;
    else { var a = document.createElement("a"); a.href = url; a.download = j.nome || "termo-assinado.pdf"; document.body.appendChild(a); a.click(); a.remove(); }
    if(j.origem === "refeito") toast("Este termo foi montado de novo a partir do Bitrix, com o mesmo comprovante do aceite.");
  }, function(e){ if(w && !w.closed) w.close(); toast("Não consegui abrir o termo: " + e.message); }).then(function(){ botao.disabled = false; botao.textContent = trmRotuloVer(t); });
}
function trmAchar(id){
  var l = TRM.item ? TRM.lista[TRM.item.id] || [] : [];
  return l.filter(function(t){ return String(t.id) === String(id); })[0];
}
function trmBloco(it){
  var d = document.createElement("div");
  d.className = "trm-bloco"; d.id = "trmBloco";
  d.innerHTML = '<h4 style="margin:0 0 4px">Termo de responsabilidade para assinar no gov.br</h4>' +
    '<div class="hint" style="margin:0 0 6px">Gera o termo pelo modelo do Bitrix e manda um link para a pessoa baixar, assinar no gov.br e devolver. ' +
      "Quando ela devolve, a assinatura é conferida (gov.br, a pessoa certa, este termo) e o arquivo assinado entra sozinho no campo Anexo deste equipamento.</div>" +
    '<div class="trm-atalhos"><a href="' + TRM_GOVBR + '" target="_blank" rel="noopener">Abrir o assinador gov.br</a>' +
      '<a href="' + TRM_VALIDAR + '" target="_blank" rel="noopener">Validar uma assinatura no ITI</a></div>' +
    '<div class="grid g2">' +
      '<div class="field"><label for="trmModelo">Modelo do termo</label><select id="trmModelo"><option value="">Carregando…</option></select></div>' +
      '<div class="field"><label for="trmPessoa">Quem vai assinar</label><input type="text" id="trmPessoa" list="colabsLista" autocomplete="off" placeholder="Nome completo"></div>' +
      '<div class="field"><label for="trmEmail">E-mail</label><input type="text" id="trmEmail" inputmode="email" autocomplete="off" placeholder="nome@empresa.com.br">' +
        '<div class="hint" id="trmEmailDica">Vem do cadastro de usuários do Bitrix quando o nome bate. Confira antes de enviar.</div></div>' +
      '<div class="field" style="align-self:end"><button class="primary" type="button" id="trmGerar">Gerar termo e link de assinatura</button></div>' +
    "</div>" +
    '<div class="trm-feito" id="trmFeito" hidden></div>' +
    '<div class="hint" id="trmAviso" role="status"></div>' +
    '<div class="trm-cab"><b>Termos enviados</b><button type="button" class="mini" id="trmAtualizar">atualizar</button></div>' +
    '<ul class="trm-lista" id="trmLista"></ul>';
  return d;
}
function trmMontar(it){
  TRM.item = it;
  var caixa = $("invNovo"), ref = caixa && caixa.querySelector(".anx-bloco");
  if(!caixa) return;
  var velho = $("trmBloco"); if(velho) velho.remove();
  var bloco = trmBloco(it);
  caixa.insertBefore(bloco, ref || $("invNovoAviso"));
  $("trmPessoa").value = it.usuario || "";
  var aviso = function(t, ruim){ var a = $("trmAviso"); a.textContent = t || ""; a.style.color = ruim ? "var(--crit)" : ""; };
  var buscarEmail = function(){
    var nome = $("trmPessoa").value.trim(), alvo = it.id;
    if(!nome) return;
    trmEmailDe(nome).then(function(e){
      if(!TRM.item || TRM.item.id !== alvo || $("trmPessoa").value.trim() !== nome) return;
      if(e){ $("trmEmail").value = e; $("trmEmailDica").textContent = "E-mail do cadastro de usuários do Bitrix. Confira antes de enviar."; }
      else $("trmEmailDica").textContent = "Não achei esse nome no cadastro de usuários do Bitrix. Digite o e-mail.";
    });
  };
  $("trmPessoa").addEventListener("change", buscarEmail);
  buscarEmail();
  trmModelos().then(function(ms){
    var s = $("trmModelo"); if(!s) return;
    s.innerHTML = '<option value="">Escolha o modelo</option>' + ms.map(function(m){ return '<option value="' + m.id + '">' + esc(m.nome) + "</option>"; }).join("");
    s.value = trmSugerir(it);
  }, function(e){ var s = $("trmModelo"); if(s) s.innerHTML = '<option value="">Não consegui ler os modelos</option>'; aviso("O Bitrix não listou os modelos de termo: " + e.message, true); });
  $("trmGerar").addEventListener("click", function(){
    var b = this, modelo = $("trmModelo").value, nome = $("trmPessoa").value.trim(), email = $("trmEmail").value.trim();
    if(!modelo){ aviso("Escolha o modelo do termo.", true); return; }
    if(nome.split(/\s+/).length < 2){ aviso("Diga o nome completo de quem vai assinar.", true); return; }
    if(!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)){ aviso("Confira o e-mail.", true); return; }
    var ops = $("trmModelo").options, nomeModelo = ops[$("trmModelo").selectedIndex] ? ops[$("trmModelo").selectedIndex].textContent : "";
    b.disabled = true; b.textContent = "Gerando no Bitrix…"; aviso("");
    acPedir({acao: "termo.criar", item: Number(it.id), modelo: Number(modelo), modeloNome: nomeModelo, nome: nome, email: email,
             titulo: invNome(it) + (it.serie ? " (S/N " + it.serie + ")" : "")}).then(function(j){
      var lembr = load(TRM_MODELO_K, {}) || {}; lembr[semAcento(it.tipo || "")] = modelo; save(TRM_MODELO_K, lembr);
      var t = {id: 0, token: j.token, pessoa_nome: nome, pessoa_email: email.toLowerCase(), titulo: invNome(it)};
      var f = $("trmFeito");
      f.hidden = false;
      f.innerHTML = "<div><b>" + esc(j.doc_titulo || "Termo") + "</b> gerado. O link vale por " + (j.expira_dias || 30) + " dias; a pessoa assina no gov.br e devolve por ele.</div>" +
        '<div class="trm-link">' + esc(trmLink(j.token)) + "</div>" +
        '<div class="lote-topo" style="margin:8px 0 0"><button class="primary" type="button" id="trmMandar">Abrir e-mail no Outlook</button>' +
        '<button class="ghost" type="button" id="trmCopiar">Copiar link</button></div>';
      $("trmMandar").addEventListener("click", function(){ trmAbrirEmail(t, it); });
      $("trmCopiar").addEventListener("click", function(){ trmCopiar(trmLink(j.token)); });
      trmCarregarLista(it.id);
    }, function(e){ aviso("Não consegui gerar o termo: " + e.message, true); }).then(function(){ b.disabled = false; b.textContent = "Gerar termo e link de assinatura"; });
  });
  $("trmAtualizar").addEventListener("click", function(){ trmCarregarLista(it.id); });
  $("trmLista").addEventListener("click", function(e){
    var g = function(n){ return e.target.getAttribute && e.target.getAttribute(n); };
    var t = trmAchar(g("data-trm-mail") || g("data-trm-copia") || g("data-trm-cancela") || g("data-trm-anexa") || g("data-trm-ver") || g("data-trm-via"));
    if(!t) return;
    if(g("data-trm-ver")) trmVer(t, e.target);
    else if(g("data-trm-via")) trmAbrirEmail(t, it, true);
    else if(g("data-trm-mail")) trmAbrirEmail(t, it);
    else if(g("data-trm-copia")) trmCopiar(trmLink(t.token));
    else if(g("data-trm-cancela")){
      if(e.target.getAttribute("data-certeza") !== "1"){ e.target.setAttribute("data-certeza", "1"); e.target.textContent = "cancelar mesmo?"; return; }
      acPedir({acao: "termo.cancelar", id: t.id}).then(function(){ trmCarregarLista(it.id); }, function(er){ aviso(er.message, true); });
    } else if(g("data-trm-anexa")){
      e.target.disabled = true; e.target.textContent = "anexando…";
      acPedir({acao: "termo.reanexar", id: t.id}).then(function(){ toast("Termo anexado ao equipamento."); trmCarregarLista(it.id); },
        function(er){ aviso("Não consegui anexar: " + er.message, true); trmCarregarLista(it.id); });
    }
  });
  trmPintarLista();
  trmCarregarLista(it.id);
}

(function espera(n){
  if(!($("invNovo") && typeof invNovoAbrir === "function" && typeof anxParque !== "undefined" && anxParque)){
    if(n < 240) setTimeout(function(){ espera(n + 1); }, 150);
    return;
  }
  if(!SERVIDOR.url) return;
  var abrir = invNovoAbrir;
  invNovoAbrir = function(){
    var r = abrir.apply(this, arguments);
    if(invEditando) trmMontar(invEditando); else { TRM.item = null; var v = $("trmBloco"); if(v) v.remove(); }
    return r;
  };
  var s = document.createElement("style");
  s.textContent = ".trm-bloco{margin-top:14px;padding-top:12px;border-top:1px solid var(--line)}" +
    ".trm-feito{margin:10px 0 0;padding:12px 14px;border:1px solid var(--good);border-radius:var(--r-tile, 12px);background:var(--surface-2)}" +
    ".trm-link{font-family:ui-monospace,Consolas,monospace;font-size:.78rem;word-break:break-all;color:var(--muted);margin-top:4px}" +
    ".trm-cab{display:flex;align-items:center;gap:10px;margin:14px 0 6px}" +
    ".trm-atalhos{display:flex;flex-wrap:wrap;gap:14px;margin:0 0 10px;font-size:.84rem}.trm-atalhos a{color:var(--accent);font-weight:600}.trm-l2 a.mini{text-decoration:none;display:inline-flex;align-items:center}" +
    ".trm-lista{list-style:none;margin:0;padding:0;display:flex;flex-direction:column;gap:6px}" +
    ".trm-lista li{padding:8px 10px;border:1px solid var(--line);border-radius:10px;background:var(--surface)}" +
    ".trm-l1{font-size:.84rem}.trm-mail{color:var(--muted);font-size:.78rem}" +
    ".trm-l2{display:flex;flex-wrap:wrap;align-items:center;gap:6px;margin-top:5px}.trm-l2 .tag{font-size:.7rem}";
  document.head.appendChild(s);
})(0);
