/* Prospera PulseDesk v74 — barra de comandos (Ctrl+K)

   Uma caixa só para chegar em qualquer lugar sem mouse: digitar o número ou
   parte do nome do chamado e abrir no Documentar; o nome de uma pessoa ou a
   série de uma máquina e ir para o Parque já filtrado; o nome de uma aba; ou
   uma ação (novo chamado, ler print, modo TV, tema).
   Ctrl+K (⌘K no Mac) abre; setas escolhem; Enter faz; Esc fecha.
   Só lê o que a página já carregou: não chama o servidor. */
(function(){
  if(window.cmdIniciado) return;
  window.cmdIniciado = true;

  var CMD = {aberto: false, itens: [], sel: 0, ultimos: "ctip.cmdUltimos"};

  function semAc(t){ return String(t || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase(); }
  function cmdAba(tab){
    var b = document.querySelector('nav.tabs button[data-tab="' + tab + '"]');
    if(b){ b.click(); window.scrollTo(0, 0); return true; }
    return false;
  }
  function cmdAbrirChamado(id){
    cmdAba("documentar");
    if($("dChamado")){ $("dChamado").value = id; if(typeof carregarItem === "function") carregarItem(id); }
    window.scrollTo(0, 0);
    var u = load(CMD.ultimos, []) || [];
    u = [String(id)].concat(u.filter(function(x){ return x !== String(id); })).slice(0, 5);
    save(CMD.ultimos, u);
  }
  function cmdParque(q){
    cmdAba("parque");
    var tenta = function(n){
      var inp = $("invBusca");
      if(inp){ inp.value = q; inp.dispatchEvent(new Event("input", {bubbles: true})); inp.focus(); return; }
      if(n < 40) setTimeout(function(){ tenta(n + 1); }, 150);
    };
    tenta(0);
  }

  /* o que dá para fazer, montado na hora (as abas dos módulos chegam depois do boot) */
  function cmdAbas(){
    var bs = Array.prototype.filter.call(document.querySelectorAll("nav.tabs button[data-tab]"), function(b){ return !b.hidden && b.offsetParent !== null; });
    return bs.map(function(b){
      var nome = (b.childNodes[0] && b.childNodes[0].nodeType === 3 ? b.childNodes[0].textContent : b.textContent).trim();
      return {tipo: "aba", rot: nome, sub: "ir para a aba", chave: semAc(nome), fazer: function(){ cmdAba(b.getAttribute("data-tab")); }};
    }).filter(function(x, i, l){ return x.rot && l.findIndex(function(y){ return y.rot === x.rot; }) === i; });
  }
  function cmdAcoes(){
    var l = [
      {rot: "Novo chamado", sub: "abrir chamado", chave: "novo chamado abrir criar", fazer: function(){ cmdAba("abrir"); setTimeout(function(){ var t = document.querySelector("#tab-abrir input, #tab-abrir textarea"); if(t) t.focus(); }, 80); }},
      {rot: "Anotar na Captura", sub: "quem pediu e o que foi feito", chave: "anotar captura rapida fila", fazer: function(){ cmdAba("captura"); setTimeout(function(){ var t = document.querySelector("#tab-captura input[type=text]"); if(t) t.focus(); }, 80); }}
    ];
    if($("prBtn")) l.push({rot: "Ler print", sub: "o print vira chamado", chave: "ler print imagem foto captura", fazer: function(){ cmdAba("captura"); $("prBtn").click(); }});
    if(typeof monTV === "function") l.push({rot: "Modo TV", sub: "tela cheia do monitoramento", chave: "modo tv telao monitor tela cheia", fazer: function(){ cmdAba("monitoramento"); setTimeout(function(){ monTV(true); }, 80); }});
    if($("btnTema")) l.push({rot: "Trocar tema", sub: "claro ou escuro", chave: "tema claro escuro", fazer: function(){ $("btnTema").click(); }});
    return l.map(function(x){ x.tipo = "acao"; x.chave = semAc(x.rot + " " + x.chave); return x; });
  }
  function cmdChamados(q){
    var lista = typeof chamados !== "undefined" ? chamados || [] : [];
    var num = /^#?\s*(\d{2,})$/.exec(q.trim());
    var r;
    if(num){
      r = lista.filter(function(c){ return String(c.id).indexOf(num[1]) === 0; }).slice(0, 6);
    } else {
      var ps = semAc(q).split(/\s+/).filter(function(p){ return p.length > 1; });
      if(!ps.length) return [];
      r = lista.filter(function(c){
        var t = semAc([c.titulo, c.solicitante, c.categoria, c.subcategoria].join(" "));
        return ps.every(function(p){ return t.indexOf(p) !== -1; });
      });
      /* abertos primeiro, depois os mais recentes */
      r.sort(function(a, b){
        var fa = typeof fechado === "function" && fechado(a) ? 1 : 0, fb = typeof fechado === "function" && fechado(b) ? 1 : 0;
        return fa - fb || new Date(b.aberto || 0) - new Date(a.aberto || 0);
      });
      r = r.slice(0, 6);
    }
    return r.map(function(c){
      var fe = typeof fechado === "function" && fechado(c);
      return {tipo: "chamado", rot: "#" + c.id + " " + (c.titulo || "(sem título)"),
              sub: [c.solicitante, c.etapa, fe ? "encerrado" : ""].filter(Boolean).join(" · "),
              fazer: function(){ cmdAbrirChamado(c.id); }};
    });
  }
  function cmdUltimos(){
    var lista = typeof chamados !== "undefined" ? chamados || [] : [];
    return (load(CMD.ultimos, []) || []).map(function(id){
      var c = lista.filter(function(x){ return String(x.id) === String(id); })[0];
      return c ? {tipo: "chamado", rot: "#" + c.id + " " + (c.titulo || ""), sub: "aberto há pouco aqui", fazer: function(){ cmdAbrirChamado(c.id); }} : null;
    }).filter(Boolean);
  }
  function cmdParqueItens(q){
    if(typeof INV === "undefined" || !(INV.itens || []).length) return [];
    var ps = semAc(q).split(/\s+/).filter(function(p){ return p.length > 1; });
    if(!ps.length) return [];
    var vistos = {};
    return INV.itens.filter(function(it){
      var t = semAc([it.usuario, it.serie, it.modelo, it.marca, it.titulo, it.local].join(" "));
      return ps.every(function(p){ return t.indexOf(p) !== -1; });
    }).slice(0, 5).map(function(it){
      var alvo = ps.length === 1 && semAc(it.serie).indexOf(ps[0]) !== -1 ? it.serie : (it.usuario || it.serie);
      if(vistos[alvo]) return null; vistos[alvo] = true;
      return {tipo: "parque", rot: (it.tipo || "Equipamento") + " · " + (it.usuario || "sem usuário"), sub: [it.marca, it.modelo, it.serie].filter(Boolean).join(" · "),
              fazer: function(){ cmdParque(alvo); }};
    }).filter(Boolean);
  }
  function cmdBuscar(q){
    var t = semAc(q).trim();
    if(!t){
      return cmdUltimos().concat(cmdAcoes(), cmdAbas());
    }
    var casa = function(x){ return t.split(/\s+/).every(function(p){ return x.chave.indexOf(p) !== -1; }); };
    var chs = cmdChamados(q);
    var nav = cmdAcoes().concat(cmdAbas()).filter(casa);
    var pq = cmdParqueItens(q);
    /* número puro: chamado primeiro; texto: o que casa com nome de aba/ação vem antes */
    return /^#?\d/.test(t) ? chs.concat(nav, pq) : nav.concat(chs, pq);
  }

  /* tela */
  var css = document.createElement("style");
  css.textContent =
    "#cmdFundo{position:fixed;inset:0;background:rgba(0,0,0,.45);z-index:9000;display:flex;align-items:flex-start;justify-content:center;padding-top:12vh}" +
    "#cmdFundo[hidden]{display:none}" +
    "#cmdCaixa{width:min(640px,92vw);background:var(--surface,#10233f);border:1px solid var(--line,#2a3f5f);border-radius:12px;box-shadow:0 18px 50px rgba(0,0,0,.45);overflow:hidden}" +
    "#cmdTexto{width:100%;box-sizing:border-box;border:0;border-bottom:1px solid var(--line,#2a3f5f);background:transparent;color:inherit;font-size:1.05rem;padding:14px 16px;outline:none}" +
    "#cmdLista{list-style:none;margin:0;padding:6px;max-height:52vh;overflow:auto}" +
    "#cmdLista li{display:flex;gap:10px;align-items:baseline;padding:8px 10px;border-radius:8px;cursor:pointer}" +
    "#cmdLista li.sel{background:color-mix(in srgb, var(--laranja,#F25B20) 18%, transparent)}" +
    "#cmdLista .cmd-tipo{font-size:.62rem;font-weight:700;letter-spacing:.06em;text-transform:uppercase;color:var(--muted,#8aa);min-width:58px}" +
    "#cmdLista .cmd-rot{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}" +
    "#cmdLista .cmd-sub{font-size:.78rem;color:var(--muted,#8aa);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;max-width:45%}" +
    "#cmdRodape{display:flex;gap:14px;padding:7px 14px;border-top:1px solid var(--line,#2a3f5f);font-size:.72rem;color:var(--muted,#8aa)}" +
    "#cmdRodape kbd,.cmd-dica kbd{border:1px solid var(--line,#2a3f5f);border-radius:4px;padding:0 4px;font-size:.7rem}" +
    ".cmd-vazio{padding:14px;color:var(--muted,#8aa)}" +
    "#cmdDica::before{content:'';flex:none;width:17px;height:17px;background:currentColor;display:inline-block;vertical-align:-3px;margin-right:9px;opacity:.9;" +
      "-webkit-mask:var(--ic) no-repeat center/contain;mask:var(--ic) no-repeat center/contain;" +
      "--ic:url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='24' height='24' viewBox='0 0 24 24' fill='none' stroke='%23000' stroke-width='2' stroke-linecap='round' stroke-linejoin='round'%3E%3Ccircle cx='11' cy='11' r='8'/%3E%3Cpath d='m21 21-4.3-4.3'/%3E%3C/svg%3E\")}" +
    "#cmdDica kbd{margin-left:6px;opacity:.75}" +
    ":root[data-menu='curto'] #cmdDica kbd{display:none}";
  document.head.appendChild(css);
  var fundo = document.createElement("div");
  fundo.id = "cmdFundo"; fundo.hidden = true;
  fundo.innerHTML = '<div id="cmdCaixa" role="dialog" aria-label="Barra de comandos">' +
    '<input id="cmdTexto" type="text" autocomplete="off" spellcheck="false" placeholder="Chamado (número ou nome), pessoa, série, aba ou ação…">' +
    '<ul id="cmdLista" role="listbox"></ul>' +
    '<div id="cmdRodape"><span><kbd>↑</kbd><kbd>↓</kbd> escolher</span><span><kbd>Enter</kbd> abrir</span><span><kbd>Esc</kbd> fechar</span></div></div>';
  document.body.appendChild(fundo);

  var NOME_TIPO = {chamado: "chamado", aba: "aba", acao: "ação", parque: "parque"};
  function cmdPintar(){
    var ul = $("cmdLista");
    if(!CMD.itens.length){ ul.innerHTML = '<li class="cmd-vazio">Nada encontrado. Tente o número do chamado ou outra palavra.</li>'; return; }
    ul.innerHTML = CMD.itens.map(function(x, i){
      return '<li role="option" data-i="' + i + '"' + (i === CMD.sel ? ' class="sel" aria-selected="true"' : "") + ">" +
        '<span class="cmd-tipo">' + NOME_TIPO[x.tipo] + '</span><span class="cmd-rot">' + esc(x.rot) + "</span>" +
        (x.sub ? '<span class="cmd-sub">' + esc(x.sub) + "</span>" : "") + "</li>";
    }).join("");
    var s = ul.querySelector("li.sel"); if(s && s.scrollIntoView) s.scrollIntoView({block: "nearest"});
  }
  function cmdAtualizar(){ CMD.itens = cmdBuscar($("cmdTexto").value).slice(0, 14); CMD.sel = 0; cmdPintar(); }
  function cmdAbrir(){
    if(typeof acSessao !== "undefined" && !acSessao) return;   /* tela de entrar à frente */
    CMD.aberto = true; fundo.hidden = false;
    $("cmdTexto").value = ""; cmdAtualizar();
    $("cmdTexto").focus();
    setTimeout(function(){ $("cmdTexto").focus(); }, 0);
  }
  function cmdFechar(){ CMD.aberto = false; fundo.hidden = true; }
  function cmdFazer(i){
    var x = CMD.itens[i]; if(!x) return;
    cmdFechar();
    try{ x.fazer(); }catch(e){ toast("Não consegui: " + (e && e.message || e)); }
  }

  document.addEventListener("keydown", function(ev){
    if((ev.ctrlKey || ev.metaKey) && !ev.altKey && !ev.shiftKey && (ev.key === "k" || ev.key === "K")){
      ev.preventDefault();
      CMD.aberto ? cmdFechar() : cmdAbrir();
      return;
    }
    if(!CMD.aberto) return;
    if(ev.key === "Escape"){ ev.preventDefault(); cmdFechar(); }
    else if(ev.key === "ArrowDown"){ ev.preventDefault(); CMD.sel = Math.min(CMD.itens.length - 1, CMD.sel + 1); cmdPintar(); }
    else if(ev.key === "ArrowUp"){ ev.preventDefault(); CMD.sel = Math.max(0, CMD.sel - 1); cmdPintar(); }
    else if(ev.key === "Enter"){ ev.preventDefault(); cmdFazer(CMD.sel); }
  }, true);
  $("cmdTexto").addEventListener("input", cmdAtualizar);
  $("cmdLista").addEventListener("click", function(ev){ var li = ev.target.closest && ev.target.closest("li[data-i]"); if(li) cmdFazer(+li.getAttribute("data-i")); });
  $("cmdLista").addEventListener("mousemove", function(ev){
    var li = ev.target.closest && ev.target.closest("li[data-i]"); if(!li) return;
    var i = +li.getAttribute("data-i"); if(i !== CMD.sel){ CMD.sel = i; cmdPintar(); }
  });
  fundo.addEventListener("mousedown", function(ev){ if(ev.target === fundo) cmdFechar(); });

  /* dica discreta no menu lateral, para quem não sabe do atalho */
  (function(){
    var tema = $("btnTema"); if(!tema || $("cmdDica")) return;
    var b = document.createElement("button");
    b.type = "button"; b.id = "cmdDica"; b.className = tema.className + " cmd-dica";
    b.title = "Barra de comandos: chamado, pessoa, série, aba ou ação";
    b.innerHTML = "Buscar<kbd>Ctrl K</kbd>";
    b.addEventListener("click", cmdAbrir);
    tema.parentNode.insertBefore(b, tema);
  })();

  window.cmdAbrir = cmdAbrir;
})();
