"use strict";
/* ---------------- v49: Parque separado por tipo de equipamento ----------------
   1. Barra no topo da aba Parque: Todos | Notebooks | Celulares | Desktops…
      (uma por opção do campo "Tipo de Equipamento" que tenha algum item). A
      escolha vale para os quadros, a lista, o Kanban e as etiquetas, e fica
      lembrada neste navegador. Mostra quantos e quantas garantias vencidas.
   2. "Tipo a conferir": aparelho com cara de celular cadastrado como notebook
      (ou o contrário), pelo modelo. Só aponta; corrigir é no editar.
   3. Correção: quando a leitura das opções do inventário falhava na abertura da
      página (o Bitrix recusa quando chegam pedidos demais de uma vez), a aba
      mostrava o número da opção ("21825", "21833 · Samsung…") no lugar do nome.
      Agora tenta de novo e troca os números pelos nomes. */

K.parqueSeg = "ctip.parqueSeg";
var SG = {conferir: false};
var SG_CEL = /\b(sm-[a-z]\d|galaxy|iphone|moto\s?[a-z]?\d|motorola|redmi|xiaomi|poco|celular|smartphone|zenfone|realme)/i;
var SG_NOTE = /(notebook|laptop|inspiron|latitude|vostro|ideapad|thinkpad|thinkbook|vivobook|zenbook|aspire|nitro|elitebook|probook|macbook|xps|v14|v15|300e|ultrabook|chromebook)/i;

/* ---------- rótulos das opções (nome em vez de número) ---------- */
function sgRotulosOk(){
  return Object.keys(INV.enums[INV_C.tipo] || {}).length > 0 && Object.keys(INV.enums[INV_C.status] || {}).length > 0;
}
function sgBuscarRotulos(n){
  return bitrixCall("crm.item.fields", {entityTypeId: INV_TIPO}).then(function(j){
    var fs = (j && j.result && j.result.fields) ? j.result.fields : {};
    Object.keys(fs).forEach(function(cid){
      var d = fs[cid] || {};
      INV.meta[cid] = {titulo: d.formLabel || d.listLabel || d.title || cid, obrig: !!d.isRequired, multi: !!d.isMultiple};
      if(d.type === "enumeration" && d.items){
        var m = {};
        d.items.forEach(function(i){ m[i.ID] = i.VALUE; });
        INV.enums[cid] = m;
      }
    });
    if(!sgRotulosOk()) throw new Error("o Bitrix não mandou as opções");
  }).catch(function(e){
    if(n >= 3) throw e;
    return new Promise(function(r){ setTimeout(r, 1500 * (n + 1) * (n + 1)); }).then(function(){ return sgBuscarRotulos(n + 1); });
  });
}
function sgRenomear(){
  if(!INV.itens) return;
  INV.itens = INV.itens.map(function(it){ return it.cru ? invNormalizar(it.cru) : it; });
}
var sgCarregarOrig = invCarregar;
invCarregar = function(){
  return sgCarregarOrig.apply(this, arguments).then(function(itens){
    if(sgRotulosOk()) return itens;
    return sgBuscarRotulos(0).then(function(){ sgRenomear(); return INV.itens; }, function(){ return itens; });
  });
};

