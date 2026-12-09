"use strict";
/* ---------------- v48: várias conversas de uma vez ----------------
   Carregado pelo boot.js depois do tempo.js (precisa do captura.js).

   1. Botão novo do WhatsApp Web (versão 3). Clicado no web.whatsapp.com, abre
      um painel: marca-se os grupos (a escolha fica lembrada naquele navegador)
      e desde quando. Ele abre cada conversa, rola para cima até a data (ou até
      a última leitura da IA, que pergunta a esta aba) e manda tudo de uma vez.
      Continua sem servidor no meio: do WhatsApp Web direto para esta aba.
   2. A IA lê as conversas juntas: uma chamada só para até 12 conversas (ou
      ~100 mil caracteres), com as regras e as opções do portal uma vez só. O
      mesmo problema citado em dois grupos volta como um item, dizendo onde mais
      apareceu. A marca "até onde já leu" continua por conversa.
   Nada é criado sem conferir e clicar, como sempre. */

/* v63: pacotes menores (6 conversas, ~60 mil caracteres): com 12 a IA às vezes deixava conversas de fora */
var CAP_JUNTAS_K = "ctip.iaJuntas", CAP_JUNTAS_MAX = 60000, CAP_JUNTAS_N = 6;
function capJuntas(){ return load(CAP_JUNTAS_K, true) !== false; }

