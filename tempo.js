"use strict";
/* ---------------- v47: tempo de atendimento + revisão da resolução ----------------
   Tempo de atendimento conta sozinho: são as horas úteis (jornada, intervalo e
   feriados, como o SLA) em que o chamado ficou numa etapa "Em atendimento",
   pelo histórico de etapas do Bitrix (crm.stagehistory.list, só leitura). Pausa
   e aguardando terceiros não contam. Esqueceu de mover a etapa ou de pausar?
   Na ficha dá para ajustar o total à mão, com motivo; o ajuste fica no servidor
   (tabela tempo_ajuste) e vale para a equipe toda. "Voltar ao automático" apaga.

   Aparece na lista do painel (coluna Atendimento), no kanban, na ficha, num
   bloco novo do Dashboard (horas por técnico e por categoria no período) e no
   CSV do relatório (tempo_trabalhado_min).

   Revisão da resolução: botão "Revisar texto com IA" abaixo da Resolução. A IA
   (a mesma da Cloudflare, cota grátis) devolve o texto corrigido; nada muda
   sem o clique em "Usar este texto", e nada grava sem o Salvar.
   Carregado pelo boot.js depois do audio.js. */
var TEMPO_HIST_K = "ctip.tempoHist", TEMPO_PERIODO_K = "ctip.tempoPeriodo";
var tempoHist = load(TEMPO_HIST_K, null) || {ultimo: 0, por: {}};
var tempoAjustes = {};          /* chamado -> {minutos, motivo, quem_nome, em} */
var tempoAjustesLidos = false;
var tempoCargaHist = null;

/* ---------- histórico de etapas (incremental) ---------- */
function tempoEhAtend(stageId){
  var e = etapasBitrix[stageId], n = e ? e.nome : String(stageId || "");
  return /em atendimento|em andamento/i.test(n) && !/pausa|aguardando/i.test(n);
}
function tempoLerHist(){
  if(tempoCargaHist) return tempoCargaHist;
  if(typeof bitrixCall !== "function" || !load(K.wh, "")) return Promise.resolve(false);
  var novos = [], ultimo = Number(tempoHist.ultimo) || 0;
  var desde = new Date(Date.now() - 150 * 86400000).toISOString();
  var pag = function(start){
    return bitrixCall("crm.stagehistory.list", {
      entityTypeId: B.tipo, order: {ID: "ASC"}, start: start,
      filter: ultimo ? {">ID": ultimo} : {">=CREATED_TIME": desde},
      select: ["ID", "OWNER_ID", "CREATED_TIME", "STAGE_ID"]
    }).then(function(j){
      var itens = (j.result && j.result.items) ? j.result.items : (Array.isArray(j.result) ? j.result : []);
      novos = novos.concat(itens);
      if(j.next && itens.length && novos.length < 6000) return pag(j.next);
    });
  };
  tempoCargaHist = pag(0).then(function(){
    var por = tempoHist.por || {}, mudou = false;
    novos.forEach(function(h){
      var id = Number(h.ID) || 0;
      if(id && id <= ultimo) return;
      var o = String(h.OWNER_ID);
      (por[o] = por[o] || []).push([h.CREATED_TIME, h.STAGE_ID, id]);
      if(id > tempoHist.ultimo) tempoHist.ultimo = id;
      mudou = true;
    });
    /* guarda só o que interessa: chamados com movimento nos últimos 200 dias */
    var corte = Date.now() - 200 * 86400000;
    Object.keys(por).forEach(function(o){
      var l = por[o]; if(!l.length || new Date(l[l.length - 1][0]).getTime() < corte){ delete por[o]; mudou = true; }
    });
    tempoHist.por = por; tempoHist.em = Date.now();
    if(mudou) save(TEMPO_HIST_K, tempoHist);
    return mudou;
  }, function(){ return false; });
  tempoCargaHist.then(function(){ tempoCargaHist = null; });
  return tempoCargaHist;
}
function tempoLerAjustes(){
  if(!SERVIDOR.url || typeof acPedir !== "function" || typeof acEu === "undefined" || !acEu) return Promise.resolve(false);
  return acPedir({acao: "tempo.listar"}).then(function(j){
    var m = {};
    (j.linhas || []).forEach(function(l){ m[String(l.chamado)] = l; });
    tempoAjustes = m; tempoAjustesLidos = true;
    return true;
  }, function(){ return false; });
}

