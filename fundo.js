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
   sinapses. De vez em quando o sinal "pula" num arco para um ponto longe.
   v61: sinapse + circuito. Entra a camada de tecnologia por baixo da rede de
   pensamento — trilhas de placa em feixes paralelos com chanfro de 45° e ilhas
   nas pontas, pulsos correndo por elas, e um núcleo com anéis girando (quando o
   monitoramento está ligado, o núcleo abraça o gateway de verdade). A sinapse
   ganha eco: parte dos sinais volta pelo caminho de onde veio, mais fraco, que
   é a ideia indo e vindo. O botão passa a ter três estados — animado, intenso
   e parado — porque "mais movimento" não serve para todo mundo o tempo todo.
   O caro continua pré-desenhado: as trilhas e as ilhas são pintadas uma vez
   numa tela à parte e daí em diante só carimbadas; por quadro andam só os
   pulsos, os anéis e a rede. */
(function(){
  var CHAVE = "ctip.fundo";
  /* três estados guardados no mesmo lugar de antes: "" (animado), "intenso",
     "parado". Quem já tinha "parado" guardado continua parado. */
  var nivel = (function(){
    try{ var v = localStorage.getItem(CHAVE); return v === "parado" ? "parado" : v === "intenso" ? "intenso" : "animado"; }
    catch(e){ return "animado"; }
  })();
  var calmo = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  function ligado(){ return nivel !== "parado"; }
  function forca(){ return nivel === "intenso" ? 1.8 : 1; }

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
  /* v61: camada de circuito. trilhas é a geometria (fixa, pintada uma vez) e
     pctTrilha são os pulsos que correm por ela. */
  var trilhas = [], pctTrilha = [], proxPulso = 0;
  /* v58: rede viva. Com o monitoramento ligado (monitor.js), parte dos pontos
     passa a ser a rede de verdade: links, roteador, switches, APs e grupos de
     servidores do Zabbix. A luz anda pelas ligações reais na medida do tráfego e
     o equipamento com problema fica vermelho, pulsando. */
  var reais = [], alerta = false, pctReais = [];

  function escuro(){ return document.documentElement.getAttribute("data-theme") !== "light"; }
  function paleta(){
    return escuro()
      ? {nome: "e", grade: "120,180,255", no: "150,205,255", pacote: "120,240,255", feixe: "90,170,255", laranja: "255,140,80", trilha: "110,170,240"}
      : {nome: "c", grade: "60,110,190", no: "50,110,200", pacote: "0,150,230", feixe: "70,140,230", laranja: "242,91,32", trilha: "70,120,195"};
  }
  function aleat(a, b){ return a + Math.random() * (b - a); }
  function tela(w, h){ var c = document.createElement("canvas"); c.width = Math.max(1, Math.round(w)); c.height = Math.max(1, Math.round(h)); return c; }

  /* ---- circuito ----
     Um feixe é um punhado de trilhas paralelas que saem juntas, viram no mesmo
     sentido em pontos escalonados e terminam em ilha. É o escalonamento da
     virada que faz ler como placa de circuito, e não como risco solto. */
  function umaTrilha(x0, y0, horiz, sx, sy, passos){
    var pts = [[x0, y0]], x = x0, y = y0, h = horiz;
    for(var i = 0; i < passos.length; i++){
      var L = passos[i];
      if(h){
        var nx = x + L * sx;
        if(i < passos.length - 1){
          var c = Math.min(11, Math.abs(L) * .3);
          pts.push([nx - c * sx, y]); pts.push([nx, y + c * sy]); y = y + c * sy;
        } else pts.push([nx, y]);
        x = nx;
      } else {
        var ny = y + L * sy;
        if(i < passos.length - 1){
          var c2 = Math.min(11, Math.abs(L) * .3);
          pts.push([x, ny - c2 * sy]); pts.push([x + c2 * sx, ny]); x = x + c2 * sx;
        } else pts.push([x, ny]);
        y = ny;
      }
      h = !h;
    }
    var len = [], comp = 0;
    for(var k = 1; k < pts.length; k++){
      var dx = pts[k][0] - pts[k - 1][0], dy = pts[k][1] - pts[k - 1][1], d = Math.sqrt(dx * dx + dy * dy);
      len.push(d); comp += d;
    }
    return {pts: pts, len: len, comp: comp};
  }
  function gerarTrilhas(){
    trilhas = [];
    /* os feixes saem de uma grade com sorteio dentro da casa, pelo mesmo motivo
       dos pontos: sorteio puro deixa canto vazio e canto embolado */
    var alvo = Math.max(4, Math.min(26, Math.round(W * H / 78000)));
    var cols = Math.max(2, Math.round(Math.sqrt(alvo * W / H))), lins = Math.max(2, Math.round(alvo / cols));
    var cw = W / cols, ch = H / lins;
    /* trecho nunca atravessa a tela: passando disso vira risco, não trilha */
    var tetoX = Math.min(230, W * .19), tetoY = Math.min(190, H * .22);
    for(var li = 0; li < lins; li++) for(var co = 0; co < cols; co++){
      var horiz = Math.random() < .58;
      var sx = Math.random() < .5 ? 1 : -1, sy = Math.random() < .5 ? 1 : -1;
      var bx = (co + aleat(.1, .9)) * cw, by = (li + aleat(.1, .9)) * ch;
      var qtd = 2 + Math.floor(Math.random() * 4);
      var p1 = aleat(.42, 1) * (horiz ? tetoX : tetoY);
      var p2 = aleat(.38, .9) * (horiz ? tetoY : tetoX);
      var vao = aleat(9, 16);
      for(var k = 0; k < qtd; k++){
        var ox = horiz ? 0 : k * vao, oy = horiz ? k * vao : 0;
        /* a virada escalonada: cada trilha do feixe anda um pouco mais que a de cima */
        var tr = umaTrilha(bx + ox, by + oy, horiz, sx, sy,
          Math.random() < .35 ? [p1 + k * vao] : [p1 + k * vao, p2 + aleat(-18, 18), aleat(26, 80)]);
        tr.ilha = Math.random() < .72;
        tr.via = Math.random() < .45;
        trilhas.push(tr);
      }
    }
  }
  function pontoNa(tr, t){
    var d = Math.max(0, Math.min(1, t)) * tr.comp, acc = 0;
    for(var i = 0; i < tr.len.length; i++){
      if(acc + tr.len[i] >= d){
        var u = tr.len[i] ? (d - acc) / tr.len[i] : 0;
        return [tr.pts[i][0] + (tr.pts[i + 1][0] - tr.pts[i][0]) * u,
                tr.pts[i][1] + (tr.pts[i + 1][1] - tr.pts[i][1]) * u];
      }
      acc += tr.len[i];
    }
    var U = tr.pts[tr.pts.length - 1];
    return [U[0], U[1]];
  }

  /* peças pré-desenhadas (o caro é pintar gradiente na tela toda a cada quadro):
     os brilhos ficam no fundo da página (CSS); a grade parada, as trilhas, os
     feixes e o brilho dos pacotes são desenhados uma vez só e depois carimbados */
  var grade = null, sprites = {}, feixeImg = null, circuito = null, varredura = null, montadoPara = "";
  function montar(p){
    montadoPara = p.nome + W + "x" + H + trilhas.length;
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

    /* trilhas e ilhas, pintadas uma vez na tela toda */
    circuito = tela(W * R, H * R);
    var cg = circuito.getContext("2d"); cg.setTransform(R, 0, 0, R, 0, 0);
    cg.lineCap = "round"; cg.lineJoin = "round";
    trilhas.forEach(function(tr){
      cg.strokeStyle = "rgba(" + p.trilha + ",.20)"; cg.lineWidth = 1.1;
      cg.beginPath(); cg.moveTo(tr.pts[0][0], tr.pts[0][1]);
      for(var i = 1; i < tr.pts.length; i++) cg.lineTo(tr.pts[i][0], tr.pts[i][1]);
      cg.stroke();
      /* via no primeiro canto: é o furo que liga uma camada na outra, e é o que
         dá cara de placa ao que senão seria só uma linha torta */
      if(tr.via && tr.pts.length > 2){
        var V = tr.pts[1];
        cg.strokeStyle = "rgba(" + p.trilha + ",.30)"; cg.lineWidth = 1;
        cg.beginPath(); cg.arc(V[0], V[1], 2.2, 0, 6.2832); cg.stroke();
      }
      if(tr.ilha){
        var U = tr.pts[tr.pts.length - 1];
        cg.fillStyle = "rgba(" + p.trilha + ",.34)";
        cg.beginPath(); cg.arc(U[0], U[1], 2.8, 0, 6.2832); cg.fill();
        cg.strokeStyle = "rgba(" + p.trilha + ",.26)"; cg.lineWidth = 1;
        cg.beginPath(); cg.arc(U[0], U[1], 5.4, 0, 6.2832); cg.stroke();
      }
    });

    [p.pacote, p.laranja].forEach(function(cor){
      var c = tela(20, 20), x = c.getContext("2d"), rg = x.createRadialGradient(10, 10, 0, 10, 10, 10);
      rg.addColorStop(0, "rgba(" + cor + ",.9)"); rg.addColorStop(1, "rgba(" + cor + ",0)");
      x.fillStyle = rg; x.fillRect(0, 0, 20, 20); sprites[cor] = c;
    });
    feixeImg = tela(2, 128);
    var fx = feixeImg.getContext("2d"), fg = fx.createLinearGradient(0, 0, 0, 128);
    fg.addColorStop(0, "rgba(" + p.feixe + ",0)"); fg.addColorStop(.5, "rgba(" + p.feixe + ",1)"); fg.addColorStop(1, "rgba(" + p.feixe + ",0)");
    fx.fillStyle = fg; fx.fillRect(0, 0, 2, 128);
    /* varredura: uma faixa clara que atravessa a tela de vez em quando (só no intenso) */
    varredura = tela(220, 4);
    var vx = varredura.getContext("2d"), vg = vx.createLinearGradient(0, 0, 220, 0);
    vg.addColorStop(0, "rgba(" + p.pacote + ",0)"); vg.addColorStop(.62, "rgba(" + p.pacote + ",.30)");
    vg.addColorStop(.80, "rgba(" + p.pacote + ",.85)"); vg.addColorStop(1, "rgba(" + p.pacote + ",0)");
    vx.fillStyle = vg; vx.fillRect(0, 0, 220, 4);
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
    gerarTrilhas();
    pctTrilha = []; proxPulso = 0;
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
    if(!ligado() || calmo) desenhar(performance.now());
  };

  /* ---- núcleo com anéis ----
     Com o monitoramento ligado o núcleo abraça o gateway de verdade: o anel
     deixa de ser enfeite e passa a marcar onde a rede entra. */
  function centroNucleo(){
    for(var i = 0; i < reais.length; i++) if(reais[i].tipo === "gw") return [reais[i].x, reais[i].y, true];
    return [W * .72, H * .42, false];
  }
  function arco(cx, cy, r, de, ate, cor, alfa, esp){
    g.strokeStyle = "rgba(" + cor + "," + alfa + ")"; g.lineWidth = esp;
    g.beginPath(); g.arc(cx, cy, r, de, ate); g.stroke();
  }
  function nucleo(tt, p){
    var c = centroNucleo(), cx = c[0], cy = c[1], noGw = c[2];
    var e = Math.min(W, H) * .135, pulso = .5 + .5 * Math.sin(tt * 1.4);
    var a1 = tt * .30, a2 = -tt * .18, a3 = tt * .11, a4 = -tt * .06;

    /* anel 1: três arcos curtos girando juntos */
    for(var i = 0; i < 3; i++){
      var d = a1 + i * 2.0944;
      arco(cx, cy, e * .42, d, d + 1.35, p.pacote, .34, 1.6);
    }
    /* anel 2: circunferência fina com marcas em volta, girando ao contrário */
    arco(cx, cy, e * .66, 0, 6.2832, p.trilha, .14, 1);
    for(var m = 0; m < 36; m++){
      var am = a2 + m * .1745, grande = m % 6 === 0;
      g.strokeStyle = "rgba(" + p.trilha + "," + (grande ? .34 : .15) + ")"; g.lineWidth = 1;
      g.beginPath(); g.moveTo(cx + Math.cos(am) * e * .68, cy + Math.sin(am) * e * .68);
      g.lineTo(cx + Math.cos(am) * e * (grande ? .80 : .74), cy + Math.sin(am) * e * (grande ? .80 : .74)); g.stroke();
    }
    /* anel 3: dois arcos grossos, um deles laranja */
    arco(cx, cy, e * .97, a3, a3 + 1.9, p.pacote, .22, 2.4);
    arco(cx, cy, e * .97, a3 + 3.4, a3 + 4.3, p.laranja, .26 + .14 * pulso, 2.4);
    /* anel 4: parado e fraco, só para fechar o conjunto */
    arco(cx, cy, e * 1.30, 0, 6.2832, p.trilha, .10, 1);
    /* anel 5: quatro cantoneiras de mira, girando devagar */
    for(var q = 0; q < 4; q++){
      var aq = a4 + q * 1.5708;
      arco(cx, cy, e * 1.62, aq - .22, aq + .22, p.pacote, .20, 1.8);
    }
    /* raios ligando o anel parado às cantoneiras */
    for(var h = 0; h < 8; h++){
      var ah = a4 + h * .7854 + .3927;
      g.strokeStyle = "rgba(" + p.trilha + ",.13)"; g.lineWidth = 1;
      g.beginPath(); g.moveTo(cx + Math.cos(ah) * e * 1.32, cy + Math.sin(ah) * e * 1.32);
      g.lineTo(cx + Math.cos(ah) * e * 1.58, cy + Math.sin(ah) * e * 1.58); g.stroke();
    }
    /* o núcleo: halo sempre, e o hexágono só quando não há gateway de verdade
       no lugar — senão ficariam dois desenhos empilhados no mesmo ponto */
    g.globalAlpha = .20 + .16 * pulso;
    g.drawImage(sprites[p.pacote], cx - e * .46, cy - e * .46, e * .92, e * .92);
    g.globalAlpha = 1;
    if(!noGw){
      var rh = e * .20;
      g.strokeStyle = "rgba(" + p.pacote + "," + (.40 + .22 * pulso).toFixed(3) + ")"; g.lineWidth = 1.5;
      g.beginPath();
      for(var v = 0; v < 6; v++){
        var av = v * 1.0472 + tt * .05, px = cx + Math.cos(av) * rh, py = cy + Math.sin(av) * rh;
        if(v === 0) g.moveTo(px, py); else g.lineTo(px, py);
      }
      g.closePath(); g.stroke();
    }
  }

  function desenhar(agora){
    var tt = (agora - t0) / 1000, p = paleta(), fo = forca();
    if(montadoPara !== p.nome + W + "x" + H + trilhas.length) montar(p);
    g.clearRect(0, 0, W, H);

    /* piso em grade com perspectiva (andando para a frente) */
    var hz = H * .62;
    g.drawImage(grade, 0, hz - 1, W, grade.height / R);
    g.lineWidth = 1;
    for(var i = 0; i < 18; i++){
      var z = ((i + (tt * .35 * fo) % 1) / 18), y = hz + (H - hz) * z * z;
      g.strokeStyle = "rgba(" + p.grade + "," + (0.03 + 0.16 * z).toFixed(3) + ")";
      g.beginPath(); g.moveTo(0, y); g.lineTo(W, y); g.stroke();
    }

    /* circuito: a placa parada, carimbada de uma vez */
    g.drawImage(circuito, 0, 0, W, H);

    /* feixes de luz subindo */
    feixes.forEach(function(f){
      f.y -= f.v * fo; if(f.y + f.h < 0){ f.y = H + aleat(0, 200); f.x = aleat(0, W); }
      g.globalAlpha = f.a; g.drawImage(feixeImg, f.x, f.y, 1.5, f.h);
    });
    g.globalAlpha = 1;

    /* pulsos correndo pelas trilhas */
    if(trilhas.length && tt >= proxPulso && pctTrilha.length < Math.round(16 * fo)){
      var qt = 1 + Math.floor(Math.random() * (nivel === "intenso" ? 3 : 2));
      for(var q = 0; q < qt; q++){
        var ti = Math.floor(Math.random() * trilhas.length);
        pctTrilha.push({tr: ti, t: 0, v: aleat(.010, .024) * fo, lar: Math.random() < .06, re: Math.random() < .5});
      }
      proxPulso = tt + aleat(.10, .34) / fo;
    }
    pctTrilha = pctTrilha.filter(function(k){
      k.t += k.v;
      if(k.t >= 1) return false;
      var tr = trilhas[k.tr], cor = k.lar ? p.laranja : p.pacote;
      var u = k.re ? 1 - k.t : k.t;
      var P = pontoNa(tr, u), Q = pontoNa(tr, k.re ? Math.min(1, u + .10) : Math.max(0, u - .10));
      /* o rastro é o pedaço da trilha que acabou de passar, aceso por cima da placa */
      g.strokeStyle = "rgba(" + cor + ",.55)"; g.lineWidth = 1.5; g.lineCap = "round";
      g.beginPath(); g.moveTo(Q[0], Q[1]); g.lineTo(P[0], P[1]); g.stroke();
      g.globalAlpha = Math.min(1, 2.6 * Math.min(k.t, 1 - k.t));
      g.drawImage(sprites[cor], P[0] - 7, P[1] - 7, 14, 14);
      g.globalAlpha = 1;
      return true;
    });
    g.lineCap = "butt"; g.lineWidth = 1;

    /* núcleo com anéis, por baixo da rede de pensamento */
    nucleo(tt, p);

    /* varredura: só no intenso, e fraca, para não brigar com o texto */
    if(nivel === "intenso" && varredura){
      var vv = (tt * .09) % 1.5;
      if(vv < 1){
        g.globalAlpha = .5 * Math.sin(vv * Math.PI);
        g.drawImage(varredura, vv * (W + 440) - 220, 0, 220, H);
        g.globalAlpha = 1;
      }
    }

    /* rede de fundo: pontos balançando no lugar e ligações fixas */
    nos.forEach(function(n){ n.x = n.ax + Math.sin(tt * n.vel * fo + n.f) * n.amp; n.y = n.ay + Math.cos(tt * n.vel * .8 * fo + n.f) * n.amp * .7; });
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
    var teto = Math.round(34 * fo);
    if(tt >= proxPensamento && pacotes.length < teto){
      /* com a rede real (que fica do meio para a direita) desenhada, a esquerda recebe mais pensamentos */
      if(!zonaFila.length) zonaFila = (reais.length ? [0, 3, 0, 3, 1, 2, 4, 5] : [0, 1, 2, 3, 4, 5]).sort(function(){ return Math.random() - .5; });
      var zl = zonas[zonaFila.shift()] || [];
      if(zl.length){
        var o = zl[Math.floor(Math.random() * zl.length)], lar = Math.random() < .12;
        nos[o].luz = 1;
        viz[o].slice().sort(function(){ return Math.random() - .5; }).slice(0, Math.random() < .5 ? 2 : 1)
          .forEach(function(b){ pacotes.push({a: o, b: b, t: 0, v: aleat(.022, .04) * fo, ger: 0, lar: lar}); });
      }
      proxPensamento = tt + aleat(.3, .65) / fo;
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
        g.globalAlpha = k.eco ? .30 : .55; g.strokeStyle = "rgb(" + (k.lar ? p.laranja : p.pacote) + ")"; g.lineWidth = k.eco ? 1 : 1.4;
        g.beginPath(); g.moveTo(A.x + (B.x - A.x) * t0r, A.y + (B.y - A.y) * t0r); g.lineTo(x, y); g.stroke();
      }
      g.globalAlpha = k.eco ? .55 : 1; g.lineWidth = 1;
      var tam = k.eco ? 12 : 18;
      g.drawImage(cor, x - tam / 2, y - tam / 2, tam, tam);
      g.globalAlpha = 1;
      if(k.t < 1) return true;
      /* chegou: acende o ponto e passa adiante, cada vez com menos força */
      B.luz = k.eco ? Math.max(B.luz, .45) : 1;
      if(k.eco) return false;
      if(Math.random() < .1 && k.ger < 4){
        var longe = nos.map(function(n, i){ var dx = n.ax - B.ax, dy = n.ay - B.ay, d = Math.sqrt(dx * dx + dy * dy); return d > celula * 2.2 && d < celula * 4.5 ? i : -1; }).filter(function(i){ return i >= 0; });
        if(longe.length){ novos.push({a: k.b, b: longe[Math.floor(Math.random() * longe.length)], t: 0, v: aleat(.012, .02) * fo, ger: k.ger + 1, lar: k.lar, arco: true}); return false; }
      }
      /* v61: eco. Parte do sinal volta por onde veio, mais fraco — a ideia que
         vai e volta em vez de só se espalhar e sumir. */
      if(Math.random() < .3 && k.ger < 4) novos.push({a: k.b, b: k.a, t: 0, v: aleat(.018, .03) * fo, ger: k.ger + 1, lar: k.lar, eco: true});
      var filhos = k.ger < 2 ? (Math.random() < .55 ? 2 : 1) : k.ger < 5 ? (Math.random() < .6 ? 1 : 0) : 0;
      viz[k.b].filter(function(c){ return c !== k.a; }).sort(function(){ return Math.random() - .5; }).slice(0, filhos)
        .forEach(function(c){ novos.push({a: k.b, b: c, t: 0, v: aleat(.022, .04) * fo, ger: k.ger + 1, lar: k.lar}); });
      return false;
    });
    pacotes = pacotes.concat(novos.slice(0, Math.max(0, Math.round(46 * fo) - pacotes.length)));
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
        if(bom && Math.random() < (.012 + (n.carga || 0) * .05) * fo && pctReais.length < 14) pctReais.push({de: n.liga, para: n.id, t: 0, v: aleat(.012, .03) * (.6 + (n.carga || 0)) * fo, volta: Math.random() < .5});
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
      var pisca = .55 + .45 * Math.sin(tt * 1.6 * fo + n.f);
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
    if(!ligado() || calmo || document.hidden) return;
    if(agora - ultimo >= (nivel === "intenso" ? 32 : 40)){ ultimo = agora; desenhar(agora); }
    quadro = requestAnimationFrame(laco);
  }
  function iniciar(){
    if(quadro) cancelAnimationFrame(quadro);
    quadro = null;
    desenhar(performance.now());
    if(ligado() && !calmo && !document.hidden) quadro = requestAnimationFrame(laco);
  }

  medir(); iniciar();
  var rt = null;
  window.addEventListener("resize", function(){ clearTimeout(rt); rt = setTimeout(function(){ medir(); iniciar(); }, 150); });
  document.addEventListener("visibilitychange", iniciar);
  new MutationObserver(function(){ if(!ligado() || calmo) desenhar(performance.now()); })
    .observe(document.documentElement, {attributes: true, attributeFilter: ["data-theme"]});

  /* ---- botão no menu: animado -> intenso -> parado ---- */
  (function botao(n){
    var tema = document.getElementById("btnTema");
    if(!tema){ if(n < 100) setTimeout(function(){ botao(n + 1); }, 200); return; }
    var b = document.createElement("button");
    b.className = "ghost"; b.id = "btnFundo"; b.type = "button";
    var rotulo = {animado: "Fundo animado", intenso: "Fundo intenso", parado: "Fundo parado"};
    var dica = {
      animado: "Fundo em movimento. Clique para deixar mais vivo.",
      intenso: "Fundo mais vivo. Clique para deixar parado.",
      parado: "Fundo parado. Clique para animar."
    };
    var proximo = {animado: "intenso", intenso: "parado", parado: "animado"};
    var pinta = function(){
      b.textContent = rotulo[nivel];
      b.title = dica[nivel];
      b.setAttribute("aria-pressed", ligado() ? "true" : "false");
    };
    pinta();
    tema.parentNode.insertBefore(b, tema);
    b.addEventListener("click", function(){
      nivel = proximo[nivel];
      try{ localStorage.setItem(CHAVE, nivel === "animado" ? "" : nivel); }catch(e){}
      pinta(); iniciar();
    });
  })(0);
})();
