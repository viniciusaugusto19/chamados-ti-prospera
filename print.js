/* Prospera PulseDesk v73 — print vira chamado (Captura rápida)

   Boa parte dos pedidos chega como print: a tela de erro, a conversa do
   WhatsApp, a foto da impressora. Aqui o print entra na mesma lista do
   "Importar conversa": a IA (Gemini, pela função do Pulse) lê a imagem e
   devolve título, descrição, quem pediu e a classificação escolhida entre as
   opções do portal. Daí em diante é o caminho de sempre: conferir, mandar para
   a fila e criar. Nada vira chamado sem o clique.

   Entradas: colar (Ctrl+V) com a Captura aberta, o botão "Ler print", e
   imagem compartilhada do celular (WhatsApp → Compartilhar → PulseDesk).
   A imagem é reduzida aqui antes de sair (no máximo 1600 px) e não fica
   guardada em lugar nenhum: some quando a lista é limpa ou a página fecha. */
(function(){
  if(typeof impCandidatos === "undefined" || !$("cardImportar")) return;

  var PR_LADO = 1600, PR_MAX = 1900000;
  var prRodando = 0, prRestam = null;
  var PR_IMG = {};   /* título|quando -> miniatura, só na memória */

  function prReduzir(arquivo){
    return new Promise(function(ok, falha){
      if(!arquivo || !/^image\//.test(arquivo.type || "")) return falha(new Error("isso não é uma imagem"));
      var url = URL.createObjectURL(arquivo), im = new Image();
      im.onload = function(){
        URL.revokeObjectURL(url);
        var tentar = function(lado, q){
          var k = Math.min(1, lado / Math.max(im.width, im.height));
          var c = document.createElement("canvas"); c.width = Math.round(im.width * k); c.height = Math.round(im.height * k);
          var g = c.getContext("2d"); g.fillStyle = "#fff"; g.fillRect(0, 0, c.width, c.height); g.drawImage(im, 0, 0, c.width, c.height);
          return c.toDataURL("image/jpeg", q);
        };
        var d = tentar(PR_LADO, .85);
        if(d.length > PR_MAX) d = tentar(1200, .75);
        if(d.length > PR_MAX) d = tentar(900, .65);
        d.length > PR_MAX ? falha(new Error("imagem grande demais")) : ok(d);
      };
      im.onerror = function(){ URL.revokeObjectURL(url); falha(new Error("não consegui abrir essa imagem")); };
      im.src = url;
    });
  }

  function prOpcoes(){
    var f = function(campo){
      var m = (typeof enumRotulos !== "undefined" && enumRotulos[B.campo[campo]]) || {};
      return Object.keys(m).map(function(k){ return m[k]; }).filter(Boolean);
    };
    return {categoria: f("categoria"), subcategoria: f("subcategoria"), prioridade: f("prioridade")};
  }

  function prPedir(imagem, texto){
    if(typeof acToken !== "function") return Promise.reject(new Error("entre no PulseDesk para ler prints"));
    return acToken().then(function(token){
      return fetch(acBase() + "/functions/v1/assistente", {
        method: "POST",
        headers: {"apikey": SERVIDOR.chave, "Authorization": "Bearer " + token, "Content-Type": "application/json"},
        body: JSON.stringify({acao: "visao.chamado", imagem: imagem, texto: texto || "", opcoes: prOpcoes()})
      });
    }).then(function(r){
      return r.json().then(function(j){ return {st: r.status, j: j || {}}; }, function(){ return {st: r.status, j: {}}; });
    }).then(function(res){
      if(res.st === 401 && typeof acEncerrar === "function"){ acEncerrar("Sua sessão venceu. Entre de novo."); throw new Error("entre de novo"); }
      if(res.st >= 400) throw new Error(res.j.erro || ("o servidor respondeu " + res.st));
      return res.j;
    });
  }

  function prStatus(t, ruim){
    var el = $("prStatus"); if(!el) return;
    el.hidden = !t; el.innerHTML = t || ""; el.style.color = ruim ? "var(--crit)" : "";
  }
  function prPintarBotao(){
    var b = $("prBtn"); if(!b) return;
    b.disabled = prRodando > 0;
    b.textContent = prRodando ? "Lendo " + prRodando + (prRodando === 1 ? " print…" : " prints…") : "📷 Ler print";
    b.title = "Escolha um ou mais prints, ou cole com Ctrl+V aqui na Captura" + (prRestam !== null ? " · restam " + prRestam + " hoje" : "");
  }

  function prLer(arquivos, texto){
    var imgs = Array.prototype.slice.call(arquivos || []).filter(function(f){ return f && /^image\//.test(f.type || ""); });
    if(!imgs.length) return Promise.resolve(0);
    var achados = 0;
    return Promise.all(imgs.slice(0, 10).map(function(arq){
      prRodando++; prPintarBotao();
      prStatus("A IA está lendo " + (imgs.length > 1 ? imgs.length + " prints" : "o print") + "…");
      var mini = "";
      return prReduzir(arq).then(function(d){ mini = d; return prPedir(d, texto); }).then(function(j){
        var p = j.pedido || {};
        if(typeof j.restam === "number") prRestam = j.restam;
        var quando = arq.lastModified && Date.now() - arq.lastModified < 7 * 86400000 ? new Date(arq.lastModified) : new Date();
        var c = {quem: p.quem || "print", texto: p.titulo, quando: quando, conversa: "print", marcada: p.confianca >= 0.6, motivo: "", ia: p,
                 original: [p.texto_lido ? "Na imagem: " + p.texto_lido : "", p.equipamento ? "Equipamento: " + p.equipamento : ""].filter(Boolean).join("\n")};
        if(fila.some(function(it){ return it.oque === c.texto && it.quem === c.quem; })){ c.marcada = false; c.motivo = "já está na fila"; }
        else if(!p.pedido) c.motivo = "a IA não viu pedido para a TI nessa imagem";
        else if(!p.legivel) c.motivo = "a imagem estava difícil de ler: confira";
        else if(p.confianca < 0.6) c.motivo = "a IA não tem certeza de que é pedido";
        PR_IMG[c.texto + "|" + c.quando.getTime()] = mini;
        adicionarCandidatos([c], "print");
        achados++;
      }).catch(function(e){
        toast("Não consegui ler " + (arq.name ? "“" + arq.name + "”" : "o print") + ": " + (e && e.message || e));
      }).then(function(){ prRodando--; prPintarBotao(); });
    })).then(function(){
      prStatus("");
      if(achados){
        pintarImport();
        var ci = $("cardImportar"); if(ci && ci.scrollIntoView) ci.scrollIntoView({block: "start"});
        toast(achados === 1 ? "Print lido. Confira e mande para a fila." : achados + " prints lidos. Confira e mande para a fila.");
      }
      return achados;
    });
  }

  /* a descrição da IA vai para Detalhes com a origem certa ("print", não "WhatsApp, print") */
  if($("impMandar")) $("impMandar").addEventListener("click", function(){
    setTimeout(function(){
      var mexeu = 0;
      fila.forEach(function(it){
        if(it.detalhe && /\n\nOrigem: WhatsApp, print\.$/.test(it.detalhe)){
          it.detalhe = it.detalhe.replace(/Origem: WhatsApp, print\.$/, "Origem: print recebido pela TI (lido pela IA).");
          mexeu++;
        }
      });
      if(mexeu){ save(K.fila, fila); renderFila(); }
    }, 5);
  }, false);

  /* miniatura do print ao lado do que a IA entendeu */
  var prPintarOrig = pintarImport;
  pintarImport = function(){
    prPintarOrig.apply(this, arguments);
    Array.prototype.forEach.call(document.querySelectorAll("#impLista .imp-cx, #impDescartados .imp-cx"), function(cx){
      var c = impCandidatos[+cx.getAttribute("data-i")];
      if(!c || c.conversa !== "print" || !c.quando) return;
      var d = PR_IMG[c.texto + "|" + c.quando.getTime()];
      var li = cx.closest ? cx.closest("li") : cx.parentNode;
      if(!d || !li || li.querySelector(".pr-mini")) return;
      var im = document.createElement("img");
      im.className = "pr-mini"; im.src = d; im.alt = "print"; im.title = "Clique para ver maior";
      im.addEventListener("click", function(){ var w = window.open(); if(w){ w.document.write('<img src="' + d + '" style="max-width:100%">'); } });
      var alvo = li.querySelector(".imp-txt") || li;
      alvo.insertBefore(im, alvo.firstChild);
    });
  };
  var prLimparOrig = limparImport;
  limparImport = function(){ PR_IMG = {}; return prLimparOrig.apply(this, arguments); };

  /* botão, entrada de arquivo e aviso */
  (function(){
    var topo = document.querySelector("#cardImportar .imp-topo"); if(!topo) return;
    var b = document.createElement("button");
    b.type = "button"; b.className = "ghost"; b.id = "prBtn";
    var inp = document.createElement("input");
    inp.type = "file"; inp.id = "prArquivo"; inp.accept = "image/png,image/jpeg,image/webp"; inp.multiple = true; inp.hidden = true;
    topo.appendChild(b); topo.appendChild(inp);
    b.addEventListener("click", function(){ inp.click(); });
    inp.addEventListener("change", function(){ var f = inp.files; prLer(f).then(function(){ inp.value = ""; }); });
    var st = document.createElement("div"); st.className = "hint"; st.id = "prStatus"; st.hidden = true;
    topo.parentNode.insertBefore(st, topo.nextSibling);
    var s = document.createElement("style");
    s.textContent = ".pr-mini{float:right;max-width:84px;max-height:60px;border-radius:6px;border:1px solid var(--line, #333);margin:0 0 4px 8px;cursor:zoom-in}" +
      "#cardImportar.pr-solta{outline:2px dashed var(--laranja);outline-offset:-6px}";
    document.head.appendChild(s);
    prPintarBotao();
  })();

  /* colar com a Captura aberta */
  document.addEventListener("paste", function(ev){
    var sec = $("tab-captura"); if(!sec || sec.hidden) return;
    var itens = (ev.clipboardData && ev.clipboardData.items) || [], arqs = [];
    for(var i = 0; i < itens.length; i++){
      if(itens[i].kind === "file" && /^image\//.test(itens[i].type)){ var f = itens[i].getAsFile(); if(f) arqs.push(f); }
    }
    if(!arqs.length) return;
    ev.preventDefault();
    prLer(arqs);
  });

  /* arrastar o print para o cartão */
  (function(){
    var z = $("cardImportar");
    ["dragenter", "dragover"].forEach(function(t){ z.addEventListener(t, function(ev){
      var dt = ev.dataTransfer; if(!dt || Array.prototype.indexOf.call(dt.types || [], "Files") === -1) return;
      ev.preventDefault(); z.classList.add("pr-solta"); }); });
    ["dragleave", "drop"].forEach(function(t){ z.addEventListener(t, function(){ z.classList.remove("pr-solta"); }); });
    z.addEventListener("drop", function(ev){
      var fs = ev.dataTransfer && ev.dataTransfer.files;
      if(!fs || !Array.prototype.some.call(fs, function(f){ return /^image\//.test(f.type || ""); })) return;
      ev.preventDefault(); ev.stopPropagation();
      prLer(fs);
    }, true);
  })();

  /* print que chegou pelo "compartilhar" do celular (o sw.js guarda à parte) */
  (function(){
    if(!("caches" in window)) return;
    caches.open("chamados-ti-1").then(function(c){
      return c.match("./__compartilhado-img.json").then(function(r){
        if(!r) return;
        return r.json().then(function(j){
          c.delete("./__compartilhado-img.json");
          var arqs = [];
          return Promise.all((j.imagens || []).map(function(a){
            return c.match(a.chave).then(function(rb){
              c.delete(a.chave);
              return rb ? rb.blob().then(function(bl){ arqs.push(new File([bl], a.nome, {type: a.tipo || bl.type || "image/jpeg"})); }) : null;
            });
          })).then(function(){
            if(!arqs.length) return;
            var aba = document.querySelector('nav.tabs button[data-tab="captura"]'); if(aba) aba.click();
            return prLer(arqs, j.texto || "");
          });
        });
      });
    }).catch(function(){});
  })();

  window.prLer = prLer;   /* para os testes e para outros módulos */
})();