/* ---------- a conta ---------- */
/* períodos em "Em atendimento": [[início, fim], ...] */
function tempoIntervalos(c){
  var h = (tempoHist.por[String(c.id)] || []).slice().sort(function(a, b){ return new Date(a[0]) - new Date(b[0]); });
  var agora = new Date(), r = [];
  for(var i = 0; i < h.length; i++){
    if(!tempoEhAtend(h[i][1])) continue;
    var ini = new Date(h[i][0]), fim;
    if(h[i + 1]) fim = new Date(h[i + 1][0]);
    else fim = emAtendimento(c) ? agora : (c.movido ? new Date(c.movido) : agora);
    if(fim > ini) r.push([ini, fim]);
  }
  /* sem histórico (chamado anterior aos 150 dias lidos): o que dá para saber é
     desde quando ele está em atendimento agora */
  if(!h.length && emAtendimento(c) && c.movido) r.push([new Date(c.movido), agora]);
  return r;
}
function tempoAutoMin(c, pIni, pFim){
  return Math.round(tempoIntervalos(c).reduce(function(t, it){
    var a = pIni && it[0] < pIni ? pIni : it[0], b = pFim && it[1] > pFim ? pFim : it[1];
    return b > a ? t + horasUteis(a, b) * 60 : t;
  }, 0));
}
function tempoAjuste(c){ return tempoAjustes[String(c.id)] || null; }
function tempoMin(c){
  var a = tempoAjuste(c);
  return a ? Number(a.minutos) || 0 : tempoAutoMin(c);
}
function tempoFmt(m){
  if(m === null || m === undefined) return "—";
  m = Math.round(m);
  if(!m) return "0min";
  var h = Math.floor(m / 60), r = m % 60;
  return (h ? h + "h" : "") + (r ? (h ? " " : "") + r + "min" : "");
}
/* o CSV do relatório já pedia minutosTrabalhados (antes, só o cronômetro deste
   navegador): passa a ser o tempo de atendimento, e o cronômetro vale só onde
   não há nada do Bitrix */
var tempoCronoOrig = typeof minutosTrabalhados === "function" ? minutosTrabalhados : null;
minutosTrabalhados = function(id){
  var c = (chamados || []).filter(function(x){ return String(x.id) === String(id); })[0];
  var m = c && c.origem === "bitrix" ? tempoMin(c) : 0;
  return m || (tempoCronoOrig ? tempoCronoOrig(id) : 0);
};

/* ---------- lista e kanban ---------- */
function tempoPintarLista(){
  var linhas = document.querySelectorAll("tr[data-id]");
  if(!linhas.length) return;
  var tabela = linhas[0].closest("table"), cab = tabela && tabela.querySelector("thead tr");
  if(cab && !cab.querySelector(".th-tempo")){
    var th = document.createElement("th"); th.className = "num th-tempo"; th.textContent = "Atendimento";
    th.title = "Horas úteis em \"Em atendimento\" (ou o ajuste feito na ficha)";
    cab.insertBefore(th, cab.children[10] || null);
  }
  Array.prototype.forEach.call(linhas, function(tr){
    if(tr.querySelector(".td-tempo")) return;
    var c = chamados.filter(function(x){ return String(x.id) === tr.dataset.id; })[0];
    if(!c) return;
    var td = document.createElement("td"); td.className = "num td-tempo";
    if(c.origem === "bitrix"){
      var a = tempoAjuste(c);
      td.innerHTML = esc(tempoFmt(tempoMin(c))) + (a ? ' <span class="tempo-aj" title="Ajustado à mão' + (a.motivo ? ": " + esc(a.motivo) : "") + '">✎</span>' : "");
    } else td.textContent = "—";
    tr.insertBefore(td, tr.children[10] || null);
  });
}
function tempoPintarKanban(){
  Array.prototype.forEach.call(document.querySelectorAll(".kb-card[data-id]"), function(card){
    if(card.querySelector(".kb-tempo")) return;
    var c = chamados.filter(function(x){ return String(x.id) === card.dataset.id; })[0];
    if(!c || c.origem !== "bitrix") return;
    var m = tempoMin(c); if(!m) return;
    var d = document.createElement("div"); d.className = "kb-tempo";
    d.textContent = "⏱ " + tempoFmt(m) + (tempoAjuste(c) ? " ✎" : "");
    card.appendChild(d);
  });
}

