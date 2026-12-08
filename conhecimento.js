"use strict";
/* ---------------- v55: base de conhecimento (aba Conhecimento) ----------------
   Artigos curtos de "como resolver", guardados no servidor (tabela artigos) e
   compartilhados pela equipe. A IA ajuda a escrever um artigo a partir de
   chamados já resolvidos (um ou vários parecidos) e a achar artigos pelo
   sentido; quem revisa e salva é a pessoa. Os artigos parecidos aparecem
   também no "Já aconteceu antes" da ficha.

   v59: vídeo no artigo — "Ler ou Assistir". O vídeo fica guardado no painel
   (até 50 MB, balde privado kb-videos) e/ou num link (YouTube, Vimeo, Stream,
   OneDrive). A IA lê a fala do vídeo: o áudio é tirado aqui no navegador,
   vai em partes de 4 min para a transcrição (Whisper, mesma cota grátis) e a
   transcrição com os tempos vira o rascunho do artigo; cada passo leva o
   tempo do vídeo ([mm:ss]) e um clique nele abre o vídeo naquele ponto. */

var KB = {artigos: null, carregando: false, busca: "", sentido: null, aberto: null, editando: null, sug: null, sugCarregando: false,
          modo: "ler", modoId: null, arqVideo: null, urlVideo: {}, lendoVideo: false};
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
    var t = semAcento([a.titulo, a.problema, a.causa, a.passos, a.obs, a.categoria, a.palavras, a.transcricao].join(" "));
    return ps.every(function(w){ return t.indexOf(w) !== -1; });
  });
}
function kbSim(id){ var s = null; (KB.sentido || []).forEach(function(x){ if(String(x.id) === String(id)) s = x.sim; }); return s; }
function kbPintar(){
  var ul = $("kbLista"); if(!ul) return;
  if(!KB.artigos){ ul.innerHTML = ""; return; }
  var l = kbVisiveis();
  $("kbArtVazio").hidden = l.length > 0;
  $("kbArtVazio").textContent = KB.artigos.length ? "Nenhum artigo com essa busca." : "A base ainda está vazia. Comece pelas sugestões ao lado ou por Novo artigo.";
  ul.innerHTML = l.map(function(a){
    var sim = kbSim(a.id);
    return '<li class="kb-item' + (String(KB.aberto) === String(a.id) ? " on" : "") + '" data-kb-abrir="' + a.id + '">' +
      '<div class="kb-t"><b>' + esc(a.titulo) + "</b>" + (sim !== null ? '<span class="tag ok">' + Math.round(sim * 100) + "% parecido</span>" : "") + "</div>" +
      '<div class="hint" style="margin:2px 0 0">' + esc([a.categoria, a.palavras].filter(Boolean).join(" · ")) +
        (a.atualizado_nome ? " · " + esc(String(a.atualizado_nome).split(" ")[0]) + " em " + esc(dataHora(a.atualizado_em)) : "") + (kbTemVideo(a) ? " · ▶ vídeo" : "") + "</div></li>";
  }).join("");
  kbPintarArtigo();
}
function kbPassos(t){ return String(t || "").split(/\n+/).map(function(x){ return x.replace(/^\s*(\d+[.)-]|[-•*])\s*/, "").trim(); }).filter(Boolean); }
/* v59: tempo do vídeo no começo do passo, "[02:15] Clique em…" */
function kbTempo(p){
  var m = String(p || "").match(/^\s*\[(\d{1,2}):(\d{2})(?::(\d{2}))?\]\s*/);
  if(!m) return {t: null, txt: String(p || "")};
  var s = m[3] !== undefined ? Number(m[1]) * 3600 + Number(m[2]) * 60 + Number(m[3]) : Number(m[1]) * 60 + Number(m[2]);
  return {t: s, txt: String(p).slice(m[0].length)};
}
function kbMmss(s){
  s = Math.max(0, Math.round(Number(s) || 0));
  var h = Math.floor(s / 3600), m = Math.floor(s % 3600 / 60), x = s % 60, d = function(n){ return (n < 10 ? "0" : "") + n; };
  return (h ? h + ":" + d(m) : d(m)) + ":" + d(x);
}
function kbYt(u){ var m = String(u || "").match(/(?:youtu\.be\/|youtube(?:-nocookie)?\.com\/(?:watch\?(?:[^#]*&)?v=|embed\/|shorts\/|live\/))([\w-]{11})/); return m ? m[1] : ""; }
function kbVimeo(u){ var m = String(u || "").match(/vimeo\.com\/(?:video\/)?(\d+)/); return m ? m[1] : ""; }
function kbTemVideo(a){ return !!(a && (a.video_arquivo || a.video_url)); }
function kbVideoEndereco(caminho){
  var c = KB.urlVideo[caminho];
  if(c && c.ate > Date.now()) return Promise.resolve(c.url);
  return acPedir({acao: "kb.videoVer", caminho: caminho}).then(function(j){ KB.urlVideo[caminho] = {url: j.url, ate: Date.now() + 50 * 60000}; return j.url; });
}
/* o tocador: arquivo guardado > YouTube > Vimeo > link para abrir fora */
function kbTocador(a, ini, tocar){
  ini = Math.max(0, Math.round(ini || 0));
  if(a.video_arquivo) return '<video id="kbPlayer" class="kb-player" controls preload="metadata" playsinline data-ini="' + ini + '"' + (tocar ? ' data-tocar="1"' : "") + "></video>" +
    '<div class="hint" id="kbPlayerAviso" style="margin:4px 0 0">Carregando o vídeo…</div>';
  var yt = kbYt(a.video_url), vm = kbVimeo(a.video_url);
  if(yt) return '<iframe class="kb-player" id="kbPlayer" src="https://www.youtube-nocookie.com/embed/' + yt + "?rel=0&start=" + ini + (tocar ? "&autoplay=1" : "") +
    '" allow="autoplay; encrypted-media; picture-in-picture; fullscreen" allowfullscreen title="Vídeo do artigo"></iframe>';
  if(vm) return '<iframe class="kb-player" id="kbPlayer" src="https://player.vimeo.com/video/' + vm + (tocar ? "?autoplay=1" : "") + "#t=" + ini + 's" allow="autoplay; fullscreen; picture-in-picture" allowfullscreen title="Vídeo do artigo"></iframe>';
  return '<div class="kb-fora"><a class="primary" href="' + esc(a.video_url) + '" target="_blank" rel="noopener">Abrir o vídeo</a>' +
    '<span class="hint" style="margin:0">Esse endereço não toca aqui dentro; os tempos dos passos mostram em que ponto ir.</span></div>';
}
function kbTocadorLigar(a){
  var p = $("kbPlayer"); if(!p || p.tagName !== "VIDEO") return;
  kbVideoEndereco(a.video_arquivo).then(function(u){
    if($("kbPlayer") !== p) return;
    p.src = u;
    p.addEventListener("loadedmetadata", function(){
      var ini = Number(p.getAttribute("data-ini")) || 0; if(ini) p.currentTime = ini;
      if(p.getAttribute("data-tocar")) p.play().catch(function(){});
      var av = $("kbPlayerAviso"); if(av) av.hidden = true;
    }, {once: true});
    p.addEventListener("error", function(){ var av = $("kbPlayerAviso"); if(av){ av.hidden = false; av.textContent = "Este navegador não tocou o vídeo (formato). Baixe e abra no computador: "; var l = document.createElement("a"); l.href = u; l.textContent = "baixar"; l.target = "_blank"; av.appendChild(l); } }, {once: true});
  }, function(e){ var av = $("kbPlayerAviso"); if(av) av.textContent = "Não consegui abrir o vídeo: " + e.message; });
}
/* clique num tempo: vai para Assistir naquele ponto */
function kbIr(s){
  var a = kbPorId(KB.aberto); if(!a || !kbTemVideo(a)) return;
  var p = $("kbPlayer");
  if(KB.modo === "ver" && p && p.tagName === "VIDEO" && p.src){ p.currentTime = s; p.play().catch(function(){}); p.scrollIntoView({block: "nearest"}); return; }
  KB.modo = "ver"; KB.ini = s; KB.tocar = true; kbPintarArtigo();
}
function kbLinhaPasso(p, comVideo){
  var x = kbTempo(p);
  return "<li>" + (x.t !== null && comVideo ? '<button class="kb-tempo" type="button" data-kb-ir="' + x.t + '" title="Ver no vídeo">▶ ' + kbMmss(x.t) + "</button> " : "") + esc(x.txt) + "</li>";
}
function kbTranscricao(a, comVideo){
  if(!a.transcricao) return "";
  return '<details class="kb-transc"><summary>Transcrição do vídeo</summary><div>' + String(a.transcricao).split(/\n+/).filter(Boolean).map(function(l){
    var x = kbTempo(l);
    return "<p>" + (x.t !== null && comVideo ? '<button class="kb-tempo" type="button" data-kb-ir="' + x.t + '">' + kbMmss(x.t) + "</button> " : "") + esc(x.txt) + "</p>";
  }).join("") + "</div></details>";
}
function kbPintarArtigo(){
  var v = $("kbVer"); if(!v) return;
  var a = kbPorId(KB.aberto);
  if(KB.editando){ v.hidden = true; return; }
  if(!a){ v.hidden = true; return; }
  v.hidden = false;
  if(KB.modoId !== a.id){ KB.modoId = a.id; KB.modo = "ler"; KB.ini = 0; KB.tocar = false; }
  var vid = kbTemVideo(a), ver = vid && KB.modo === "ver";
  if(!v.getAttribute("data-kb-del")){
    v.setAttribute("data-kb-del", "1");
    v.addEventListener("click", function(e){
      var t = e.target.closest && e.target.closest("[data-kb-ir],[data-kb-modo]"); if(!t) return;
      if(t.hasAttribute("data-kb-ir")){ kbIr(Number(t.getAttribute("data-kb-ir")) || 0); return; }
      KB.modo = t.getAttribute("data-kb-modo"); KB.ini = 0; KB.tocar = false; kbPintarArtigo();
    });
  }
  var cs = String(a.chamados || "").split(",").filter(Boolean);
  v.innerHTML = '<div class="i2-cab"><h3 style="margin:0">' + esc(a.titulo) + '</h3><span>' +
      '<button class="mini" type="button" id="kbCopiar">copiar</button> <button class="mini" type="button" id="kbEditar">editar</button> ' +
      '<button class="mini danger" type="button" id="kbApagar">apagar</button></span></div>' +
    (a.categoria ? '<div class="hint" style="margin:0 0 8px">' + esc(a.categoria) + "</div>" : "") +
    (vid ? '<div class="kb-modos" role="tablist"><button type="button" role="tab" data-kb-modo="ler" aria-selected="' + !ver + '">Ler</button>' +
      '<button type="button" role="tab" data-kb-modo="ver" aria-selected="' + ver + '">▶ Assistir</button></div>' : "") +
    (ver ? kbTocador(a, KB.ini, KB.tocar) + "<h4>Passos</h4><ol class=\"kb-passos\">" + kbPassos(a.passos).map(function(p){ return kbLinhaPasso(p, true); }).join("") + "</ol>" + kbTranscricao(a, true) :
    (a.problema ? "<h4>Problema</h4><p>" + esc(a.problema) + "</p>" : "") +
    (a.causa ? "<h4>Causa</h4><p>" + esc(a.causa) + "</p>" : "") +
    "<h4>Como resolver</h4><ol>" + kbPassos(a.passos).map(function(p){ return kbLinhaPasso(p, vid); }).join("") + "</ol>" +
    (a.obs ? "<h4>Observações</h4><p>" + esc(a.obs) + "</p>" : "") + kbTranscricao(a, vid)) +
    (cs.length ? '<div class="hint">Feito a partir dos chamados: ' + cs.map(function(id){ return '<a href="#" data-kb-chamado="' + esc(id) + '">#' + esc(id) + "</a>"; }).join(", ") + "</div>" : "") +
    '<div class="hint">' + (a.criado_nome ? "Criado por " + esc(a.criado_nome) + " em " + esc(dataHora(a.criado_em)) : "") +
      (a.atualizado_nome && a.atualizado_em !== a.criado_em ? " · atualizado por " + esc(a.atualizado_nome) + " em " + esc(dataHora(a.atualizado_em)) : "") + "</div>";
  if(ver){ KB.tocar = false; kbTocadorLigar(a); }
  $("kbEditar").addEventListener("click", function(){ kbEditor(a); });
  $("kbCopiar").addEventListener("click", function(){
    var t = a.titulo + "\n\n" + (a.problema ? "Problema: " + a.problema + "\n" : "") + (a.causa ? "Causa: " + a.causa + "\n" : "") +
      "\nComo resolver:\n" + kbPassos(a.passos).map(function(p, i){ var x = kbTempo(p); return (i + 1) + ". " + x.txt + (x.t !== null ? " (vídeo " + kbMmss(x.t) + ")" : ""); }).join("\n") + (a.video_url ? "\n\nVídeo: " + a.video_url : "") + (a.obs ? "\n\nObservações: " + a.obs : "");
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
    '<fieldset class="kb-video"><legend>Vídeo (opcional) — quem abrir escolhe entre ler e assistir</legend>' +
      '<div class="field"><label for="kbVideoUrl">Link do vídeo</label><input type="url" id="kbVideoUrl" maxlength="500" placeholder="https://youtu.be/…, Vimeo, Stream ou OneDrive"></div>' +
      '<div class="lote-topo" style="margin:8px 0 0"><label class="ghost kb-arq" tabindex="0">Escolher arquivo de vídeo<input type="file" id="kbVideoArq" accept="video/*,.mov,.mkv" hidden></label>' +
        '<button class="ghost i2-btn" type="button" id="kbVideoLer" disabled title="A IA ouve a fala do vídeo e escreve o artigo com os passos e os tempos">Ler o vídeo com a IA</button>' +
        '<label class="hint kb-guardar" style="margin:0"><input type="checkbox" id="kbVideoGuardar" checked> guardar o arquivo no painel (até 50 MB)</label></div>' +
      '<div class="hint" id="kbVideoArqInfo" style="margin:6px 0 0"></div><div class="hint" id="kbVideoAviso" style="margin:4px 0 0"></div></fieldset>' +
    '<div class="lote-topo" style="margin-top:12px"><button class="primary" type="button" id="kbSalvar">Salvar na base</button>' +
      '<button class="ghost" type="button" id="kbCancelar">Cancelar</button><span class="hint" id="kbEdAviso" style="margin:0"></span></div>';
  $("kbTitulo").value = x.titulo || ""; $("kbCategoria").value = x.categoria || ""; $("kbPalavrasIn").value = x.palavras || "";
  $("kbProblema").value = x.problema || ""; $("kbCausa").value = x.causa || ""; $("kbPassosIn").value = x.passos || "";
  $("kbObs").value = x.obs || ""; $("kbChamados").value = (chamadosOrigem || String(x.chamados || "").split(",").filter(Boolean)).join(", ");
  $("kbVideoUrl").value = x.video_url || "";
  KB.arqVideo = null; x.video_novo = x.video_arquivo || "";
  kbVideoInfo();
  $("kbVideoArq").addEventListener("change", function(){
    KB.arqVideo = this.files && this.files[0] || null; kbVideoInfo();
    if(KB.arqVideo && KB.lerAoEscolher){ KB.lerAoEscolher = false; kbLerVideo(); }
  });
  e.querySelector(".kb-arq").addEventListener("keydown", function(ev){ if(ev.key === "Enter" || ev.key === " "){ ev.preventDefault(); $("kbVideoArq").click(); } });
  $("kbVideoLer").addEventListener("click", kbLerVideo);
  $("kbVideoArqInfo").addEventListener("click", function(ev){ if(ev.target.id === "kbVideoTirar"){ ev.preventDefault(); x.video_novo = ""; kbVideoInfo(); } });
  ["kbProblema", "kbPassosIn"].forEach(function(id){ if(typeof i2DitarMontar === "function") i2DitarMontar(id); });
  $("kbCancelar").addEventListener("click", function(){ KB.editando = null; e.hidden = true; kbPintarArtigo(); });
  $("kbSalvar").addEventListener("click", function(){
    var b = this, av = $("kbEdAviso");
    var art = {acao: "kb.salvar", id: x.id || 0, titulo: $("kbTitulo").value, categoria: $("kbCategoria").value, palavras: $("kbPalavrasIn").value,
      problema: $("kbProblema").value, causa: $("kbCausa").value, passos: $("kbPassosIn").value, obs: $("kbObs").value,
      chamados: $("kbChamados").value.split(/[^0-9]+/).filter(Boolean).map(Number),
      video_url: $("kbVideoUrl").value.trim(), transcricao: x.transcricao || ""};
    if(!art.titulo.trim()){ av.textContent = "Dê um título."; return; }
    if(!art.passos.trim() && !art.problema.trim()){ av.textContent = "Escreva o problema e os passos."; return; }
    if(art.video_url && !/^https:\/\//i.test(art.video_url)){ av.textContent = "O link do vídeo precisa começar com https://"; return; }
    if(KB.lendoVideo){ av.textContent = "Espere a IA terminar de ler o vídeo."; return; }
    var subir = KB.arqVideo && $("kbVideoGuardar").checked && !$("kbVideoGuardar").disabled && x.video_subido !== KB.arqVideo;
    b.disabled = true; b.textContent = subir ? "Enviando o vídeo…" : "Salvando…"; av.textContent = "";
    (subir ? kbSubirVideo(KB.arqVideo, function(t){ b.textContent = t; }).then(function(cam){ x.video_novo = cam; x.video_subido = KB.arqVideo; }) : Promise.resolve()).then(function(){
      art.video_arquivo = x.video_novo || ""; b.textContent = "Salvando…";
      return kbPedir(art);
    }).then(function(){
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
/* ---------- v59: vídeo no editor ---------- */
function kbTamanho(n){ return n >= 1048576 ? (Math.round(n / 104857.6) / 10).toString().replace(".", ",") + " MB" : Math.max(1, Math.round(n / 1024)) + " KB"; }
function kbVideoInfo(){
  var x = KB.editando || {}, f = KB.arqVideo, info = $("kbVideoArqInfo"), g = $("kbVideoGuardar"); if(!info) return;
  var partes = [];
  if(x.video_novo) partes.push('Arquivo guardado no painel ✓ <a href="#" id="kbVideoTirar">tirar do artigo</a>');
  if(f){
    var grande = f.size > 50 * 1048576;
    partes.push("Escolhido: " + esc(f.name) + " (" + kbTamanho(f.size) + ")" + (grande ? " — passa de 50 MB, não dá para guardar no painel: use um link para assistir. A IA ainda consegue ler." : ""));
    g.disabled = grande; if(grande) g.checked = false;
  } else g.disabled = false;
  info.innerHTML = partes.join("<br>");
  $("kbVideoLer").disabled = !f || KB.lendoVideo;
}
function kbSubirVideo(f, passo){
  var tipo = (f.type || (/\.mov$/i.test(f.name) ? "video/quicktime" : /\.webm$/i.test(f.name) ? "video/webm" : "video/mp4")).toLowerCase();
  return acPedir({acao: "kb.videoEnvio", tipo: tipo, tamanho: f.size, nome: f.name}).then(function(j){
    if(passo) passo("Enviando o vídeo (" + kbTamanho(f.size) + ")…");
    return fetch(j.envio, {method: "PUT", headers: {"apikey": SERVIDOR.chave, "Content-Type": tipo, "x-upsert": "false"}, body: f}).then(function(r){
      if(!r.ok) return r.text().then(function(t){ throw new Error("o armazenamento recusou o vídeo (" + r.status + ") " + String(t).slice(0, 120)); });
      return j.caminho;
    });
  });
}
/* o áudio do vídeo, em 16 kHz mono, tirado aqui no navegador (o vídeo não sai daqui para ser lido) */
function kbAudioDoVideo(f, aviso){
  var AC = window.AudioContext || window.webkitAudioContext;
  if(!AC || !window.OfflineAudioContext) return Promise.reject(new Error("este navegador não consegue tirar o áudio do vídeo. Use o Chrome ou o Edge."));
  if(f.size > 400 * 1048576) return Promise.reject(new Error("vídeo grande demais para ler aqui (mais de 400 MB). Corte o trecho que interessa."));
  aviso("Tirando o áudio do vídeo…");
  return f.arrayBuffer().then(function(buf){
    var ctx = new AC();
    return new Promise(function(ok, falha){
      ctx.decodeAudioData(buf, ok, function(){ falha(new Error("não consegui tirar o áudio desse vídeo (formato não suportado ou vídeo sem som).")); });
    }).then(function(aud){ try{ ctx.close(); }catch(e){} return aud; }, function(e){ try{ ctx.close(); }catch(x){} throw e; });
  }).then(function(aud){
    if(aud.duration > 45 * 60) throw new Error("o vídeo passa de 45 minutos. Corte o trecho que interessa.");
    var hz = 16000, off = new OfflineAudioContext(1, Math.max(1, Math.ceil(aud.duration * hz)), hz);
    var src = off.createBufferSource(); src.buffer = aud; src.connect(off.destination); src.start(0);
    return off.startRendering().then(function(r){ return {dados: r.getChannelData(0), hz: hz, dur: aud.duration}; });
  });
}
function kbWav(d, hz){
  var n = d.length, buf = new ArrayBuffer(44 + n * 2), v = new DataView(buf);
  var w = function(o, t){ for(var i = 0; i < t.length; i++) v.setUint8(o + i, t.charCodeAt(i)); };
  w(0, "RIFF"); v.setUint32(4, 36 + n * 2, true); w(8, "WAVE"); w(12, "fmt "); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
  v.setUint32(24, hz, true); v.setUint32(28, hz * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true); w(36, "data"); v.setUint32(40, n * 2, true);
  for(var i = 0; i < n; i++){ var x = Math.max(-1, Math.min(1, d[i])); v.setInt16(44 + i * 2, x < 0 ? x * 0x8000 : x * 0x7fff, true); }
  return new Blob([buf], {type: "audio/wav"});
}
function kbBase64(blob){
  return new Promise(function(ok, falha){ var r = new FileReader(); r.onload = function(){ ok(String(r.result).replace(/^data:[^,]*,/, "")); };
    r.onerror = function(){ falha(new Error("falha ao preparar o áudio")); }; r.readAsDataURL(blob); });
}
function kbSilencio(d){ var s = 0, n = 0; for(var i = 0; i < d.length; i += 4){ s += d[i] * d[i]; n++; } return !n || Math.sqrt(s / n) < 0.003; }
var KB_PARTE = 240;              /* segundos por pedaço: ~7,7 MB de WAV, abaixo do limite da transcrição */
var KB_NEURONS_MIN = 46.63;      /* cota grátis por minuto de fala (igual ao áudio do WhatsApp) */
function kbLerVideo(){
  var f = KB.arqVideo, x = KB.editando; if(!f || !x || KB.lendoVideo) return;
  var av = $("kbVideoAviso"), aviso = function(t){ if(av) av.textContent = t; };
  var cheio = ["kbTitulo", "kbProblema", "kbCausa", "kbPassosIn", "kbObs"].some(function(id){ return $(id).value.trim(); });
  KB.lendoVideo = true; kbVideoInfo();
  var fim = function(){ KB.lendoVideo = false; kbVideoInfo(); };
  kbAudioDoVideo(f, aviso).then(function(a){
    var min = a.dur / 60, cota = Math.round(min * KB_NEURONS_MIN);
    if(cota > 700 && !confirm("O vídeo tem " + Math.round(min) + " min. Ler a fala usa cerca de " + cota + " da cota grátis de IA de hoje (10.000). Continuar?")) throw new Error("cancelado.");
    var linhas = [], i = 0, partes = Math.ceil(a.dur / KB_PARTE);
    var prox = function(){
      if(i >= partes) return Promise.resolve();
      var ini = i * KB_PARTE, fimP = Math.min(a.dur, ini + KB_PARTE), d = a.dados.subarray(Math.floor(ini * a.hz), Math.floor(fimP * a.hz)); i++;
      if(kbSilencio(d)) return prox();
      aviso("Ouvindo o vídeo" + (partes > 1 ? ": parte " + i + " de " + partes : "") + "…");
      return kbBase64(kbWav(d, a.hz)).then(function(b64){
        return kbPedir({acao: "ia.transcrever", audio: b64, conversa: "base de conhecimento", nome: f.name, segundos: Math.round(fimP - ini), comTempo: true});
      }).then(function(j){
        if(j.segmentos && j.segmentos.length) j.segmentos.forEach(function(sg){ linhas.push("[" + kbMmss(ini + sg.s) + "] " + sg.t); });
        else if(j.texto) linhas.push("[" + kbMmss(ini) + "] " + j.texto);
        return prox();
      });
    };
    return prox().then(function(){
      if(!linhas.join(" ").replace(/\[[0-9:]+\]/g, "").trim()) throw new Error("não ouvi fala nesse vídeo. Se for uma gravação de tela sem narração, escreva os passos ou grave de novo explicando em voz alta.");
      x.transcricao = linhas.join("\n");
      aviso("Transcrição pronta (" + linhas.length + " trechos). Escrevendo o artigo…");
      return kbPedir({acao: "kb.gerarVideo", transcricao: x.transcricao, nome: f.name});
    });
  }).then(function(j){
    var ar = j.artigo || {};
    if(cheio && !confirm("Trocar o texto do artigo pelo que a IA escreveu a partir do vídeo? (Cancelar guarda só a transcrição.)")){
      aviso("Transcrição guardada no artigo; o texto ficou como estava. Salve para gravar."); return;
    }
    $("kbTitulo").value = ar.titulo || $("kbTitulo").value; $("kbProblema").value = ar.problema || ""; $("kbCausa").value = ar.causa || "";
    $("kbPassosIn").value = ar.passos || ""; $("kbObs").value = ar.obs || ""; if(ar.palavras) $("kbPalavrasIn").value = ar.palavras;
    aviso("Rascunho escrito pela IA a partir da fala do vídeo, com o tempo de cada passo. Leia, corrija e salve.");
  }).catch(function(e){ aviso(/cancelado/.test(e.message) ? "Leitura cancelada." : "Não deu para ler o vídeo: " + e.message); }).then(fim, fim);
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
      '<button class="ghost i2-btn" type="button" id="kbNovoVideo" title="Escolha um vídeo explicando a solução: a IA ouve e escreve o artigo">Novo a partir de vídeo</button>' +
      '<button class="primary" type="button" id="kbNovo">Novo artigo</button>' +
      '<span class="hint" id="kbStatus" style="margin:0"></span></div></div>' +
    '<div class="kb-grade"><div class="card"><h3>Artigos</h3><ul class="kb-lista" id="kbLista"></ul><div class="hint" id="kbArtVazio" style="margin:4px 0 0" hidden></div></div>' +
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
  $("kbNovoVideo").addEventListener("click", function(){ kbEditor(null); KB.lerAoEscolher = true; $("kbVideoArq").click(); });
  $("kbLista").addEventListener("click", function(e){
    var li = e.target.closest && e.target.closest("[data-kb-abrir]"); if(!li) return;
    KB.aberto = li.getAttribute("data-kb-abrir"); KB.editando = null; KB.lerAoEscolher = false; $("kbEditor").hidden = true; kbPintar();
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
    ".kb-sug ul{margin:4px 0 0;padding-left:16px}#kbSug h4{margin:0 0 8px;font-size:.88rem}" +
    ".kb-modos{display:inline-flex;gap:4px;padding:3px;border:1px solid var(--line);border-radius:10px;margin:2px 0 10px}" +
    ".kb-modos button{border:0;background:transparent;color:var(--fg);padding:6px 14px;border-radius:8px;font:inherit;font-weight:600;cursor:pointer}" +
    ".kb-modos button[aria-selected=\"true\"]{background:var(--accent);color:#fff}" +
    ".kb-player{display:block;width:100%;aspect-ratio:16/9;max-height:62vh;border:0;border-radius:10px;background:#000}" +
    ".kb-fora{display:flex;gap:12px;align-items:center;flex-wrap:wrap;padding:12px;border:1px dashed var(--line);border-radius:10px}" +
    ".kb-tempo{border:1px solid var(--line);background:var(--surface-2);color:var(--fg);border-radius:999px;padding:1px 8px;font:inherit;font-size:.78rem;font-variant-numeric:tabular-nums;cursor:pointer}" +
    ".kb-tempo:hover{border-color:var(--accent)}.kb-passos li{margin:3px 0}" +
    ".kb-transc{margin-top:14px}.kb-transc summary{cursor:pointer;color:var(--muted);font-size:.86rem}.kb-transc div{max-height:40vh;overflow:auto;margin-top:6px}.kb-transc p{margin:2px 0;font-size:.86rem}" +
    ".kb-video{margin:12px 0 0;border:1px solid var(--line);border-radius:10px;padding:10px 12px}.kb-video legend{font-size:.86rem;color:var(--muted);padding:0 6px}" +
    ".kb-arq{display:inline-flex;align-items:center;cursor:pointer}.kb-guardar{display:inline-flex;gap:6px;align-items:center}";
  document.head.appendChild(st);
})(0);
