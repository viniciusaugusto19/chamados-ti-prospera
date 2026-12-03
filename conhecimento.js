"use strict";
/* ---------------- v55: base de conhecimento (aba Conhecimento) ----------------
   Artigos curtos de "como resolver", guardados no servidor (tabela artigos) e
   compartilhados pela equipe. A IA ajuda a escrever um artigo a partir de
   chamados já resolvidos (um ou vários parecidos) e a achar artigos pelo
   sentido; quem revisa e salva é a pessoa. Os artigos parecidos aparecem
   também no "Já aconteceu antes" da ficha. */

var KB = {artigos: null, carregando: false, busca: "", sentido: null, aberto: null, editando: null, sug: null, sugCarregando: false};
function kbLimpo(t){ return String(t == null ? "" : t).replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim(); }
function kbChamado(id){ var r = null; (chamados || []).forEach(function(c){ if(String(c.id) === String(id)) r = c; }); return r; }
function kbPedir(corpo){
  return acPedir(corpo).then(function(j){ if(j && j.uso && typeof capUsoPintar === "function") capUsoPintar(j.uso); return j; });
}
function kbCarregar(){
  if(KB.carregando) return;
  KB.carregando = true; $("kbStatus").textContent = "Lendo a base…";
  acPedir({acao: "kb.listar"}).then(function(j){
    KB.artigos = j.artigos || []; $("kbStatus").textContent = KB.artigos.length + (KB.artigos.length === 1 ? " artigo." : " artigos.");
    kbPintar(); kbSugestoes();
  }, function(e){ $("kbStatus").textContent = "Não consegui ler a base: " + e.message; }).then(function(){ KB.carregando = false; });
}
function kbPorId(id){ var r = null; (KB.artigos || []).forEach(function(a){ if(String(a.id) === String(id)) r = a; }); return r; }
function kbPalavras(t){ return semAcento(String(t || "")).split(/[^a-z0-9]+/).filter(function(w){ return w.length > 2; }); }
function kbVisiveis(){
  var l = (KB.artigos || []).slice();
  if(KB.sentido){
    var ord = {}; KB.sentido.forEach(function(x, i){ ord[x.id] = i; });
    return l.filter(function(a){ return ord[a.id] !== undefined; }).sort(function(a, b){ return ord[a.id] - ord[b.id]; });
  }
  var ps = kbPalavras(KB.busca);
  if(!ps.length) return l;
  return l.filter(function(a){
    var t = semAcento([a.titulo, a.problema, a.causa, a.passos, a.obs, a.categoria, a.palavras].join(" "));
    return ps.every(function(w){ return t.indexOf(w) !== -1; });
  });
}
function kbSim(id){ var s = null; (KB.sentido || []).forEach(function(x){ if(String(x.id) === String(id)) s = x.sim; }); return s; }
function kbPintar(){
  var ul = $("kbLista"); if(!ul) return;
  if(!KB.artigos){ ul.innerHTML = ""; return; }
  var l = kbVisiveis();
  $("kbVazio").hidden = l.length > 0;
  $("kbVazio").textContent = KB.artigos.length ? "Nenhum artigo com essa busca." : "A base ainda está vazia. Comece pelas sugestões ao lado ou por Novo artigo.";
  ul.innerHTML = l.map(function(a){
    var sim = kbSim(a.id);
    return '<li class="kb-item' + (String(KB.aberto) === String(a.id) ? " on" : "") + '" data-kb-abrir="' + a.id + '">' +
      '<div class="kb-t"><b>' + esc(a.titulo) + "</b>" + (sim !== null ? '<span class="tag ok">' + Math.round(sim * 100) + "% parecido</span>" : "") + "</div>" +
      '<div class="hint" style="margin:2px 0 0">' + esc([a.categoria, a.palavras].filter(Boolean).join(" · ")) +
        (a.atualizado_nome ? " · " + esc(String(a.atualizado_nome).split(" ")[0]) + " em " + esc(dataHora(a.atualizado_em)) : "") + "</div></li>";
  }).join("");
  kbPintarArtigo();
}
function kbPassos(t){ return String(t || "").split(/\n+/).map(function(x){ return x.replace(/^\s*(\d+[.)-]|[-•*])\s*/, "").trim(); }).filter(Boolean); }
function kbPintarArtigo(){
  var v = $("kbVer"); if(!v) return;
  var a = kbPorId(KB.aberto);
  if(KB.editando){ v.hidden = true; return; }
  if(!a){ v.hidden = true; return; }
  v.hidden = false;
  var cs = String(a.chamados || "").split(",").filter(Boolean);
  v.innerHTML = '<div class="i2-cab"><h3 style="margin:0">' + esc(a.titulo) + '</h3><span>' +
      '<button class="mini" type="button" id="kbCopiar">copiar</button> <button class="mini" type="button" id="kbEditar">editar</button> ' +
      '<button class="mini danger" type="button" id="kbApagar">apagar</button></span></div>' +
    (a.categoria ? '<div class="hint" style="margin:0 0 8px">' + esc(a.categoria) + "</div>" : "") +
    (a.problema ? "<h4>Problema</h4><p>" + esc(a.problema) + "</p>" : "") +
    (a.causa ? "<h4>Causa</h4><p>" + esc(a.causa) + "</p>" : "") +
    "<h4>Como resolver</h4><ol>" + kbPassos(a.passos).map(function(p){ return "<li>" + esc(p) + "</li>"; }).join("") + "</ol>" +
    (a.obs ? "<h4>Observações</h4><p>" + esc(a.obs) + "</p>" : "") +
    (cs.length ? '<div class="hint">Feito a partir dos chamados: ' + cs.map(function(id){ return '<a href="#" data-kb-chamado="' + esc(id) + '">#' + esc(id) + "</a>"; }).join(", ") + "</div>" : "") +
    '<div class="hint">' + (a.criado_nome ? "Criado por " + esc(a.criado_nome) + " em " + esc(dataHora(a.criado_em)) : "") +
      (a.atualizado_nome && a.atualizado_em !== a.criado_em ? " · atualizado por " + esc(a.atualizado_nome) + " em " + esc(dataHora(a.atualizado_em)) : "") + "</div>";
  $("kbEditar").addEventListener("click", function(){ kbEditor(a); });
  $("kbCopiar").addEventListener("click", function(){
    var t = a.titulo + "\n\n" + (a.problema ? "Problema: " + a.problema + "\n" : "") + (a.causa ? "Causa: " + a.causa + "\n" : "") +
      "\nComo resolver:\n" + kbPassos(a.passos).map(function(p, i){ return (i + 1) + ". " + p; }).join("\n") + (a.obs ? "\n\nObservações: " + a.obs : "");
    try{ navigator.clipboard.writeText(t).then(function(){ toast("Artigo copiado."); }); }catch(e){ prompt("Copie:", t); }
  });
  $("kbApagar").addEventListener("click", function(){
    var b = this;
    if(b.getAttribute("data-certeza") !== "1"){ b.setAttribute("data-certeza", "1"); b.textContent = "apagar mesmo?"; return; }
    acPedir({acao: "kb.apagar", id: a.id}).then(function(){ toast("Artigo apagado."); KB.aberto = null; kbCarregar(); }, function(e){ toast(e.message); });
  });
}
function kbEditor(a, chamadosOrigem){
  KB.editando = a || {};
  var e = $("kbEditor"); e.hidden = false; $("kbVer").hidden = true;
  var cats = {}; (chamados || []).forEach(function(c){ if(c.categoria) cats[c.categoria] = 1; });
  var x = KB.editando;
  e.innerHTML = "<h3>" + (x.id ? "Editar artigo" : "Novo artigo") + "</h3>" +
    (x.daIa ? '<div class="aviso" style="margin:0 0 10px">Rascunho escrito pela IA a partir dos chamados. Leia, corrija o que precisar e salve.</div>' : "") +
    '<div class="field"><label for="kbTitulo">Título</label><input type="text" id="kbTitulo" maxlength="150"></div>' +
    '<div class="grid g2" style="margin-top:10px"><div class="field"><label for="kbCategoria">Categoria</label><input type="text" id="kbCategoria" list="kbCats" maxlength="120"></div>' +
      '<div class="field"><label for="kbPalavrasIn">Palavras-chave</label><input type="text" id="kbPalavrasIn" maxlength="300" placeholder="separadas por vírgula"></div></div>' +
    '<datalist id="kbCats">' + Object.keys(cats).sort().map(function(c){ return '<option value="' + esc(c) + '">'; }).join("") + "</datalist>" +
    '<div class="field" style="margin-top:10px"><label for="kbProblema">Problema (sintomas)</label><textarea id="kbProblema" rows="3"></textarea></div>' +
    '<div class="field" style="margin-top:10px"><label for="kbCausa">Causa (se souber)</label><textarea id="kbCausa" rows="2"></textarea></div>' +
    '<div class="field" style="margin-top:10px"><label for="kbPassosIn">Como resolver (um passo por linha)</label><textarea id="kbPassosIn" rows="6"></textarea></div>' +
    '<div class="field" style="margin-top:10px"><label for="kbObs">Observações</label><textarea id="kbObs" rows="2"></textarea></div>' +
    '<div class="field" style="margin-top:10px"><label for="kbChamados">Chamados de origem</label><input type="text" id="kbChamados" placeholder="números separados por vírgula"></div>' +
    '<div class="lote-topo" style="margin-top:12px"><button class="primary" type="button" id="kbSalvar">Salvar na base</button>' +
      '<button class="ghost" type="button" id="kbCancelar">Cancelar</button><span class="hint" id="kbEdAviso" style="margin:0"></span></div>';
  $("kbTitulo").value = x.titulo || ""; $("kbCategoria").value = x.categoria || ""; $("kbPalavrasIn").value = x.palavras || "";
  $("kbProblema").value = x.problema || ""; $("kbCausa").value = x.causa || ""; $("kbPassosIn").value = x.passos || "";
  $("kbObs").value = x.obs || ""; $("kbChamados").value = (chamadosOrigem || String(x.chamados || "").split(",").filter(Boolean)).join(", ");
  ["kbProblema", "kbPassosIn"].forEach(function(id){ if(typeof i2DitarMontar === "function") i2DitarMontar(id); });
  $("kbCancelar").addEventListener("click", function(){ KB.editando = null; e.hidden = true; kbPintarArtigo(); });
  $("kbSalvar").addEventListener("click", function(){
    var b = this, av = $("kbEdAviso");
    var art = {acao: "kb.salvar", id: x.id || 0, titulo: $("kbTitulo").value, categoria: $("kbCategoria").value, palavras: $("kbPalavrasIn").value,
      problema: $("kbProblema").value, causa: $("kbCausa").value, passos: $("kbPassosIn").value, obs: $("kbObs").value,
      chamados: $("kbChamados").value.split(/[^0-9]+/).filter(Boolean).map(Number)};
    if(!art.titulo.trim()){ av.textContent = "Dê um título."; return; }
    if(!art.passos.trim() && !art.problema.trim()){ av.textContent = "Escreva o problema e os passos."; return; }
    b.disabled = true; b.textContent = "Salvando…"; av.textContent = "";
    kbPedir(art).then(function(){
      toast("Artigo salvo na base."); KB.editando = null; e.hidden = true; KB.sug = null;
      acPedir({acao: "kb.listar"}).then(function(j){
        KB.artigos = j.artigos || [];
        if(!x.id && KB.artigos.length) KB.aberto = KB.artigos[0].id; else KB.aberto = x.id;
        $("kbStatus").textContent = KB.artigos.length + (KB.artigos.length === 1 ? " artigo." : " artigos.");
        kbPintar(); kbSugestoes();
      });
    }, function(er){ av.textContent = "Não salvou: " + er.message; }).then(function(){ b.disabled = false; b.textContent = "Salvar na base"; });
  });
  e.scrollIntoView({block: "start"});
}
/* rascunho pela IA a partir de chamados resolvidos */
function kbGerar(ids, botao){
  var cs = ids.map(kbChamado).filter(Boolean);
  if(!cs.length){ toast("Esses chamados não estão carregados no painel."); return; }
  if(botao){ botao.disabled = true; botao.textContent = "A IA está escrevendo…"; }
  kbPedir({acao: "kb.gerar", chamados: cs.map(function(c){
    return {id: Number(c.id), titulo: c.titulo || "", categoria: [c.categoria, c.subcategoria].filter(Boolean).join(" / "), detalhes: kbLimpo(c.detalhes).slice(0, 1500), resolucao: kbLimpo(c.resolucao).slice(0, 2500)};
  })}).then(function(j){
    var a = j.artigo || {};
    a.daIa = true; a.categoria = a.categoria || cs[0].categoria || "";
    kbEditor(a, cs.map(function(c){ return String(c.id); }));
  }, function(e){ toast("Não consegui escrever o artigo: " + e.message); }).then(function(){ if(botao){ botao.disabled = false; botao.textContent = "Escrever artigo com IA"; } });
}
/* sugestões: chamados resolvidos (com resolução) que ainda não viraram artigo */
function kbSugestoes(){
  var box = $("kbSug"); if(!box || !KB.artigos) return;
  var usados = {};
  KB.artigos.forEach(function(a){ String(a.chamados || "").split(",").forEach(function(id){ if(id) usados[id.trim()] = 1; }); });
  var cand = (chamados || []).filter(function(c){ return c.origem === "bitrix" && fechado(c) && kbLimpo(c.resolucao).length >= 25 && !usados[String(c.id)]; })
    .sort(function(a, b){ return Number(b.id) - Number(a.id); }).slice(0, 200);
  if(!cand.length){ box.innerHTML = '<div class="hint">Nenhum chamado resolvido com resolução escrita esperando virar artigo.</div>'; return; }
  var pinta = function(grupos){
    var nosGrupos = {}; grupos.forEach(function(g){ g.ids.forEach(function(id){ nosGrupos[id] = 1; }); });
    var soltos = cand.filter(function(c){ return !nosGrupos[Number(c.id)]; }).slice(0, 15);
    box.innerHTML = (grupos.length ? "<h4>O mesmo problema em vários chamados</h4><ul class=\"kb-sug\">" + grupos.slice(0, 10).map(function(g){
        return "<li><div><b>" + g.ids.length + " chamados parecidos</b>" + (g.sim ? ' <span class="hint" style="margin:0">(' + Math.round(g.sim * 100) + "%)</span>" : "") + "<ul>" +
          g.ids.slice(0, 6).map(function(id){ var c = kbChamado(id); return "<li>#" + id + " " + esc(c ? c.titulo : "") + "</li>"; }).join("") + "</ul></div>" +
          '<button class="ghost i2-btn" type="button" data-kb-gerar="' + g.ids.join(",") + '">Escrever artigo com IA</button></li>';
      }).join("") + "</ul>" : "") +
      (soltos.length ? "<h4>Resolvidos recentes</h4><ul class=\"kb-sug\">" + soltos.map(function(c){
        return '<li><div><b>#' + esc(c.id) + " " + esc(c.titulo || "") + '</b><div class="hint" style="margin:2px 0 0">' + esc(kbLimpo(c.resolucao).slice(0, 140)) + "</div></div>" +
          '<button class="ghost i2-btn" type="button" data-kb-gerar="' + esc(c.id) + '">Escrever artigo com IA</button></li>';
      }).join("") + "</ul>" : "") +
      '<div class="hint">' + cand.length + " chamados resolvidos com resolução escrita ainda não estão em nenhum artigo (dos que o painel carregou).</div>";
  };
  if(KB.sug){ pinta(KB.sug); return; }
  pinta([]);
  if(KB.sugCarregando || typeof i2Ligada !== "function" || !i2Ligada()) return;
  KB.sugCarregando = true;
  acPedir({acao: "ia.grupos", ids: cand.map(function(c){ return Number(c.id); }), limiar: 0.8, minimo: 2}).then(function(j){
    KB.sug = j.grupos || []; pinta(KB.sug);
  }, function(){}).then(function(){ KB.sugCarregando = false; });
}
function kbAbrir(id){
  var b = document.querySelector('nav.tabs button[data-tab="conhecimento"]'); if(b) b.click();
  KB.aberto = String(id); KB.editando = null;
  if($("kbEditor")) $("kbEditor").hidden = true;
  if(!KB.artigos) { var t = function(k){ if(KB.artigos){ kbPintar(); if($("kbVer")) $("kbVer").scrollIntoView({block: "start"}); } else if(k < 40) setTimeout(function(){ t(k + 1); }, 250); }; t(0); return; }
  kbPintar(); if($("kbVer")) $("kbVer").scrollIntoView({block: "start"});
}
/* "Virar artigo" na ficha do chamado concluído */
function kbFichaMontar(){
  var doc = $("sub-fparecidos"); if(!doc || $("kbVirar")) return;
  var d = document.createElement("div"); d.className = "i2-linha"; d.id = "kbVirarLinha";
  var b = document.createElement("button"); b.type = "button"; b.className = "ghost i2-btn"; b.id = "kbVirar"; b.textContent = "Virar artigo da base de conhecimento";
  b.title = "A IA escreve um rascunho de artigo a partir deste chamado resolvido; você revisa na aba Conhecimento";
  d.appendChild(b);
  doc.querySelector(".bloco").appendChild(d);
  b.addEventListener("click", function(){
    var id = $("dChamado").value, c = kbChamado(id);
    if(!c){ toast("Abra um chamado do Bitrix primeiro."); return; }
    if(!kbLimpo(c.resolucao) && !($("dResolucao") && $("dResolucao").value.trim())){ toast("Este chamado ainda não tem resolução escrita."); return; }
    if($("dResolucao") && $("dResolucao").value.trim()) c = Object.assign({}, c, {resolucao: $("dResolucao").value.trim()});
    var bt = document.querySelector('nav.tabs button[data-tab="conhecimento"]'); if(bt) bt.click();
    var ant = kbChamado; kbChamado = function(x){ return String(x) === String(id) ? c : ant(x); };
    kbGerar([id], null);
    kbChamado = ant;
  });
}