/* ---------- dashboard: horas de atendimento ---------- */
function tempoPeriodo(){
  var v = load(TEMPO_PERIODO_K, "7") || "7", agora = new Date(), ini;
  if(v === "mes"){ ini = new Date(agora.getFullYear(), agora.getMonth(), 1); }
  else if(v === "mesant"){ ini = new Date(agora.getFullYear(), agora.getMonth() - 1, 1); agora = new Date(agora.getFullYear(), agora.getMonth(), 1); }
  else { ini = new Date(); ini.setHours(0, 0, 0, 0); ini.setDate(ini.getDate() - (Number(v) - 1)); }
  return {v: v, ini: ini, fim: agora};
}
function tempoMinNoPeriodo(c, p){
  var a = tempoAjuste(c);
  if(!a) return tempoAutoMin(c, p.ini, p.fim);
  /* ajuste à mão não tem horário: conta inteiro no dia da última movimentação */
  var quando = new Date(c.movido || c.atualizado || c.aberto);
  return quando >= p.ini && quando <= p.fim ? Number(a.minutos) || 0 : 0;
}
function tempoPintarDash(){
  var dash = $("sub-dash"); if(!dash) return;
  var box = $("dashTempo");
  if(!box){
    box = document.createElement("div"); box.id = "dashTempo"; box.className = "bloco tempo-dash";
    var grade = dash.querySelector(".dash-grid");
    if(grade) grade.parentNode.insertBefore(box, grade); else dash.appendChild(box);
    box.addEventListener("change", function(e){
      if(e.target.id === "tempoPer"){ save(TEMPO_PERIODO_K, e.target.value); tempoPintarDash(); }
    });
  }
  var p = tempoPeriodo();
  var lista = chamados.filter(function(c){ return c.origem === "bitrix" && passaFiltros(c, true); });
  var linhas = lista.map(function(c){ return {c: c, m: tempoMinNoPeriodo(c, p)}; }).filter(function(x){ return x.m > 0; });
  var total = linhas.reduce(function(t, x){ return t + x.m; }, 0);
  var concl = linhas.filter(function(x){ return fechado(x.c); });
  var media = concl.length ? concl.reduce(function(t, x){ return t + tempoMin(x.c); }, 0) / concl.length : null;
  var ajust = linhas.filter(function(x){ return tempoAjuste(x.c); }).length;
  var grupo = function(fn){
    var g = {};
    linhas.forEach(function(x){ var k = fn(x.c) || "—"; g[k] = (g[k] || 0) + x.m; });
    var ks = Object.keys(g).sort(function(a, b){ return g[b] - g[a]; }), maior = ks.length ? g[ks[0]] : 0;
    return ks.length ? ks.slice(0, 8).map(function(k){
      return '<li><span class="bl" title="' + esc(k) + '">' + esc(k) + '</span><span class="bw"><span class="bar" style="width:' +
        Math.max(3, Math.round(g[k] / maior * 100)) + '%"><span class="seg tempo" style="width:100%"></span></span></span><span class="bn bn-largo">' + esc(tempoFmt(g[k])) + "</span></li>";
    }).join("") : '<div class="vazio-mini">Nenhum tempo de atendimento no período.</div>';
  };
  var opc = [["7", "Últimos 7 dias"], ["30", "Últimos 30 dias"], ["mes", "Este mês"], ["mesant", "Mês passado"]];
  box.innerHTML =
    '<div class="tempo-cab"><h3>Horas de atendimento</h3><select id="tempoPer">' +
    opc.map(function(o){ return '<option value="' + o[0] + '"' + (o[0] === p.v ? " selected" : "") + ">" + o[1] + "</option>"; }).join("") +
    "</select></div>" +
    '<div class="tempo-kpis">' +
      '<div class="tk"><span>Horas trabalhadas</span><b>' + esc(tempoFmt(total)) + "</b></div>" +
      '<div class="tk"><span>Chamados atendidos</span><b>' + linhas.length + "</b></div>" +
      '<div class="tk"><span>Média por chamado concluído</span><b>' + esc(media === null ? "—" : tempoFmt(media)) + "</b></div>" +
      '<div class="tk"><span>Com ajuste à mão</span><b>' + ajust + "</b></div>" +
    "</div>" +
    '<div class="tempo-grupos"><div><h4>Por técnico</h4><ul class="barras">' + grupo(function(c){ return labelUsuario(c.responsavelId); }) + "</ul></div>" +
    '<div><h4>Por categoria</h4><ul class="barras">' + grupo(function(c){ return c.categoria; }) + "</ul></div></div>" +
    '<div class="hint">Horas úteis (jornada, intervalo e feriados) em que o chamado ficou em "Em atendimento", pelo histórico de etapas do Bitrix; ' +
    "pausa e aguardando terceiros não contam. Chamado ajustado à mão conta o ajuste. O técnico é o responsável atual. Respeita os filtros acima." +
    (tempoAjustesLidos || !SERVIDOR.url ? "" : " Ajustes ainda carregando.") + "</div>";
}
aposPainel.push(function(){ tempoPintarLista(); tempoPintarKanban(); tempoPintarDash(); });

