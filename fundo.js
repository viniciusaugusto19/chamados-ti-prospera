"use strict";
/* ---------------- v56: fundo vivo ----------------
   Fundo animado de "rede/datacenter" desenhado em canvas, atrás de tudo:
   brilhos azuis ao fundo, piso em grade com perspectiva, pontos de
   rede ligados entre si com "pacotes" de luz correndo pelas ligações e feixes
   de luz subindo. Desenho próprio (nada copiado de site nenhum).
   - Clareia o tema escuro (azul em vez de quase preto) e dá vida ao claro.
   - Os cartões ficam levemente translúcidos; o texto continua com contraste.
   - Para quando a aba está escondida, roda a 25 quadros e fica parado para
     quem pediu "reduzir movimento" no sistema.
   - Botão "Fundo animado" no menu liga e desliga (lembrado neste navegador).
   v60: luz como pensamento. Os pontos ficam espalhados por igual (uma grade
   com sorteio dentro de cada casa, balançando em volta do lugar), e a luz
   nasce em rodízio pelas regiões da tela: acende um ponto, corre pelas
   ligações, acende os vizinhos e se ramifica algumas vezes até apagar, como
   sinapses. De vez em quando o sinal "pula" num arco para um ponto longe. */
(function(){
  var CHAVE = "ctip.fundo";
  var ligado = (function(){ try{ return localStorage.getItem(CHAVE) !== "parado"; }catch(e){ return true; } })();
  var calmo = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  /* ---- cores e cartões ---- */
  var st = document.createElement("style");
  st.id = "fundoCss";
  st.textContent =
    ":root{--bg:#0C1B33;--surface:rgba(16,30,54,.86);--surface-2:#16304F;--line:rgba(125,165,225,.20);--muted:#A3B4CA;" +
      "--accent-soft:rgba(242,91,32,.18)}" +
    ":root[data-theme=\"light\"]{--bg:#EAF1FA;--surface:rgba(255,255,255,.88);--surface-2:#EEF3FA;--line:#D8E2EF;--muted:#5F6C7B}" +
    "html{background:radial-gradient(ellipse 60% 55% at 22% 18%,rgba(64,150,255,.42),transparent 70%),radial-gradient(ellipse 55% 50% at 82% 72%,rgba(0,210,255,.20),transparent 70%),radial-gradient(ellipse 30% 25% at 60% 4%,rgba(242,91,32,.14),transparent 70%),linear-gradient(160deg,#123058,#0C1E3A 55%,#0A1830) fixed;background-attachment:fixed}" +
    ":root[data-theme=\"light\"]{background:radial-gradient(ellipse 60% 55% at 22% 18%,rgba(80,150,255,.22),transparent 70%),radial-gradient(ellipse 55% 50% at 82% 72%,rgba(0,190,235,.14),transparent 70%),radial-gradient(ellipse 30% 25% at 60% 4%,rgba(242,91,32,.08),transparent 70%),linear-gradient(160deg,#F4F8FE,#E8F0FB 55%,#DDE8F7) fixed;background-attachment:fixed}" +
    "html body,:root[data-theme=\"light\"] body{background:transparent!important}" +
    "#fundoVivo{position:fixed;inset:0;width:100vw;height:100vh;z-index:-1;pointer-events:none;display:block}" +
    ".card,.bloco,.tablewrap{box-shadow:0 8px 28px rgba(2,10,30,.28),inset 0 1px 0 rgba(255,255,255,.04)}" +
    ":root[data-theme=\"light\"] .card,:root[data-theme=\"light\"] .bloco,:root[data-theme=\"light\"] .tablewrap{box-shadow:0 6px 22px rgba(30,70,140,.08)}" +
    "@media (min-width:1000px){header.bar{background:rgba(10,22,42,.80)!important;border-right-color:rgba(125,165,225,.18)}" +
      ":root[data-theme=\"light\"] header.bar{background:rgba(255,255,255,.82)!important}}" +
    "input,select,textarea{background-color:var(--surface-2)}" +
    "#btnFundo{--ic:url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='24' height='24' viewBox='0 0 24 24' fill='none' stroke='%23000' stroke-width='2' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='M9.94 14.06 4 20'/%3E%3Cpath d='m15 4 1.5 3.5L20 9l-3.5 1.5L15 14l-1.5-3.5L10 9l3.5-1.5z'/%3E%3Cpath d='M5 3v4M3 5h4'/%3E%3C/svg%3E\")}" +
    "#btnFundo::before{content:\"\";flex:none;width:17px;height:17px;background:currentColor;-webkit-mask:var(--ic) no-repeat center/contain;mask:var(--ic) no-repeat center/contain;display:inline-block;margin-right:9px;opacity:.9}" +
    "@media (max-width:999px){#btnFundo{display:none}}";
  document.head.appendChild(st);

  /* ---- canvas ---- */
  var cv = document.createElement("canvas");
  cv.id = "fundoVivo"; cv.setAttribute("aria-hidden", "true");
  document.body.insertBefore(cv, document.body.firstChild);
  var g = cv.getContext("2d");
  var W = 0, H = 0, R = 1, nos = [], pacotes = [], feixes = [], t0 = performance.now(), ultimo = 0, quadro = null;
  var viz = [], zonas = [], zonaFila = [], proxPensamento = 0, celula = 120;
  /* v58: rede viva. Com o monitoramento ligado (monitor.js), parte dos pontos
     passa a ser a rede de verdade: links, roteador, switches, APs e grupos de
     servidores do Zabbix. A luz anda pelas ligações reais na medida do tráfego e
     o equipamento com problema fica vermelho, pulsando. */
  var reais = [], alerta = false, pctReais = [];

  function escuro(){ return document.documentElement.getAttribute("data-theme") !== "light"; }
  function paleta(){
    return escuro()
      ? {nome: "e", grade: "120,180,255", no: "150,205,255", pacote: "120,240,255", feixe: "90,170,255", laranja: "255,140,80"}
      : {nome: "c", grade: "60,110,190", no: "50,110,200", pacote: "0,150,230", feixe: "70,140,230", laranja: "242,91,32"};
  }
  function aleat(a, b){ return a + Math.random() * (b - a); }
  function tela(w, h){ var c = document.createElement("canvas"); c.width = Math.max(1, Math.round(w)); c.height = Math.max(1, Math.round(h)); return c; }
  /* peças pré-desenhadas (o caro é pintar gradiente na tela toda a cada quadro):
     os brilhos ficam no fundo da página (CSS); a grade parada, os feixes e o
     brilho dos pacotes são desenhados uma vez só e depois só carimbados */
  var grade = null, sprites = {}, feixeImg = null, montadoPara = "";
  function montar(p){
    montadoPara = p.nome + W + "x" + H;
    var hz = H * .62, cx = W * .5;
    grade = tela(W * R, (H - hz) * R + 2);
    var gg = grade.getContext("2d"); gg.setTransform(R, 0, 0, R, 0, -hz * R + R);
    gg.lineWidth = 1;
    for(var j = -14; j <= 14; j++){
      var gr = gg.createLinearGradient(0, hz, 0, H);
      gr.addColorStop(0, "rgba(" + p.grade + ",0)"); gr.addColorStop(1, "rgba(" + p.grade + ",.16)");
      gg.strokeStyle = gr; gg.beginPath(); gg.moveTo(cx + j * 6, hz); gg.lineTo(cx + j * (W / 9), H); gg.stroke();
    }
    var hl = gg.createLinearGradient(0, 0, W, 0);
    hl.addColorStop(0, "rgba(" + p.grade + ",0)"); hl.addColorStop(.5, "rgba(" + p.pacote + ",.35)"); hl.addColorStop(1, "rgba(" + p.grade + ",0)");
    gg.strokeStyle = hl; gg.beginPath(); gg.moveTo(0, hz); gg.lineTo(W, hz); gg.stroke();
    [p.pacote, p.laranja].forEach(function(cor){
      var c = tela(20, 20), x = c.getContext("2d"), rg = x.createRadialGradient(10, 10, 0, 10, 10, 10);
      rg.addColorStop(0, "rgba(" + cor + ",.9)"); rg.addColorStop(1, "rgba(" + cor + ",0)");
      x.fillStyle = rg; x.fillRect(0, 0, 20, 20); sprites[cor] = c;
    });
    feixeImg = tela(2, 128);
    var fx = feixeImg.getContext("2d"), fg = fx.createLinearGradient(0, 0, 0, 128);
    fg.addColorStop(0, "rgba(" + p.feixe + ",0)"); fg.addColorStop(.5, "rgba(" + p.feixe + ",1)"); fg.addColorStop(1, "rgba(" + p.feixe + ",0)");
    fx.fillStyle = fg; fx.fillRect(0, 0, 2, 128);
  }
  function medir(){
    R = Math.min(window.devicePixelRatio || 1, 1.25);
    W = window.innerWidth; H = window.innerHeight;
    cv.width = Math.round(W * R); cv.height = Math.round(H * R);
    g.setTransform(R, 0, 0, R, 0, 0);
    var n = Math.max(24, Math.min(70, Math.round(W * H / 24000)));
    /* grade com sorteio dentro de cada casa: cobre a tela por igual, sem bolos nem vazios */
    var Hu = H * .80, cols = Math.max(4, Math.round(Math.sqrt(n * W / Hu))), lins = Math.max(3, Math.round(n / cols));
    var cw = W / cols, ch = Hu / lins;
    celula = Math.max(cw, ch);
    nos = [];
    for(var li = 0; li < lins; li++) for(var co = 0; co < cols; co++){
      var ax = (co + aleat(.18, .82)) * cw, ay = (li + aleat(.18, .82)) * ch;
      nos.push({ax: ax, ay: ay, x: ax, y: ay, amp: aleat(6, 14), vel: aleat(.12, .3), r: aleat(1.2, 2.3), f: aleat(0, 6.28), lar: Math.random() < .07, luz: 0,
                zona: Math.min(2, Math.floor(ax / (W / 3))) + 3 * Math.min(1, Math.floor(ay / (Hu / 2)))});
    }
    /* vizinhos de cada ponto (as ligações não mudam: os pontos só balançam no lugar) */
    var D = celula * 1.55, D2 = D * D;
    viz = nos.map(function(){ return []; });
    for(var a = 0; a < nos.length; a++) for(var b = a + 1; b < nos.length; b++){
      var dx = nos[a].ax - nos[b].ax, dy = nos[a].ay - nos[b].ay;
      if(dx * dx + dy * dy < D2){ viz[a].push(b); viz[b].push(a); }
    }
    zonas = [0, 1, 2, 3, 4, 5].map(function(z){ return nos.map(function(n, i){ return n.zona === z ? i : -1; }).filter(function(i){ return i >= 0; }); });
    zonaFila = []; proxPensamento = 0;
    feixes = [];
    for(var k = 0; k < Math.max(6, Math.round(W / 160)); k++) feixes.push({x: aleat(0, W), y: aleat(0, H), v: aleat(.3, .8), h: aleat(80, 220), a: aleat(.05, .14)});
    pacotes = [];
    montadoPara = "";
    posicionarReais();
  }
  function posicionarReais(){
    var gw = null;
    reais.forEach(function(n){ if(n.tipo === "gw") gw = n; });
    var cx = W * .66, cy = H * .40;
    var grupos = {wan: [], sw: [], ap: [], srv: []};
    reais.forEach(function(n){ if(grupos[n.tipo]) grupos[n.tipo].push(n); });
    if(gw){ gw.ax = cx; gw.ay = cy; }
    var espalha = function(l, y0, x0, x1){ l.forEach(function(n, i){ n.ax = l.length === 1 ? (x0 + x1) / 2 : x0 + (x1 - x0) * i / (l.length - 1); n.ay = y0 + (i % 2 ? 18 : -10); }); };
    /* v60: a rede real ocupa mais da tela, para a luz dela não se juntar num canto */
    espalha(grupos.wan, H * .10, W * .34, W * .92);
    espalha(grupos.sw, H * .62, W * .44, W * .86);
    espalha(grupos.ap, H * .86, W * .14, W * .97);
    grupos.srv.forEach(function(n, i){ var a = Math.PI * (0.15 + 1.7 * (i + .5) / Math.max(1, grupos.srv.length)) + Math.PI / 2; n.ax = cx + Math.cos(a) * W * .27; n.ay = cy + Math.sin(a) * H * .24; });
    reais.forEach(function(n){ if(n.x === undefined){ n.x = n.ax; n.y = n.ay; } n.ph = n.ph || aleat(0, 6.28); });
  }
  window.fundoRede = function(d){
    var velho = {}; reais.forEach(function(n){ velho[n.id] = n; });
    reais = d && d.nos && d.nos.length ? d.nos.map(function(n){ var v = velho[n.id] || {}; return Object.assign({x: v.x, y: v.y, ph: v.ph}, n); }) : [];
    alerta = !!(d && d.alerta);
    pctReais = [];
    posicionarReais();
    if(!ligado || calmo) desenhar(performance.now());
  };

  function desenhar(agora){
    var tt = (agora - t0) / 1000, p = paleta();
    if(montadoPara !== p.nome + W + "x" + H) montar(p);
    g.clearRect(0, 0, W, H);

    /* piso em grade com perspectiva (andando para a frente) */
    var hz = H * .62;
    g.drawImage(grade, 0, hz - 1, W, grade.height / R);
    g.lineWidth = 1;
    for(var i = 0; i < 18; i++){
      var z = ((i + (tt * .35) % 1) / 18), y = hz + (H - hz) * z * z;
      g.strokeStyle = "rgba(" + p.grade + "," + (0.03 + 0.16 * z).toFixed(3) + ")";
      g.beginPath(); g.moveTo(0, y); g.lineTo(W, y); g.stroke();
    }

    /* feixes de luz subindo */
    feixes.forEach(function(f){
      f.y -= f.v; if(f.y + f.h < 0){ f.y = H + aleat(0, 200); f.x = aleat(0, W); }
      g.globalAlpha = f.a; g.drawImage(feixeImg, f.x, f.y, 1.5, f.h);
    });
    g.globalAlpha = 1;

    /* rede de fundo: pontos balançando no lugar e ligações fixas */
    nos.forEach(function(n){ n.x = n.ax + Math.sin(tt * n.vel + n.f) * n.amp; n.y = n.ay + Math.cos(tt * n.vel * .8 + n.f) * n.amp * .7; });
    g.strokeStyle = "rgb(" + p.no + ")"; g.lineWidth = 1;
    var D = celula * 1.55;
    for(var a = 0; a < nos.length; a++) viz[a].forEach(function(b){
      if(b < a) return;
      var dx = nos[a].x - nos[b].x, dy = nos[a].y - nos[b].y, d = Math.sqrt(dx * dx + dy * dy);
      g.globalAlpha = Math.max(0, 1 - d / D) * .26 + Math.max(nos[a].luz, nos[b].luz) * .25;
      g.beginPath(); g.moveTo(nos[a].x, nos[a].y); g.lineTo(nos[b].x, nos[b].y); g.stroke();
    });
    g.globalAlpha = 1;
    /* pensamentos: nascem em rodízio pelas 6 regiões da tela, ramificam e apagam */
    if(tt >= proxPensamento && pacotes.length < 34){
      /* com a rede real (que fica do meio para a direita) desenhada, a esquerda recebe mais pensamentos */
      if(!zonaFila.length) zonaFila = (reais.length ? [0, 3, 0, 3, 1, 2, 4, 5] : [0, 1, 2, 3, 4, 5]).sort(function(){ return Math.random() - .5; });
      var zl = zonas[zonaFila.shift()] || [];
      if(zl.length){
        var o = zl[Math.floor(Math.random() * zl.length)], lar = Math.random() < .12;
        nos[o].luz = 1;
        viz[o].slice().sort(function(){ return Math.random() - .5; }).slice(0, Math.random() < .5 ? 2 : 1)
          .forEach(function(b){ pacotes.push({a: o, b: b, t: 0, v: aleat(.022, .04), ger: 0, lar: lar}); });
      }
      proxPensamento = tt + aleat(.3, .65);
    }
    var novos = [];
    pacotes = pacotes.filter(function(k){
      k.t += k.v;
      var A = nos[k.a], B = nos[k.b], t = Math.min(1, k.t);
      var x, y, cor = sprites[k.lar ? p.laranja : p.pacote];
      if(k.arco){
        var mx = (A.x + B.x) / 2 - (B.y - A.y) * .35, my = (A.y + B.y) / 2 + (B.x - A.x) * .35, u = 1 - t;
        x = u * u * A.x + 2 * u * t * mx + t * t * B.x; y = u * u * A.y + 2 * u * t * my + t * t * B.y;
        g.globalAlpha = .18 * (1 - t); g.strokeStyle = "rgb(" + (k.lar ? p.laranja : p.pacote) + ")"; g.lineWidth = 1;
        g.beginPath(); g.moveTo(A.x, A.y); g.quadraticCurveTo(mx, my, B.x, B.y); g.stroke();
      } else {
        x = A.x + (B.x - A.x) * t; y = A.y + (B.y - A.y) * t;
        var t0r = Math.max(0, t - .35);
        g.globalAlpha = .55; g.strokeStyle = "rgb(" + (k.lar ? p.laranja : p.pacote) + ")"; g.lineWidth = 1.4;
        g.beginPath(); g.moveTo(A.x + (B.x - A.x) * t0r, A.y + (B.y - A.y) * t0r); g.lineTo(x, y); g.stroke();
      }
      g.globalAlpha = 1; g.lineWidth = 1;
      g.drawImage(cor, x - 9, y - 9, 18, 18);
      if(k.t < 1) return true;
      /* chegou: acende o ponto e passa adiante, cada vez com menos força */
      B.luz = 1;
      if(Math.random() < .1 && k.ger < 4){
        var longe = nos.map(function(n, i){ var dx = n.ax - B.ax, dy = n.ay - B.ay, d = Math.sqrt(dx * dx + dy * dy); return d > celula * 2.2 && d < celula * 4.5 ? i : -1; }).filter(function(i){ return i >= 0; });
        if(longe.length){ novos.push({a: k.b, b: longe[Math.floor(Math.random() * longe.length)], t: 0, v: aleat(.012, .02), ger: k.ger + 1, lar: k.lar, arco: true}); return false; }
      }
      var filhos = k.ger < 2 ? (Math.random() < .55 ? 2 : 1) : k.ger < 5 ? (Math.random() < .6 ? 1 : 0) : 0;
      viz[k.b].filter(function(c){ return c !== k.a; }).sort(function(){ return Math.random() - .5; }).slice(0, filhos)
        .forEach(function(c){ novos.push({a: k.b, b: c, t: 0, v: aleat(.022, .04), ger: k.ger + 1, lar: k.lar}); });
      return false;
    });
    pacotes = pacotes.concat(novos.slice(0, Math.max(0, 40 - pacotes.length)));
    /* rede real */
    if(reais.length){
      var porId = {}; reais.forEach(function(n){ porId[n.id] = n; });
      reais.forEach(function(n){ n.x = n.ax + Math.sin(tt * .25 + n.ph) * 6; n.y = n.ay + Math.cos(tt * .2 + n.ph) * 5; });
      g.lineWidth = 1.2;
      reais.forEach(function(n){
        var pai = porId[n.liga]; if(!pai) return;
        var bom = n.ok && pai.ok;
        g.globalAlpha = bom ? .45 : .7;
        g.strokeStyle = bom ? "rgb(" + p.pacote + ")" : "rgb(240,80,70)";
        if(!bom && g.setLineDash) g.setLineDash([6, 6]);
        g.beginPath(); g.moveTo(n.x, n.y); g.lineTo(pai.x, pai.y); g.stroke();
        if(g.setLineDash) g.setLineDash([]);
        if(bom && Math.random() < .012 + (n.carga || 0) * .05 && pctReais.length < 14) pctReais.push({de: n.liga, para: n.id, t: 0, v: aleat(.012, .03) * (.6 + (n.carga || 0)), volta: Math.random() < .5});
      });
      g.globalAlpha = 1;
      pctReais = pctReais.filter(function(k){
        k.t += k.v; var A = porId[k.volta ? k.para : k.de], B = porId[k.volta ? k.de : k.para];
        if(k.t >= 1 || !A || !B) return false;
        g.drawImage(sprites[p.pacote], A.x + (B.x - A.x) * k.t - 8, A.y + (B.y - A.y) * k.t - 8, 16, 16);
        return true;
      });
      reais.forEach(function(n){
        var r = {gw: 6, wan: 5, sw: 4.2, ap: 4.2, srv: 3.6}[n.tipo] || 4;
        if(!n.ok){
          var f = (tt % 1.6) / 1.6;
          g.strokeStyle = "rgb(240,80,70)"; g.globalAlpha = (1 - f) * .9; g.lineWidth = 2;
          g.beginPath(); g.arc(n.x, n.y, r + f * 26, 0, 6.2832); g.stroke();
        }
        g.globalAlpha = n.ok ? .95 : 1;
        g.fillStyle = n.ok ? (n.tipo === "gw" ? "rgb(" + p.laranja + ")" : "rgb(" + p.pacote + ")") : "rgb(240,80,70)";
        g.beginPath(); g.arc(n.x, n.y, r, 0, 6.2832); g.fill();
        g.globalAlpha = .25; g.beginPath(); g.arc(n.x, n.y, r * 2.2, 0, 6.2832); g.fill();
      });
      g.globalAlpha = 1; g.lineWidth = 1;
      if(alerta){
        var gwN = reais.filter(function(n){ return n.tipo === "gw"; })[0] || reais[0];
        var pr = .5 + .5 * Math.sin(tt * 2.2);
        var rg = g.createRadialGradient(gwN.x, gwN.y, 0, gwN.x, gwN.y, Math.max(W, H) * .35);
        rg.addColorStop(0, "rgba(240,80,70," + (.10 + .08 * pr).toFixed(3) + ")"); rg.addColorStop(1, "rgba(240,80,70,0)");
        g.fillStyle = rg; g.fillRect(0, 0, W, H);
      }
    }
    nos.forEach(function(n){
      var pisca = .55 + .45 * Math.sin(tt * 1.6 + n.f);
      if(n.luz > .02){
        var tam = 12 + 26 * n.luz;
        g.globalAlpha = n.luz * .9; g.drawImage(sprites[n.lar ? p.laranja : p.pacote], n.x - tam / 2, n.y - tam / 2, tam, tam);
        n.luz *= .93;
      } else n.luz = 0;
      g.fillStyle = "rgb(" + (n.lar ? p.laranja : p.no) + ")"; g.globalAlpha = Math.min(1, .45 + .5 * pisca + n.luz);
      g.beginPath(); g.arc(n.x, n.y, n.r + n.luz * 1.6, 0, 6.2832); g.fill();
    });
    g.globalAlpha = 1;
  }

  function laco(agora){
    quadro = null;
    if(!ligado || calmo || document.hidden) return;
    if(agora - ultimo >= 40){ ultimo = agora; desenhar(agora); }
    quadro = requestAnimationFrame(laco);
  }
  function iniciar(){
    if(quadro) cancelAnimationFrame(quadro);
    quadro = null;
    desenhar(performance.now());
    if(ligado && !calmo && !document.hidden) quadro = requestAnimationFrame(laco);
  }

  medir(); iniciar();
  var rt = null;
  window.addEventListener("resize", function(){ clearTimeout(rt); rt = setTimeout(function(){ medir(); iniciar(); }, 150); });
  document.addEventListener("visibilitychange", iniciar);
  new MutationObserver(function(){ if(!ligado || calmo) desenhar(performance.now()); })
    .observe(document.documentElement, {attributes: true, attributeFilter: ["data-theme"]});

  /* ---- botão no menu ---- */
  (function botao(n){
    var tema = document.getElementById("btnTema");
    if(!tema){ if(n < 100) setTimeout(function(){ botao(n + 1); }, 200); return; }
    var b = document.createElement("button");
    b.className = "ghost"; b.id = "btnFundo"; b.type = "button";
    var pinta = function(){
      b.textContent = ligado ? "Fundo animado" : "Fundo parado";
      b.title = ligado ? "Fundo em movimento. Clique para deixar parado." : "Fundo parado. Clique para animar.";
      b.setAttribute("aria-pressed", ligado ? "true" : "false");
    };
    pinta();
    tema.parentNode.insertBefore(b, tema);
    b.addEventListener("click", function(){
      ligado = !ligado;
      try{ localStorage.setItem(CHAVE, ligado ? "" : "parado"); }catch(e){}
      pinta(); iniciar();
    });
  })(0);
})();