/* ---------- a IA lendo várias juntas ---------- */
function capJDono(p, pacote){
  var nomes = pacote.map(function(x){ return x.conv; });
  if(p.conversa && nomes.indexOf(p.conversa) !== -1) return p.conversa;
  /* sem nome que bata: a conversa em que essa pessoa escreveu */
  var q = String(p.quem || "").trim();
  var por = q ? nomes.filter(function(c){ return String(CAP_TXT[c] || "").indexOf(q) !== -1; }) : [];
  return por[0] || nomes[0];
}
/* o mesmo que a leitura de uma conversa faz com a resposta (captura.js, seção 7) */
function capJAplicar(conv, f, pedidos, modo){
  var regras = impCandidatos.filter(function(c){ return c.conversa === conv; });
  var primeiro = regras.reduce(function(m, c){ return c.quando && (!m || c.quando < m) ? c.quando : m; }, null);
  var novos = pedidos.map(function(p){
    var c = {quem: p.quem || conv, texto: p.titulo, quando: capIaData(p.quando, primeiro), conversa: conv,
             marcada: p.confianca >= 0.6, motivo: "", ia: p};
    if(fila.some(function(it){ return it.oque === c.texto && it.quem === c.quem; })){ c.marcada = false; c.motivo = "já está na fila"; }
    else if(p.confianca < 0.6) c.motivo = "a IA não tem certeza de que é pedido";
    return c;
  });
  var mesmo = function(a, b){ return a.quem === b.quem && a.quando && b.quando && Math.abs(a.quando - b.quando) <= 60000; };
  novos.forEach(function(c){
    if(c.motivo || !f.lido || !c.quando || c.quando.getTime() > f.lido.ate) return;
    if(fila.some(function(it){ return it.quem === c.quem && it.iso && Math.abs(new Date(it.iso) - c.quando) <= 60000; })){
      c.marcada = false; c.motivo = "já está na fila (a TI respondeu depois)";
    }
  });
  var ficam = modo === "tudo" ? [] : impCandidatos.filter(function(c){ return c.conversa === conv && c.ia && c.ia.fonte !== "regras" &&
    !novos.some(function(x){ return mesmo(c, x); }); });
  impCandidatos = impCandidatos.filter(function(c){ return c.conversa !== conv; }).concat(ficam, novos);
  impCandidatos.sort(function(a, b){ return (a.quando || 0) - (b.quando || 0); });
  CAP_IA_FEITO[conv] = CAP_TXT[conv].length;
  capIaMarcar(conv, f.msgs);
  return novos;
}
function capJEnviar(pacote, opcoes, modo){
  var nomes = pacote.map(function(x){ return x.conv; });
  capIa.rodando++; capIaPintarBotao();
  capIaStatusTexto(pacote.length > 1 ? "A IA está lendo " + pacote.length + " conversas juntas (" + nomes.join(", ") + ")…" : "A IA está lendo “" + nomes[0] + "”…");
  var corpo = {acao: "ia.interpretar", tecnicos: capIaTecnicos(), opcoes: opcoes};
  if(pacote.length > 1) corpo.conversas = pacote.map(function(x){ return {conversa: x.conv, texto: x.f.texto, contexto: x.f.contexto}; });
  else { corpo.conversa = nomes[0]; corpo.texto = pacote[0].f.texto; corpo.contexto = pacote[0].f.contexto; }
  acPedir(corpo).then(function(j){
    var por = {}, juntou = 0;
    nomes.forEach(function(c){ por[c] = []; });
    (j.pedidos || []).forEach(function(p){
      if(p.tambem_em && p.tambem_em.length){
        juntou++;
        p.descricao = (p.descricao ? p.descricao + " " : "") + "(Também citado em: " + p.tambem_em.join(", ") + ".)";
      }
      por[pacote.length > 1 ? capJDono(p, pacote) : nomes[0]].push(p);
    });
    var total = 0, abertos = 0, comPedido = 0, semPedido = [];
    /* v63: conversa que a IA deixou de fora da resposta não é marcada como lida: volta para uma leitura só dela */
    var faltaram = (j.faltaram || []).filter(function(c){ return nomes.indexOf(c) !== -1 && !(por[c] && por[c].length); });
    pacote.forEach(function(x){
      if(faltaram.indexOf(x.conv) !== -1) return;
      var novos = capJAplicar(x.conv, x.f, por[x.conv], modo);
      total += novos.length; if(novos.length) comPedido++; else semPedido.push(x.conv);
      abertos += novos.filter(function(c){ return c.ia.situacao !== "resolvido"; }).length;
    });
    if(faltaram.length) setTimeout(function(){
      /* a releitura não apaga os avisos de "nada novo" desta leva */
      var limpa = capIaLimparPulo; capIaLimparPulo = function(){};
      try{ capJOrig(faltaram, modo); } finally { capIaLimparPulo = limpa; }
    }, 0);
    if(j.uso) capUsoPintar(j.uso);
    pintarImport();
    toast("IA: " + total + (total === 1 ? " pedido" : " pedidos") +
      (pacote.length > 1 ? " em " + (pacote.length - faltaram.length) + " conversas lidas juntas" + (semPedido.length ? " (sem pedido: " + semPedido.join(", ") + ")" : "") : " em “" + nomes[0] + "”") +
      (faltaram.length ? ". A IA pulou " + faltaram.join(", ") + ": " + (faltaram.length === 1 ? "lendo de novo, sozinha" : "lendo de novo, uma por uma") : "") +
      (total ? ": " + abertos + " em aberto, " + (total - abertos) + " já resolvidos na conversa" : "") +
      (juntou ? ". " + juntou + (juntou === 1 ? " apareceu" : " apareceram") + " em mais de um grupo e " + (juntou === 1 ? "virou um item só" : "viraram um item cada") : "") +
      (j.gasto ? ". Gastou " + j.gasto.neurons + " da cota." : "."));
  }, function(e){
    toast("A IA não conseguiu ler " + (pacote.length > 1 ? pacote.length + " conversas (" + nomes.join(", ") + ")" : "“" + nomes[0] + "”") +
      ": " + e.message + " A lista das regras continua valendo.");
    capUsoAtualizar();
  }).then(function(){
    capIa.rodando--; capIaPintarBotao();
    if(!capIa.rodando) capIaStatusTexto("");
  });
}
function capJLer(lista, modo){
  var opcoes = {categoria: capIaRotulos("categoria"), subcategoria: capIaRotulos("subcategoria"), prioridade: capIaRotulos("prioridade")};
  var pulos = [], itens = [];
  capIaLimparPulo();
  lista.forEach(function(conv){
    var f = capIaFatiar(conv, modo);
    if(f.pula){
      if(f.pula === "sem pedido"){ capIaLidoAntes[conv] = f.lido; capIaMarcar(conv, f.msgs); }
      pulos.push({conv: conv, pula: f.pula, lido: f.lido});
      return;
    }
    itens.push({conv: conv, f: f});
  });
  if(pulos.length) capIaAvisarPulo(pulos);
  /* pacotes de até 12 conversas e ~100 mil caracteres (o servidor aceita 120 mil) */
  var pacotes = [], atual = [], tam = 0;
  itens.forEach(function(x){
    var t = x.f.texto.length + (x.f.contexto || "").length;
    if(atual.length && (tam + t > CAP_JUNTAS_MAX || atual.length >= CAP_JUNTAS_N)){ pacotes.push(atual); atual = []; tam = 0; }
    atual.push(x); tam += t;
  });
  if(atual.length) pacotes.push(atual);
  pacotes.forEach(function(p){ capJEnviar(p, opcoes, modo); });
}
var capJOrig = capIaInterpretar;
capIaInterpretar = function(conversas, modo){
  var lista = (conversas || Object.keys(CAP_TXT)).filter(function(c){ return CAP_TXT[c] && String(CAP_TXT[c]).trim(); });
  if(!capIa.ligada || !capJuntas() || lista.length < 2) return capJOrig.apply(this, arguments);
  capJLer(lista, modo);
};

