"use strict";
/* ---------------- v55: mais usos da IA grátis (Cloudflare) ----------------
   Tudo pela mesma cota do dia da Captura (o quadro "IA hoje" mostra o gasto).
   A IA sugere; quem decide e grava é a pessoa. Nada daqui grava no Bitrix.
   1. "Já aconteceu antes" pelo sentido: cada chamado carregado vira um
      "significado" (vetor) guardado no servidor, uma vez só por texto.
   2. Problema em massa: chamados abertos nas últimas 48 h muito parecidos
      entre si viram um aviso no topo do Painel.
   3. Foto da etiqueta → marca, modelo e série no cadastro do Parque.
   4. Print de erro → sistema, mensagem e código, no Documentar.
   5. Ditar por voz: nos detalhes (Abrir chamado), na resolução e nas tarefas.
   6. Categoria, subcategoria e prioridade sugeridas no Abrir chamado.
   7. Resumo do chamado, 8. rascunho de resposta ao solicitante e
   9. texto do relatório da semana. */

var I2 = {enviado: "ctip.vetEnviado", desligada: false, indexando: false, massaDispensa: "ctip.massaDispensa"};
function i2Ligada(){ return !!(SERVIDOR.url && typeof acPedir === "function" && !I2.desligada && (typeof capIa === "undefined" || capIa.ligada)); }
function i2Pedir(corpo){
  return acPedir(corpo).then(function(j){
    if(j && j.uso && typeof capUsoPintar === "function") capUsoPintar(j.uso);
    return j;
  }, function(e){
    if(e && e.status === 409 && /não está ligada/.test(e.message || "")) I2.desligada = true;
    throw e;
  });
}
function i2Limpo(t){ return String(t == null ? "" : t).replace(/<[^>]+>/g, " ").replace(/\[\/?[a-z]+[^\]]*\]/gi, " ").replace(/\s+/g, " ").trim(); }
function i2TextoChamado(c){
  return [c.titulo, [c.categoria, c.subcategoria].filter(Boolean).join(" / "), c.equipamento ? "Equipamento: " + c.equipamento : "",
          i2Limpo(c.detalhes), c.resolucao ? "Resolução: " + i2Limpo(c.resolucao) : ""].filter(Boolean).join("\n").slice(0, 5000);
}
function i2Hash(s){ var h = 0; for(var i = 0; i < s.length; i++){ h = ((h << 5) - h + s.charCodeAt(i)) | 0; } return String(h); }
function i2Chamado(id){ var r = null; (chamados || []).forEach(function(c){ if(String(c.id) === String(id)) r = c; }); return r; }
function i2Btn(texto, titulo){
  var b = document.createElement("button");
  b.type = "button"; b.className = "ghost i2-btn"; b.textContent = texto; if(titulo) b.title = titulo;
  return b;
}
function i2Ocupado(b, sim, texto){
  if(sim){ b.dataset.txt = b.textContent; b.disabled = true; b.textContent = texto || "A IA está lendo…"; }
  else { b.disabled = false; if(b.dataset.txt) b.textContent = b.dataset.txt; }
}
function i2Copiar(t, msg){
  var ok = function(){ toast(msg || "Copiado."); };
  try{ navigator.clipboard.writeText(t).then(ok, function(){ prompt("Copie:", t); }); }catch(e){ prompt("Copie:", t); }
}
/* foto/print vira JPEG de até 1280 px antes de ir (menos dados, mesma leitura) */
function i2Jpeg(arq){
  return new Promise(function(ok, falha){
    var url = URL.createObjectURL(arq), img = new Image();
    img.onload = function(){
      var k = Math.min(1, 1280 / Math.max(img.naturalWidth, img.naturalHeight)), c = document.createElement("canvas");
      c.width = Math.max(1, Math.round(img.naturalWidth * k)); c.height = Math.max(1, Math.round(img.naturalHeight * k));
      var g = c.getContext("2d"); g.fillStyle = "#fff"; g.fillRect(0, 0, c.width, c.height); g.drawImage(img, 0, 0, c.width, c.height);
      URL.revokeObjectURL(url);
      ok(c.toDataURL("image/jpeg", 0.85).replace(/^data:[^,]*,/, ""));
    };
    img.onerror = function(){ URL.revokeObjectURL(url); falha(new Error("não consegui abrir a imagem (use JPG ou PNG)")); };
    img.src = url;
  });
}
function i2EscolherImagem(depois, camera){
  var inp = document.createElement("input");
  inp.type = "file"; inp.accept = "image/*"; if(camera) inp.setAttribute("capture", "environment");
  inp.addEventListener("change", function(){ if(inp.files && inp.files[0]) depois(inp.files[0]); });
  inp.click();
}
/* caixinha de resultado com botões */
function i2Caixa(id, antesDe, pai){
  var d = $(id);
  if(!d){
    d = document.createElement("div"); d.id = id; d.className = "i2-caixa";
    if(antesDe && antesDe.parentNode) antesDe.parentNode.insertBefore(d, antesDe); else if(pai) pai.appendChild(d);
  }
  d.hidden = false;
  return d;
}