/* ---------- ficha: ver e ajustar ---------- */
(function(){
  var crono = $("cardCrono"); if(!crono) return;
  var b = document.createElement("div");
  b.className = "bloco"; b.id = "cardTempo"; b.hidden = true;
  b.innerHTML = '<h3>Tempo de atendimento</h3>' +
    '<div class="tempo-total" id="tempoTotal">—</div>' +
    '<div class="hint" id="tempoOrigem"></div>' +
    '<details id="tempoEditar"><summary>Ajustar à mão</summary>' +
      '<div class="tempo-form"><input type="text" inputmode="numeric" id="tempoH" placeholder="h" aria-label="horas"><span>h</span>' +
      '<input type="text" inputmode="numeric" id="tempoM" placeholder="min" aria-label="minutos"><span>min</span></div>' +
      '<input type="text" id="tempoMotivo" placeholder="Motivo (ex.: esqueci de pausar no almoço)" maxlength="200">' +
      '<div class="tempo-acoes"><button class="primary" type="button" id="tempoSalvar">Salvar ajuste</button>' +
      '<button class="ghost" type="button" id="tempoCrono" hidden></button>' +
      '<button class="ghost" type="button" id="tempoAuto" hidden>Voltar ao automático</button></div>' +
      '<div class="hint" id="tempoAviso"></div></details>';
  crono.parentNode.insertBefore(b, crono);
  var atual = function(){
    var id = $("dChamado") && $("dChamado").value;
    return chamados.filter(function(x){ return String(x.id) === String(id); })[0] || null;
  };
  $("tempoSalvar").addEventListener("click", function(){
    var c = atual(); if(!c) return;
    var h = parseInt($("tempoH").value || "0", 10), m = parseInt($("tempoM").value || "0", 10);
    if(isNaN(h) || isNaN(m) || h < 0 || m < 0 || m > 59 * 100){ $("tempoAviso").textContent = "Horas e minutos em números."; return; }
    var total = h * 60 + m;
    if(total > 100000){ $("tempoAviso").textContent = "Tempo grande demais."; return; }
    if(!$("tempoMotivo").value.trim()){ $("tempoAviso").textContent = "Diga o motivo do ajuste: fica registrado para a equipe."; $("tempoMotivo").focus(); return; }
    tempoDefinir(c, total, $("tempoMotivo").value.trim());
  });
  $("tempoAuto").addEventListener("click", function(){ var c = atual(); if(c) tempoDefinir(c, null, ""); });
  $("tempoCrono").addEventListener("click", function(){
    var c = atual(); if(!c || !tempoCronoOrig) return;
    var m = tempoCronoOrig(c.id);
    $("tempoH").value = Math.floor(m / 60); $("tempoM").value = m % 60;
    if(!$("tempoMotivo").value.trim()) $("tempoMotivo").value = "pelo cronômetro da ficha";
  });
})();
function tempoDefinir(c, minutos, motivo){
  if(!SERVIDOR.url || typeof acPedir !== "function"){ $("tempoAviso").textContent = "O ajuste precisa do servidor (login)."; return; }
  $("tempoAviso").textContent = "Gravando…";
  acPedir({acao: "tempo.definir", chamado: Number(c.id), minutos: minutos, motivo: motivo}).then(function(){
    if(minutos === null) delete tempoAjustes[String(c.id)];
    else tempoAjustes[String(c.id)] = {chamado: Number(c.id), minutos: minutos, motivo: motivo, quem_nome: (acEu && acEu.nome) || "", em: new Date().toISOString()};
    $("tempoAviso").textContent = minutos === null ? "Voltou ao automático." : "Ajuste gravado.";
    tempoPintarFicha(); renderPainel();
  }, function(e){ $("tempoAviso").textContent = "Não gravou: " + ((e && e.message) || "erro"); });
}
function tempoPintarFicha(){
  var card = $("cardTempo"); if(!card) return;
  var c = itemAtual && itemAtual.origem !== "local" ? chamados.filter(function(x){ return String(x.id) === String(itemAtual.id); })[0] : null;
  card.hidden = !c;
  if(!c) return;
  var a = tempoAjuste(c), auto = tempoAutoMin(c), n = tempoIntervalos(c).length;
  $("tempoTotal").textContent = tempoFmt(a ? a.minutos : auto);
  $("tempoOrigem").innerHTML = a
    ? "Ajustado à mão" + (a.quem_nome ? " por " + esc(a.quem_nome) : "") + (a.em ? " em " + esc(dataHora(a.em)) : "") +
      (a.motivo ? ": " + esc(a.motivo) : "") + ". Automático seria " + esc(tempoFmt(auto)) + "."
    : (n ? "Automático: " + n + (n === 1 ? " período" : " períodos") + " em \"Em atendimento\", em horas úteis." +
          (emAtendimento(c) ? " Ainda contando." : "")
         : "Automático: o chamado ainda não passou por \"Em atendimento\".");
  $("tempoAuto").hidden = !a;
  var m = a ? Number(a.minutos) : auto;
  $("tempoH").value = Math.floor(m / 60); $("tempoM").value = m % 60;
  $("tempoMotivo").value = a ? (a.motivo || "") : "";
  var cr = tempoCronoOrig ? tempoCronoOrig(c.id) : 0;
  $("tempoCrono").hidden = !cr; $("tempoCrono").textContent = "Usar o cronômetro (" + tempoFmt(cr) + ")";
  $("tempoAviso").textContent = "";
}
var tempoPintarOrig = pintarChamado;
pintarChamado = function(){ tempoPintarOrig.apply(this, arguments); tempoPintarFicha(); };

