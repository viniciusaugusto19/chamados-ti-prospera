"use strict";
/* Prospera PulseDesk v78 — dashboard redesenhado

   O dashboard tinha os dados mas não tinha forma: doze listas de barra iguais,
   cartões de larguras soltas deixando buracos, nada que dissesse "como está"
   num olhar. Este arquivo só acrescenta camadas por cima do que já existe
   (tirá-lo do boot.js volta ao visual anterior):

   1. Faixa de destaque: um número principal (na fila agora, com a divisão por
      situação do prazo) e quatro indicadores com minigráfico de 8 períodos e a
      variação contra o período anterior.
   2. Grade de 12 colunas com encaixe: cada bloco tem largura combinada e os da
      mesma fileira ficam com a mesma altura. Ordem: tendência, risco, rankings,
      tempos, mapa.
   3. "Abertos e concluídos por semana" vira gráfico de linhas (tabela num botão).
   4. "Prazo cumprido por mês" mostra só os meses que tiveram SLA, com medidor.
   5. Cartões em vidro, cantos maiores, títulos com marcador.

   As barras horizontais continuam onde servem: ranking se lê melhor em barra.
   Cores das linhas validadas para daltonismo e contraste sobre o fundo escuro
   (laranja #F25B20 e azul #4C9BF0; no tema claro #C7441A e #257DE0). */