/* ---------- 1. significado dos chamados (vetores) ---------- */
function i2Indexar(){
  if(!i2Ligada() || I2.indexando) return;
  var feitos = load(I2.enviado, {}) || {};
  var falta = (chamados || []).filter(function(c){
    if(c.origem !== "bitrix") return false;
    var t = i2TextoChamado(c); if(!t) return false;
    return feitos[c.id] !== i2Hash(t + "|" + (fechado(c) ? 1 : 0));
  });
  if(!falta.length){ i2Massa(); return; }
  I2.indexando = true;
  var lote = function(i){
    if(i >= falta.length){ I2.indexando = false; save(I2.enviado, feitos); i2Massa(); return; }
    var parte = falta.slice(i, i + 50);
    i2Pedir({acao: "ia.indexar", itens: parte.map(function(c){ return {id: Number(c.id), titulo: c.titulo || "", texto: i2TextoChamado(c), fechado: fechado(c)}; })}).then(function(){
      parte.forEach(function(c){ feitos[c.id] = i2Hash(i2TextoChamado(c) + "|" + (fechado(c) ? 1 : 0)); });
      save(I2.enviado, feitos);
      lote(i + 50);
    }, function(){ I2.indexando = false; save(I2.enviado, feitos); });
  };
  lote(0);
}
var i2IdxTimer = null;
function i2IndexarDepois(){ clearTimeout(i2IdxTimer); i2IdxTimer = setTimeout(i2Indexar, 4000); }

/* "Já aconteceu antes" ganha a lista pelo sentido, em cima da lista por palavras */
var I2P = {id: null, seq: 0};
function i2Parecidos(){
  var sel = $("dChamado"), alvo = $("pcLista");
  if(!sel || !alvo) return;
  var id = sel.value || null;
  if(id === I2P.id) return;
  I2P.id = id;
  var box = $("i2Sentido");
  if(!box){
    box = document.createElement("div"); box.id = "i2Sentido";
    var pr = $("pcResumo"); pr.parentNode.insertBefore(box, pr);
  }
  if(!id || !i2Ligada()){ box.innerHTML = ""; return; }
  var c = i2Chamado(id), seq = ++I2P.seq;
  box.innerHTML = '<div class="hint">Procurando chamados parecidos pelo sentido…</div>';
  var pedido = {acao: "ia.parecidos", id: Number(id), n: 6, artigos: true};
  if(c) pedido.texto = i2TextoChamado(c);
  i2Pedir(pedido).then(function(j){
    if(seq !== I2P.seq) return;
    var itens = (j.itens || []).filter(function(x){ return x.sim >= 0.6; }).slice(0, 5);
    var arts = (j.artigos || []).filter(function(x){ return x.sim >= 0.55; });
    if(!itens.length && !arts.length){ box.innerHTML = '<div class="hint">Pelo sentido (IA): nenhum chamado ou artigo parecido o bastante.</div>'; return; }
    box.innerHTML = '<h4 class="i2-tit">Parecidos pelo sentido (IA)</h4>' +
      (arts.length ? '<ul class="i2-lista">' + arts.map(function(a){
        return '<li><span class="tag ok">base de conhecimento</span> <b>' + esc(a.titulo) + '</b> <span class="hint" style="margin:0">' + Math.round(a.sim * 100) + "% parecido</span>" +
          ' <button class="mini" type="button" data-i2-artigo="' + a.id + '">abrir artigo</button></li>';
      }).join("") + "</ul>" : "") +
      '<ul class="coment">' + itens.map(function(x){
        var o = i2Chamado(x.id), res = o && o.resolucao ? i2Limpo(o.resolucao) : "";
        var estado = o ? (fechado(o) ? "concluído" : "ainda aberto · " + (o.etapa || "")) : "fora dos carregados";
        return "<li><div class=\"cm-topo\"><b>#" + esc(x.id) + " " + esc((o && o.titulo) || x.titulo || "") + "</b><span>" + Math.round(x.sim * 100) + "% parecido · " + esc(estado) + "</span></div>" +
          (res ? '<div class="cm-txt">' + esc(res.slice(0, 600)) + "</div>" : '<div class="cm-txt" style="color:var(--muted)">Sem resolução escrita.</div>') +
          '<div class="row-end" style="justify-content:flex-start;margin-top:8px">' +
            (res ? '<button class="mini" type="button" data-i2-usar="' + esc(x.id) + '">Usar como base da resolução</button>' : "") +
            (o ? '<button class="mini" type="button" data-i2-abrir="' + esc(x.id) + '">Abrir este chamado</button>' : "") + "</div></li>";
      }).join("") + "</ul>" +
      '<div class="hint">Pelo sentido: acha o mesmo problema escrito com outras palavras. A lista de baixo continua sendo a conta por palavras.</div>';
  }, function(e){ if(seq === I2P.seq) box.innerHTML = '<div class="hint">Busca pelo sentido indisponível: ' + esc(e.message) + "</div>"; });
}
document.addEventListener("click", function(e){
  var t = e.target; if(!t.getAttribute) return;
  var usar = t.getAttribute("data-i2-usar"), abrir = t.getAttribute("data-i2-abrir"), art = t.getAttribute("data-i2-artigo");
  if(usar){
    var o = i2Chamado(usar); if(!o || !o.resolucao) return;
    var ta = $("dResolucao"), antes = ta.value.trim();
    ta.value = (antes ? antes + "\n\n" : "") + i2Limpo(o.resolucao);
    var b = document.querySelector('.subtabs button[data-sub="fdoc"]'); if(b) b.click();
    ta.focus(); toast("Copiado para a Resolução. Ajuste o texto e clique em Salvar.");
  }
  if(abrir){ $("dChamado").value = abrir; carregarItem(abrir); window.scrollTo(0, 0); }
  if(art && typeof kbAbrir === "function") kbAbrir(art);
});

