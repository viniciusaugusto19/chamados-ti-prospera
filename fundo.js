"use strict";
/* ---------------- v56: fundo vivo ----------------
   Fundo animado de "rede/datacenter" desenhado em canvas, atrás de tudo:
   brilhos azuis que andam devagar, piso em grade com perspectiva, pontos de
   rede ligados entre si com "pacotes" de luz correndo pelas ligações e feixes
   de luz subindo. Desenho próprio (nada copiado de site nenhum).
   - Clareia o tema escuro (azul em vez de quase preto) e dá vida ao claro.
   - Os cartões ficam levemente translúcidos; o texto continua com contraste.
   - Para quando a aba está escondida, roda a 30 quadros e fica parado para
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
    "html{background:var(--bg)}" +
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

  function escuro(){ return document.documentElement.getAttribute("data-theme") !== "light"; }
  function paleta(){
    return escuro()
      ? {fundo: ["#123058", "#0C1E3A", "#0A1830"], brilho: ["rgba(64,150,255,.42)", "rgba(0,210,255,.20)", "rgba(242,91,32,.14)"],
         grade: "120,180,255", no: "150,205,255", pacote: "120,240,255", feixe: "90,170,255", laranja: "255,140,80"}
      : {fundo: ["#F4F8FE", "#E8F0FB", "#DDE8F7"], brilho: ["rgba(80,150,255,.22)", "rgba(0,190,235,.14)", "rgba(242,91,32,.08)"],
         grade: "60,110,190", no: "50,110,200", pacote: "0,150,230", feixe: "70,140,230", laranja: "242,91,32"};
  }
  function aleat(a, b){ return a + Math.random() * (b - a); }
  function medir(){
    R = Math.min(window.devicePixelRatio || 1, 1.5);
    W = window.innerWidth; H = window.innerHeight;
    cv.width = Math.round(W * R); cv.height = Math.round(H * R);
    g.setTransform(R, 0, 0, R, 0, 0);
    var n = Math.max(24, Math.min(70, Math.round(W * H / 24000)));
    nos = [];
    for(var i = 0; i < n; i++) nos.push({x: aleat(0, W), y: aleat(0, H * 0.78), vx: aleat(-.12, .12), vy: aleat(-.08, .08), r: aleat(1.2, 2.4), f: aleat(0, 6.28), lar: Math.random() < .08});
    feixes = [];
    for(var k = 0; k < Math.max(6, Math.round(W / 160)); k++) feixes.push({x: aleat(0, W), y: aleat(0, H), v: aleat(.25, .7), h: aleat(80, 220), a: aleat(.05, .14)});
    pacotes = [];
  }

  function desenhar(agora){
    var tt = (agora - t0) / 1000, p = paleta();
    /* fundo e brilhos */
    var lg = g.createLinearGradient(0, 0, W * .3, H);
    lg.addColorStop(0, p.fundo[0]); lg.addColorStop(.55, p.fundo[1]); lg.addColorStop(1, p.fundo[2]);
    g.fillStyle = lg; g.fillRect(0, 0, W, H);
    var bs = [[W * (.22 + .06 * Math.sin(tt * .07)), H * (.18 + .05 * Math.cos(tt * .05)), Math.max(W, H) * .55, p.brilho[0]],
              [W * (.82 + .05 * Math.cos(tt * .06)), H * (.70 + .06 * Math.sin(tt * .04)), Math.max(W, H) * .50, p.brilho[1]],
              [W * (.60 + .08 * Math.sin(tt * .03)), H * (.05 + .03 * Math.sin(tt * .09)), Math.max(W, H) * .30, p.brilho[2]]];
    bs.forEach(function(b){
      var rg = g.createRadialGradient(b[0], b[1], 0, b[0], b[1], b[2]);
      rg.addColorStop(0, b[3]); rg.addColorStop(1, "rgba(0,0,0,0)");
      g.fillStyle = rg; g.fillRect(0, 0, W, H);
    });

    /* piso em grade com perspectiva (andando para a frente) */
    var hz = H * .62, cx = W * .5;
    g.lineWidth = 1;
    for(var i = 0; i < 18; i++){
      var z = ((i + (tt * .35) % 1) / 18), y = hz + (H - hz) * z * z;
      g.strokeStyle = "rgba(" + p.grade + "," + (0.03 + 0.16 * z).toFixed(3) + ")";
      g.beginPath(); g.moveTo(0, y); g.lineTo(W, y); g.stroke();
    }
    for(var j = -14; j <= 14; j++){
      var xb = cx + j * (W / 9);
      var gr = g.createLinearGradient(0, hz, 0, H);
      gr.addColorStop(0, "rgba(" + p.grade + ",0)"); gr.addColorStop(1, "rgba(" + p.grade + ",.16)");
      g.strokeStyle = gr; g.beginPath(); g.moveTo(cx + j * 6, hz); g.lineTo(xb, H); g.stroke();
    }
    var hl = g.createLinearGradient(0, 0, W, 0);
    hl.addColorStop(0, "rgba(" + p.grade + ",0)"); hl.addColorStop(.5, "rgba(" + p.pacote + ",.35)"); hl.addColorStop(1, "rgba(" + p.grade + ",0)");
    g.strokeStyle = hl; g.beginPath(); g.moveTo(0, hz); g.lineTo(W, hz); g.stroke();

    /* feixes de luz subindo */
    feixes.forEach(function(f){
      f.y -= f.v; if(f.y + f.h < 0){ f.y = H + aleat(0, 200); f.x = aleat(0, W); }
      var fg = g.createLinearGradient(0, f.y, 0, f.y + f.h);
      fg.addColorStop(0, "rgba(" + p.feixe + ",0)"); fg.addColorStop(.5, "rgba(" + p.feixe + "," + f.a + ")"); fg.addColorStop(1, "rgba(" + p.feixe + ",0)");
      g.fillStyle = fg; g.fillRect(f.x, f.y, 1.5, f.h);
    });

    /* rede: pontos, ligações e pacotes */
    var lig = [], D = 170;
    nos.forEach(function(n){
      n.x += n.vx; n.y += n.vy;
      if(n.x < -20) n.x = W + 20; if(n.x > W + 20) n.x = -20;
      if(n.y < -20) n.y = H * .78; if(n.y > H * .8) n.y = -20;
    });
    for(var a = 0; a < nos.length; a++) for(var b = a + 1; b < nos.length; b++){
      var dx = nos[a].x - nos[b].x, dy = nos[a].y - nos[b].y, d = Math.sqrt(dx * dx + dy * dy);
      if(d < D){
        var al = (1 - d / D) * .32;
        g.strokeStyle = "rgba(" + p.no + "," + al.toFixed(3) + ")";
        g.beginPath(); g.moveTo(nos[a].x, nos[a].y); g.lineTo(nos[b].x, nos[b].y); g.stroke();
        lig.push([a, b]);
      }
    }
    if(lig.length && pacotes.length < 26 && Math.random() < .18){
      var l = lig[Math.floor(Math.random() * lig.length)];
      pacotes.push({a: l[0], b: l[1], t: 0, v: aleat(.008, .02), lar: Math.random() < .15});
    }
    pacotes = pacotes.filter(function(k){
      k.t += k.v; if(k.t >= 1) return false;
      var A = nos[k.a], B = nos[k.b], x = A.x + (B.x - A.x) * k.t, y = A.y + (B.y - A.y) * k.t, cor = k.lar ? p.laranja : p.pacote;
      var pg = g.createRadialGradient(x, y, 0, x, y, 9);
      pg.addColorStop(0, "rgba(" + cor + ",.9)"); pg.addColorStop(1, "rgba(" + cor + ",0)");
      g.fillStyle = pg; g.fillRect(x - 9, y - 9, 18, 18);
      return true;
    });
    nos.forEach(function(n){
      var pisca = .55 + .45 * Math.sin(tt * 1.6 + n.f), cor = n.lar ? p.laranja : p.no;
      g.fillStyle = "rgba(" + cor + "," + (.45 + .5 * pisca).toFixed(3) + ")";
      g.beginPath(); g.arc(n.x, n.y, n.r, 0, 6.2832); g.fill();
    });
  }

  function laco(agora){
    quadro = null;
    if(!ligado || calmo || document.hidden) return;
    if(agora - ultimo >= 33){ ultimo = agora; desenhar(agora); }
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
