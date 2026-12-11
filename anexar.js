"use strict";
/* ---------------- v50: anexar imagem e termo assinado ----------------
   Uma caixa de anexar (arrastar, colar com Ctrl+V ou escolher) em dois lugares:
   - Documentar › cartão Anexos: imagens (prints, fotos) e PDF vão para o campo
     "Anexos" do chamado no Bitrix;
   - Parque › editar equipamento: o termo assinado (PDF ou foto) vai para o
     campo "Anexo" do equipamento.
   Quem grava é o servidor (ação arquivo.anexar): ele lê os arquivos que já
   estão no campo, manda todos de volta junto com o novo (o Bitrix apaga o que
   não for repetido) e confere que nenhum sumiu. A página não lê os anexos que
   já existem no inventário. Foto grande é reduzida antes de ir (lado maior de
   1920 px, JPEG); PDF vai como está, até uns 10 MB. Nada é enviado sem o clique
   em Enviar. */

var ANX_LADO = 1920, ANX_QUAL = 0.85, ANX_MAX = 10 * 1024 * 1024;
var ANX_TIPOS = /^(image\/(jpeg|png|webp|gif|heic|heif)|application\/pdf)$/i;
var ANX_EXT = /\.(jpe?g|png|webp|gif|heic|heif|pdf)$/i;
var ANX_CAIXAS = [];