/* ---------- 2. problema em massa ---------- */
var I2M = {ultima: 0, grupos: []};
function i2Massa(forcar){
  if(!i2Ligada()) return;
  if(!forcar && Date.now() - I2M.ultima < 300000) return;
  I2M.ultima = Date.now();
  var limite = Date.now() - 48 * 3600000;
  var ids = (chamados || []).filter(function(c){ return c.origem === "bitrix" && !fechado(c) && new Date(c.aberto).getTime() >= limite; })
    .map(function(c){ return Number(c.id); });
  if(ids.length < 3){ I2M.grupos = []; i2MassaPintar(); return; }
  i2Pedir({acao: "ia.grupos", ids: ids, limiar: 0.78, minimo: 3}).then(function(j){ I2M.grupos = j.grupos || []; i2MassaPintar(); }, function(){});
}
function i2MassaPintar(){
  var dis = load(I2.massaDispensa, {}) || {};
  var gs = I2M.grupos.filter(function(g){ return !dis[g.ids.join(",")]; });
  var box = $("i2Massa");
  var tab = $("tab-painel");
  if(!tab) return;
  if(!gs.length){ if(box) box.hidden = true; return; }
  if(!box){ box = document.createElement("div"); box.id = "i2Massa"; box.className = "i2-massa"; var ref = tab.querySelector(".lead") || tab.firstElementChild; ref.parentNode.insertBefore(box, ref.nextSibling); }
  box.hidden = false;
  box.innerHTML = gs.map(function(g){
    return '<div class="i2-massa-g"><b>Possível problema em massa:</b> ' + g.ids.length + " chamados parecidos abertos nas últimas 48 h" +
      (g.sim ? " (" + Math.round(g.sim * 100) + "% parecidos)" : "") + ".<ul>" +
      g.ids.map(function(id){ var c = i2Chamado(id); return '<li><a href="#" data-i2-abrir-doc="' + id + '">#' + id + " " + esc(c ? c.titulo : "") + "</a>" + (c && c.solicitante ? " · " + esc(c.solicitante) : "") + "</li>"; }).join("") +
      '</ul><button class="mini" type="button" data-i2-dispensa="' + g.ids.join(",") + '">dispensar aviso</button></div>';
  }).join("");
}
document.addEventListener("click", function(e){
  var t = e.target; if(!t.getAttribute) return;
  var d = t.getAttribute("data-i2-dispensa"), a = t.getAttribute("data-i2-abrir-doc");
  if(d){ var dis = load(I2.massaDispensa, {}) || {}; dis[d] = Date.now(); save(I2.massaDispensa, dis); i2MassaPintar(); }
  if(a){
    e.preventDefault();
    var b = document.querySelector('nav.tabs button[data-tab="documentar"]'); if(b) b.click();
    $("dChamado").value = a; carregarItem(a); window.scrollTo(0, 0);
  }
});