(function espera(n){
  var nav = document.querySelector("nav.tabs"), ref = document.querySelector('nav.tabs button[data-tab="documentar"]');
  if(!(nav && ref && typeof acPedir === "function" && typeof semAcento === "function")){ if(n < 300) setTimeout(function(){ espera(n + 1); }, 200); return; }
  if(!SERVIDOR.url) return;
  var b = document.createElement("button");
  b.setAttribute("role", "tab"); b.setAttribute("aria-selected", "false"); b.dataset.tab = "conhecimento"; b.textContent = "Conhecimento";
  b.title = "Base de conhecimento";
  nav.insertBefore(b, ref.nextSibling);
  var s = document.createElement("section");
  s.id = "tab-conhecimento"; s.hidden = true;
  s.innerHTML = "<h2>Base de conhecimento</h2>" +
    '<p class="lead">Artigos curtos de como resolver os problemas que voltam, escritos pela equipe a partir dos chamados resolvidos. ' +
    "A IA ajuda a escrever o rascunho e a achar artigos pelo sentido; quem revisa e salva é você. Os artigos ficam no servidor, para toda a equipe.</p>" +
    '<div class="card" style="padding:13px 16px"><div class="lote-topo" style="margin:0">' +
      '<input type="text" id="kbBusca" placeholder="Buscar por palavras (título, problema, passos…)" autocomplete="off" style="flex:1 1 240px">' +
      '<button class="ghost i2-btn" type="button" id="kbSentido">Buscar pelo sentido</button>' +
      '<button class="primary" type="button" id="kbNovo">Novo artigo</button>' +
      '<span class="hint" id="kbStatus" style="margin:0"></span></div></div>' +
    '<div class="kb-grade"><div class="card"><h3>Artigos</h3><ul class="kb-lista" id="kbLista"></ul><div class="hint" id="kbVazio" style="margin:4px 0 0" hidden></div></div>' +
      '<div><div class="card" id="kbEditor" hidden></div><div class="card kb-ver" id="kbVer" hidden></div>' +
      '<div class="card"><h3>Sugestões: chamados resolvidos que ainda não viraram artigo</h3><div id="kbSug"><div class="hint">Carregando…</div></div></div></div></div>';
  var painel = $("tab-documentar"); painel.parentNode.insertBefore(s, painel.nextSibling);
  function mostrar(){
    Array.prototype.forEach.call(document.querySelectorAll("nav.tabs button"), function(o){
      o.setAttribute("aria-selected", o === b ? "true" : "false");
      var sec = $("tab-" + o.dataset.tab); if(sec) sec.hidden = (o !== b);
    });
    var u = $("tab-usuarios"); if(u) u.hidden = true;
    if(!KB.artigos) kbCarregar(); else { kbPintar(); kbSugestoes(); }
  }
  b.addEventListener("click", mostrar);
  Array.prototype.forEach.call(document.querySelectorAll("nav.tabs button"), function(o){
    if(o === b) return;
    o.addEventListener("click", function(){ s.hidden = true; b.setAttribute("aria-selected", "false"); });
  });
  $("kbBusca").addEventListener("input", function(){ KB.busca = this.value; KB.sentido = null; kbPintar(); });
  $("kbSentido").addEventListener("click", function(){
    var t = $("kbBusca").value.trim(), bt = this;
    if(!t){ toast("Escreva o problema na busca, do seu jeito."); return; }
    bt.disabled = true; bt.textContent = "Buscando…";
    kbPedir({acao: "kb.buscar", texto: t}).then(function(j){
      KB.sentido = (j.itens || []).filter(function(x){ return x.sim >= 0.45; });
      $("kbStatus").textContent = KB.sentido.length ? "Pelo sentido: " + KB.sentido.length + " artigo(s), do mais parecido ao menos." : "Nenhum artigo parecido o bastante.";
      kbPintar();
    }, function(e){ toast(e.message); }).then(function(){ bt.disabled = false; bt.textContent = "Buscar pelo sentido"; });
  });
  $("kbNovo").addEventListener("click", function(){ kbEditor(null); });
  $("kbLista").addEventListener("click", function(e){
    var li = e.target.closest && e.target.closest("[data-kb-abrir]"); if(!li) return;
    KB.aberto = li.getAttribute("data-kb-abrir"); KB.editando = null; $("kbEditor").hidden = true; kbPintar();
    if(window.innerWidth < 1000) $("kbVer").scrollIntoView({block: "start"});
  });
  s.addEventListener("click", function(e){
    var t = e.target; if(!t.getAttribute) return;
    var g = t.getAttribute("data-kb-gerar"), ch = t.getAttribute("data-kb-chamado");
    if(g) kbGerar(g.split(","), t);
    if(ch){
      e.preventDefault();
      var d = document.querySelector('nav.tabs button[data-tab="documentar"]'); if(d) d.click();
      $("dChamado").value = ch; carregarItem(ch); window.scrollTo(0, 0);
    }
  });
  kbFichaMontar();
  var st = document.createElement("style");
  st.textContent = "nav.tabs button[data-tab=\"conhecimento\"]{--ic:url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='24' height='24' viewBox='0 0 24 24' fill='none' stroke='%23000' stroke-width='2' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='M12 7v14'/%3E%3Cpath d='M3 18a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1h5a4 4 0 0 1 4 4 4 4 0 0 1 4-4h5a1 1 0 0 1 1 1v13a1 1 0 0 1-1 1h-6a3 3 0 0 0-3 3 3 3 0 0 0-3-3z'/%3E%3C/svg%3E\")}" +
    "#tab-conhecimento .kb-grade{display:grid;grid-template-columns:minmax(260px,1fr) 2fr;gap:16px;align-items:start}" +
    "@media (max-width:900px){#tab-conhecimento .kb-grade{grid-template-columns:1fr}}" +
    ".kb-lista{list-style:none;margin:0;padding:0;display:flex;flex-direction:column;gap:6px;max-height:70vh;overflow:auto}" +
    ".kb-item{padding:9px 11px;border:1px solid var(--line);border-radius:10px;cursor:pointer;background:var(--surface)}" +
    ".kb-item:hover,.kb-item.on{border-color:var(--accent)}.kb-t{display:flex;justify-content:space-between;gap:8px;align-items:baseline}" +
    ".kb-ver h4{margin:14px 0 4px;font-size:.86rem;color:var(--muted)}.kb-ver p{margin:0;white-space:pre-wrap}.kb-ver ol{margin:0;padding-left:20px;line-height:1.6}" +
    ".kb-sug{list-style:none;margin:0 0 12px;padding:0;display:flex;flex-direction:column;gap:8px}" +
    ".kb-sug>li{display:flex;justify-content:space-between;gap:10px;align-items:flex-start;padding:9px 11px;border:1px solid var(--line);border-radius:10px;font-size:.84rem}" +
    ".kb-sug ul{margin:4px 0 0;padding-left:16px}#kbSug h4{margin:0 0 8px;font-size:.88rem}";
  document.head.appendChild(st);
})(0);