/* "também em" aparece como etiqueta no item */
var capJPintarOrig = pintarImport;
pintarImport = function(){
  capJPintarOrig.apply(this, arguments);
  Array.prototype.forEach.call(document.querySelectorAll("#impLista .imp-cx, #impDescartados .imp-cx"), function(cx){
    var c = impCandidatos[+cx.getAttribute("data-i")];
    if(!c || !c.ia || !c.ia.tambem_em || !c.ia.tambem_em.length) return;
    var li = cx.closest("li"), alvo = li && li.querySelector(".cap-ia");
    if(!alvo || alvo.querySelector(".cap-j-tb")) return;
    var s = document.createElement("span");
    s.className = "tag warn cap-j-tb";
    s.textContent = "também em: " + c.ia.tambem_em.join(", ");
    s.title = "A IA achou o mesmo problema em outro grupo e juntou num item só";
    alvo.insertBefore(s, alvo.querySelector(".cap-ia-d"));
  });
};

/* chave "ler juntas" ao lado do botão da IA */
(function(){
  var b = $("capIaBtn"); if(!b) return;
  var l = document.createElement("label");
  l.id = "capJuntasL"; l.className = "cap-juntas";
  l.title = "Várias conversas vão para a IA numa leitura só: gasta menos da cota e junta o mesmo problema citado em grupos diferentes";
  l.innerHTML = '<input type="checkbox" id="capJuntas"> ler as conversas juntas';
  b.parentNode.insertBefore(l, b.nextSibling);
  var cx = $("capJuntas");
  cx.checked = capJuntas();
  cx.addEventListener("change", function(){ save(CAP_JUNTAS_K, cx.checked); });
  var pint = capIaPintarBotao;
  capIaPintarBotao = function(){ pint.apply(this, arguments); var bb = $("capIaBtn"); l.hidden = !bb || bb.hidden; };
  capIaPintarBotao();
  var s = document.createElement("style");
  s.textContent = ".cap-juntas{display:inline-flex;align-items:center;gap:5px;font-size:.78rem;color:var(--muted);cursor:pointer;margin:0 6px}" +
    ".cap-juntas[hidden]{display:none}.cap-juntas input{margin:0}.cap-j-tb{font-size:.68rem}";
  document.head.appendChild(s);
})();