/* ---------- 3. foto da etiqueta → cadastro do Parque ---------- */
function i2EtiquetaMontar(){
  var caixa = $("invNovo"); if(!caixa || !$("invN_marca") || $("i2Etiqueta")) return;
  var d = document.createElement("div"); d.id = "i2Etiqueta"; d.className = "i2-linha";
  var b = i2Btn("Ler etiqueta com IA (foto)", "Tire foto da etiqueta, da caixa ou da tela Sobre do equipamento");
  d.appendChild(b);
  var st = document.createElement("span"); st.className = "hint"; st.style.margin = "0"; st.textContent = "Marca, modelo e série vêm da foto; confira antes de salvar.";
  d.appendChild(st);
  var g = caixa.querySelector(".grid"); caixa.insertBefore(d, g);
  b.addEventListener("click", function(){
    if(!i2Ligada()){ toast("A IA não está ligada."); return; }
    i2EscolherImagem(function(arq){
      i2Ocupado(b, true, "Lendo a foto…"); st.textContent = "";
      i2Jpeg(arq).then(function(b64){ return i2Pedir({acao: "ia.imagem", modo: "etiqueta", imagem: b64}); }).then(function(j){
        var x = j.dados || {}, mudou = [];
        var poe = function(campo, v, rot){
          var el = $("invN_" + campo); if(!el || !v) return;
          if(el.value.trim() && el.value.trim().toLowerCase() !== String(v).toLowerCase()){ mudou.push(rot + " (no cadastro: " + el.value.trim() + "; na foto: " + v + ")"); return; }
          if(!el.value.trim()){ el.value = v; el.classList.add("i2-sugerido"); el.dispatchEvent(new Event("input", {bubbles: true})); }
        };
        poe("marca", x.marca, "marca"); poe("modelo", x.modelo, "modelo"); poe("serie", x.serie, "série"); poe("imei", x.imei, "IMEI");
        var tp = $("invN_tipo");
        if(tp && !tp.value && x.tipo){
          Array.prototype.forEach.call(tp.options, function(o){ if(o.value && semAcento(o.textContent).indexOf(semAcento(x.tipo)) === 0) tp.value = o.value; });
          if(tp.value) tp.classList.add("i2-sugerido");
        }
        var lidos = [x.marca, x.modelo, x.serie ? "S/N " + x.serie : "", x.imei ? "IMEI " + x.imei : ""].filter(Boolean);
        st.textContent = lidos.length ? "Lido da foto: " + lidos.join(" · ") + ". Confira antes de salvar." + (mudou.length ? " Diferente do que já estava: " + mudou.join("; ") + "." : "")
          : "A IA não conseguiu ler a etiqueta. Tente uma foto mais próxima e com luz.";
      }, function(e){ st.textContent = "Não consegui ler: " + e.message; }).then(function(){ i2Ocupado(b, false); });
    }, true);
  });
}