(function(){
  if(window.pvIniciado) return;
  window.pvIniciado = true;
  var dash = $("sub-dash"), grade = dash && dash.querySelector(".dash-grid");
  if(!grade || typeof relBase !== "function") return;

  /* ---------------- aparência ---------------- */
  var css = document.createElement("style");
  css.id = "pvCss";
  css.textContent = [
    "#sub-dash{--pv-ab:#F25B20;--pv-co:#4C9BF0;--pv-vidro:rgba(13,26,48,.74);--pv-borda:rgba(125,165,225,.16);--pv-traco:rgba(163,180,202,.16)}",
    ":root[data-theme='light'] #sub-dash{--pv-ab:#C7441A;--pv-co:#257DE0;--pv-vidro:var(--surface);--pv-borda:var(--line);--pv-traco:var(--line)}",
    /* vidro: o fundo animado vira textura, não buraco */
    "#sub-dash .bloco,#sub-dash > .card{background:var(--pv-vidro);border:1px solid var(--pv-borda);border-radius:18px;-webkit-backdrop-filter:blur(14px) saturate(1.15);backdrop-filter:blur(14px) saturate(1.15)}",
    "#sub-dash .bloco h3,#sub-dash > .card > h3,#sub-dash .pv-cab{display:flex;align-items:center;gap:8px}",
    "#sub-dash .bloco > h3::before{content:'';width:6px;height:6px;border-radius:50%;background:var(--accent);box-shadow:0 0 0 3px rgba(242,91,32,.16);flex:none}",
    /* grade de 12 com encaixe */
    "#sub-dash .dash-grid{grid-template-columns:repeat(12,minmax(0,1fr));grid-auto-flow:row dense;align-items:stretch;gap:16px}",
    "#sub-dash .dash-grid > .bloco{grid-column:span 4;min-width:0;display:flex;flex-direction:column}",
    "#sub-dash .dash-grid > .pv-6{grid-column:span 6}#sub-dash .dash-grid > .pv-8{grid-column:span 8}#sub-dash .dash-grid > .pv-12{grid-column:1/-1}",
    "@media(max-width:1180px){#sub-dash .dash-grid > .bloco{grid-column:span 6}#sub-dash .dash-grid > .pv-8,#sub-dash .dash-grid > .pv-12{grid-column:1/-1}}",
    "@media(max-width:760px){#sub-dash .dash-grid > .bloco{grid-column:1/-1}}",
    /* faixa de destaque */
    ".pv-faixa{display:grid;grid-template-columns:minmax(0,4fr) repeat(4,minmax(0,2fr));gap:16px;margin:0 0 16px}",
    "@media(max-width:1180px){.pv-faixa{grid-template-columns:repeat(2,minmax(0,1fr))}.pv-hero{grid-column:1/-1}}",
    ".pv-cx{background:var(--pv-vidro);border:1px solid var(--pv-borda);border-radius:18px;padding:16px 18px;-webkit-backdrop-filter:blur(14px);backdrop-filter:blur(14px);min-width:0;position:relative;overflow:hidden}",
    ".pv-hero{background:linear-gradient(135deg,rgba(242,91,32,.16),rgba(76,155,240,.06) 70%),var(--pv-vidro)}",
    ":root[data-theme='light'] .pv-hero{background:linear-gradient(135deg,rgba(199,68,26,.08),transparent 70%),var(--surface)}",
    ".pv-rot{font-size:.74rem;color:var(--muted);letter-spacing:.04em}",
    ".pv-num{font-size:3.4rem;font-weight:700;line-height:1;margin:6px 0 2px;color:var(--fg)}",
    ".pv-sub{font-size:.8rem;color:var(--muted)}",
    ".pv-seg{display:flex;gap:2px;height:28px;margin:14px 0 8px}",
    ".pv-seg i{display:flex;align-items:center;padding-left:7px;border-radius:4px;font-style:normal;font-size:.74rem;font-weight:700;min-width:0;overflow:hidden;white-space:nowrap}",
    ".pv-seg i.crit{background:var(--crit);color:#fff}.pv-seg i.warn{background:var(--warn);color:#1a1205}.pv-seg i.ok{background:var(--good);color:#06180f}.pv-seg i.neutral{background:rgba(163,180,202,.34);color:var(--fg)}",
    ".pv-leg{display:flex;flex-wrap:wrap;gap:4px 14px;font-size:.75rem;color:var(--muted)}",
    ".pv-leg span::before{content:'';display:inline-block;width:9px;height:9px;border-radius:3px;margin-right:6px;vertical-align:-1px;background:var(--c)}",
    ".pv-tile .pv-val{font-size:1.9rem;font-weight:700;line-height:1.05;margin:8px 0 2px;color:var(--fg)}",
    ".pv-delta{font-size:.76rem;color:var(--muted)}.pv-delta b{font-weight:700}.pv-delta .bom{color:var(--good)}.pv-delta .mau{color:var(--crit)}",
    ".pv-spark{display:block;width:100%;height:46px;margin-top:8px;overflow:visible}",
    ".pv-meter{height:8px;border-radius:999px;background:rgba(163,180,202,.18);margin-top:10px;overflow:hidden}",
    ".pv-meter i{display:block;height:100%;border-radius:999px}",
    /* gráfico de linhas */
    ".pv-graf{position:relative;margin-top:4px}",
    ".pv-graf svg{display:block;width:100%;overflow:visible}",
    ".pv-graf text{font-size:11px;fill:var(--muted)}.pv-graf .pv-fim{font-size:12px;font-weight:600;fill:var(--fg)}",
    ".pv-dica{position:absolute;pointer-events:none;background:var(--surface-2);border:1px solid var(--pv-borda);border-radius:10px;padding:7px 10px;font-size:.76rem;color:var(--fg);box-shadow:0 8px 24px rgba(0,0,0,.35);white-space:nowrap;transform:translateX(-50%);opacity:0;z-index:2;transition:opacity .12s}",
    ".pv-dica b{display:block;margin-bottom:3px}",
    ".pv-chave{display:inline-block;width:14px;height:2px;border-radius:2px;vertical-align:middle;margin-right:6px}",
    ".pv-rodape{display:flex;align-items:center;justify-content:space-between;gap:10px;margin-top:8px}",
    ".pv-rodape .mini{font-size:.74rem}",
    /* prazo por mês */
    ".pv-sla-top{display:flex;align-items:baseline;gap:10px}.pv-sla-top b{font-size:2.4rem;line-height:1}",
    ".pv-sla-lista{list-style:none;margin:14px 0 0;padding:0;display:flex;flex-direction:column;gap:9px}",
    ".pv-sla-lista li{display:grid;grid-template-columns:54px minmax(0,1fr) 76px;align-items:center;gap:10px;font-size:.8rem}",
    ".pv-sla-lista li span:last-child{text-align:right;font-variant-numeric:tabular-nums;color:var(--muted)}",
    /* números do período e custo: blocos alinhados, sem caixa dentro de caixa */
    "#sub-dash .kpis{display:grid;grid-template-columns:repeat(auto-fit,minmax(170px,1fr));gap:12px}",
    "#sub-dash .tile-grupo{border:0;background:none;padding:0;box-shadow:none;margin:0;min-width:0}",
    "#sub-dash .tile-linha{display:block}#sub-dash .tile{height:100%;box-sizing:border-box;border-radius:14px}",
    /* listas do período: nome numa linha só, barras começando todas no mesmo ponto */
    "#sub-dash .hist-grid{align-items:stretch}",
    "#sub-dash div:has(> .hist-mes){display:grid;grid-template-columns:minmax(48px,max-content) minmax(0,1fr) auto;gap:9px 12px;align-items:center}",
    "#sub-dash .hist-mes{display:contents}",
    "#sub-dash .hist-mes > b{width:auto;max-width:190px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;font-weight:500}",
    /* fila de risco em duas colunas: metade da altura */
    "#sub-dash ul.risco{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:6px 10px}",
    "@media(max-width:1180px){#sub-dash ul.risco{grid-template-columns:1fr}}",
    ".pv-rot{white-space:nowrap;overflow:hidden;text-overflow:ellipsis}",
    /* mapa de calor mais leve */
    "#sub-dash .rel-mapa{border-spacing:3px}#sub-dash .rel-mapa td{border-radius:7px;padding:7px 0}"
  ].join("");
  document.head.appendChild(css);

  /* ---------------- grade: largura e ordem de cada bloco ---------------- */
  var LAYOUT = {   /* id do conteúdo do bloco -> [largura, ordem] */
    relSemanas: [8, 1], relSla: [4, 2], dashRisco: [12, 3],
    dashPessoas: [4, 10], dashEtapas: [4, 11], dashPrioridades: [4, 12],
    dashIdade: [4, 13], dashCategorias: [4, 14], dashEmpresas: [4, 15],
    dashAtend: [4, 16], dashReincEq: [4, 17], dashReincSol: [4, 18],
    mdCorpo: [4, 19], relSolucao: [4, 20], avCorpo: [4, 21], relMapa: [12, 30]
  };
  function arrumarGrade(){
    Array.prototype.forEach.call(grade.children, function(b){
      if(!b.classList || !b.classList.contains("bloco")) return;
      var id = Object.keys(LAYOUT).filter(function(k){ return b.querySelector("#" + k); })[0];
      var l = id ? LAYOUT[id] : [4, 40];
      b.classList.remove("dash-largo", "pv-6", "pv-8", "pv-12");
      if(l[0] !== 4) b.classList.add("pv-" + l[0]);
      b.style.order = l[1];
    });
  }

  /* ---------------- dados ---------------- */
  var DIA = 86400000;
  function janelas(n){   /* n janelas de 7 dias terminando agora; a última é "últimos 7 dias" */
    var fim = Date.now(), l = [];
    for(var i = n - 1; i >= 0; i--) l.push({de: fim - (i + 1) * 7 * DIA, ate: fim - i * 7 * DIA});
    return l;
  }
  function dentro(t, j){ var x = new Date(t).getTime(); return x >= j.de && x < j.ate; }
  function mediana(l){ if(!l.length) return null; l = l.slice().sort(function(a, b){ return a - b; }); var m = Math.floor(l.length / 2); return l.length % 2 ? l[m] : (l[m - 1] + l[m]) / 2; }
  function pvDados(){
    var base = relBase(), js = janelas(8);
    var ab = js.map(function(j){ return base.filter(function(c){ return dentro(c.aberto, j); }).length; });
    var co = js.map(function(j){ return base.filter(function(c){ return relConcluido(c) && dentro(c.movido, j); }).length; });
    var at = js.map(function(j){
      return mediana(base.filter(function(c){ return dentro(c.aberto, j); }).map(horasAteAtender).filter(function(h){ return h !== null && isFinite(h) && h >= 0; }));
    });
    /* prazo por mês: a mesma conta do bloco "Prazo cumprido por mês" */
    var hoje = new Date(), meses = [];
    for(var i = 5; i >= 0; i--) meses.push({d: new Date(hoje.getFullYear(), hoje.getMonth() - i, 1), ok: 0, fora: 0});
    base.forEach(function(c){
      if(!relConcluido(c)) return;
      var f = new Date(c.movido);
      var k = (f.getFullYear() - meses[0].d.getFullYear()) * 12 + f.getMonth() - meses[0].d.getMonth();
      if(k < 0 || k > 5) return;
      var s = situacao(c); if(!s.limite) return;
      if(s.cls === "ok") meses[k].ok++; else meses[k].fora++;
    });
    var fila = (typeof visiveis === "function" ? visiveis() : []).filter(function(c){ return !fechado(c); });
    var sit = {crit: 0, warn: 0, ok: 0, neutral: 0};
    fila.forEach(function(c){ var s = situacao(c); sit[s.cls in sit ? s.cls : "neutral"]++; });
    return {ab: ab, co: co, at: at, meses: meses, fila: fila.length, sit: sit, js: js};
  }
  window.pvDados = pvDados;   /* para conferir no console e nos testes */

  /* ---------------- peças ---------------- */
  var MES = ["jan","fev","mar","abr","mai","jun","jul","ago","set","out","nov","dez"];
  function dataCurta(t){ var d = new Date(t); return ("0" + d.getDate()).slice(-2) + "/" + ("0" + (d.getMonth() + 1)).slice(-2); }
  function num(v, c){ return Number(v).toLocaleString("pt-BR", {minimumFractionDigits: c || 0, maximumFractionDigits: c || 0}); }
  function horas(h){ return h === null ? "—" : (h < 1 ? Math.round(h * 60) + " min" : num(h, h < 10 ? 1 : 0) + " h"); }

  /* minigráfico: linha cinza, último ponto em destaque; cada ponto diz o seu valor ao passar o mouse */
  function spark(vals, rotulos, fmt){
    var W = 200, H = 46, P = 5, ok = vals.map(function(v, i){ return v === null ? null : [i, v]; }).filter(Boolean);
    if(ok.length < 2) return '<div class="pv-sub" style="margin-top:14px">pouco dado para a tendência</div>';
    var mx = Math.max.apply(null, ok.map(function(p){ return p[1]; })), mn = Math.min.apply(null, ok.map(function(p){ return p[1]; }));
    if(mx === mn){ mx += 1; mn = Math.max(0, mn - 1); }
    var x = function(i){ return P + i * (W - 2 * P) / (vals.length - 1); }, y = function(v){ return H - P - (v - mn) / (mx - mn) * (H - 2 * P); };
    var d = ok.map(function(p, k){ return (k ? "L" : "M") + x(p[0]).toFixed(1) + " " + y(p[1]).toFixed(1); }).join("");
    var area = d + "L" + x(ok[ok.length - 1][0]).toFixed(1) + " " + (H - P) + "L" + x(ok[0][0]).toFixed(1) + " " + (H - P) + "Z";
    var u = ok[ok.length - 1];
    return '<svg class="pv-spark" viewBox="0 0 ' + W + " " + H + '" preserveAspectRatio="none" role="img" aria-label="tendência">' +
      '<path d="' + area + '" fill="var(--accent)" opacity=".10"/>' +
      '<path d="' + d + '" fill="none" stroke="var(--muted)" stroke-width="2" stroke-linejoin="round" stroke-linecap="round" vector-effect="non-scaling-stroke" opacity=".75"/>' +
      ok.map(function(p){ return '<circle cx="' + x(p[0]).toFixed(1) + '" cy="' + y(p[1]).toFixed(1) + '" r="9" fill="transparent"><title>' + esc(rotulos[p[0]] + ": " + fmt(p[1])) + "</title></circle>"; }).join("") +
      '<circle cx="' + x(u[0]).toFixed(1) + '" cy="' + y(u[1]).toFixed(1) + '" r="4" fill="var(--accent)" stroke="var(--surface-2)" stroke-width="2" vector-effect="non-scaling-stroke"/></svg>';
  }
  /* variação: seta + número; a cor diz se é bom ou ruim, a seta diz a direção */
  function delta(agora, antes, subirEBom, fmt, base){
    if(agora === null || antes === null) return '<div class="pv-delta">sem base de comparação</div>';
    var d = agora - antes;
    if(fmt(Math.abs(d)) === fmt(0)) return '<div class="pv-delta">igual ' + base + "</div>";
    var bom = subirEBom ? d > 0 : d < 0;
    return '<div class="pv-delta"><b class="' + (bom ? "bom" : "mau") + '">' + (d > 0 ? "▲ " : "▼ ") + fmt(Math.abs(d)) + "</b> " + base + "</div>";
  }
  function tile(rot, val, dl, sp, extra){
    return '<div class="pv-cx pv-tile"><div class="pv-rot">' + esc(rot) + '</div><div class="pv-val">' + val + "</div>" + dl + (extra || "") + sp + "</div>";
  }

  function pintarFaixa(){
    var f = $("pvFaixa");
    if(!f){
      f = document.createElement("div"); f.id = "pvFaixa"; f.className = "pv-faixa";
      var depois = dash.querySelector(".vivo-bar");
      dash.insertBefore(f, depois ? depois.nextSibling : dash.firstChild);
    }
    var d = pvDados(), js = d.js, rots = js.map(function(j){ return dataCurta(j.de) + "–" + dataCurta(j.ate - DIA); });
    var n = d.fila, s = d.sit;
    var partes = [["crit", "Estourados", s.crit, "var(--crit)"], ["warn", "Perto do prazo", s.warn, "var(--warn)"],
                  ["ok", "No prazo", s.ok, "var(--good)"], ["neutral", "Sem SLA ou pausados", s.neutral, "rgba(163,180,202,.55)"]].filter(function(p){ return p[2] > 0; });
    var hero = '<div class="pv-cx pv-hero"><div class="pv-rot">Na fila agora</div><div class="pv-num">' + num(n) + "</div>" +
      '<div class="pv-sub">' + (n ? (s.crit ? s.crit + " com prazo estourado" : "nenhum com prazo estourado") + " · filtros do painel valem aqui" : "fila vazia nesse filtro") + "</div>" +
      (n ? '<div class="pv-seg" role="img" aria-label="' + esc(partes.map(function(p){ return p[1] + ": " + p[2]; }).join(", ")) + '">' + partes.map(function(p){
        var pct = p[2] / n * 100;
        return '<i class="' + p[0] + '" style="flex:' + p[2] + '" title="' + esc(p[1] + ": " + p[2] + " (" + num(pct) + "%)") + '">' + (pct >= 9 ? p[2] : "") + "</i>";
      }).join("") + '</div><div class="pv-leg">' + partes.map(function(p){ return '<span style="--c:' + p[3] + '">' + esc(p[1]) + " " + p[2] + "</span>"; }).join("") + "</div>" : "") + "</div>";
    var u = d.ab.length - 1;
    var mesesSla = d.meses.filter(function(m){ return m.ok + m.fora > 0; });
    var mAtual = mesesSla[mesesSla.length - 1], mAnt = mesesSla[mesesSla.length - 2];
    var pct = function(m){ return m ? m.ok / (m.ok + m.fora) * 100 : null; };
    var pA = pct(mAtual), pB = pct(mAnt);
    var corMeter = pA === null ? "var(--muted)" : pA >= 90 ? "var(--good)" : pA >= 75 ? "var(--warn)" : "var(--crit)";
    f.innerHTML = hero +
      tile("Abertos · 7 dias", num(d.ab[u]), delta(d.ab[u], d.ab[u - 1], false, num, "vs 7 dias antes"),
        spark(d.ab, rots, function(v){ return num(v) + " abertos"; })) +
      tile("Concluídos · 7 dias", num(d.co[u]), delta(d.co[u], d.co[u - 1], true, num, "vs 7 dias antes"),
        spark(d.co, rots, function(v){ return num(v) + " concluídos"; })) +
      tile("No prazo · " + (mAtual ? MES[mAtual.d.getMonth()] : "mês"), pA === null ? "—" : num(pA) + "%",
        delta(pA, pB, true, function(v){ return num(v) + " p.p."; }, mAnt ? "vs " + MES[mAnt.d.getMonth()] : ""),
        "", pA === null ? "" : '<div class="pv-meter" title="' + esc((mAtual.ok) + " no prazo de " + (mAtual.ok + mAtual.fora)) + '"><i style="width:' + pA.toFixed(1) + "%;background:" + corMeter + '"></i></div>' +
          '<div class="pv-sub" style="margin-top:6px">' + mAtual.ok + " de " + (mAtual.ok + mAtual.fora) + " concluídos dentro do SLA</div>") +
      tile("1º atendimento", horas(d.at[u]), delta(d.at[u], d.at[u - 1], false, horas, "vs 7 dias antes"),
        spark(d.at, rots, function(v){ return horas(v) + " até responder"; }));
  }

  /* ---------------- abertos e concluídos: gráfico de linhas ---------------- */
  var tabelaOriginal = window.relSemanas;
  var mostrarTabela = false;
  window.relSemanas = function(base){
    if(mostrarTabela) return tabelaOriginal(base) + '<div class="pv-rodape"><span></span><button type="button" class="mini ghost" data-pv-tabela>ver gráfico</button></div>';
    var ini = relSegunda(new Date()); ini.setDate(ini.getDate() - 7 * 7);
    var sem = [];
    for(var i = 0; i < 8; i++){ var dd = new Date(ini); dd.setDate(dd.getDate() + 7 * i); sem.push({ini: dd, ab: 0, fe: 0}); }
    var idx = function(t){ var k = Math.floor((relSegunda(new Date(t)) - ini) / (7 * DIA) + 0.01); return k >= 0 && k < 8 ? k : -1; };
    base.forEach(function(c){
      var a = idx(c.aberto); if(a >= 0) sem[a].ab++;
      if(relConcluido(c)){ var f = idx(c.movido); if(f >= 0) sem[f].fe++; }
    });
    var W = 760, H = 230, L = 34, R = 118, T = 14, B = 28;
    var mx = 1; sem.forEach(function(s){ mx = Math.max(mx, s.ab, s.fe); });
    var passo = mx <= 10 ? 2 : mx <= 25 ? 5 : mx <= 60 ? 10 : mx <= 150 ? 25 : 50;
    var topo = Math.ceil(mx / passo) * passo;
    var x = function(i){ return L + i * (W - L - R) / 7; }, y = function(v){ return T + (1 - v / topo) * (H - T - B); };
    var linha = function(k){ return sem.map(function(s, i){ return (i ? "L" : "M") + x(i).toFixed(1) + " " + y(s[k]).toFixed(1); }).join(""); };
    var cheia = function(k){ return sem.slice(0, 7).map(function(s, i){ return (i ? "L" : "M") + x(i).toFixed(1) + " " + y(s[k]).toFixed(1); }).join(""); };
    var parcial = function(k){ return "M" + x(6).toFixed(1) + " " + y(sem[6][k]).toFixed(1) + "L" + x(7).toFixed(1) + " " + y(sem[7][k]).toFixed(1); };
    var grid = "";
    for(var g = 0; g <= topo; g += passo) grid += '<line x1="' + L + '" x2="' + (W - R) + '" y1="' + y(g).toFixed(1) + '" y2="' + y(g).toFixed(1) + '" stroke="var(--pv-traco)" stroke-width="1"/><text x="' + (L - 8) + '" y="' + (y(g) + 4).toFixed(1) + '" text-anchor="end">' + g + "</text>";
    var eixo = sem.map(function(s, i){ return '<text x="' + x(i).toFixed(1) + '" y="' + (H - 8) + '" text-anchor="middle">' + dataCurta(s.ini) + (i === 7 ? " ·parcial" : "") + "</text>"; }).join("");
    var u = sem[7];
    /* nomes no fim das linhas; se ficarem perto demais, afasta com uma linha de ligação */
    var ya = y(u.ab), yc = y(u.fe), la = ya, lc = yc;
    if(Math.abs(la - lc) < 16){ var meio = (la + lc) / 2; if(la <= lc){ la = meio - 9; lc = meio + 9; } else { la = meio + 9; lc = meio - 9; } }
    var fim = function(yp, yl, cor, txt){
      return (Math.abs(yp - yl) > 1 ? '<line x1="' + (x(7) + 6) + '" y1="' + yp.toFixed(1) + '" x2="' + (x(7) + 14) + '" y2="' + yl.toFixed(1) + '" stroke="' + cor + '" stroke-width="1"/>' : "") +
        '<text class="pv-fim" x="' + (x(7) + 16) + '" y="' + (yl + 4).toFixed(1) + '">' + txt + "</text>";
    };
    var svg = '<svg viewBox="0 0 ' + W + " " + H + '" role="img" aria-label="Abertos e concluídos nas últimas 8 semanas">' + grid + eixo +
      '<path d="' + linha("ab") + 'L' + x(7).toFixed(1) + " " + y(0).toFixed(1) + "L" + x(0).toFixed(1) + " " + y(0).toFixed(1) + 'Z" fill="var(--pv-ab)" opacity=".10"/>' +
      '<path d="' + cheia("ab") + '" fill="none" stroke="var(--pv-ab)" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/>' +
      '<path d="' + cheia("fe") + '" fill="none" stroke="var(--pv-co)" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/>' +
      '<path d="' + parcial("ab") + '" fill="none" stroke="var(--pv-ab)" stroke-width="2" stroke-dasharray="4 4" stroke-linecap="round"/>' +
      '<path d="' + parcial("fe") + '" fill="none" stroke="var(--pv-co)" stroke-width="2" stroke-dasharray="4 4" stroke-linecap="round"/>' +
      '<line class="pv-mira" x1="0" x2="0" y1="' + T + '" y2="' + (H - B) + '" stroke="var(--muted)" stroke-width="1" opacity="0"/>' +
      '<circle cx="' + x(7).toFixed(1) + '" cy="' + ya.toFixed(1) + '" r="4.5" fill="var(--pv-ab)" stroke="var(--surface-2)" stroke-width="2"/>' +
      '<circle cx="' + x(7).toFixed(1) + '" cy="' + yc.toFixed(1) + '" r="4.5" fill="var(--pv-co)" stroke="var(--surface-2)" stroke-width="2"/>' +
      fim(ya, la, "var(--pv-ab)", "Abertos " + u.ab) + fim(yc, lc, "var(--pv-co)", "Concluídos " + u.fe) +
      '<rect class="pv-alvo" x="' + L + '" y="' + T + '" width="' + (W - L - R) + '" height="' + (H - T - B) + '" fill="transparent"/></svg>';
    var saldo = sem.reduce(function(a, s){ return a + s.ab - s.fe; }, 0);
    return '<div class="pv-graf" data-pv-sem=\'' + JSON.stringify(sem.map(function(s){ return [dataCurta(s.ini), s.ab, s.fe]; })) + "' data-pv-geo='" + JSON.stringify([L, (W - L - R) / 7, W]) + "'>" + svg + '<div class="pv-dica"></div></div>' +
      '<div class="pv-rodape"><span class="pv-leg"><span style="--c:var(--pv-ab)">Abertos</span><span style="--c:var(--pv-co)">Concluídos</span>' +
      "<span style=\"--c:transparent\">tracejado = semana em curso · saldo em 8 semanas: <b style=\"color:" + (saldo > 0 ? "var(--crit)" : "var(--good)") + "\">" + (saldo > 0 ? "+" : "") + saldo + "</b>" + (saldo > 0 ? " (fila crescendo)" : "") + "</span></span>" +
      '<button type="button" class="mini ghost" data-pv-tabela>ver tabela</button></div>';
  };
  /* mira e dica ao passar o mouse sobre o gráfico */
  document.addEventListener("mousemove", function(ev){
    var g = ev.target.closest && ev.target.closest(".pv-graf"); if(!g) return;
    var svg = g.querySelector("svg"), dica = g.querySelector(".pv-dica"), mira = g.querySelector(".pv-mira");
    var sem = JSON.parse(g.getAttribute("data-pv-sem")), geo = JSON.parse(g.getAttribute("data-pv-geo"));
    var r = svg.getBoundingClientRect(), k = r.width / geo[2], xs = (ev.clientX - r.left) / k;
    var i = Math.max(0, Math.min(7, Math.round((xs - geo[0]) / geo[1])));
    var px = geo[0] + i * geo[1];
    mira.setAttribute("x1", px); mira.setAttribute("x2", px); mira.setAttribute("opacity", ".5");
    var s = sem[i], sd = s[1] - s[2];
    dica.innerHTML = "<b>Semana de " + s[0] + (i === 7 ? " (parcial)" : "") + "</b>" +
      '<span class="pv-chave" style="background:var(--pv-ab)"></span>Abertos ' + s[1] + "<br>" +
      '<span class="pv-chave" style="background:var(--pv-co)"></span>Concluídos ' + s[2] + "<br>Saldo " + (sd > 0 ? "+" : "") + sd;
    var meia = dica.offsetWidth / 2 + 4, esq = Math.max(meia, Math.min(r.width - meia, px * k));
    dica.style.left = esq + "px"; dica.style.top = "4px"; dica.style.opacity = "1";
  });
  document.addEventListener("mouseout", function(ev){
    var g = ev.target.closest && ev.target.closest(".pv-graf"); if(!g || (ev.relatedTarget && g.contains(ev.relatedTarget))) return;
    var d = g.querySelector(".pv-dica"), m = g.querySelector(".pv-mira"); if(d) d.style.opacity = "0"; if(m) m.setAttribute("opacity", "0");
  });
  document.addEventListener("click", function(ev){
    var b = ev.target.closest && ev.target.closest("[data-pv-tabela]"); if(!b) return;
    mostrarTabela = !mostrarTabela;
    if($("relSemanas")) $("relSemanas").innerHTML = window.relSemanas(relBase());
  });

  /* ---------------- prazo por mês: só os meses com SLA ---------------- */
  window.relSla = function(base){
    var d = pvDados();
    var ms = d.meses.filter(function(m){ return m.ok + m.fora > 0; });
    if(!ms.length) return '<div class="vazio-mini">Nenhum chamado concluído com SLA nos últimos 6 meses.</div>';
    var cor = function(p){ return p >= 90 ? "var(--good)" : p >= 75 ? "var(--warn)" : "var(--crit)"; };
    var u = ms[ms.length - 1], pu = u.ok / (u.ok + u.fora) * 100;
    return '<div class="pv-sla-top"><b>' + num(pu) + '%</b><span class="pv-sub">no prazo em ' + MES[u.d.getMonth()] + "/" + String(u.d.getFullYear()).slice(2) + " · " + u.ok + " de " + (u.ok + u.fora) + "</span></div>" +
      '<div class="pv-meter"><i style="width:' + pu.toFixed(1) + "%;background:" + cor(pu) + '"></i></div>' +
      (ms.length > 1 ? '<ul class="pv-sla-lista">' + ms.slice(0, -1).reverse().map(function(m){
        var t = m.ok + m.fora, p = m.ok / t * 100;
        return "<li><span>" + MES[m.d.getMonth()] + "/" + String(m.d.getFullYear()).slice(2) + '</span><span class="pv-meter" style="margin:0" title="' + m.ok + " no prazo de " + t + '"><i style="width:' + p.toFixed(1) + "%;background:" + cor(p) + '"></i></span><span>' + num(p) + "% · " + t + "</span></li>";
      }).join("") + "</ul>" : "") +
      '<div class="hint" style="margin-top:12px">Concluídos no mês que tinham SLA. Verde a partir de 90%, âmbar de 75% a 90%, vermelho abaixo. Meses sem SLA não aparecem.</div>';
  };

  /* ---------------- ligar ---------------- */
  function tudo(){
    if(!$("sub-dash") || $("sub-dash").hidden) return;
    arrumarGrade();
    Array.prototype.forEach.call(dash.querySelectorAll(".hist-mes > b"), function(b){ if(!b.title) b.title = b.textContent; });
    try{ pintarFaixa(); }catch(e){ if(window.console) console.warn("faixa do dashboard:", e); }
  }
  aposPainel.push(tudo);
  if(typeof relPintar === "function") relPintar();
  /* blocos que chegam depois (satisfação, mapas) também entram na grade */
  new MutationObserver(function(){ arrumarGrade(); }).observe(grade, {childList: true});
  document.addEventListener("click", function(ev){
    var b = ev.target.closest && ev.target.closest('button[data-sub="dash"]'); if(b) setTimeout(tudo, 30);
  });
  tudo();
})();