/* ---------- a cada leitura do Bitrix, o histórico novo ---------- */
var tempoCarregarOrig = carregarChamados;
carregarChamados = function(){
  var r = tempoCarregarOrig.apply(this, arguments);
  Promise.resolve(r).then(function(){
    return Promise.all([tempoLerHist(), tempoAjustesLidos ? false : tempoLerAjustes()]);
  }).then(function(x){ if(x && (x[0] || x[1])){ renderPainel(); tempoPintarFicha(); } }, function(){});
  return r;
};
/* ajustes feitos por outra pessoa: relê de tempo em tempo */
setInterval(function(){ if(!document.hidden) tempoLerAjustes().then(function(ok){ if(ok) renderPainel(); }); }, 5 * 60000);
(function espera(k){
  if(typeof acEu !== "undefined" && acEu) return tempoLerAjustes().then(function(ok){ if(ok) renderPainel(); });
  if(k < 60) setTimeout(function(){ espera(k + 1); }, 1000);
})(0);

/* ---------- revisar o texto da resolução com IA ---------- */
(function(){
  var ta = $("dResolucao"); if(!ta) return;
  var w = document.createElement("div"); w.className = "rev-ia";
  w.innerHTML = '<button class="ghost" type="button" id="revBtn">Revisar texto com IA</button>' +
    '<div class="rev-box" id="revBox" hidden><div class="rev-tit">Sugestão da IA</div><div class="rev-txt" id="revTxt"></div>' +
    '<div class="rev-acoes"><button class="primary" type="button" id="revUsar">Usar este texto</button>' +
    '<button class="ghost" type="button" id="revDescartar">Descartar</button></div></div>' +
    '<div class="hint" id="revAviso"></div>';
  var dica = ta.parentNode.querySelector(".hint");
  ta.parentNode.insertBefore(w, dica ? dica.nextSibling : ta.nextSibling);
  var fechar = function(){ $("revBox").hidden = true; $("revTxt").textContent = ""; };
  $("revBtn").addEventListener("click", function(){
    var t = ta.value.trim();
    if(!t){ $("revAviso").textContent = "Escreva a resolução primeiro."; ta.focus(); return; }
    if(!SERVIDOR.url || typeof acPedir !== "function"){ $("revAviso").textContent = "A revisão precisa do servidor (login)."; return; }
    var btn = this; btn.disabled = true; btn.textContent = "IA revisando…"; $("revAviso").textContent = ""; fechar();
    var tit = itemAtual && itemAtual.title ? String(itemAtual.title) : "";
    acPedir({acao: "ia.revisar", texto: t, titulo: tit}).then(function(j){
      if(j.uso && typeof capUsoPintar === "function") capUsoPintar(j.uso);
      var novo = String(j.texto || "").trim();
      if(!novo || novo === t){ $("revAviso").textContent = "A IA não achou nada para corrigir."; return; }
      $("revTxt").textContent = novo; $("revBox").hidden = false;
      $("revAviso").textContent = j.gasto && j.gasto.neurons ? "Gastou " + j.gasto.neurons + " da cota grátis." : "";
    }, function(e){ $("revAviso").textContent = "Não deu para revisar: " + ((e && e.message) || "erro"); })
      .then(function(){ btn.disabled = false; btn.textContent = "Revisar texto com IA"; });
  });
  $("revUsar").addEventListener("click", function(){
    ta.value = $("revTxt").textContent; fechar();
    ta.dispatchEvent(new Event("input", {bubbles: true}));
    $("revAviso").textContent = "Texto trocado. Clique em Salvar para gravar no Bitrix.";
  });
  $("revDescartar").addEventListener("click", function(){ fechar(); $("revAviso").textContent = ""; });
  /* outro chamado na ficha: a sugestão do anterior some */
  var pc = pintarChamado;
  pintarChamado = function(){ pc.apply(this, arguments); fechar(); if($("revAviso")) $("revAviso").textContent = ""; };
})();

if(chamados && chamados.length) renderPainel();