/* ---------- 4. print de erro → texto (Documentar) ---------- */
function i2PrintMontar(){
  var doc = $("sub-fdoc"); if(!doc || $("i2Print")) return;
  var d = document.createElement("div"); d.className = "bloco"; d.id = "i2Print";
  d.innerHTML = '<h3>Ler print do erro (IA)</h3><div class="i2-linha"></div>' +
    '<div class="hint" style="margin:6px 0 0">Escolha o print da tela com o erro (ou use o último anexado ao lado). A IA copia a mensagem e o código do erro.</div>' +
    '<div id="i2PrintRes"></div>';
  doc.insertBefore(d, doc.firstChild);
  var b = i2Btn("Escolher print"), b2 = i2Btn("Ler o último anexado", "A última imagem escolhida na caixa de anexos, ainda não enviada");
  d.querySelector(".i2-linha").appendChild(b); d.querySelector(".i2-linha").appendChild(b2);
  var ler = function(arq, botao){
    if(!i2Ligada()){ toast("A IA não está ligada."); return; }
    i2Ocupado(botao, true, "Lendo o print…");
    i2Jpeg(arq).then(function(b64){ return i2Pedir({acao: "ia.imagem", modo: "erro", imagem: b64}); }).then(function(j){
      var x = j.dados || {};
      var linha = "Erro visto" + (x.sistema ? " no " + x.sistema : "") + (x.codigo ? " (código " + x.codigo + ")" : "") + (x.mensagem ? ': "' + x.mensagem + '"' : "");
      var r = $("i2PrintRes");
      r.innerHTML = '<div class="i2-caixa">' +
        (x.sistema ? "<div><b>Sistema:</b> " + esc(x.sistema) + "</div>" : "") +
        (x.codigo ? "<div><b>Código:</b> " + esc(x.codigo) + "</div>" : "") +
        (x.mensagem ? "<div><b>Mensagem:</b> " + esc(x.mensagem) + "</div>" : "") +
        (x.resumo ? '<div class="hint" style="margin:4px 0 0">' + esc(x.resumo) + "</div>" : "") +
        (!x.mensagem && !x.resumo ? '<div class="hint">A IA não achou texto de erro nesse print.</div>' : "") +
        '<div class="row-end" style="justify-content:flex-start;margin-top:8px">' +
          (x.mensagem || x.resumo ? '<button class="mini" type="button" id="i2PrintTeste">Pôr nos Testes realizados</button><button class="mini" type="button" id="i2PrintCopiar">Copiar</button>' : "") + "</div></div>";
      var texto = x.mensagem || x.resumo ? (x.mensagem ? linha : "Erro visto: " + x.resumo) : "";
      if($("i2PrintTeste")) $("i2PrintTeste").addEventListener("click", function(){
        $("dTesteIn").value = texto.slice(0, 300); $("dTesteAdd").click(); toast("Incluído nos Testes realizados. Clique em Salvar para gravar.");
      });
      if($("i2PrintCopiar")) $("i2PrintCopiar").addEventListener("click", function(){ i2Copiar(texto + (x.resumo && x.mensagem ? "\n" + x.resumo : "")); });
    }, function(e){ $("i2PrintRes").innerHTML = '<div class="hint" style="color:var(--crit)">Não consegui ler: ' + esc(e.message) + "</div>"; }).then(function(){ i2Ocupado(botao, false); });
  };
  b.addEventListener("click", function(){ i2EscolherImagem(function(arq){ ler(arq, b); }); });
  b2.addEventListener("click", function(){
    var cx = null;
    (typeof ANX_CAIXAS !== "undefined" ? ANX_CAIXAS : []).forEach(function(c){ if($("cardAnexos") && $("cardAnexos").contains(c.el)) cx = c; });
    var imgs = cx ? cx.pend.filter(function(p){ return /^image\//i.test(p.f.type || ""); }) : [];
    if(!imgs.length){ toast("Nenhuma imagem escolhida na caixa de anexos. Use Escolher print."); return; }
    ler(imgs[imgs.length - 1].f, b2);
  });
}

/* ---------- 5. ditar por voz ---------- */
var I2V = {gravador: null, partes: [], inicio: 0, campo: null, botao: null, timer: null};
function i2Ditar(campo, botao){
  if(I2V.gravador){ I2V.gravador.stop(); return; }
  if(!i2Ligada()){ toast("A IA não está ligada."); return; }
  if(!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia || typeof MediaRecorder === "undefined"){ toast("Este navegador não grava áudio."); return; }
  navigator.mediaDevices.getUserMedia({audio: true}).then(function(fluxo){
    var tipo = ["audio/webm;codecs=opus", "audio/webm", "audio/mp4", "audio/ogg"].filter(function(t){ return MediaRecorder.isTypeSupported && MediaRecorder.isTypeSupported(t); })[0];
    var g = tipo ? new MediaRecorder(fluxo, {mimeType: tipo}) : new MediaRecorder(fluxo);
    I2V.gravador = g; I2V.partes = []; I2V.inicio = Date.now(); I2V.campo = campo; I2V.botao = botao;
    g.ondataavailable = function(e){ if(e.data && e.data.size) I2V.partes.push(e.data); };
    g.onstop = function(){
      clearInterval(I2V.timer);
      fluxo.getTracks().forEach(function(t){ t.stop(); });
      var seg = Math.max(1, Math.round((Date.now() - I2V.inicio) / 1000));
      var blob = new Blob(I2V.partes, {type: g.mimeType || "audio/webm"});
      I2V.gravador = null;
      botao.classList.remove("i2-gravando"); botao.disabled = true; botao.textContent = "Transcrevendo…";
      var ext = /mp4/.test(blob.type) ? "m4a" : (/ogg/.test(blob.type) ? "ogg" : "webm");
      var tr = typeof audTranscrever === "function" ? audTranscrever(blob, "ditado-" + Date.now() + "." + ext, "ditado", seg) : Promise.reject(new Error("transcrição indisponível"));
      tr.then(function(r){
        var t = String(r.texto || "").trim();
        if(!t){ toast("Não entendi nada no áudio. Tente de novo mais perto do microfone."); return; }
        var v = campo.value;
        campo.value = v + (v && !/\s$/.test(v) ? " " : "") + t;
        campo.dispatchEvent(new Event("input", {bubbles: true}));
        campo.focus();
      }, function(e){ toast("Não consegui transcrever: " + e.message); }).then(function(){ botao.disabled = false; botao.textContent = "Ditar"; });
    };
    g.start(1000);
    botao.classList.add("i2-gravando");
    var pinta = function(){ var s = Math.round((Date.now() - I2V.inicio) / 1000); botao.textContent = "Parar (" + Math.floor(s / 60) + ":" + ("0" + s % 60).slice(-2) + ")"; if(s >= 180) g.stop(); };
    pinta(); I2V.timer = setInterval(pinta, 500);
  }, function(){ toast("Sem permissão para usar o microfone. Libere no cadeado da barra de endereço."); });
}
function i2DitarMontar(id){
  var campo = $(id); if(!campo || campo.dataset.i2Ditar) return;
  campo.dataset.i2Ditar = "1";
  var b = i2Btn("Ditar", "Fale e a IA escreve aqui (até 3 minutos)");
  b.classList.add("i2-mic");
  var linha = document.createElement("div"); linha.className = "i2-linha i2-linha-campo"; linha.appendChild(b);
  campo.parentNode.insertBefore(linha, campo.nextSibling);
  b.addEventListener("click", function(){ i2Ditar(campo, b); });
}

/* ---------- 6. classificação sugerida (Abrir chamado) ---------- */
function i2ClassMontar(){
  var cat = $("fCategoria"); if(!cat || $("i2Class")) return;
  var campoCat = cat.closest(".field"), grade = campoCat && campoCat.parentNode;
  var d = document.createElement("div"); d.id = "i2Class"; d.className = "i2-linha";
  var b = i2Btn("Sugerir categoria e prioridade com IA", "A IA lê o nome e os detalhes e escolhe entre as opções do Bitrix");
  var st = document.createElement("span"); st.className = "hint"; st.style.margin = "0";
  d.appendChild(b); d.appendChild(st);
  grade.parentNode.insertBefore(d, grade.nextSibling);
  var ops = function(id){ return Array.prototype.map.call($(id).options, function(o){ return o.value ? o.textContent : ""; }).filter(Boolean); };
  b.addEventListener("click", function(){
    if(!i2Ligada()){ toast("A IA não está ligada."); return; }
    var titulo = $("fTitulo").value.trim(), det = $("fDetalhes").value.trim();
    if(!titulo && !det){ st.textContent = "Escreva o nome ou os detalhes do chamado primeiro."; return; }
    i2Ocupado(b, true); st.textContent = "";
    i2Pedir({acao: "ia.classificar", titulo: titulo, detalhes: det, opcoes: {categoria: ops("fCategoria"), subcategoria: ops("fSubcategoria"), prioridade: ops("fPrioridade")}}).then(function(j){
      var feitos = [];
      [["fCategoria", j.categoria], ["fSubcategoria", j.subcategoria], ["fPrioridade", j.prioridade]].forEach(function(p){
        var sel = $(p[0]); if(!p[1]) return;
        Array.prototype.forEach.call(sel.options, function(o){ if(o.value && o.textContent === p[1]){ sel.value = o.value; sel.classList.add("i2-sugerido"); feitos.push(p[1].replace(/\s*\(.*$/, "")); } });
        sel.dispatchEvent(new Event("change", {bubbles: true}));
      });
      st.textContent = feitos.length ? "Sugerido: " + feitos.join(" · ") + (j.porque ? " — " + j.porque : "") + ". Confira antes de criar." : "A IA não achou opção que sirva; escolha à mão.";
    }, function(e){ st.textContent = "Não consegui sugerir: " + e.message; }).then(function(){ i2Ocupado(b, false); });
  });
}

/* ---------- 7. resumo do chamado (Documentar) ---------- */
function i2TextoDe(id){ var el = $(id); return el ? i2Limpo(el.innerText || el.textContent || "") : ""; }
function i2DadosFicha(){
  var listas = function(id){ var el = $(id); if(!el) return ""; return Array.prototype.map.call(el.querySelectorAll("li"), function(li){ return "- " + i2Limpo(li.innerText || li.textContent); }).join("\n"); };
  var c = i2Chamado($("dChamado").value);
  return [
    "Chamado " + i2TextoDe("tkId") + " " + i2TextoDe("tkTitulo"),
    c ? "Solicitante: " + (c.solicitante || "") + " · Etapa: " + (c.etapa || "") + " · Categoria: " + [c.categoria, c.subcategoria].filter(Boolean).join(" / ") : "",
    "Detalhes: " + i2TextoDe("tkDetalhe"),
    "Testes realizados:\n" + listas("listaTestes"),
    "Próximos passos:\n" + listas("listaPassos"),
    "Tarefas realizadas:\n" + listas("listaTarefas"),
    "Resolução: " + ($("dResolucao") ? $("dResolucao").value.trim() : ""),
    "Por onde passou:\n" + listas("histLista"),
    "Comentários:\n" + listas("listaComentarios")
  ].filter(function(x){ return x && !/:\s*$/.test(x); }).join("\n").slice(0, 11000);
}
function i2ResumoMontar(){
  var tk = document.querySelector("#dContexto .ticket"); if(!tk || $("i2Resumir")) return;
  var d = document.createElement("div"); d.className = "i2-linha"; d.style.marginTop = "10px";
  var b = i2Btn("Resumir com IA", "Junta detalhes, testes, tarefas, histórico e comentários em poucas linhas"); b.id = "i2Resumir";
  d.appendChild(b); tk.appendChild(d);
  b.addEventListener("click", function(){
    if(!i2Ligada()){ toast("A IA não está ligada."); return; }
    i2Ocupado(b, true);
    i2Pedir({acao: "ia.texto", modo: "resumo", dados: i2DadosFicha()}).then(function(j){
      var cx = i2Caixa("i2ResumoCx", null, tk);
      cx.innerHTML = '<div class="i2-cab"><b>Resumo (IA)</b><button class="mini" type="button" id="i2ResumoFecha">fechar</button></div><div class="i2-texto">' + esc(j.texto) + "</div>";
      $("i2ResumoFecha").addEventListener("click", function(){ cx.hidden = true; });
    }, function(e){ toast("Não consegui resumir: " + e.message); }).then(function(){ i2Ocupado(b, false); });
  });
}

/* ---------- 8. rascunho de resposta ao solicitante (Respostas prontas) ---------- */
function i2RespostaMontar(){
  var rp = $("rpCaixa"); if(!rp || $("i2Resposta")) return;
  var linha = rp.querySelector(".lote-topo");
  var b = i2Btn("Escrever com IA", "Rascunho a partir da resolução e da situação do chamado; você revisa antes de copiar"); b.id = "i2Resposta";
  linha.appendChild(b);
  b.addEventListener("click", function(){
    if(!i2Ligada()){ toast("A IA não está ligada."); return; }
    var c = i2Chamado($("dChamado").value);
    if(!c){ toast("Abra um chamado primeiro."); return; }
    var passos = $("listaPassos") ? Array.prototype.map.call($("listaPassos").querySelectorAll("li"), function(li){ return i2Limpo(li.innerText); }).join("; ") : "";
    var dados = "Solicitante: " + (c.solicitante || "") + "\nChamado #" + c.id + ": " + (c.titulo || "") + "\nEtapa: " + (c.etapa || "") +
      "\nResolução: " + ($("dResolucao").value.trim() || "(ainda sem resolução)") + (passos ? "\nPróximos passos: " + passos : "");
    i2Ocupado(b, true, "Escrevendo…");
    i2Pedir({acao: "ia.texto", modo: "resposta", dados: dados}).then(function(j){
      var ta = $("rpTexto"); ta.hidden = false; ta.value = j.texto; $("rpCopiar").disabled = false;
      $("rpNota").textContent = "Rascunho da IA: leia e ajuste antes de copiar.";
    }, function(e){ toast("Não consegui escrever: " + e.message); }).then(function(){ i2Ocupado(b, false); });
  });
}

/* ---------- 9. texto do relatório da semana (Exportar) ---------- */
function i2RelatorioDados(){
  var linhas = null, bx = baixarCsv, tt = toast;
  baixarCsv = function(nome, L){ linhas = L; };
  toast = function(){};
  try{ exportarResumo(); } finally { baixarCsv = bx; toast = tt; }
  var p = periodoSel();
  var concl = baseExport().filter(function(c){ return fechado(c) && dentroDoPeriodo(concluidoEm(c), p); }).slice(0, 40);
  return "Resumo (CSV, separado por ;):\n" + (linhas || []).join("\n").replace(/^﻿/, "") +
    "\n\nChamados concluídos no período (até 40):\n" + concl.map(function(c){
      return "- #" + c.id + " " + (c.titulo || "") + " [" + (c.categoria || "sem categoria") + "]" + (c.resolucao ? ": " + i2Limpo(c.resolucao).slice(0, 160) : "");
    }).join("\n");
}
function i2RelatorioMontar(){
  var card = $("cardExport"); if(!card || $("i2Relatorio")) return;
  var botoes = card.querySelector(".exp-botoes");
  var b = i2Btn("Escrever o texto do relatório com IA", "Usa os números do resumo do período escolhido e os chamados concluídos"); b.id = "i2Relatorio";
  botoes.appendChild(b);
  b.addEventListener("click", function(){
    if(!i2Ligada()){ toast("A IA não está ligada."); return; }
    var dados;
    try{ dados = i2RelatorioDados(); }catch(e){ toast("Não consegui montar os números: " + e.message); return; }
    i2Ocupado(b, true, "Escrevendo…");
    i2Pedir({acao: "ia.texto", modo: "relatorio", dados: dados.slice(0, 29000)}).then(function(j){
      var cx = i2Caixa("i2RelatorioCx", null, card);
      cx.innerHTML = '<div class="i2-cab"><b>Texto do relatório (IA)</b><span><button class="mini" type="button" id="i2RelCopiar">copiar</button> ' +
        '<button class="mini" type="button" id="i2RelFecha">fechar</button></span></div><textarea id="i2RelTexto" rows="12"></textarea>' +
        '<div class="hint">Rascunho: confira os números com o resumo em CSV antes de mandar.</div>';
      $("i2RelTexto").value = j.texto;
      $("i2RelCopiar").addEventListener("click", function(){ i2Copiar($("i2RelTexto").value, "Texto do relatório copiado."); });
      $("i2RelFecha").addEventListener("click", function(){ cx.hidden = true; });
    }, function(e){ toast("Não consegui escrever: " + e.message); }).then(function(){ i2Ocupado(b, false); });
  });
}

/* teste dos formatos da Cloudflare (administrador): i2Teste() no console */
function i2Teste(){
  var c = document.createElement("canvas"); c.width = 640; c.height = 220;
  var g = c.getContext("2d"); g.fillStyle = "#fff"; g.fillRect(0, 0, 640, 220); g.fillStyle = "#c00"; g.font = "bold 26px Arial";
  g.fillText("Microsoft Outlook", 20, 50); g.fillStyle = "#000"; g.font = "22px Arial";
  g.fillText("Erro 0x800CCC0E: nao foi possivel", 20, 110); g.fillText("conectar ao servidor de e-mail.", 20, 145);
  return i2Pedir({acao: "ia.teste", imagem: c.toDataURL("image/jpeg", 0.9).replace(/^data:[^,]*,/, "")});
}

(function espera(n){
  var pronto = typeof aposPainel !== "undefined" && $("dChamado") && $("fDetalhes") && typeof acPedir === "function";
  if(!pronto){ if(n < 300) setTimeout(function(){ espera(n + 1); }, 200); return; }
  aposPainel.push(i2IndexarDepois);
  i2IndexarDepois();
  setInterval(function(){ if(!document.hidden) i2Massa(); }, 300000);
  /* a ficha troca o seletor sem disparar "change" (clique no painel/kanban) */
  setInterval(function(){
    var aba = document.querySelector('nav.tabs button[data-tab="documentar"]');
    if(aba && aba.getAttribute("aria-selected") === "true") i2Parecidos();
  }, 600);
  i2PrintMontar(); i2ResumoMontar(); i2ClassMontar(); i2RelatorioMontar();
  ["fDetalhes", "dResolucao"].forEach(i2DitarMontar);
  /* o que é montado depois por outros arquivos */
  var tenta = function(k){ i2RespostaMontar(); i2DitarMontar("tfIn"); if(k < 100 && (!$("i2Resposta") || !$("tfIn"))) setTimeout(function(){ tenta(k + 1); }, 300); };
  tenta(0);
  if(typeof invNovoAbrir === "function"){
    var abrir = invNovoAbrir;
    invNovoAbrir = function(){ var r = abrir.apply(this, arguments); i2EtiquetaMontar(); return r; };
  } else {
    var t2 = function(k){ if(typeof invNovoAbrir === "function"){ var ab = invNovoAbrir; invNovoAbrir = function(){ var r = ab.apply(this, arguments); i2EtiquetaMontar(); return r; }; } else if(k < 100) setTimeout(function(){ t2(k + 1); }, 300); };
    t2(0);
  }
  var s = document.createElement("style");
  s.textContent = ".i2-linha{display:flex;flex-wrap:wrap;align-items:center;gap:8px;margin:8px 0}" +
    ".i2-linha-campo{margin:6px 0 0}" +
    ".i2-btn{font-size:.8rem;padding:5px 11px}.i2-btn::before{content:\"✦ \";color:var(--accent)}" +
    ".i2-mic::before{content:\"● \";color:var(--crit)}.i2-gravando{border-color:var(--crit)!important;color:var(--crit)!important}" +
    ".i2-sugerido{outline:2px solid var(--warn);outline-offset:1px}" +
    ".i2-caixa{margin:10px 0 0;padding:10px 12px;border:1px solid var(--line);border-radius:10px;background:var(--surface-2);font-size:.86rem}" +
    ".i2-caixa[hidden]{display:none}.i2-caixa textarea{width:100%;margin-top:6px}" +
    ".i2-cab{display:flex;justify-content:space-between;align-items:center;gap:8px;margin-bottom:6px}" +
    ".i2-texto{white-space:pre-wrap;line-height:1.5}" +
    ".i2-tit{margin:0 0 8px;font-size:.9rem}.i2-lista{list-style:none;margin:0 0 10px;padding:0;display:flex;flex-direction:column;gap:6px;font-size:.84rem}" +
    "#i2Sentido{margin:0 0 14px;padding-bottom:12px;border-bottom:1px solid var(--line)}#i2Sentido:empty{display:none}" +
    ".i2-massa{margin:0 0 14px;padding:12px 14px;border:1px solid var(--warn);border-radius:12px;background:var(--warn-bg);font-size:.86rem}" +
    ".i2-massa[hidden]{display:none}.i2-massa-g+.i2-massa-g{margin-top:10px;padding-top:10px;border-top:1px solid var(--line)}" +
    ".i2-massa ul{margin:6px 0 8px;padding-left:18px}.i2-massa a{color:inherit}";
  document.head.appendChild(s);
})(0);