/* ---------- receber várias conversas de uma vez ---------- */
function capJReceberLote(lista){
  var ler = [], pedidos = 0, vazias = [], nomes = [];
  lista.forEach(function(c){
    var conv = String((c && c.conversa) || "").trim().slice(0, 80) || "WhatsApp Web";
    var texto = String((c && c.texto) || "").slice(0, 2000000);
    if(!texto.trim()){ vazias.push(conv); return; }
    nomes.push(conv);
    var novos = candidatosDe(texto, conv);
    if(novos.length) adicionarCandidatos(novos, conv);
    pedidos += novos.filter(function(x){ return !x.motivo; }).length;
    /* v63: toda conversa com mensagem vai para a IA (antes ia só a que as regras achavam pedido) */
    CAP_AUTO[conv] = 1; ler.push(conv);
  });
  pintarLidos(); pintarImport();
  var aba = document.querySelector('nav.tabs button[data-tab="captura"]'); if(aba) aba.click();
  var ci = $("cardImportar"); if(ci && ci.scrollIntoView) ci.scrollIntoView({block: "start"});
  var falta = vazias.length ? " Sem mensagens no período: " + vazias.join(", ") + "." : "";
  if(ler.length && capIa.ligada) capIaInterpretar(ler);
  else if(ler.length && !capIa.conferido && SERVIDOR.url) toast(nomes.length + " conversas recebidas. A IA lê assim que a conexão com o servidor terminar…" + falta);
  else toast(nomes.length ? nomes.length + (nomes.length === 1 ? " conversa recebida: " : " conversas recebidas: ") + pedidos + (pedidos === 1 ? " pedido" : " pedidos") + ". Confira e mande para a fila." + falta
                          : "Nenhuma mensagem nas conversas recebidas." + falta);
  return {n: pedidos, c: nomes.length};
}
window.addEventListener("message", function(e){
  if(e.origin !== CAP_WA) return;
  var d = e.data;
  if(!d || !d.id) return;
  /* o botão pergunta até onde a IA já leu cada conversa, para rolar só o necessário */
  if(d.tipo === "ctip-wa-marcas"){
    var m = {};
    (Array.isArray(d.nomes) ? d.nomes : []).slice(0, 100).forEach(function(n){
      var l = capIaLido(String(n).slice(0, 80)); if(l && l.ate) m[n] = l.ate;
    });
    try{ e.source.postMessage({tipo: "ctip-wa-marcas-ok", id: d.id, marcas: m}, CAP_WA); }catch(x){}
    return;
  }
  if(d.tipo === "ctip-wa-lote" && Array.isArray(d.conversas)){
    if(!capWaVistos[d.id]) capWaVistos[d.id] = capJReceberLote(d.conversas.slice(0, 30));
    try{ e.source.postMessage({tipo: "ctip-wa-ok", id: d.id, n: capWaVistos[d.id].n, conversas: capWaVistos[d.id].c}, CAP_WA); }catch(x){}
  }
});
/* colado do botão com várias conversas (quando a entrega direta não deu) */
document.addEventListener("paste", function(e){
  if(!e.target || e.target.id !== "impTexto") return;
  var t = e.clipboardData ? e.clipboardData.getData("text") : "";
  if(t.indexOf(CAP_WA_CAB) !== 0) return;
  var blocos = [], at = null;
  t.split(/\r?\n/).forEach(function(l){
    if(l.indexOf(CAP_WA_CAB) === 0){ at = {conversa: l.slice(CAP_WA_CAB.length).trim(), linhas: []}; blocos.push(at); }
    else if(at) at.linhas.push(l);
  });
  if(blocos.length < 2) return;   /* uma só: o captura.js cuida, como antes */
  e.preventDefault(); e.stopImmediatePropagation();
  capJReceberLote(blocos.map(function(b){ return {conversa: b.conversa, texto: b.linhas.join("\n")}; }));
}, true);
/* quem ainda usa o botão da versão 2 fica sabendo do novo, uma vez */
var capJRecOrig = capWaReceber;
capWaReceber = function(conversa, texto, versao){
  if(versao === 2 && !capJRecOrig.avisou2){
    capJRecOrig.avisou2 = true;
    setTimeout(function(){ toast("Há um botão novo do WhatsApp Web, que lê várias conversas e mais dias de uma vez. Arraste o botão laranja para os favoritos de novo (e apague o antigo)."); }, 3500);
  }
  return capJRecOrig.apply(this, arguments);
};

/* ---------- o botão do WhatsApp Web, versão 3 ----------
   Roda dentro do web.whatsapp.com. Não usa nada de fora da própria função. */