function anxDois(n){ return ("0" + n).slice(-2); }
function anxCarimbo(){
  var d = new Date();
  return d.getFullYear() + anxDois(d.getMonth() + 1) + anxDois(d.getDate()) + "-" + anxDois(d.getHours()) + anxDois(d.getMinutes()) + anxDois(d.getSeconds());
}
function anxTam(b){ return b < 1024 * 1024 ? Math.max(1, Math.round(b / 1024)) + " KB" : (b / 1048576).toFixed(1).replace(".", ",") + " MB"; }
function anxAceita(f){ return !!f && (ANX_TIPOS.test(f.type || "") || ANX_EXT.test(f.name || "")); }
function anxEhImagem(f){ return /^image\//i.test(f.type || "") || /\.(jpe?g|png|webp|gif|heic|heif)$/i.test(f.name || ""); }
function anxB64(blob){
  return new Promise(function(ok, falha){
    var r = new FileReader();
    r.onload = function(){ var s = String(r.result || ""); ok(s.slice(s.indexOf(",") + 1)); };
    r.onerror = function(){ falha(new Error("não consegui ler o arquivo")); };
    r.readAsDataURL(blob);
  });
}
/* foto grande vira JPEG menor; print pequeno em PNG fica como está (texto nítido) */
function anxPreparar(f){
  var redutivel = /^image\/(jpeg|png|webp)$/i.test(f.type || "");
  if(!redutivel) return Promise.resolve({blob: f, ext: (/\.([a-z0-9]+)$/i.exec(f.name || "") || [0, /pdf/i.test(f.type) ? "pdf" : "jpg"])[1].toLowerCase()});
  return new Promise(function(ok){
    var url = URL.createObjectURL(f), img = new Image();
    img.onload = function(){
      var w = img.naturalWidth, h = img.naturalHeight, maior = Math.max(w, h);
      var pequenoPng = /png/i.test(f.type) && f.size <= 700 * 1024 && maior <= ANX_LADO;
      if(pequenoPng || (maior <= ANX_LADO && f.size <= 900 * 1024)){
        URL.revokeObjectURL(url); ok({blob: f, ext: /png/i.test(f.type) ? "png" : (/webp/i.test(f.type) ? "webp" : "jpg")}); return;
      }
      var k = Math.min(1, ANX_LADO / maior), c = document.createElement("canvas");
      c.width = Math.round(w * k); c.height = Math.round(h * k);
      var g = c.getContext("2d"); g.fillStyle = "#fff"; g.fillRect(0, 0, c.width, c.height); g.drawImage(img, 0, 0, c.width, c.height);
      URL.revokeObjectURL(url);
      c.toBlob(function(b){ ok(b && b.size < f.size ? {blob: b, ext: "jpg"} : {blob: f, ext: /png/i.test(f.type) ? "png" : "jpg"}); }, "image/jpeg", ANX_QUAL);
    };
    img.onerror = function(){ URL.revokeObjectURL(url); ok({blob: f, ext: "jpg"}); };
    img.src = url;
  });
}
function anxNome(f, prefixo, n, ext){
  var base = String(f.name || "").replace(/\.[a-z0-9]+$/i, "").replace(/[\\/:*?"<>|]+/g, "_").trim();
  if(!base || /^(image|imagem|blob|screenshot|captura de tela|captura|unnamed|img)$/i.test(base)) base = prefixo + "-" + anxCarimbo() + (n > 1 ? "-" + n : "");
  return base.slice(0, 100) + "." + ext;
}

/* a caixa: opts = {titulo, dica, alvo(): {tipo, id} | null, prefixo(alvo), depois(alvo, enviados)} */
function anxCaixa(opts){
  var el = document.createElement("div");
  el.className = "anx-caixa";
  el.innerHTML = '<div class="anx-zona" tabindex="0" role="button" aria-label="' + esc(opts.titulo) + '">' +
      '<b>' + esc(opts.titulo) + '</b><span>Arraste aqui, cole com <kbd>Ctrl</kbd>+<kbd>V</kbd> ou ' +
      '<label class="anx-escolher">escolha o arquivo<input type="file" accept="image/*,application/pdf" multiple hidden></label></span></div>' +
    (opts.dica ? '<div class="hint anx-dica">' + opts.dica + "</div>" : "") +
    '<ul class="anx-lista"></ul>' +
    '<div class="anx-acoes" hidden><button class="primary anx-enviar" type="button"></button><button class="ghost anx-limpar" type="button">Tirar todos</button></div>' +
    '<div class="hint anx-st" role="status"></div>';
  var zona = el.querySelector(".anx-zona"), lista = el.querySelector(".anx-lista"), input = el.querySelector("input[type=file]");
  var enviar = el.querySelector(".anx-enviar"), acoes = el.querySelector(".anx-acoes"), st = el.querySelector(".anx-st");
  var C = {el: el, pend: [], ocupado: false, alvoId: null};
  var status = function(t, ruim){ st.textContent = t || ""; st.style.color = ruim ? "var(--crit)" : ""; };
  C.limpar = function(){
    C.pend.forEach(function(p){ if(p.prev) URL.revokeObjectURL(p.prev); });
    C.pend = []; pintar(); status("");
  };
  C.somar = function(files){
    var a = opts.alvo();
    if(!a){ status("Abra um " + (opts.oque || "item") + " antes de anexar.", true); return 0; }
    if(C.alvoId !== null && String(C.alvoId) !== String(a.id)) C.limpar();
    C.alvoId = a.id;
    var recusados = [], n = 0;
    Array.prototype.forEach.call(files || [], function(f){
      if(!anxAceita(f)){ recusados.push(f.name || "arquivo"); return; }
      if(f.size > ANX_MAX * 3){ recusados.push((f.name || "arquivo") + " (grande demais)"); return; }
      C.pend.push({f: f, prev: anxEhImagem(f) && !/hei[cf]/i.test(f.type || f.name) ? URL.createObjectURL(f) : "", estado: "", erro: ""});
      n++;
    });
    status(recusados.length ? "Fora do aceito (só imagem ou PDF): " + recusados.join(", ") + "." : "", !!recusados.length);
    pintar();
    return n;
  };
  function pintar(){
    lista.innerHTML = C.pend.map(function(p, i){
      return '<li class="anx-item ' + p.estado + '">' +
        (p.prev ? '<img src="' + p.prev + '" alt="">' : '<span class="anx-tipo">' + (/pdf/i.test(p.f.type || p.f.name) ? "PDF" : "IMG") + "</span>") +
        '<span class="anx-nome" title="' + esc(p.f.name || "") + '">' + esc(p.f.name || "imagem colada") + '<small>' + anxTam(p.f.size) +
          (p.estado === "ok" ? " · enviado" : p.estado === "erro" ? " · " + esc(p.erro) : p.estado === "indo" ? " · enviando…" : "") + "</small></span>" +
        (p.estado === "indo" || p.estado === "ok" ? "" : '<button type="button" class="mini anx-tirar" data-i="' + i + '" aria-label="Tirar">×</button>') + "</li>";
    }).join("");
    var falta = C.pend.filter(function(p){ return p.estado !== "ok"; }).length;
    acoes.hidden = !falta;
    enviar.disabled = C.ocupado;
    enviar.textContent = C.ocupado ? "Enviando…" : "Enviar " + falta + (falta === 1 ? " arquivo" : " arquivos") + " para o Bitrix";
  }
  input.addEventListener("change", function(){ C.somar(input.files); input.value = ""; });
  zona.addEventListener("click", function(e){ if(e.target === zona || e.target.tagName === "B" || e.target.tagName === "SPAN") input.click(); });
  zona.addEventListener("keydown", function(e){ if(e.key === "Enter" || e.key === " "){ e.preventDefault(); input.click(); } });
  ["dragenter", "dragover"].forEach(function(t){ zona.addEventListener(t, function(e){
    if(!e.dataTransfer || Array.prototype.indexOf.call(e.dataTransfer.types || [], "Files") === -1) return;
    e.preventDefault(); zona.classList.add("sobre");
  }); });
  zona.addEventListener("dragleave", function(){ zona.classList.remove("sobre"); });
  zona.addEventListener("drop", function(e){ e.preventDefault(); zona.classList.remove("sobre"); if(e.dataTransfer) C.somar(e.dataTransfer.files); });
  lista.addEventListener("click", function(e){
    var i = e.target.getAttribute && e.target.getAttribute("data-i");
    if(i === null || i === undefined || C.ocupado) return;
    var p = C.pend.splice(+i, 1)[0]; if(p && p.prev) URL.revokeObjectURL(p.prev);
    pintar();
  });
  el.querySelector(".anx-limpar").addEventListener("click", function(){ if(!C.ocupado){ C.limpar(); status(""); } });
  enviar.addEventListener("click", function(){
    if(C.ocupado) return;
    var a = opts.alvo();
    if(!a || String(a.id) !== String(C.alvoId)){ status("O " + (opts.oque || "item") + " aberto mudou. Escolha os arquivos de novo.", true); C.limpar(); return; }
    if(typeof acPedir !== "function" || !SERVIDOR.url){ status("Anexar precisa do login do Prospera PulseDesk (servidor).", true); return; }
    var fila = C.pend.filter(function(p){ return p.estado !== "ok"; });
    C.ocupado = true; pintar(); status("");
    var ok = 0, k = 0, prefixo = opts.prefixo(a);
    var proximo = function(){
      if(k >= fila.length){
        C.ocupado = false;
        var erros = fila.filter(function(p){ return p.estado === "erro"; }).length;
        C.pend = C.pend.filter(function(p){ if(p.estado === "ok" && p.prev) URL.revokeObjectURL(p.prev); return p.estado !== "ok"; });
        pintar();
        status(ok ? ok + (ok === 1 ? " arquivo anexado" : " arquivos anexados") + " no Bitrix" + (erros ? "; " + erros + " não foi (veja na lista)." : ".") : "Nenhum arquivo foi anexado.", !ok);
        if(ok && opts.depois) opts.depois(a, ok);
        return;
      }
      var p = fila[k++]; p.estado = "indo"; pintar();
      anxPreparar(p.f).then(function(r){
        if(r.blob.size > ANX_MAX) throw new Error("grande demais (máximo de uns 10 MB)");
        return anxB64(r.blob).then(function(b64){
          return acPedir({acao: "arquivo.anexar", entityTypeId: a.tipo, id: a.id, nome: anxNome(p.f, prefixo, k, r.ext), conteudo: b64});
        });
      }).then(function(j){
        p.estado = "ok"; ok++;
        if(j && j.perdidos) toast("Atenção: o Bitrix ficou com " + j.perdidos + " arquivo(s) antigo(s) a menos neste campo. Confira no portal.");
      }, function(e){ p.estado = "erro"; p.erro = e.message || String(e); }).then(proximo);
    };
    proximo();
  });
  ANX_CAIXAS.push(C);
  pintar();
  return C;
}
/* Ctrl+V com imagem (print) vai para a caixa que está à vista */
document.addEventListener("paste", function(e){
  var dt = e.clipboardData; if(!dt) return;
  var arqs = Array.prototype.filter.call(dt.files || [], anxAceita);
  if(!arqs.length) return;
  var alvo = null;
  ANX_CAIXAS.forEach(function(c){ if(c.el.offsetParent !== null && document.body.contains(c.el)) alvo = c; });
  if(!alvo) return;
  var tag = e.target && e.target.tagName, editavel = tag === "TEXTAREA" || tag === "INPUT" || (e.target && e.target.isContentEditable);
  var temTexto = (dt.getData("text/plain") || "").trim();
  if(editavel && temTexto) return;     /* texto copiado do Word etc.: deixa colar o texto */
  e.preventDefault();
  if(alvo.somar(arqs) && alvo.el.scrollIntoView) alvo.el.scrollIntoView({block: "nearest"});
});

/* ---------- Documentar: imagens do atendimento no chamado ---------- */
(function(){
  var card = $("cardAnexos"); if(!card) return;
  var cx = anxCaixa({
    titulo: "Adicionar imagem ou PDF", oque: "chamado",
    dica: "Vai para o campo Anexos do chamado no Bitrix; o que já está lá continua. Print da tela: tire com Win+Shift+S e cole aqui com Ctrl+V.",
    alvo: function(){ return itemAtual && itemAtual.id && itemAtual.origem !== "local" ? {tipo: B.tipo, id: itemAtual.id} : null; },
    prefixo: function(a){ return "chamado-" + a.id; },
    depois: function(a){
      bitrixCall("crm.item.get", {entityTypeId: B.tipo, id: a.id}).then(function(j){
        if(itemAtual && String(itemAtual.id) === String(a.id) && j.result && j.result.item) pintarAnexos(anexosDoItem(j.result.item));
      }, function(){});
    }
  });
  card.insertBefore(cx.el, card.querySelector(".hint"));
  var h = card.querySelector(".hint:not(.anx-dica):not(.anx-st)");
  if(h) h.textContent = "Os arquivos abrem no portal, com a sua sessão do Bitrix.";
  /* trocou de chamado: o que estava escolhido para o outro sai */
  var pint = pintarChamado;
  pintarChamado = function(){
    var r = pint.apply(this, arguments);
    if(cx.alvoId !== null && (!itemAtual || String(itemAtual.id) !== String(cx.alvoId)) && !cx.ocupado){ cx.limpar(); cx.alvoId = null; }
    return r;
  };
})();

/* ---------- Parque: termo assinado no equipamento ---------- */
var anxParque = null;
(function espera(n){
  if(!($("invNovo") && typeof invNovoAbrir === "function" && $("ikVista") && $("sgBarra"))){
    if(n < 200) setTimeout(function(){ espera(n + 1); }, 150);
    return;
  }
  anxParque = anxCaixa({
    titulo: "Anexar termo assinado (PDF ou foto)", oque: "equipamento",
    dica: "Vai para o campo <b>Anexo</b> deste equipamento no Bitrix; o que já está lá continua. A página não lê nem mostra os anexos que já existem no inventário.",
    alvo: function(){ return invEditando ? {tipo: INV_TIPO, id: invEditando.id} : null; },
    prefixo: function(a){ return "termo-equipamento-" + a.id; },
    depois: function(a){ toast("Termo anexado ao equipamento #" + a.id + " no Bitrix."); }
  });
  var abrir = invNovoAbrir;
  invNovoAbrir = function(){
    var r = abrir.apply(this, arguments);
    var caixa = $("invNovo"), aviso = $("invNovoAviso");
    if(invEditando && caixa && aviso){
      if(String(anxParque.alvoId) !== String(invEditando.id) && !anxParque.ocupado){ anxParque.limpar(); anxParque.alvoId = null; }
      var bloco = document.createElement("div");
      bloco.className = "anx-bloco";
      bloco.appendChild(anxParque.el);
      caixa.insertBefore(bloco, aviso);
    }
    return r;
  };
  /* "anexar termo" no menu ⋯ de cada linha */
  var pint = invPintarParque;
  invPintarParque = function(){
    var r = pint.apply(this, arguments);
    Array.prototype.forEach.call(document.querySelectorAll("#invCorpo tr"), function(tr){
      var ed = tr.querySelector("[data-inv-editar]"), menu = tr.querySelector(".acoes-menu");
      if(!ed || !menu || menu.querySelector("[data-anx-termo]")) return;
      var b = document.createElement("button");
      b.type = "button"; b.className = "mini"; b.setAttribute("role", "menuitem");
      b.setAttribute("data-anx-termo", ed.getAttribute("data-inv-editar")); b.textContent = "anexar termo";
      menu.appendChild(b);
    });
    return r;
  };
  $("invCorpo").addEventListener("click", function(e){
    var id = e.target.getAttribute && e.target.getAttribute("data-anx-termo");
    if(!id) return;
    if(typeof acoesFechar === "function") acoesFechar();
    invEditar(id);
    setTimeout(function(){ var z = anxParque.el.querySelector(".anx-zona"); if(z){ z.scrollIntoView({block: "center"}); z.focus(); } }, 50);
  });
  invPintarParque();
})(0);

(function(){
  var s = document.createElement("style");
  s.textContent =
    ".anx-caixa{margin:10px 0 6px}" +
    ".anx-zona{display:flex;flex-direction:column;align-items:center;justify-content:center;gap:4px;text-align:center;padding:16px 14px;" +
      "border:1.5px dashed var(--line);border-radius:var(--r-tile, 12px);background:var(--surface-2);cursor:pointer;transition:border-color .12s, background .12s}" +
    ".anx-zona:hover,.anx-zona:focus,.anx-zona.sobre{border-color:var(--laranja);outline:none}" +
    ".anx-zona.sobre{background:var(--accent-soft, rgba(242,91,32,.08))}" +
    ".anx-zona b{font-size:.88rem}.anx-zona span{font-size:.78rem;color:var(--muted)}" +
    ".anx-zona kbd{font:inherit;font-size:.72rem;border:1px solid var(--line);border-radius:4px;padding:0 4px}" +
    ".anx-escolher{color:var(--laranja);cursor:pointer;text-decoration:underline}" +
    ".anx-dica{margin:6px 0 0}" +
    ".anx-lista{list-style:none;margin:8px 0 0;padding:0;display:grid;grid-template-columns:repeat(auto-fill,minmax(210px,1fr));gap:8px}" +
    ".anx-item{display:flex;align-items:center;gap:9px;padding:6px 8px;border:1px solid var(--line);border-radius:10px;background:var(--surface)}" +
    ".anx-item img,.anx-tipo{width:44px;height:44px;flex:0 0 44px;border-radius:7px;object-fit:cover;background:var(--surface-2)}" +
    ".anx-tipo{display:flex;align-items:center;justify-content:center;font-size:.7rem;font-weight:700;color:var(--laranja)}" +
    ".anx-nome{flex:1;min-width:0;font-size:.78rem;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}" +
    ".anx-nome small{display:block;color:var(--muted);white-space:normal}" +
    ".anx-item.ok{border-color:var(--good)}.anx-item.erro{border-color:var(--crit)}.anx-item.erro small{color:var(--crit)}" +
    ".anx-acoes{display:flex;gap:8px;flex-wrap:wrap;margin-top:8px}.anx-acoes[hidden]{display:none}" +
    ".anx-st{margin:6px 0 0}.anx-st:empty{display:none}" +
    ".anx-bloco{margin-top:14px;padding-top:12px;border-top:1px solid var(--line)}";
  document.head.appendChild(s);
})();

/* ---------- aviso de versão nova ----------
   Janela (ou aplicativo instalado) aberta há horas continua com o código de
   quando abriu, e a novidade "não aparece". A cada 10 minutos, e ao voltar
   para a aba, a página pergunta ao site (só o cabeçalho, sem baixar) se algum
   dos seus arquivos mudou; se mudou, mostra um aviso com "Atualizar agora".
   Não recarrega sozinha: pode haver texto sendo digitado.
   v67: o GitHub Pages responde de vários servidores, e cada um carimba o mesmo
   arquivo com uma hora de gravação um pouco diferente (etag e last-modified
   mudam sem o arquivo mudar). Por isso o cabeçalho diferente só levanta a
   suspeita: o arquivo é baixado e o conteúdo (SHA-256) comparado com o de
   quando a página abriu. Só conteúdo diferente mostra o aviso. */
var VERSAO = {base: null, vistos: {}, avisou: false, ultima: 0};
function versaoArquivos(){
  var l = [];
  Array.prototype.forEach.call(document.querySelectorAll("script[src], link[rel=stylesheet][href]"), function(e){
    var u = e.getAttribute("src") || e.getAttribute("href") || "";
    if(u && !/^https?:/i.test(u) && l.indexOf(u) === -1) l.push(u);
  });
  return l;
}
function versaoCabecalho(a){
  return fetch(a, {method: "HEAD", cache: "no-store"}).then(function(r){
    return r.ok ? (r.headers.get("etag") || "") + "|" + (r.headers.get("last-modified") || "") + "|" + (r.headers.get("content-length") || "") : "";
  }, function(){ return ""; });
}
function versaoHash(a){
  return fetch(a, {cache: "no-store"}).then(function(r){
    if(!r.ok) return "";
    return r.arrayBuffer().then(function(b){
      if(!(window.crypto && crypto.subtle)) return String(b.byteLength);
      return crypto.subtle.digest("SHA-256", b).then(function(d){
        return Array.prototype.map.call(new Uint8Array(d), function(x){ return ("0" + x.toString(16)).slice(-2); }).join("");
      });
    });
  }, function(){ return ""; });
}
function versaoConferir(){
  if(VERSAO.avisou || VERSAO.ocupado || Date.now() - VERSAO.ultima < 60000) return;
  VERSAO.ultima = Date.now(); VERSAO.ocupado = true;
  var arqs = versaoArquivos();
  var feito = function(){ VERSAO.ocupado = false; };
  /* primeira vez: guarda o conteúdo de cada arquivo como a página abriu */
  if(!VERSAO.base){
    Promise.all(arqs.map(function(a){
      return Promise.all([versaoHash(a), versaoCabecalho(a)]).then(function(x){ return {a: a, h: x[0], c: x[1]}; });
    })).then(function(l){
      VERSAO.base = {};
      l.forEach(function(x){ if(x.h){ VERSAO.base[x.a] = x.h; VERSAO.vistos[x.a] = x.c ? [x.c] : []; } });
    }).then(feito, feito);
    return;
  }
  Promise.all(arqs.map(function(a){
    if(!VERSAO.base[a]) return Promise.resolve(false);
    return versaoCabecalho(a).then(function(c){
      if(!c || VERSAO.vistos[a].indexOf(c) !== -1) return false;
      /* cabeçalho que ainda não tinha visto: confere o conteúdo */
      return versaoHash(a).then(function(h){
        if(!h) return false;
        if(h === VERSAO.base[a]){ if(VERSAO.vistos[a].length < 20) VERSAO.vistos[a].push(c); return false; }
        return true;
      });
    });
  })).then(function(l){
    feito();
    if(!l.some(Boolean) || VERSAO.avisou) return;
    VERSAO.avisou = true;
    var d = document.createElement("div");
    d.id = "versaoNova"; d.setAttribute("role", "status");
    d.innerHTML = "<span>Há uma versão nova do Prospera PulseDesk.</span>" +
      '<button class="primary" type="button" id="versaoAtualizar">Atualizar agora</button>' +
      '<button class="ghost" type="button" id="versaoDepois">Depois</button>';
    document.body.appendChild(d);
    $("versaoAtualizar").addEventListener("click", function(){ location.reload(); });
    $("versaoDepois").addEventListener("click", function(){ d.remove(); });
  }, feito);
}
(function(){
  var s = document.createElement("style");
  s.textContent = "#versaoNova{position:fixed;z-index:9999;right:18px;bottom:18px;display:flex;align-items:center;gap:10px;flex-wrap:wrap;max-width:440px;" +
    "padding:12px 14px;border-radius:14px;background:var(--surface);border:1px solid var(--laranja);box-shadow:0 10px 30px rgba(0,0,0,.35);font-size:.86rem}" +
    "#versaoNova span{flex:1 1 180px}";
  document.head.appendChild(s);
  /* a primeira leitura espera os arquivos carregados por último entrarem na página */
  setTimeout(function(){ VERSAO.ultima = 0; versaoConferir(); }, 15000);
  setInterval(function(){ if(!document.hidden) versaoConferir(); }, 600000);
  document.addEventListener("visibilitychange", function(){ if(!document.hidden && VERSAO.base) versaoConferir(); });
})();

/* ---------- v54: consumo da IA do dia em todas as abas ----------
   O mesmo número da barra "IA grátis hoje" da Captura (ia.status), num quadro
   pequeno no menu lateral (no topo, em tela estreita). Atualiza junto com a
   barra da Captura: a cada 5 minutos e depois de cada leitura. Clicar mostra
   quem gastou quanto. */
var IAH = {u: null, aberto: false};
function iahN(x){ return Number(x || 0).toLocaleString("pt-BR"); }
function iahZera(){ return typeof capUsoZera === "function" ? capUsoZera() : "21h"; }
function iahPintar(u){
  if(u) IAH.u = u;
  var b = $("iaHoje"); if(!b) return;
  u = IAH.u;
  if(!u || (typeof capIa !== "undefined" && !capIa.ligada)){ b.hidden = true; return; }
  var pct = Math.min(100, Math.round(u.usado / u.cota * 100));
  var cls = u.esgotou || pct >= 85 ? "crit" : (pct >= 60 ? "warn" : "ok");
  b.hidden = false;
  b.className = "ia-hoje " + cls;
  b.innerHTML = '<span class="ia-h1"><span class="ia-rot">IA hoje</span><b>' + (u.esgotou ? "acabou" : pct + "%") + "</b></span>" +
    '<span class="ia-barra"><span style="width:' + (u.esgotou ? 100 : pct) + '%"></span></span>' +
    '<span class="ia-h2">' + iahN(u.usado) + " de " + iahN(u.cota) + " · zera " + iahZera() + "</span>";
  b.title = "IA grátis hoje: " + iahN(u.usado) + " de " + iahN(u.cota) + " neurons (" + pct + "%)" + (u.esgotou ? ", a cota acabou" : "") + ". Clique para ver quem gastou.";
  if(IAH.aberto) iahDetalhe(true);
}
function iahDetalhe(manter){
  var p = $("iaHojeDet");
  if(p && !manter){ p.remove(); IAH.aberto = false; return; }
  var u = IAH.u, b = $("iaHoje"); if(!u || !b) return;
  if(!p){ p = document.createElement("div"); p.id = "iaHojeDet"; p.setAttribute("role", "dialog"); p.setAttribute("aria-label", "Consumo da IA hoje"); document.body.appendChild(p); }
  IAH.aberto = true;
  var pct = Math.min(100, Math.round(u.usado / u.cota * 100));
  var leituras = (u.pessoas || []).reduce(function(t, x){ return t + x.leituras; }, 0);
  var media = leituras ? Math.max(80, u.usado / leituras) : (typeof CAP_LEITURA_MEDIA !== "undefined" ? CAP_LEITURA_MEDIA : 250);
  var sobra = Math.max(0, Math.floor((u.cota - u.usado) / media));
  p.innerHTML = '<div class="iad-topo"><b>IA grátis hoje</b><button type="button" class="mini" id="iaHojeFecha" aria-label="Fechar">×</button></div>' +
    '<div class="iad-num">' + (u.esgotou ? '<b style="color:var(--crit)">A cota do dia acabou</b>' : "<b>" + iahN(u.usado) + "</b> de " + iahN(u.cota) + " (" + pct + "%)") + "</div>" +
    '<div class="hint" style="margin:2px 0 8px">Zera às ' + iahZera() + " (meia-noite UTC). " +
      (u.esgotou ? "Até lá a Captura separa os pedidos pelas regras; nada é cobrado." : "Dá para mais ~" + sobra + (sobra === 1 ? " leitura" : " leituras") + ", somando todo mundo.") + "</div>" +
    ((u.pessoas || []).length ? '<ul class="iad-gente">' + u.pessoas.map(function(x){
      return "<li><span>" + esc(String(x.nome).split(" ")[0]) + (x.eu ? " (você)" : "") + "</span><span>" + iahN(x.neurons) + " · " + x.leituras + (x.leituras === 1 ? " leitura" : " leituras") + "</span></li>";
    }).join("") + "</ul>" : '<div class="hint" style="margin:0 0 8px">Ninguém usou a IA hoje ainda.</div>') +
    '<div class="hint" style="margin:0">Estimativa pela tabela de preços da Cloudflare; o número oficial fica no painel dela.</div>';
  var r = b.getBoundingClientRect(), larga = window.innerWidth >= 1000;
  if(larga){ p.style.left = Math.round(r.right + 10) + "px"; p.style.right = "auto"; p.style.top = Math.max(10, Math.round(r.bottom - p.offsetHeight)) + "px"; }
  else { p.style.left = "auto"; p.style.right = "10px"; p.style.top = Math.round(r.bottom + 6) + "px"; }
  $("iaHojeFecha").addEventListener("click", function(){ iahDetalhe(); });
}
(function espera(n){
  if(!($("btnTema") && typeof capUsoPintar === "function")){
    if(n < 240) setTimeout(function(){ espera(n + 1); }, 150);
    return;
  }
  var b = document.createElement("button");
  b.type = "button"; b.id = "iaHoje"; b.className = "ia-hoje"; b.hidden = true;
  var antes = $("btnMenu") || $("btnInstalar") || $("btnTema");
  antes.parentNode.insertBefore(b, antes);
  b.addEventListener("click", function(e){ e.stopPropagation(); iahDetalhe(); if(IAH.aberto && typeof capUsoAtualizar === "function") capUsoAtualizar(); });
  document.addEventListener("click", function(e){ var p = $("iaHojeDet"); if(p && !p.contains(e.target)) iahDetalhe(); });
  document.addEventListener("keydown", function(e){ if(e.key === "Escape" && IAH.aberto) iahDetalhe(); });
  window.addEventListener("resize", function(){ if(IAH.aberto) iahDetalhe(true); });
  /* toda atualização da barra da Captura atualiza este quadro também */
  var pintar = capUsoPintar;
  capUsoPintar = function(u){ var r = pintar.apply(this, arguments); iahPintar(u); return r; };
  if(typeof capIa !== "undefined" && capIa.ligada && typeof capUsoAtualizar === "function") capUsoAtualizar();
  var s = document.createElement("style");
  s.textContent = ".ia-hoje{display:flex;flex-direction:column;gap:5px;width:100%;margin:8px 0 6px;padding:9px 11px;text-align:left;cursor:pointer;" +
      "font:inherit;color:var(--fg);background:var(--surface-2);border:1px solid var(--line);border-radius:10px}" +
    ".ia-hoje[hidden]{display:none}.ia-hoje:hover{border-color:var(--accent)}" +
    ".ia-h1{display:flex;justify-content:space-between;align-items:baseline;gap:8px;font-size:.78rem}.ia-rot{color:var(--muted)}.ia-h1 b{font-size:.88rem}" +
    ".ia-barra{display:block;height:5px;border-radius:3px;background:var(--line);overflow:hidden}" +
    ".ia-barra span{display:block;height:100%;border-radius:3px;background:var(--good)}" +
    ".ia-hoje.warn .ia-barra span{background:var(--warn)}.ia-hoje.crit .ia-barra span{background:var(--crit)}.ia-hoje.crit .ia-h1 b{color:var(--crit)}" +
    ".ia-h2{font-size:.7rem;color:var(--muted)}" +
    "@media (min-width:1000px){:root[data-menu=\"curto\"] .ia-rot,:root[data-menu=\"curto\"] .ia-h2{display:none}" +
      ":root[data-menu=\"curto\"] .ia-hoje{padding:7px 5px}:root[data-menu=\"curto\"] .ia-h1{justify-content:center}:root[data-menu=\"curto\"] .ia-h1 b{font-size:.72rem}}" +
    "@media (max-width:999px){.ia-hoje{width:auto;flex-direction:row;align-items:center;margin:0;padding:6px 9px;gap:7px}.ia-h2{display:none}.ia-barra{width:34px}}" +
    "#iaHojeDet{position:fixed;z-index:9998;width:290px;max-width:calc(100vw - 20px);background:var(--surface);color:var(--fg);border:1px solid var(--line);" +
      "border-radius:12px;box-shadow:0 12px 32px rgba(0,0,0,.28);padding:12px 14px;font-size:.84rem}" +
    ".iad-topo{display:flex;justify-content:space-between;align-items:center;margin-bottom:6px}.iad-num{font-size:.95rem}" +
    ".iad-gente{list-style:none;margin:0 0 8px;padding:0;display:flex;flex-direction:column;gap:4px}" +
    ".iad-gente li{display:flex;justify-content:space-between;gap:10px;padding:5px 8px;border-radius:8px;background:var(--surface-2);font-size:.8rem}";
  document.head.appendChild(s);
})(0);