/* ---------- segmentos ---------- */
function sgPlural(s){ return /[rlz]$/i.test(s) ? s + "es" : (/s$/i.test(s) ? s : s + "s"); }
function sgAtual(){ var v = load(K.parqueSeg, ""); return typeof v === "string" ? v : ""; }
function sgSuspeito(it){
  var t = [it.marca, it.modelo, it.titulo].join(" ");
  var cel = SG_CEL.test(t), note = SG_NOTE.test(t);
  if(/celular/i.test(it.tipo || "")) return note && !cel;
  if(/notebook|desktop|monitor/i.test(it.tipo || "")) return cel && !note;
  return false;
}
function sgOpcoes(){
  /* na ordem do portal; tipo que só existe nos itens (texto antigo) vem depois */
  var ordem = [], m = INV.enums[INV_C.tipo] || {};
  Object.keys(m).forEach(function(id){ ordem.push(m[id]); });
  (INV.itens || []).forEach(function(it){ var t = it.tipo || ""; if(ordem.indexOf(t) === -1) ordem.push(t); });
  return ordem;
}
var sgListaOrig = invLista;
invLista = function(){
  var seg = sgAtual();
  return sgListaOrig.apply(this, arguments).filter(function(it){
    if(seg && (seg === "__sem" ? it.tipo : it.tipo !== seg)) return false;
    if(SG.conferir && !sgSuspeito(it)) return false;
    return true;
  });
};
function sgPintarBarra(){
  var b = $("sgBarra"); if(!b) return;
  if(!INV.itens){ b.hidden = true; return; }
  b.hidden = false;
  var seg = sgAtual(), todos = INV.itens;
  var venc = function(l){ return l.filter(function(it){ return !invInativo(it) && invGarantia(it).chave === "vencida"; }).length; };
  var botao = function(valor, nome, l){
    var v = venc(l);
    return '<button type="button" class="sg-seg' + (seg === valor ? " on" : "") + '" data-sg="' + esc(valor) + '" aria-pressed="' + (seg === valor) + '">' +
      '<span class="sg-nome">' + esc(nome) + '</span><b>' + l.length + "</b>" +
      (v ? '<span class="sg-venc" title="' + v + " garantia" + (v === 1 ? "" : "s") + ' vencida' + (v === 1 ? "" : "s") + '">' + v + "</span>" : "") + "</button>";
  };
  var h = botao("", "Todos", todos);
  sgOpcoes().forEach(function(t){
    var l = todos.filter(function(it){ return (it.tipo || "") === t; });
    if(!l.length) return;
    h += t ? botao(t, sgPlural(t), l) : botao("__sem", "Sem tipo", l);
  });
  var susp = todos.filter(sgSuspeito);
  if(susp.length || SG.conferir){
    h += '<button type="button" class="sg-conferir' + (SG.conferir ? " on" : "") + '" id="sgConferir" title="Pelo modelo, parecem celular cadastrado como notebook (ou o contrário). Clique para ver; corrija no editar.">' +
      susp.length + " com tipo a conferir</button>";
  }
  b.innerHTML = h;
  /* o seletor de tipo virou esta barra */
  var ft = $("invFTipo"); if(ft){ ft.hidden = true; ft.value = ""; }
  invFiltro.tipo = "";
}
function sgDepoisDoParque(){
  var st = $("invStatus");
  if(st && INV.itens && INV.quando){
    var seg = sgAtual();
    st.textContent = INV.itens.length + " equipamentos lidos às " + INV.quando.toLocaleTimeString("pt-BR", {hour: "2-digit", minute: "2-digit"}) + "." +
      (seg ? " Mostrando " + (seg === "__sem" ? "os sem tipo" : sgPlural(seg).toLowerCase()) + "." : "");
  }
  if(INV.itens && !sgRotulosOk() && !SG.buscando){
    SG.buscando = true;
    sgBuscarRotulos(0).then(function(){ SG.buscando = false; sgRenomear(); invTudo(); }, function(){ SG.buscando = false; });
  }
}
(function espera(n){
  if(!($("invResumo") && $("ikVista") && typeof ikPintar === "function")){
    if(n < 200) setTimeout(function(){ espera(n + 1); }, 150);
    return;
  }
  var barra = document.createElement("div");
  barra.id = "sgBarra"; barra.className = "sg-barra"; barra.setAttribute("role", "group"); barra.setAttribute("aria-label", "Tipo de equipamento");
  barra.hidden = true;
  $("invResumo").parentNode.insertBefore(barra, $("invResumo"));
  barra.addEventListener("click", function(e){
    var c = e.target.closest ? e.target.closest("button") : null;
    if(!c) return;
    if(c.id === "sgConferir"){ SG.conferir = !SG.conferir; }
    else { save(K.parqueSeg, c.getAttribute("data-sg") || ""); }
    invMarcados = {};
    invPintarParque();
  });
  /* quadros e contagens do segmento: o desenho do Parque olha só os itens dele */
  var orig = invPintarParque;
  invPintarParque = function(){
    var seg = sgAtual(), todos = INV.itens;
    if(todos && seg && !todos.some(function(it){ return seg === "__sem" ? !it.tipo : it.tipo === seg; })){ save(K.parqueSeg, ""); seg = ""; }
    sgPintarBarra();
    if(!todos || (!seg && !SG.conferir)) { orig.apply(this, arguments); sgDepoisDoParque(); return; }
    INV.itens = todos.filter(function(it){
      return (!seg || (seg === "__sem" ? !it.tipo : it.tipo === seg)) && (!SG.conferir || sgSuspeito(it));
    });
    try { orig.apply(this, arguments); } finally { INV.itens = todos; }
    sgDepoisDoParque();
  };
  var s = document.createElement("style");
  s.textContent =
    ".sg-barra{display:flex;flex-wrap:wrap;gap:8px;margin:0 0 14px}.sg-barra[hidden]{display:none}" +
    ".sg-seg{display:inline-flex;align-items:center;gap:9px;padding:9px 16px;border-radius:999px;border:1px solid var(--line);" +
      "background:var(--surface);color:var(--text);font:inherit;font-size:.86rem;cursor:pointer;box-shadow:var(--sombra-leve, none)}" +
    ".sg-seg b{font-size:1.05rem;font-variant-numeric:tabular-nums}" +
    ".sg-seg:hover{border-color:var(--laranja)}" +
    ".sg-seg.on{background:var(--laranja);border-color:var(--laranja);color:#fff}" +
    ".sg-venc{background:var(--crit);color:#fff;border-radius:999px;font-size:.7rem;font-weight:700;padding:1px 7px}" +
    ".sg-seg.on .sg-venc{background:#fff;color:var(--crit)}" +
    ".sg-conferir{padding:9px 14px;border-radius:999px;border:1px dashed var(--warn);background:transparent;color:var(--warn);font:inherit;font-size:.82rem;cursor:pointer}" +
    ".sg-conferir.on{background:var(--warn);color:#111}";
  document.head.appendChild(s);
  /* lista que já tinha chegado com números no lugar dos nomes */
  if(INV.itens && !sgRotulosOk()) sgDepoisDoParque();
  invPintarParque();
})(0);