function capWaBotao3(){
  var A = "__ORIGEM__", CAB = "__CAB__", KS = "ctipWaSel", KD = "ctipWaDesde", doc = document;
  var aviso = function(s){
    var d = doc.createElement("div"); d.textContent = s;
    d.style.cssText = "position:fixed;z-index:2147483647;top:18px;left:50%;transform:translateX(-50%);max-width:520px;" +
      "background:#16191C;color:#fff;padding:12px 18px;border-radius:10px;border-left:4px solid #F25B20;font:14px/1.4 sans-serif;box-shadow:0 8px 28px rgba(0,0,0,.35)";
    doc.body.appendChild(d); setTimeout(function(){ d.remove(); }, 6000);
  };
  if(location.origin !== "https://web.whatsapp.com"){ aviso("Este botão funciona no web.whatsapp.com."); return; }
  var velho = doc.getElementById("ctipWa"); if(velho) velho.remove();
  var esperar = function(ms){ return new Promise(function(r){ setTimeout(r, ms); }); };
  var ler = function(k, d){ try{ var v = JSON.parse(localStorage.getItem(k)); return v == null ? d : v; }catch(e){ return d; } };
  var gravar = function(k, v){ try{ localStorage.setItem(k, JSON.stringify(v)); }catch(e){} };
  var lado = function(){ return doc.getElementById("pane-side"); };
  var linhasLado = function(){
    var p = lado(), vistos = {}, l = [];
    if(!p) return l;
    Array.prototype.forEach.call(p.querySelectorAll('[role="listitem"],[role="row"]'), function(r){
      var s = r.querySelector("span[title]"), n = s ? String(s.getAttribute("title") || "").trim() : "";
      if(!n || vistos[n]) return;
      vistos[n] = 1; l.push({nome: n, el: r, alvo: s});
    });
    return l;
  };
  var tituloAberto = function(){
    var m = doc.getElementById("main"); if(!m) return "";
    var t = m.querySelector("header span[title]") || m.querySelector("header span[dir=auto]");
    return String((t && (t.getAttribute("title") || t.textContent)) || "").trim();
  };
  var fmt = {md: /^en-us/i.test(navigator.language || ""), ev: ""};
  var pre = function(s){
    var m = /^\s*\[([^\]]+)\]\s*([\s\S]+?):\s*$/.exec(s || ""); if(!m) return null;
    var h = /(\d{1,2}):(\d{2})(?::\d{2})?\s*([ap])?/i.exec(m[1]);
    var d = /(\d{1,4})[\/.\-](\d{1,2})[\/.\-](\d{1,4})/.exec(m[1]);
    if(!h || !d) return null;
    var hh = +h[1];
    if(h[3]){ var pm = /p/i.test(h[3]); hh = hh === 12 ? (pm ? 12 : 0) : (pm ? hh + 12 : hh); }
    return {a: +d[1], b: +d[2], c: +d[3], y4: d[1].length === 4, hh: hh, mi: +h[2], quem: m[2].trim()};
  };
  var quando = function(x, acc){
    var y, mo, da, ev = (acc && acc.ev) || fmt.ev, md = ev ? ev === "md" : fmt.md;
    if(x.y4){ y = x.a; mo = x.b; da = x.c; }
    else { y = x.c < 100 ? x.c + 2000 : x.c; if(md){ mo = x.a; da = x.b; } else { da = x.a; mo = x.b; } }
    return new Date(y, mo - 1, da, x.hh, x.mi).getTime();
  };
  var dois = function(n){ return ("0" + n).slice(-2); };
  var coletar = function(main, acc){
    Array.prototype.forEach.call(main.querySelectorAll("[data-pre-plain-text]"), function(el, pos){
      var x = pre(el.getAttribute("data-pre-plain-text")); if(!x) return;
      if(!x.y4 && !acc.ev){ if(x.a > 12) acc.ev = "dm"; else if(x.b > 12) acc.ev = "md"; if(acc.ev) fmt.ev = acc.ev; }
      var corpo = el.querySelector(".selectable-text") || el;
      var t = String(corpo.innerText || "").trim(); if(!t) return;
      var lm = el.closest("[data-id]"), id = lm ? lm.getAttribute("data-id") || "" : "";
      var k = id || (el.getAttribute("data-pre-plain-text") + "|" + t.slice(0, 60));
      if(acc.vistos[k]){ acc.vistos[k].pos = pos; return; }
      var it = {x: x, t: t, minha: !!el.closest(".message-out") || /^true_/.test(id), pos: pos, ordem: acc.l.length};
      acc.vistos[k] = it; acc.l.push(it);
    });
  };
  var maisVelho = function(acc){ var v = 0; acc.l.forEach(function(it){ var q = quando(it.x, acc); if(!v || q < v) v = q; }); return v; };
  var rolavel = function(main){
    var el = main.querySelector("[data-pre-plain-text]");
    while(el && el !== main){
      var s = getComputedStyle(el);
      if(/(auto|scroll)/.test(s.overflowY) && el.scrollHeight > el.clientHeight + 5) return el;
      el = el.parentElement;
    }
    var melhor = null;
    Array.prototype.forEach.call(main.querySelectorAll("div"), function(d){
      if(d.scrollHeight > d.clientHeight + 50 && /(auto|scroll)/.test(getComputedStyle(d).overflowY) && (!melhor || d.scrollHeight > melhor.scrollHeight)) melhor = d;
    });
    return melhor;
  };
  var rolar = async function(main, corte, acc, st){
    coletar(main, acc);
    var sc = rolavel(main), parado = 0, antes = acc.l.length, ini = Date.now();
    for(var k = 0; k < 150 && sc; k++){
      var v = maisVelho(acc);
      if(v && v <= corte) break;
      if(Date.now() - ini > 50000){ acc.cortado = true; break; }
      Array.prototype.forEach.call(main.querySelectorAll('button,[role="button"]'), function(b){
        if(/mensagens mais antigas|older messages/i.test(b.textContent || "")) b.click();
      });
      sc.scrollTop = 0;
      await esperar(700);
      coletar(main, acc);
      if(acc.l.length === antes){ if(++parado >= 4) break; } else parado = 0;
      antes = acc.l.length;
      if(v) st("rolando… " + acc.l.length + " mensagens, desde " + new Date(v).toLocaleDateString());
    }
    coletar(main, acc);
  };
  var abrir = async function(nome){
    if(tituloAberto() === nome) return true;
    var acha = function(){ return linhasLado().filter(function(r){ return r.nome === nome; })[0]; };
    var r = acha(), p = lado();
    if(!r && p){
      p.scrollTop = 0; await esperar(350); r = acha();
      for(var k = 0; !r && k < 100; k++){
        var a = p.scrollTop; p.scrollTop = a + Math.max(200, p.clientHeight * 0.8);
        await esperar(300); r = acha();
        if(p.scrollTop === a) break;
      }
    }
    if(!r) return false;
    var alvo = r.alvo || r.el;
    ["mousedown", "mouseup", "click"].forEach(function(t){ alvo.dispatchEvent(new MouseEvent(t, {bubbles: true, cancelable: true, view: window, button: 0})); });
    for(var i = 0; i < 50; i++){
      await esperar(200);
      var m = doc.getElementById("main");
      if(tituloAberto() === nome && m && m.querySelector("[data-pre-plain-text]")){ await esperar(500); return true; }
    }
    return tituloAberto() === nome;
  };
  var texto = function(acc, corte){
    return acc.l.filter(function(it){ return quando(it.x, acc) >= corte; }).sort(function(a, b){
      return (quando(a.x, acc) - quando(b.x, acc)) || (a.pos - b.pos) || (a.ordem - b.ordem);
    }).map(function(it){
      var d = new Date(quando(it.x, acc));
      return dois(d.getDate()) + "/" + dois(d.getMonth() + 1) + "/" + d.getFullYear() + " " + dois(d.getHours()) + ":" + dois(d.getMinutes()) +
        " - " + (it.minha ? "[eu] " : "") + it.x.quem + ": " + it.t;
    });
  };

  /* painel */
  var P = doc.createElement("div"); P.id = "ctipWa";
  P.style.cssText = "position:fixed;z-index:2147483646;top:64px;right:18px;width:340px;max-height:82vh;overflow:auto;background:#16191C;color:#EDEFF2;" +
    "border-radius:14px;padding:14px 16px;font:13px/1.4 sans-serif;box-shadow:0 12px 36px rgba(0,0,0,.45);border-top:4px solid #F25B20";
  var el = function(tag, css, txt){ var e = doc.createElement(tag); if(css) e.style.cssText = css; if(txt != null) e.textContent = txt; return e; };
  var botao = function(txt, cheio){ return el("button", "border:0;border-radius:9px;padding:7px 12px;font:600 12.5px sans-serif;cursor:pointer;" +
    (cheio ? "background:#F25B20;color:#fff" : "background:#262B30;color:#EDEFF2"), txt); };
  var topo = el("div", "display:flex;align-items:center;justify-content:space-between;margin-bottom:6px");
  topo.appendChild(el("b", "font-size:14px", "Chamados TI: capturar conversas"));
  var fechar = el("button", "border:0;background:none;color:#9AA3AD;font-size:18px;cursor:pointer", "×"); fechar.title = "Fechar";
  fechar.onclick = function(){ P.remove(); };
  topo.appendChild(fechar); P.appendChild(topo);
  P.appendChild(el("div", "color:#9AA3AD;font-size:12px;margin-bottom:8px", "Marque os grupos de suporte (fica lembrado). O botão abre cada um, rola até a data e manda tudo de uma vez."));
  var busca = el("input", "width:100%;box-sizing:border-box;background:#0E1012;color:#EDEFF2;border:1px solid #30363D;border-radius:8px;padding:6px 9px;margin-bottom:6px");
  busca.placeholder = "procurar conversa"; P.appendChild(busca);
  var caixa = el("div", "max-height:240px;overflow:auto;border:1px solid #30363D;border-radius:9px;padding:4px 6px;margin-bottom:6px");
  P.appendChild(caixa);
  var todas = botao("Carregar todas as conversas da lista"); todas.style.cssText += ";width:100%;margin-bottom:10px"; P.appendChild(todas);
  var linhaD = el("div", "display:flex;align-items:center;gap:8px;margin-bottom:10px");
  linhaD.appendChild(el("span", "color:#9AA3AD;font-size:12px", "Desde"));
  var desde = el("select", "flex:1;background:#0E1012;color:#EDEFF2;border:1px solid #30363D;border-radius:8px;padding:5px 6px");
  [["auto", "a última leitura (ou 3 dias)"], ["hoje", "hoje"], ["1", "ontem (1 dia)"], ["3", "3 dias"], ["7", "7 dias"], ["30", "30 dias"]].forEach(function(o){
    var op = el("option", null, o[1]); op.value = o[0]; desde.appendChild(op);
  });
  desde.value = ler(KD, "auto"); if(!desde.value) desde.value = "auto";
  desde.onchange = function(){ gravar(KD, desde.value); };
  linhaD.appendChild(desde); P.appendChild(linhaD);
  var acoes = el("div", "display:flex;gap:8px;flex-wrap:wrap");
  var vai = botao("Capturar as marcadas", true), so = botao("Só a conversa aberta");
  acoes.appendChild(vai); acoes.appendChild(so); P.appendChild(acoes);
  var st = el("div", "margin-top:10px;font-size:12px;color:#C9D1D9;white-space:pre-wrap");
  P.appendChild(st);
  var status = function(s){ st.textContent = s; };
  doc.body.appendChild(P);

  var sel = ler(KS, []); if(!Array.isArray(sel)) sel = [];
  var conhecidas = [];
  var juntar = function(l){ l.forEach(function(n){ if(n && conhecidas.indexOf(n) === -1) conhecidas.push(n); }); };
  var pintar = function(){
    caixa.textContent = "";
    var f = busca.value.trim().toLowerCase();
    var lista = sel.concat(conhecidas.filter(function(n){ return sel.indexOf(n) === -1; }));
    lista.filter(function(n){ return !f || n.toLowerCase().indexOf(f) !== -1; }).slice(0, 300).forEach(function(n){
      var l = el("label", "display:flex;align-items:center;gap:7px;padding:3px 2px;cursor:pointer");
      var c = el("input"); c.type = "checkbox"; c.checked = sel.indexOf(n) !== -1;
      c.onchange = function(){ var i = sel.indexOf(n); if(c.checked && i === -1) sel.push(n); if(!c.checked && i !== -1) sel.splice(i, 1); gravar(KS, sel); conta(); };
      l.appendChild(c); l.appendChild(el("span", "overflow:hidden;text-overflow:ellipsis;white-space:nowrap", n));
      caixa.appendChild(l);
    });
    if(!caixa.firstChild) caixa.appendChild(el("div", "color:#9AA3AD;padding:6px", f ? "Nada com esse nome. Tente \"Carregar todas\"." : "Nenhuma conversa na lista."));
    conta();
  };
  var conta = function(){ vai.textContent = "Capturar as marcadas (" + sel.length + ")"; vai.disabled = !sel.length; vai.style.opacity = sel.length ? "1" : ".5"; };
  juntar(linhasLado().map(function(r){ return r.nome; }));
  pintar();
  busca.oninput = pintar;
  todas.onclick = async function(){
    var p = lado(); if(!p) return;
    todas.disabled = true; var volta = p.scrollTop; p.scrollTop = 0; await esperar(300);
    for(var k = 0; k < 120 && conhecidas.length < 400; k++){
      juntar(linhasLado().map(function(r){ return r.nome; }));
      var a = p.scrollTop; p.scrollTop = a + Math.max(200, p.clientHeight * 0.8);
      await esperar(250);
      if(p.scrollTop === a) break;
    }
    juntar(linhasLado().map(function(r){ return r.nome; }));
    p.scrollTop = volta; todas.disabled = false; todas.textContent = conhecidas.length + " conversas na lista"; pintar();
  };

  var copiar = function(s){
    var velho = function(){
      try{ var ta = doc.createElement("textarea"); ta.value = s; doc.body.appendChild(ta); ta.select(); doc.execCommand("copy"); ta.remove(); }catch(y){}
    };
    try{ var pr = navigator.clipboard.writeText(s); if(pr && pr.catch) pr.catch(velho); }catch(x){ velho(); }
  };
  var capturar = async function(nomes, aberta){
    /* a janela do Chamados TI abre aqui, ainda dentro do clique */
    var w = null;
    try{
      w = window.open("", "chamadosTI");
      var nova = false;
      try{ nova = !w.location.href || w.location.href === "about:blank"; }catch(x){ nova = false; }
      if(nova) w.location.href = A + "/#captura";
    }catch(x){ w = null; }
    vai.disabled = so.disabled = true;
    var dv = desde.value, agora = Date.now(), marcas = {};
    if(dv === "auto" && w){
      status("Perguntando ao Chamados TI até onde a IA já leu…");
      var idm = "m" + agora, veio = false;
      var ouvir = function(e){ if(e.origin === A && e.data && e.data.tipo === "ctip-wa-marcas-ok" && e.data.id === idm){ marcas = e.data.marcas || {}; veio = true; } };
      window.addEventListener("message", ouvir);
      for(var q = 0; q < 30 && !veio; q++){ try{ w.postMessage({tipo: "ctip-wa-marcas", id: idm, nomes: nomes}, A); }catch(x){} await esperar(300); }
      window.removeEventListener("message", ouvir);
    }
    var hoje = new Date(); hoje.setHours(0, 0, 0, 0);
    var corteDe = function(n){
      if(dv === "hoje") return hoje.getTime();
      if(dv === "auto") return marcas[n] ? marcas[n] - 3 * 3600000 : agora - 3 * 86400000;
      return agora - (+dv || 3) * 86400000;
    };
    var lote = [], falhas = [], linhas = 0;
    for(var i = 0; i < nomes.length; i++){
      var n = nomes[i], pref = (nomes.length > 1 ? "(" + (i + 1) + "/" + nomes.length + ") " : "") + n + ": ";
      status(pref + "abrindo…");
      if(!aberta && !(await abrir(n))){ falhas.push(n); continue; }
      var main = doc.getElementById("main"); if(!main){ falhas.push(n); continue; }
      var acc = {vistos: {}, l: []}, corte = corteDe(n);
      await rolar(main, corte, acc, function(s){ status(pref + s); });
      var t = texto(acc, corte);
      linhas += t.length;
      lote.push({conversa: n.slice(0, 80), texto: t.join("\n"), cortado: !!acc.cortado});
    }
    var comMsg = lote.filter(function(r){ return r.texto; });
    var resumo = comMsg.length + (comMsg.length === 1 ? " conversa, " : " conversas, ") + linhas + " mensagens." +
      (falhas.length ? "\nNão achei na lista: " + falhas.join(", ") + " (role a lista de conversas ou use \"Carregar todas\")." : "") +
      (lote.some(function(r){ return r.cortado; }) ? "\nAlguma conversa parou antes da data (demorou demais para carregar)." : "");
    vai.disabled = so.disabled = false; conta();
    if(!lote.length){ status("Nada capturado." + (falhas.length ? "\nNão achei na lista: " + falhas.join(", ") + "." : "")); return; }
    copiar(lote.map(function(r){ return CAB + r.conversa + "\n" + r.texto; }).join("\n"));
    var id = "l" + Date.now(), ok = false, k = 0;
    var ouvirOk = function(e){
      if(e.origin === A && e.data && e.data.tipo === "ctip-wa-ok" && e.data.id === id && !ok){
        ok = true; window.removeEventListener("message", ouvirOk);
        status(resumo + "\nEntregue: " + e.data.n + " pedido(s) na Captura do Chamados TI. A IA lê em seguida.");
      }
    };
    window.addEventListener("message", ouvirOk);
    status(resumo + "\nEntregando ao Chamados TI…");
    while(!ok){
      if(++k > 40 || !w || w.closed){
        window.removeEventListener("message", ouvirOk);
        status(resumo + "\nCopiei as mensagens. Na Captura do Chamados TI, clique na caixa de texto e cole (Ctrl+V).");
        return;
      }
      try{ w.postMessage({tipo: "ctip-wa-lote", v: 3, id: id, conversas: lote.map(function(r){ return {conversa: r.conversa, texto: r.texto}; })}, A); }catch(x){}
      await esperar(500);
    }
  };
  vai.onclick = function(){ if(sel.length) capturar(sel.slice(0, 30), false); };
  so.onclick = function(){
    var n = tituloAberto();
    if(!n || !doc.getElementById("main")){ status("Abra uma conversa primeiro."); return; }
    capturar([n], true);
  };
}
function capJLink(){
  var src = String(capWaBotao3).replace("__ORIGEM__", location.origin).replace("__CAB__", CAP_WA_CAB);
  return "javascript:(" + encodeURIComponent(src) + ")();";
}
(function(){
  var a = $("capWaLink"), box = $("capWa");
  if(!a || !box) return;
  a.setAttribute("href", capJLink());
  a.title = "Arraste para a barra de favoritos do Chrome (versão 3: várias conversas)";
  var ol = box.querySelector("ol");
  if(ol) ol.innerHTML =
    "<li><b>Arraste</b> o botão laranja para a barra de favoritos do Chrome (Ctrl+Shift+B mostra a barra). " +
      "Se já tinha o botão, arraste de novo e apague o antigo: este lê várias conversas.</li>" +
    "<li>No <b>web.whatsapp.com</b>, clique no favorito. Abre um painel: marque os grupos de suporte (fica lembrado) e escolha desde quando.</li>" +
    "<li><b>Capturar as marcadas</b>: ele abre cada conversa, rola para cima até a data e manda tudo para cá. " +
      "Com a IA, as conversas são lidas juntas; o mesmo problema em dois grupos vira um item só.</li>";
})();
