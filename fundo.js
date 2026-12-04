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
   - Botão "Fundo animado" no menu liga e desliga (lembrado neste navegador). */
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
    var n = Math.max(24, Math.min(64, Math.round(W * H / 26000)));
    nos = [];
    for(var i = 0; i < n; i++) nos.push({x: aleat(0, W), y: aleat(0, H * 0.78), vx: aleat(-.12, .12), vy: aleat(-.08, .08), r: aleat(1.2, 2.4), f: aleat(0, 6.28), lar: Math.random() < .08});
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
    espalha(grupos.wan, H * .10, W * .48, W * .86);
    espalha(grupos.sw, H * .62, W * .55, W * .78);
    espalha(grupos.ap, H * .84, W * .34, W * .96);
    grupos.srv.forEach(function(n, i){ var a = Math.PI * (0.15 + 1.7 * (i + .5) / Math.max(1, grupos.srv.length)) + Math.PI / 2; n.ax = cx + Math.cos(a) * W * .2; n.ay = cy + Math.sin(a) * H * .18; });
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

    /* rede: pontos, ligações e pacotes */
    var lig = [], D = 170, D2 = D * D;
    nos.forEach(function(n){
      n.x += n.vx; n.y += n.vy;
      if(n.x < -20) n.x = W + 20; if(n.x > W + 20) n.x = -20;
      if(n.y < -20) n.y = H * .78; if(n.y > H * .8) n.y = -20;
    });
    g.strokeStyle = "rgb(" + p.no + ")";
    for(var a = 0; a < nos.length; a++) for(var b = a + 1; b < nos.length; b++){
      var dx = nos[a].x - nos[b].x, dy = nos[a].y - nos[b].y, d2 = dx * dx + dy * dy;
      if(d2 < D2){
        g.globalAlpha = (1 - Math.sqrt(d2) / D) * .32;
        g.beginPath(); g.moveTo(nos[a].x, nos[a].y); g.lineTo(nos[b].x, nos[b].y); g.stroke();
        lig.push([a, b]);
      }
    }
    g.globalAlpha = 1;
    if(lig.length && pacotes.length < 26 && Math.random() < .2){
      var l = lig[Math.floor(Math.random() * lig.length)];
      pacotes.push({a: l[0], b: l[1], t: 0, v: aleat(.01, .025), lar: Math.random() < .15});
    }
    pacotes = pacotes.filter(function(k){
      k.t += k.v; if(k.t >= 1) return false;
      var A = nos[k.a], B = nos[k.b];
      g.drawImage(sprites[k.lar ? p.laranja : p.pacote], A.x + (B.x - A.x) * k.t - 9, A.y + (B.y - A.y) * k.t - 9, 18, 18);
      return true;
    });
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
        if(bom && Math.random() < .03 + (n.carga || 0) * .12 && pctReais.length < 40) pctReais.push({de: n.liga, para: n.id, t: 0, v: aleat(.012, .03) * (.6 + (n.carga || 0)), volta: Math.random() < .5});
      });
      g.globalAlpha = 1;
      pctReais = pctReais.filter(function(k){
        k.t += k.v; var A = porId[k.volta ? k.para : k.de], B = porId[k.volta ? k.de : k.para];
        if(k.t >= 1 || !A || !B) return false;
        g.drawImage(sprites[p.pacote], A.x + (B.x - A.x) * k.t - 11, A.y + (B.y - A.y) * k.t - 11, 22, 22);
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
      g.fillStyle = "rgb(" + (n.lar ? p.laranja : p.no) + ")"; g.globalAlpha = .45 + .5 * pisca;
      g.beginPath(); g.arc(n.x, n.y, n.r, 0, 6.2832); g.fill();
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
