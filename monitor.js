"use strict";
/* ---------------- v58: monitoramento dentro do painel ----------------
   Os dados vêm da "ponte" (script no srv-monitoramento) que manda ao servidor,
   a cada minuto, o resumo do Zabbix e da UniFi. O painel só lê do servidor: não
   fala com a rede interna (o Grafana embutido é a exceção, e só no escritório).
   1. Aba Monitoramento: Agora, Rede (tudo da UniFi), Computadores, Histórico e
      Grafana; e o modo TV, enxuto, para deixar aberto num monitor.
   2. Rede viva: o fundo animado passa a desenhar os equipamentos de verdade.
   3. Incidente vivo: problema do Zabbix + chamados parecidos viram um incidente;
      quando o Zabbix normaliza, o servidor encerra os chamados e avisa todos.
   4. Chamado que se explica: a ficha mostra o que o monitoramento viu na hora
      em que o chamado foi aberto.
   5. Saúde do PC: nos equipamentos de quem pediu, o estado ao vivo do computador. */

var MON = {estado: null, eventos: [], incidentes: [], agora: null, carregando: false, erro: "", quando: 0,
  pcs: null, pcsQuando: 0, pcsCarregando: false, serie: null, serieHoras: 0, sub: "mAgora", busca: "", soProb: false, tv: false,
  tvTelas: null, tvSeg: 0, tvAtual: 0, tvPausado: false, tvRelogio: null, tvResta: 0};
var SEV = ["Info", "Info", "Aviso", "Média", "Alta", "Desastre"];
var SEV_COR = ["", "", "warn", "warn", "crit", "crit"];
function monLigado(){ return !!(SERVIDOR && SERVIDOR.url && typeof acPedir === "function"); }
function monRede(){ return MON.estado && MON.estado.rede ? MON.estado.rede.dados : null; }
function monUnifi(){ var r = monRede(); return r && r.unifi ? r.unifi : {}; }
function monHosts(){ var r = monRede(); return r && r.zabbix ? r.zabbix.hosts || [] : []; }
function monAtivos(){ return (MON.eventos || []).filter(function(e){ return !e.fim; }); }
function monIdade(){ return MON.estado && MON.estado.rede ? Math.round((Date.now() - new Date(MON.estado.rede.em).getTime()) / 60000) : null; }
function monN(x, c){ return x === null || x === undefined || x === "" || isNaN(Number(x)) ? "—" : Number(x).toLocaleString("pt-BR", {maximumFractionDigits: c === undefined ? 0 : c}); }
function monHora(iso){ var d = new Date(iso); return isNaN(d.getTime()) ? "" : ("0" + d.getHours()).slice(-2) + ":" + ("0" + d.getMinutes()).slice(-2); }
function monDataHora(iso){ var d = new Date(iso); return isNaN(d.getTime()) ? "" : ("0" + d.getDate()).slice(-2) + "/" + ("0" + (d.getMonth() + 1)).slice(-2) + " " + monHora(iso); }
function monDur(desde, ate){
  var m = Math.max(0, Math.round(((ate ? new Date(ate).getTime() : Date.now()) - new Date(desde).getTime()) / 60000));
  return m < 60 ? m + " min" : (m < 1440 ? Math.floor(m / 60) + " h " + (m % 60 ? m % 60 + " min" : "") : Math.floor(m / 1440) + " d " + Math.floor(m % 1440 / 60) + " h");
}
function monMbps(bytesSeg){ return bytesSeg === null || bytesSeg === undefined ? "—" : monN(bytesSeg * 8 / 1e6, bytesSeg * 8 / 1e6 < 10 ? 1 : 0) + " Mbps"; }
function monGrupoDe(h, re){ return (h.grupos || []).some(function(g){ return re.test(g); }); }
var MON_TEL = /telefon|sip|voip|ramal|vtcall/i, MON_SVC = /saas|site|servi[cç]|nuvem|cloud|web|certific/i;

function monCarregar(){
  if(!monLigado() || MON.carregando) return Promise.resolve();
  MON.carregando = true;
  return acPedir({acao: "monitor.estado"}).then(function(j){
    MON.estado = Object.assign({}, MON.estado || {}, j.estado || {}); MON.eventos = j.eventos || []; MON.incidentes = j.incidentes || [];
    MON.agora = j.agora; MON.erro = ""; MON.quando = Date.now();
  }, function(e){ MON.erro = e.message; }).then(function(){ MON.carregando = false; monDepois(); });
}
function monCarregarPcs(forcar){
  if(!monLigado() || MON.pcsCarregando) return Promise.resolve();
  if(!forcar && MON.pcs && Date.now() - MON.pcsQuando < 600000) return Promise.resolve();
  MON.pcsCarregando = true;
  return acPedir({acao: "monitor.estado", pcs: true}).then(function(j){
    var p = j.estado && j.estado.pcs; MON.pcs = p ? {lista: (p.dados && p.dados.lista) || [], em: p.em} : {lista: [], em: null}; MON.pcsQuando = Date.now();
  }, function(){}).then(function(){ MON.pcsCarregando = false; if(MON.sub === "mPcs") monPintar(); if(typeof invPintarFicha === "function") invPintarFicha(); });
}
function monCarregarSerie(horas){
  if(!monLigado()) return;
  acPedir({acao: "monitor.serie", horas: horas}).then(function(j){ MON.serie = j.pontos || []; MON.serieHoras = horas; monPintar(); }, function(){});
}
/* depois de cada leitura: aba, fundo, aviso no Painel e modo TV */
function monDepois(){
  monPintar(); monFundo(); monBanner(); if(MON.tv) monPintarTV();
}

/* ================= aba ================= */
function monPintar(){
  var s = $("tab-monitor"); if(!s || s.hidden) return;
  var idade = monIdade();
  $("monStatus").innerHTML = MON.erro ? '<span style="color:var(--crit)">Não consegui ler: ' + esc(MON.erro) + "</span>"
    : (!MON.estado || !MON.estado.rede ? "A ponte do srv-monitoramento ainda não mandou nada."
      : (idade > 5 ? '<span style="color:var(--crit)">A ponte parou de mandar há ' + idade + " min.</span>" : "Atualizado " + (idade < 1 ? "agora" : "há " + idade + " min") + ".") +
        ((monRede().erros || []).length ? ' <span style="color:var(--warn)" title="' + esc(monRede().erros.join(" · ")) + '">' + monRede().erros.length + " aviso(s) da ponte</span>" : ""));
  Array.prototype.forEach.call(s.querySelectorAll(".mon-sub"), function(b){ b.classList.toggle("on", b.getAttribute("data-mon-sub") === MON.sub); });
  Array.prototype.forEach.call(s.querySelectorAll(".mon-painel"), function(p){ p.hidden = p.id !== MON.sub; });
  ({mAgora: monAgora, mRede: monRedeAba, mPcs: monPcs, mHist: monHist, mGrafana: monGrafana})[MON.sub]();
}
function monTile(rot, val, cor, sub, tit){
  return '<div class="tile ' + (cor || "") + '"' + (tit ? ' title="' + esc(tit) + '"' : "") + "><span>" + rot + "</span><b>" + val + "</b>" + (sub ? '<i class="mon-tsub">' + sub + "</i>" : "") + "</div>";
}
function monResumo(){
  var u = monUnifi(), hs = monHosts(), at = monAtivos();
  var wans = u.wans || [], wOk = wans.filter(function(w){ return w.status === 1; }).length;
  var aps = u.aps || [], apOk = aps.filter(function(a){ return a.status === 1; }).length;
  var tel = hs.filter(function(h){ return monGrupoDe(h, MON_TEL); }), telOk = tel.filter(function(h){ return h.disp !== 2 && !h.problemas; }).length;
  var svc = hs.filter(function(h){ return monGrupoDe(h, MON_SVC); }), svcOk = svc.filter(function(h){ return !h.problemas; }).length;
  var lat = wans.filter(function(w){ return w.status === 1 && w.latencia !== null && w.latencia !== undefined; }).map(function(w){ return w.latencia; });
  var graves = at.filter(function(e){ return e.severidade >= 3; }).length;
  return {u: u, wans: wans, wOk: wOk, aps: aps, apOk: apOk, tel: tel, telOk: telOk, svc: svc, svcOk: svcOk, lat: lat.length ? Math.max.apply(null, lat) : null, at: at, graves: graves};
}
function monAgora(){
  var r = monResumo(), u = r.u;
  var abertos = (chamados || []).filter(function(c){ return !fechado(c); }).length;
  $("monTiles").innerHTML =
    monTile("Internet", r.wans.length ? r.wOk + "/" + r.wans.length : "—", !r.wans.length ? "" : (r.wOk === r.wans.length ? "good" : (r.wOk ? "warn" : "crit")), r.lat !== null ? "pior latência " + monN(r.lat) + " ms" : "", "Links de internet no ar") +
    monTile("Wi-Fi", r.aps.length ? r.apOk + "/" + r.aps.length : "—", !r.aps.length ? "" : (r.apOk === r.aps.length ? "good" : "crit"), (u.wifi_total !== undefined ? monN(u.wifi_total) + " aparelhos" : "") + (u.saude_media ? " · saúde " + monN(u.saude_media) : ""), "Pontos de acesso no ar") +
    monTile("Telefonia", r.tel.length ? r.telOk + "/" + r.tel.length : "—", !r.tel.length ? "" : (r.telOk === r.tel.length ? "good" : "crit"), "", "Equipamentos de telefonia sem problema") +
    monTile("Serviços", r.svc.length ? r.svcOk + "/" + r.svc.length : "—", !r.svc.length ? "" : (r.svcOk === r.svc.length ? "good" : "warn"), "", "Sites e sistemas na nuvem sem problema") +
    monTile("Problemas", String(r.at.length), r.graves ? "crit" : (r.at.length ? "warn" : "good"), r.graves ? r.graves + " média ou mais" : "", "Problemas ativos no Zabbix") +
    monTile("Chamados abertos", String(abertos), abertos ? "" : "good", "", "Do Painel") +
    (u.speed_down ? monTile("Último teste", monN(u.speed_down) + "<small> Mbps</small>", "", u.speed_up ? "envio " + monN(u.speed_up) + " Mbps" : "", "Teste de velocidade da UniFi") : "");
  /* links */
  var sp = function(nome){ return monSpark((MON.serie || []).map(function(p){ var w = (p.dados.wan || []).filter(function(x){ return x.n === nome; })[0]; return w ? w.lat : null; })); };
  $("monLinks").innerHTML = r.wans.length ? r.wans.map(function(w){
    return '<div class="mon-link ' + (w.status === 1 ? "ok" : "fora") + '"><div class="mon-link-t"><b>' + esc(w.nome) + "</b><span>" + (w.status === 1 ? "no ar" : "fora") + (w.velocidade ? " · " + esc(w.velocidade) : "") + "</span></div>" +
      '<div class="mon-link-n"><span><i>latência</i>' + monN(w.latencia) + " ms</span><span><i>perda</i>" + monN(w.perda, 1) + "%</span><span><i>baixando</i>" + monMbps(w.rx) + "</span><span><i>enviando</i>" + monMbps(w.tx) + "</span></div>" + sp(w.nome) + "</div>";
  }).join("") : '<div class="vazio-mini">Sem dados dos links ainda.</div>';
  /* problemas */
  var at = r.at.slice().sort(function(a, b){ return b.severidade - a.severidade || (a.inicio < b.inicio ? 1 : -1); });
  var ligado = {}; (MON.incidentes || []).forEach(function(i){ if(!i.encerrado_em) ligado[i.eventid] = i; });
  $("monProb").innerHTML = at.length ? '<ul class="mon-lista">' + at.map(function(e){
    var inc = ligado[e.eventid];
    return '<li><span class="mon-sev ' + SEV_COR[e.severidade] + '">' + SEV[e.severidade] + "</span><div><b>" + esc(e.nome) + "</b>" +
      '<div class="hint" style="margin:2px 0 0">' + esc(e.host) + (e.grupos ? " · " + esc(e.grupos) : "") + " · há " + monDur(e.inicio) + (e.ack ? " · reconhecido no Zabbix" : "") + "</div></div>" +
      (inc ? '<span class="tag ok">incidente · ' + (inc.chamados || []).length + " chamado(s)</span>" : '<button class="mini" type="button" data-mon-inc="' + e.eventid + '">incidente…</button>') + "</li>";
  }).join("") + "</ul>" : '<div class="vazio-mini">Nenhum problema ativo no Zabbix agora.</div>';
  /* incidentes */
  var incs = MON.incidentes || [];
  $("monIncs").innerHTML = incs.length ? '<ul class="mon-lista">' + incs.map(function(i){
    var st = i.encerrado_em ? "encerrado " + monDataHora(i.encerrado_em) + (i.resultado ? " · " + esc(i.resultado) : "")
      : (i.normalizou_em ? "normalizou às " + monHora(i.normalizou_em) + (i.encerrar_auto ? " · encerrando sozinho" : " · esperando você encerrar") : "em andamento há " + monDur(i.inicio || i.criado_em));
    return '<li class="' + (i.encerrado_em ? "fim" : "") + '"><span class="mon-sev ' + (i.encerrado_em ? "good" : (i.normalizou_em ? "warn" : "crit")) + '">' + (i.encerrado_em ? "Encerrado" : (i.normalizou_em ? "Normalizou" : "Ativo")) + "</span><div><b>" + esc(i.nome) + "</b>" +
      '<div class="hint" style="margin:2px 0 0">' + st + " · aberto por " + esc(String(i.criado_nome || "").split(" ")[0]) + "</div>" +
      '<div class="mon-chips">' + (i.chamados || []).map(function(l){
        return '<a href="#" class="mon-chip' + (l.encerrado_em ? " ok" : (l.erro ? " crit" : "")) + '" data-mon-abrir="' + l.chamado + '" title="' + esc(l.erro || (l.encerrado_em ? "encerrado" : (l.avisado_em ? "solicitante avisado" : ""))) + '">#' + l.chamado + "</a>";
      }).join("") + "</div></div>" +
      (i.encerrado_em ? "" : '<span class="mon-acoes"><button class="mini" type="button" data-mon-inc="' + i.eventid + '">ligar chamados</button>' +
        (i.normalizou_em ? '<button class="mini" type="button" data-mon-encerrar="' + i.eventid + '">encerrar agora</button>' : "") +
        '<button class="mini" type="button" data-mon-cancelar="' + i.eventid + '">cancelar</button></span>') + "</li>";
  }).join("") + "</ul>" : '<div class="vazio-mini">Nenhum incidente nos últimos 7 dias.</div>';
  /* diagnóstico e normalizados */
  var dg = u.diag || [];
  $("monDiag").innerHTML = dg.length ? '<ul class="mon-lista">' + dg.slice(0, 8).map(function(d){
    return '<li><span class="mon-sev ' + (d.sev >= 3 ? "crit" : (d.sev === 2 ? "warn" : "")) + '">' + esc(d.area) + "</span><div><b>" + esc(d.titulo) + "</b>" +
      (d.detalhe ? '<div class="hint" style="margin:2px 0 0">' + esc(d.detalhe) + "</div>" : "") + (d.acao ? '<div class="mon-acao">→ ' + esc(d.acao) + "</div>" : "") + "</div></li>";
  }).join("") + "</ul>" : '<div class="vazio-mini">A UniFi não apontou nada para melhorar.</div>';
  var fim = (MON.eventos || []).filter(function(e){ return e.fim; }).slice(0, 12);
  $("monNorm").innerHTML = fim.length ? '<ul class="mon-lista compacta">' + fim.map(function(e){
    return '<li><span class="mon-sev good">ok</span><div>' + esc(e.nome) + '<div class="hint" style="margin:0">' + esc(e.host) + " · " + monHora(e.inicio) + "–" + monHora(e.fim) + " (" + monDur(e.inicio, e.fim) + ")</div></div></li>";
  }).join("") + "</ul>" : '<div class="vazio-mini">Nada normalizou nas últimas 24 h.</div>';
}
function monSpark(vals){
  var v = vals.filter(function(x){ return x !== null && x !== undefined; });
  if(v.length < 3) return "";
  var max = Math.max.apply(null, v) || 1, n = vals.length, pts = [];
  vals.forEach(function(x, i){ if(x !== null && x !== undefined) pts.push((i / (n - 1) * 100).toFixed(1) + "," + (28 - x / max * 26).toFixed(1)); });
  return '<svg class="mon-spark" viewBox="0 0 100 30" preserveAspectRatio="none"><polyline points="' + pts.join(" ") + '"/></svg>';
}

/* ---- ícones dos equipamentos no mapa (desenho próprio, traço 24x24) ---- */
var MON_ICONES = {
  wan: '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c2.6 2.6 3.8 5.6 3.8 9s-1.2 6.4-3.8 9M12 3C9.4 5.6 8.2 8.6 8.2 12s1.2 6.4 3.8 9"/>',
  gw: '<rect x="2.5" y="8" width="19" height="8" rx="1.6"/><path d="M6 12h.01M9 12h.01M13 12h5M5 8V6.5M19 8V6.5"/>',
  sw: '<rect x="2" y="7.5" width="20" height="9" rx="1.5"/><path d="M5.5 11v2.5M8.5 11v2.5M11.5 11v2.5M14.5 11v2.5M17.5 11v2.5"/>',
  ap: '<circle cx="12" cy="13" r="7.5"/><circle cx="12" cy="13" r="1.6"/><path d="M8.2 6.2a7 7 0 0 1 7.6 0M6 3.8a10.5 10.5 0 0 1 12 0"/>',
  servidor: '<rect x="4" y="3" width="16" height="8" rx="1.5"/><rect x="4" y="13" width="16" height="8" rx="1.5"/><path d="M8 7h.01M8 17h.01M12 7h4M12 17h4"/>',
  site: '<rect x="3" y="4.5" width="18" height="15" rx="2"/><path d="M3 9h18M6 6.8h.01M8.5 6.8h.01M7 13h10M7 16h6"/>',
  telefone: '<path d="M6.5 3.5h3l1.5 4-2 1.3a10 10 0 0 0 6.2 6.2l1.3-2 4 1.5v3a2 2 0 0 1-2 2A15 15 0 0 1 4.5 5.5a2 2 0 0 1 2-2z"/>',
  rede: '<rect x="9" y="3" width="6" height="5" rx="1"/><rect x="2.5" y="16" width="6" height="5" rx="1"/><rect x="15.5" y="16" width="6" height="5" rx="1"/><path d="M12 8v4M5.5 16v-2.5h13V16"/>',
  computador: '<rect x="3" y="4" width="18" height="12" rx="1.5"/><path d="M8.5 20h7M12 16v4"/>'
};
function monIcone(t){ return MON_ICONES[t] || MON_ICONES.servidor; }
function monIconeGrupo(nome){
  var g = String(nome || "");
  if(/link|internet|wan|operadora/i.test(g)) return "wan";
  if(/site|web|saas|sistema/i.test(g)) return "site";
  if(/telefon|sip|ramal|voz/i.test(g)) return "telefone";
  if(/computador|windows|esta[cç][aã]o|notebook|\bpc/i.test(g)) return "computador";
  if(/rede|lan|switch|wi-?fi/i.test(g)) return "rede";
  return "servidor";
}

/* ---- Rede: tudo da UniFi ---- */
function monRedeAba(){
  var u = monUnifi(), hs = monHosts();
  var gw = (u.gateways || [])[0];
  /* topologia */
  /* v58.2: mapa que cabe na largura — links em cima, roteador no meio, grupos do Zabbix nas laterais,
     switches e APs em fileiras próprias embaixo; nomes longos cortados (o nome inteiro fica na dica) */
  var W = 1000, H = 462, nos = [], ls = [];
  var wans = u.wans || [], sws = u.switches || [], aps = u.aps || [];
  var fila = function(lst, ini, fim){ return lst.map(function(d, i){ return lst.length === 1 ? (ini + fim) / 2 : ini + i * (fim - ini) / (lst.length - 1); }); };
  var gx = W / 2, gy = 162;
  var passo = wans.length > 1 ? Math.min(230, (W - 380) / (wans.length - 1)) : 0;
  wans.forEach(function(w, i){ var x = gx + (i - (wans.length - 1) / 2) * passo;
    nos.push({x: x, y: 52, n: w.nome, c: 20, s: w.status === 1 ? monN(w.latencia) + " ms" : "fora do ar", ok: w.status === 1, t: "wan"}); ls.push([x, 52, gx, gy, w.status === 1]); });
  nos.push({x: gx, y: gy, n: gw ? gw.nome : "Roteador", c: 26, s: gw ? "CPU " + monN(gw.cpu) + "% · " + monN(gw.temp) + "°C" : "", ok: !gw || gw.status === 1, t: "gw"});
  var xs = sws.length > 2 ? fila(sws, 240, 760) : fila(sws, 330, 670);
  sws.forEach(function(d, i){ nos.push({x: xs[i], y: 310, n: d.nome, c: 22, s: (d.clientes !== undefined && d.clientes !== null ? d.clientes + " aparelhos" : ""), ok: d.status === 1, t: "sw"}); ls.push([gx, gy, xs[i], 310, d.status === 1]); });
  var xa = aps.length > 2 ? fila(aps, 90, 910) : fila(aps, 300, 700);
  aps.forEach(function(d, i){ nos.push({x: xa[i], y: 400, n: d.nome, c: aps.length > 6 ? 15 : 20, s: (d.clientes !== undefined && d.clientes !== null ? d.clientes + " aparelhos" : "") + (d.satisfacao > 0 ? " · " + monN(d.satisfacao) + "%" : ""), ok: d.status === 1, t: "ap"}); ls.push([gx, gy, xa[i], 400, d.status === 1]); });
  var grupos = {};
  hs.forEach(function(h){ (h.grupos || ["Outros"]).forEach(function(g){ var k = grupos[g] = grupos[g] || {n: 0, ok: 0}; k.n++; if(!h.problemas && h.disp !== 2) k.ok++; }); });
  var gk = Object.keys(grupos).sort(function(a, b){ return (grupos[a].ok === grupos[a].n) - (grupos[b].ok === grupos[b].n) || (a < b ? -1 : 1); }).slice(0, 8);
  gk.forEach(function(g, i){ var x = i % 2 ? W - 110 : 110, y = 106 + Math.floor(i / 2) * 72;
    nos.push({x: x, y: y, n: g, c: 22, s: grupos[g].ok + "/" + grupos[g].n + " ok", ok: grupos[g].ok === grupos[g].n, t: "grp"}); ls.push([gx, gy, x, y, grupos[g].ok === grupos[g].n, true]); });
  var corta = function(t, n){ t = String(t || ""); return t.length > n ? t.slice(0, n - 1) + "…" : t; };
  $("monTopo").innerHTML = nos.length > 1 ? '<svg viewBox="0 0 ' + W + " " + H + '" class="mon-topo">' +
    ls.map(function(l){ return '<line x1="' + l[0] + '" y1="' + l[1] + '" x2="' + l[2] + '" y2="' + l[3] + '" class="' + (l[4] ? "ok" : "fora") + (l[5] ? " trac" : "") + '"/>'; }).join("") +
    nos.map(function(n){
      var r = n.t === "gw" ? 22 : 17, ic = monIcone(n.t === "grp" ? monIconeGrupo(n.n) : n.t), esc2 = n.t === "gw" ? 1.15 : 0.9;
      return '<g class="no ' + (n.ok ? "ok" : "fora") + " " + n.t + '"><title>' + esc(n.n) + (n.s ? " · " + esc(n.s) : "") + '</title><circle cx="' + n.x + '" cy="' + n.y + '" r="' + r + '"/>' +
        (n.ok ? "" : '<circle class="pulso" cx="' + n.x + '" cy="' + n.y + '" r="' + r + '"/>') +
        '<g class="ic" transform="translate(' + (n.x - 12 * esc2) + "," + (n.y - 12 * esc2) + ") scale(" + esc2 + ')">' + ic + "</g>" +
        '<text x="' + n.x + '" y="' + (n.y + (n.t === "wan" ? -(r + 8) : r + 16)) + '">' + esc(corta(n.n, n.c || 22)) + "</text>" + (n.s ? '<text class="s" x="' + n.x + '" y="' + (n.y + (n.t === "wan" ? r + 15 : r + 29)) + '">' + esc(n.s) + "</text>" : "") + "</g>";
    }).join("") + "</svg>" : '<div class="vazio-mini">Sem dados da UniFi ainda.</div>';
  /* tabelas */
  var tab = function(cab, linhas){ return linhas.length ? '<div class="tablewrap"><table class="mon-t"><thead><tr>' + cab.map(function(c){ return "<th>" + c + "</th>"; }).join("") + "</tr></thead><tbody>" + linhas.join("") + "</tbody></table></div>" : '<div class="vazio-mini">Nada.</div>'; };
  var st = function(s){ return '<span class="mon-dot ' + (s === 1 ? "ok" : "fora") + '"></span>'; };
  var up = function(s){ var n = Number(s); return isNaN(n) ? esc(s || "—") : (n >= 86400 ? Math.floor(n / 86400) + " d" : Math.floor(n / 3600) + " h"); };
  $("monEquip").innerHTML = tab(["", "Equipamento", "Modelo", "Aparelhos", "Experiência", "CPU", "Mem.", "Ligado há", "Firmware"],
    (u.gateways || []).concat(u.switches || [], u.aps || []).map(function(d){
      return "<tr><td>" + st(d.status) + "</td><td>" + esc(d.nome) + "</td><td>" + esc(d.modelo || "") + "</td><td>" + monN(d.clientes) + "</td><td>" + (d.satisfacao ? monN(d.satisfacao) + "%" : "—") +
        "</td><td>" + monN(d.cpu) + "%</td><td>" + monN(d.mem) + "%</td><td>" + up(d.uptime) + "</td><td>" + esc(d.firmware || "") + "</td></tr>"; }));
  $("monRadios").innerHTML = tab(["AP", "Banda", "Canal", "Largura", "Ocupado", "Interferência", "Retransmite", "Aparelhos"],
    (u.radios || []).map(function(r){ return "<tr><td>" + esc(r.ap) + "</td><td>" + esc(r.banda) + "</td><td>" + esc(r.canal) + "</td><td>" + esc(r.largura || "") + '</td><td class="' + (r.uso >= 60 ? "crit" : "") + '">' + monN(r.uso) + '%</td><td class="' + (r.interf >= 25 ? "crit" : "") + '">' + monN(r.interf) + "%</td><td>" + (r.retry === null || r.retry === undefined ? "—" : monN(r.retry, 1) + "%") + "</td><td>" + monN(r.clientes) + "</td></tr>"; }));
  var lista = function(l, f){ return l && l.length ? '<ul class="mon-lista compacta">' + l.map(f).join("") + "</ul>" : '<div class="vazio-mini">Nada.</div>'; };
  $("monWifi").innerHTML =
    '<div class="tile-linha">' + monTile("Aparelhos no Wi-Fi", monN(u.wifi_total)) + monTile("Saúde média", u.saude_media ? monN(u.saude_media) : "—", u.saude_media >= 80 ? "good" : (u.saude_media ? "warn" : "")) +
      monTile("Sinal fraco", monN(u.wifi_sinal_fraco), u.wifi_sinal_fraco ? "warn" : "good") + monTile("Em 2,4 GHz", monN(u.wifi_24)) + monTile("Presos no AP errado", monN(u.presos_qtd), u.presos_qtd ? "warn" : "") + monTile("Trocas de AP 24h", monN(u.trocas_24h)) + "</div>" +
    "<h4>Redes (SSID)</h4>" + lista(u.ssids, function(s){ return "<li><div>" + esc(s.ssid) + "</div><b>" + esc(s.qtd) + "</b></li>"; }) +
    "<h4>Bandas</h4>" + lista(Object.keys(u.bandas || {}).map(function(k){ return {k: k, v: u.bandas[k]}; }), function(b){ return "<li><div>" + esc(b.k) + "</div><b>" + b.v + "</b></li>"; }) +
    "<h4>Piores sinais</h4>" + lista(u.piores_sinais, function(s){ return "<li><div>" + esc(s.nome) + ' <span class="hint" style="margin:0">' + esc(s.ap || "") + " · " + esc(s.banda || "") + "</span></div><b>" + monN(s.rssi) + " dBm</b></li>"; });
  $("monTrafego").innerHTML = "<h4>O que mais passa pela rede (hoje)</h4>" + lista(u.categorias, function(c){ return "<li><div>" + esc(c.nome) + "</div><b>" + esc(c.gb) + " GB</b></li>"; }) +
    "<h4>Quem mais consumiu (hoje)</h4>" + lista(u.consumo_top, function(t){ return '<li><div style="font-size:.8rem">' + esc(t) + "</div></li>"; });
  $("monSeg").innerHTML = '<div class="tile-linha">' + monTile("Ameaças 24h (IPS)", monN(u.ips_24h), u.ips_24h ? "crit" : "good") + monTile("Eventos críticos 24h", monN(u.criticos_24h), u.criticos_24h ? "crit" : "good") +
      monTile("Fluxos de risco 1h", monN(u.fluxos_risco_alto), u.fluxos_risco_alto ? "warn" : "") + monTile("Redes vizinhas", monN(u.rogue_qtd), "", u.rogue_mesmo_canal ? u.rogue_mesmo_canal + " no mesmo canal" : "") +
      monTile("Portas com problema", monN(u.portas_problema), u.portas_problema ? "warn" : "good") + monTile("PoE em uso", u.poe_total_w ? monN(u.poe_total_w, 1) + "<small> W</small>" : "—") + monTile("Ações de admin 24h", monN(u.admin_24h)) + monTile("Quedas de aparelho 24h", monN(u.desconexoes_24h)) + "</div>" +
    "<h4>Alertas da UniFi</h4>" + lista((u.alarmes || []).concat(u.ameacas || []), function(a){ return "<li><div>" + esc(a.texto) + '<div class="hint" style="margin:0">' + esc(a.quando) + " · " + esc(a.tipo || a.sev || "") + "</div></div></li>"; });
}

/* ---- Computadores ---- */
function monSerie(s){ return String(s || "").toUpperCase().replace(/[^A-Z0-9]/g, ""); }
function monPcDoEquip(it){
  if(!MON.pcs || !it) return null;
  var s = monSerie(it.serie);
  if(s.length < 4) return null;
  return (MON.pcs.lista || []).filter(function(p){ return monSerie(p.serie) === s; })[0] || null;
}
function monDonoInv(pc){
  if(typeof INV === "undefined" || !INV.itens || !pc.serie) return null;
  var s = monSerie(pc.serie);
  return INV.itens.filter(function(it){ return monSerie(it.serie) === s; })[0] || null;
}
function monPcs(){
  var alvo = $("mPcsCorpo");
  if(!MON.pcs){ alvo.innerHTML = '<div class="vazio-mini">' + (MON.pcsCarregando ? "Lendo os computadores…" : "Sem dados.") + "</div>"; monCarregarPcs(); return; }
  var l = MON.pcs.lista || [];
  if(!l.length){ alvo.innerHTML = '<div class="vazio-mini">A ponte ainda não mandou computadores. Eles vêm dos hosts do grupo de Windows no Zabbix (agente do Gerenciador Prospera).</div>'; return; }
  var prob = function(p, re){ return (p.problemas || []).some(function(x){ return re.test(x); }); };
  var on = l.filter(function(p){ return p.disp === 1; }).length, comP = l.filter(function(p){ return (p.problemas || []).length; }).length;
  var q = semAcento(MON.busca || "");
  var vis = l.filter(function(p){
    if(MON.soProb && !(p.problemas || []).length) return false;
    var d = monDonoInv(p);
    return !q || semAcento([p.nome, p.usuario, p.serie, p.ip, d ? d.usuario : ""].join(" ")).indexOf(q) !== -1;
  }).sort(function(a, b){ return (b.problemas || []).length - (a.problemas || []).length || String(a.nome).localeCompare(b.nome); });
  alvo.innerHTML = '<div class="tile-linha" style="margin-bottom:12px">' + monTile("Computadores", String(l.length)) + monTile("Online agora", String(on), on === l.length ? "good" : "") +
      monTile("Com problema", String(comP), comP ? "warn" : "good") + monTile("BitLocker desligado", String(l.filter(function(p){ return prob(p, /bitlocker/i); }).length), "crit") +
      monTile("Disco quase cheio", String(l.filter(function(p){ return prob(p, /disco com|livre|cheio|espa[cç]o/i); }).length), "warn") + monTile("Antivírus/firewall", String(l.filter(function(p){ return prob(p, /antiv[ií]rus|tempo real|firewall|prote[cç][aã]o/i); }).length), "crit") + "</div>" +
    '<div class="hint">Dados de ' + esc(monDataHora(MON.pcs.em)) + " (a ponte manda a cada 15 min). Dono pelo número de série do Inventário de TI.</div>" +
    '<div class="tablewrap"><table class="mon-t"><thead><tr><th></th><th>Computador</th><th>Dono (inventário)</th><th>Usuário logado</th><th>Série</th><th>Problemas</th><th>Detalhes</th></tr></thead><tbody>' +
    vis.slice(0, 300).map(function(p){
      var d = monDonoInv(p), it = p.itens || {};
      var det = Object.keys(it).filter(function(k){ return /disco|livre|bitlocker|uptime|ligad|rein/i.test(k); }).slice(0, 4).map(function(k){ return esc(k) + ": <b>" + esc(it[k]) + "</b>"; }).join("<br>");
      return "<tr><td>" + '<span class="mon-dot ' + (p.disp === 1 ? "ok" : (p.disp === 2 ? "fora" : "")) + '" title="' + (p.disp === 1 ? "online" : (p.disp === 2 ? "agente não responde" : "sem informação")) + '"></span></td><td><b>' + esc(p.nome) + '</b><div class="hint" style="margin:0">' + esc(p.ip || "") + "</div></td><td>" + (d ? esc(d.usuario || "—") : '<span class="hint" style="margin:0">não achado</span>') +
        "</td><td>" + esc(p.usuario || "—") + "</td><td>" + esc(p.serie || "—") + "</td><td>" + ((p.problemas || []).map(function(x){ return '<span class="mon-chip crit">' + esc(x) + "</span>"; }).join(" ") || '<span class="mon-chip ok">ok</span>') + '</td><td style="font-size:.78rem">' + det + "</td></tr>";
    }).join("") + "</tbody></table></div>";
}

/* ---- Histórico ---- */
function monHist(){
  var alvo = $("mHistCorpo");
  if(!MON.serie || !MON.serieHoras){ alvo.innerHTML = '<div class="vazio-mini">Lendo…</div>'; monCarregarSerie(24); return; }
  var ps = MON.serie;
  if(ps.length < 2){ alvo.innerHTML = '<div class="vazio-mini">Ainda não há histórico suficiente (a ponte grava um ponto por minuto).</div>'; return; }
  var nomes = {}; ps.forEach(function(p){ (p.dados.wan || []).forEach(function(w){ nomes[w.n] = 1; }); });
  var cores = ["var(--accent)", "#38a1ff", "#2fbf71", "#c084fc"];
  var series = function(campo){ return Object.keys(nomes).map(function(n, i){ return {n: n, cor: cores[i % 4], v: ps.map(function(p){ var w = (p.dados.wan || []).filter(function(x){ return x.n === n; })[0]; return w ? w[campo] : null; })}; }); };
  alvo.innerHTML = '<div class="mon-grade">' +
    '<div class="card"><h3>Latência por link (ms)</h3>' + monGrafico(ps, series("lat")) + "</div>" +
    '<div class="card"><h3>Perda de pacotes (%)</h3>' + monGrafico(ps, series("perda")) + "</div>" +
    '<div class="card"><h3>Tráfego baixando (Mbps)</h3>' + monGrafico(ps, series("rx").map(function(s){ s.v = s.v.map(function(x){ return x === null || x === undefined ? null : x * 8 / 1e6; }); return s; })) + "</div>" +
    '<div class="card"><h3>Aparelhos no Wi-Fi e problemas ativos</h3>' + monGrafico(ps, [{n: "Wi-Fi", cor: "#38a1ff", v: ps.map(function(p){ return p.dados.wifi; })},
      {n: "Problemas", cor: "var(--crit)", v: ps.map(function(p){ return p.dados.prob ? p.dados.prob.reduce(function(a, b){ return a + b; }, 0) : null; })}]) + "</div></div>";
}
function monGrafico(ps, series){
  var W = 520, H = 170, E = 36, B = 22, vals = [];
  series.forEach(function(s){ s.v.forEach(function(x){ if(x !== null && x !== undefined && isFinite(x)) vals.push(x); }); });
  if(!vals.length) return '<div class="vazio-mini">Sem dados.</div>';
  var max = Math.max.apply(null, vals) || 1, n = ps.length;
  var x = function(i){ return E + i / (n - 1) * (W - E - 6); }, y = function(v){ return 6 + (1 - v / max) * (H - B - 6); };
  var marcas = [0, Math.floor(n / 3), Math.floor(2 * n / 3), n - 1].map(function(i){ return '<text x="' + x(i) + '" y="' + (H - 6) + '" class="mx">' + (MON.serieHoras > 24 ? monDataHora(ps[i].em) : monHora(ps[i].em)) + "</text>"; });
  return '<svg viewBox="0 0 ' + W + " " + H + '" class="mon-graf">' +
    [0, 0.5, 1].map(function(f){ return '<line x1="' + E + '" x2="' + W + '" y1="' + y(max * f) + '" y2="' + y(max * f) + '" class="g"/><text x="' + (E - 4) + '" y="' + (y(max * f) + 4) + '" class="my">' + monN(max * f, max < 10 ? 1 : 0) + "</text>"; }).join("") +
    series.map(function(s){
      var d = "", pen = false;
      s.v.forEach(function(v, i){ if(v === null || v === undefined || !isFinite(v)){ pen = false; return; } d += (pen ? "L" : "M") + x(i).toFixed(1) + "," + y(v).toFixed(1); pen = true; });
      return '<path d="' + d + '" style="stroke:' + s.cor + '"/>';
    }).join("") + marcas.join("") + "</svg>" +
    '<div class="mon-leg">' + series.map(function(s){ return '<span><i style="background:' + s.cor + '"></i>' + esc(s.n) + "</span>"; }).join("") + "</div>";
}

/* ---- Grafana embutido ---- */
function monGrafana(){
  var g = MON.estado && MON.estado.grafana ? MON.estado.grafana.dados : null;
  var base = (load("ctip.grafanaBase", "") || (g && g.base) || "").replace(/\/+$/, "");
  var ps = g ? g.paineis || [] : [];
  var sel = $("monGfSel"), atual = load("ctip.grafanaPainel", "");
  sel.innerHTML = ps.length ? ps.map(function(p){ return '<option value="' + esc(p.url) + '"' + (p.url === atual ? " selected" : "") + ">" + esc(p.titulo) + "</option>"; }).join("") : '<option value="">(sem lista de painéis)</option>';
  $("monGfBase").value = load("ctip.grafanaBase", "");
  $("monGfBase").placeholder = (g && g.base) || "https://endereço-do-grafana";
  var url = base && sel.value ? base + sel.value + (sel.value.indexOf("?") >= 0 ? "&" : "?") + "kiosk&theme=" + (document.documentElement.getAttribute("data-theme") === "light" ? "light" : "dark") : "";
  var aviso = $("monGfAviso"), fr = $("monGfFrame");
  if(!base){ aviso.innerHTML = "Falta o endereço do Grafana. A ponte manda a lista de painéis quando tem o token do Grafana; o endereço pode ser escrito acima."; fr.hidden = true; return; }
  if(location.protocol === "https:" && /^http:/i.test(base)){
    aviso.innerHTML = "O Grafana está em <b>http</b>, e o navegador não deixa abrir página http dentro do painel (que é https). Falta o certificado https no srv-monitoramento (pendência do monitoramento). Até lá: " +
      (url ? '<a href="' + esc(url) + '" target="_blank" rel="noopener">abrir este painel numa aba nova</a> (só na rede da empresa).' : "");
    fr.hidden = true; return;
  }
  aviso.innerHTML = 'Só abre na rede da empresa (o Grafana não está na internet). Na primeira vez em cada navegador: <a href="' + esc(base) + '/login" target="_blank" rel="noopener">abra o Grafana numa aba nova</a>, aceite o aviso de certificado (Avançado → Continuar) e entre com seu usuário; depois volte aqui. ' +
    (/\/playlists\/play\//.test(sel.value) ? "O rodízio troca de painel a cada 45 s. " : "") + '<a href="' + esc(url) + '" target="_blank" rel="noopener">abrir em tela cheia</a>';
  fr.hidden = false;
  if(fr.getAttribute("src") !== url) fr.setAttribute("src", url);
}

/* ================= rede viva: o fundo desenha os equipamentos ================= */
function monFundo(){
  if(typeof fundoRede !== "function") return;
  var u = monUnifi(), hs = monHosts(), at = monAtivos();
  if(!monRede()){ fundoRede(null); return; }
  var nos = [], gw = (u.gateways || [])[0];
  var carga = function(w){ return Math.min(1, ((w.rx || 0) + (w.tx || 0)) * 8 / 1e6 / 300); };
  nos.push({id: "gw", tipo: "gw", ok: !gw || gw.status === 1, carga: 0.6});
  (u.wans || []).forEach(function(w, i){ nos.push({id: "wan" + i, tipo: "wan", ok: w.status === 1, carga: carga(w), liga: "gw"}); });
  (u.switches || []).forEach(function(s, i){ nos.push({id: "sw" + i, tipo: "sw", ok: s.status === 1, carga: 0.4, liga: "gw"}); });
  (u.aps || []).forEach(function(a, i){ nos.push({id: "ap" + i, tipo: "ap", ok: a.status === 1, carga: Math.min(1, (a.clientes || 0) / 25), liga: (u.switches || []).length ? "sw0" : "gw"}); });
  var porGrupo = {};
  hs.forEach(function(h){ var g = (h.grupos || ["Outros"])[0]; var k = porGrupo[g] = porGrupo[g] || {ok: true, n: 0}; k.n++; if(h.problemas || h.disp === 2) k.ok = false; });
  Object.keys(porGrupo).slice(0, 8).forEach(function(g, i){ nos.push({id: "g" + i, tipo: "srv", ok: porGrupo[g].ok, carga: 0.3, liga: "gw"}); });
  fundoRede({nos: nos, alerta: at.some(function(e){ return e.severidade >= 4; })});
}

/* ================= incidente vivo ================= */
var MON_DOM = [
  {re: /internet|link|wan|vivo|sp ?link|operadora|dns|ping|lat[eê]ncia|perda/i, kw: ["internet", "rede", "lent", "caiu", "cai", "conex", "naveg", "site", "sistema", "wifi", "wi-fi", "omie", "bitrix", "teams", "reuni"]},
  {re: /telefon|sip|voip|ramal|vtcall|tronco/i, kw: ["telefon", "ramal", "ligac", "ligar", "liga", "chamada", "fone", "voip", "sip"]},
  {re: /wi-?fi|ap |u7|access point|ssid|sinal/i, kw: ["wifi", "wi-fi", "sinal", "internet", "rede", "conect", "cai"]},
  {re: /m365|e-?mail|outlook|exchange/i, kw: ["email", "e-mail", "outlook", "caixa", "envi", "receb"]}
];
function monPalavras(e){
  var t = semAcento([e.nome, e.host, e.grupos].join(" ")), kw = [];
  MON_DOM.forEach(function(d){ if(d.re.test(t)) kw = kw.concat(d.kw); });
  t.split(/[^a-z0-9]+/).forEach(function(w){ if(w.length >= 4 && ["fora", "alta", "acima", "para", "este", "horario", "normal", "sobre", "entre"].indexOf(w) < 0) kw.push(w); });
  return kw;
}
function monLigados(){ var m = {}; (MON.incidentes || []).forEach(function(i){ (i.chamados || []).forEach(function(l){ m[l.chamado] = i; }); }); return m; }
function monCandidatos(e){
  var kw = monPalavras(e), desde = new Date(e.inicio).getTime() - 30 * 60000, lig = monLigados();
  return (chamados || []).filter(function(c){ return c.origem === "bitrix" && !fechado(c) && !lig[c.id] && new Date(c.aberto).getTime() >= desde; })
    .map(function(c){ var t = semAcento([c.titulo, c.detalhes, c.categoria, c.subcategoria].join(" ")); return {c: c, pts: kw.filter(function(k){ return t.indexOf(k) !== -1; }).length}; })
    .sort(function(a, b){ return b.pts - a.pts || new Date(b.c.aberto) - new Date(a.c.aberto); });
}
var MON_DISP = "ctip.monDispensa";
function monBanner(){
  var tab = $("tab-painel"); if(!tab) return;
  var box = $("monBanner");
  var dis = load(MON_DISP, {}) || {}, inc = {}; (MON.incidentes || []).forEach(function(i){ if(!i.encerrado_em) inc[i.eventid] = i; });
  var at = monAtivos().filter(function(e){ return e.severidade >= 3 && !dis[e.eventid]; });
  var linhas = at.map(function(e){
    var i = inc[e.eventid], cand = i ? [] : monCandidatos(e).filter(function(x){ return x.pts > 0; });
    if(!i && !cand.length && e.severidade < 4) return "";
    return '<div class="mon-ban-l"><span class="mon-sev ' + SEV_COR[e.severidade] + '">' + SEV[e.severidade] + "</span><div><b>" + esc(e.nome) + "</b> · " + esc(e.host) + " · há " + monDur(e.inicio) +
      (i ? ' · <span class="tag ok">incidente com ' + (i.chamados || []).length + " chamado(s)" + (i.encerrar_auto ? ", encerra sozinho ao normalizar" : "") + "</span>"
        : (cand.length ? " · <b>" + cand.length + "</b> chamado(s) aberto(s) depois disso pode(m) ser o mesmo problema" : "")) + "</div>" +
      '<span class="mon-acoes">' + (i ? "" : '<button class="mini" type="button" data-mon-inc="' + e.eventid + '">juntar num incidente</button>') +
      '<button class="mini" type="button" data-mon-dispensa="' + e.eventid + '">dispensar</button></span></div>';
  }).filter(Boolean);
  if(!linhas.length){ if(box) box.hidden = true; return; }
  if(!box){ box = document.createElement("div"); box.id = "monBanner"; box.className = "mon-banner"; var ref = tab.querySelector(".lead") || tab.firstElementChild; ref.parentNode.insertBefore(box, ref.nextSibling); }
  box.hidden = false;
  box.innerHTML = '<div class="mon-ban-t">Monitoramento</div>' + linhas.join("");
}
function monIncidenteAbrir(eventid){
  var e = (MON.eventos || []).filter(function(x){ return String(x.eventid) === String(eventid); })[0];
  var inc = (MON.incidentes || []).filter(function(i){ return String(i.eventid) === String(eventid); })[0];
  if(!e && !inc){ toast("Problema não encontrado."); return; }
  e = e || {eventid: inc.eventid, nome: inc.nome, inicio: inc.inicio || inc.criado_em, host: "", grupos: ""};
  var cand = monCandidatos(e), ja = inc ? (inc.chamados || []).map(function(l){ return String(l.chamado); }) : [];
  var fim = (etapasLista || []).filter(function(x){ return x.semantica === "S"; })[0];
  var m = $("monModal");
  m.innerHTML = '<div class="mon-mod"><div class="i2-cab"><h3 style="margin:0">Incidente: ' + esc(e.nome) + '</h3><button class="mini" type="button" data-mon-fechar="1">fechar</button></div>' +
    '<div class="hint" style="margin:0 0 10px">Começou às ' + monHora(e.inicio) + (e.host ? " em " + esc(e.host) : "") + ". Marque os chamados que são este mesmo problema." + (ja.length ? " Já ligados: " + ja.map(function(x){ return "#" + x; }).join(", ") + "." : "") + "</div>" +
    (cand.length ? '<ul class="mon-cand">' + cand.slice(0, 40).map(function(x){
      return '<li><label><input type="checkbox" value="' + esc(x.c.id) + '"' + (x.pts > 0 ? " checked" : "") + "> <b>#" + esc(x.c.id) + " " + esc(x.c.titulo || "") + '</b> <span class="hint" style="margin:0">' + esc(x.c.solicitante || "") + " · " + monHora(x.c.aberto) + (x.pts > 0 ? " · parece o mesmo assunto" : "") + "</span></label></li>";
    }).join("") + "</ul>" : '<div class="vazio-mini">Nenhum chamado aberto desde meia hora antes do problema.</div>') +
    '<label class="mon-op"><input type="checkbox" id="monAvisar" checked> avisar agora os solicitantes no chat do Bitrix que a TI já está cuidando</label>' +
    '<label class="mon-op"><input type="checkbox" id="monAuto"' + (fim ? " checked" : " disabled") + "> encerrar os chamados sozinho quando o monitoramento normalizar (5 min estável), avisar e pedir a avaliação" + (fim ? "" : " (falta a etapa de encerramento: abra o Painel uma vez)") + "</label>" +
    '<div class="field" style="margin-top:8px"><label for="monRes">Resolução que vai nos chamados</label><textarea id="monRes" rows="2" placeholder="Em branco: Resolvido junto com o incidente &quot;' + esc(e.nome) + '&quot;."></textarea></div>' +
    '<div class="lote-topo" style="margin-top:12px"><button class="primary" type="button" id="monLigar" data-ev="' + esc(e.eventid) + '" data-nome="' + esc(e.nome) + '" data-ini="' + esc(e.inicio) + '">Juntar no incidente</button><span class="hint" id="monLigarSt" style="margin:0"></span></div></div>';
  m.hidden = false;
}

/* ================= chamado que se explica ================= */
var MCX = {id: null, seq: 0};
function monContexto(){
  var box = $("monCtx"); if(!box) return;
  var id = $("dChamado") && $("dChamado").value, c = id ? (chamados || []).filter(function(x){ return String(x.id) === String(id); })[0] : null;
  if(!c || !c.aberto || !monLigado()){ box.hidden = true; MCX.id = null; return; }
  if(MCX.id === id) return;
  MCX.id = id; var seq = ++MCX.seq;
  box.hidden = false; box.innerHTML = '<h3>O que o monitoramento viu</h3><div class="hint" style="margin:0">Procurando o que estava acontecendo às ' + monDataHora(c.aberto) + "…</div>";
  acPedir({acao: "monitor.contexto", em: c.aberto}).then(function(j){
    if(seq !== MCX.seq) return;
    var lig = monLigados()[id];
    var h = '<h3>O que o monitoramento viu na abertura <span class="hint" style="margin:0;font-weight:400">(' + monDataHora(c.aberto) + ")</span></h3>";
    if(lig) h += '<div class="mon-ctx-inc">Ligado ao incidente <b>' + esc(lig.nome) + "</b>" + (lig.encerrado_em ? " · encerrado " + monDataHora(lig.encerrado_em) : (lig.normalizou_em ? " · normalizou às " + monHora(lig.normalizou_em) : " · em andamento")) + "</div>";
    if(!j.serie && j.desde && new Date(j.desde) > new Date(c.aberto)){ box.innerHTML = h + '<div class="hint" style="margin:0">O monitoramento no painel começou em ' + monDataHora(j.desde) + "; este chamado é de antes.</div>"; return; }
    var evs = j.eventos || [];
    h += evs.length ? '<ul class="mon-lista compacta">' + evs.map(function(e){
      return '<li><span class="mon-sev ' + SEV_COR[e.severidade] + '">' + SEV[e.severidade] + "</span><div><b>" + esc(e.nome) + '</b><div class="hint" style="margin:0">' + esc(e.host) + " · desde " + monDataHora(e.inicio) +
        (e.fim ? " · normalizou " + monDataHora(e.fim) + " (" + monDur(e.inicio, e.fim) + ")" : " · ainda ativo") + "</div></div></li>";
    }).join("") + "</ul>" : '<div class="mon-ctx-ok">Nenhum problema no monitoramento nessa hora: a causa provavelmente é local (máquina, conta ou programa da pessoa).</div>';
    var s = j.serie && j.serie.dados;
    if(s){
      h += '<div class="mon-ctx-n">' + (s.wan || []).map(function(w){ return "<span><i>" + esc(w.n) + "</i>" + (w.ok === 1 ? monN(w.lat) + " ms · perda " + monN(w.perda, 1) + "%" : '<b style="color:var(--crit)">fora</b>') + "</span>"; }).join("") +
        (s.aps ? "<span><i>APs</i>" + s.aps[0] + "/" + s.aps[1] + " no ar</span>" : "") + (s.wifi !== undefined && s.wifi !== null ? "<span><i>Wi-Fi</i>" + monN(s.wifi) + " aparelhos" + (s.saude ? " · saúde " + monN(s.saude) : "") + "</span>" : "") + "</div>";
    }
    box.innerHTML = h;
  }, function(e){ if(seq === MCX.seq) box.innerHTML = '<h3>O que o monitoramento viu</h3><div class="hint" style="margin:0">Indisponível: ' + esc(e.message) + "</div>"; });
}

/* ================= saúde do PC (equipamentos de quem pediu) ================= */
function monSaudePc(it){
  if(!it || !/note|desk|comput|pc|all.?in|workstation|monitor/i.test((it.tipo || "") + " " + (it.titulo || ""))) return "";
  if(/monitor/i.test(it.tipo || "")) return "";
  if(!MON.pcs) return '<div class="mon-pc hint">Saúde do computador: lendo o monitoramento…</div>';
  var p = monPcDoEquip(it);
  if(!p) return '<div class="mon-pc hint">Saúde do computador: esta máquina não aparece no monitoramento (sem agente, ou a série do inventário não bate).</div>';
  var it2 = p.itens || {}, det = Object.keys(it2).filter(function(k){ return /disco|livre|bitlocker|uptime|ligad|rein|mem|cpu/i.test(k); }).slice(0, 5);
  return '<div class="mon-pc"><span class="mon-dot ' + (p.disp === 1 ? "ok" : (p.disp === 2 ? "fora" : "")) + '"></span><b>' + (p.disp === 1 ? "Online agora" : (p.disp === 2 ? "Agente não responde" : "Sem informação")) + "</b> · " + esc(p.nome) +
    (p.usuario ? " · usuário " + esc(p.usuario) : "") + (det.length ? " · " + det.map(function(k){ return esc(k) + " <b>" + esc(it2[k]) + "</b>"; }).join(" · ") : "") +
    ((p.problemas || []).length ? '<div class="mon-chips">' + p.problemas.map(function(x){ return '<span class="mon-chip crit">' + esc(x) + "</span>"; }).join("") + "</div>" : ' <span class="mon-chip ok">sem problemas</span>') + "</div>";
}

/* ================= modo TV =================
   Fica aberto num monitor da sala, sem ninguém mexendo. Em vez de uma tela só,
   passa várias em rodízio. Tela sem dado é PULADA em vez de aparecer vazia na
   parede, e o rodízio para sozinho quando a aba fica em segundo plano. */
var TV_PADRAO = ["rede", "chamados"];
var TV_SEG_PADRAO = 20;
var TV_TELAS = [
  {id: "rede",       nome: "Monitoramento", vale: function(){ return !!MON.estado; },                      monta: tvRede},
  {id: "chamados",   nome: "Chamados",      vale: function(){ return !!(typeof chamados !== "undefined" && chamados); }, monta: tvChamados},
  {id: "internet",   nome: "Internet",      vale: function(){ return (MON.serie || []).length > 2; },      monta: tvInternet},
  {id: "pcs",        nome: "Computadores",  vale: function(){ return !!(MON.pcs && (MON.pcs.lista || []).length); }, monta: tvPcs},
  {id: "grafana",    nome: "Grafana",       vale: function(){ return !!tvGrafanaUrl(); },                  monta: tvGrafana},
];
function tvTelaDe(id){ return TV_TELAS.filter(function(t){ return t.id === id; })[0] || null; }
function tvEscolhidas(){
  if(!MON.tvTelas){ var g = load("ctip.tvTelas", null); MON.tvTelas = (g && g.length) ? g : TV_PADRAO.slice(); }
  return MON.tvTelas.filter(tvTelaDe);
}
function tvSegundos(){ if(!MON.tvSeg) MON.tvSeg = Number(load("ctip.tvSeg", 0)) || TV_SEG_PADRAO; return MON.tvSeg; }
/* só as que têm o que mostrar; se nenhuma tiver, fica na primeira escolhida */
function tvProntas(){
  var e = tvEscolhidas(), ok = e.filter(function(id){ var t = tvTelaDe(id); return t && t.vale(); });
  return ok.length ? ok : e.slice(0, 1);
}
function monTV(liga){
  MON.tv = liga;
  document.documentElement.classList.toggle("mon-tv", liga);
  $("monTV").hidden = !liga;
  if(liga){
    MON.tvAtual = 0; MON.tvPausado = false;
    monPintarTV(); tvAndar(true);
    /* numa TV não há mouse para o hover: mostra os controles por uns segundos ao abrir */
    $("monTV").classList.add("tv-mostra");
    setTimeout(function(){ var e = $("monTV"); if(e) e.classList.remove("tv-mostra"); }, 6000);
    if(!MON.estado) monCarregar();
    if(tvEscolhidas().indexOf("internet") >= 0 && !MON.serie) monCarregarSerie(12);
    if(tvEscolhidas().indexOf("pcs") >= 0 && !MON.pcs) monCarregarPcs();
  } else {
    tvParar();
    if(document.fullscreenElement && document.exitFullscreen) document.exitFullscreen().catch(function(){});
  }
}
function tvParar(){ if(MON.tvRelogio){ clearInterval(MON.tvRelogio); MON.tvRelogio = null; } }
function tvAndar(reiniciar){
  tvParar();
  if(reiniciar) MON.tvResta = tvSegundos();
  MON.tvRelogio = setInterval(function(){
    if(!MON.tv) return tvParar();
    if(MON.tvPausado || document.hidden) return;        /* aba atrás: não gira à toa */
    MON.tvResta--;
    if(MON.tvResta <= 0){ tvPassar(1); return; }
    tvBarra();
  }, 1000);
}
function tvPassar(n){
  var l = tvProntas();
  if(l.length < 2){ MON.tvResta = tvSegundos(); monPintarTV(); return; }
  MON.tvAtual = ((MON.tvAtual + n) % l.length + l.length) % l.length;
  MON.tvResta = tvSegundos();
  monPintarTV();
}
function tvAtualId(){ var l = tvProntas(); if(MON.tvAtual >= l.length) MON.tvAtual = 0; return l[MON.tvAtual]; }
function tvBarra(){
  var el = $("tvProg"); if(!el) return;
  var pct = Math.max(0, Math.min(100, (1 - MON.tvResta / tvSegundos()) * 100));
  el.style.width = (MON.tvPausado ? 0 : pct) + "%";
}
function tvCabecalho(titulo, extra){
  var idade = monIdade();
  return '<div class="tv-topo"><b>' + esc(titulo) + "</b><span>" +
    new Date().toLocaleTimeString("pt-BR", {hour: "2-digit", minute: "2-digit"}) +
    (idade !== null && idade > 5 ? ' · <em>dados de ' + idade + " min atrás</em>" : "") +
    (extra ? " · " + extra : "") + "</span></div>";
}
function tvBig(rot, val, cor, sub){
  return '<div class="tv-b ' + (cor || "") + '"><span>' + rot + "</span><b>" + val + "</b>" + (sub ? "<i>" + sub + "</i>" : "") + "</div>";
}
/* ---- tela 1: a rede agora ----
   Numa parede, o espaço é o recurso: a ponte já manda saúde, consumo, PoE e
   usuários, e antes nada disso aparecia. */
function tvMbps(bytesPorSeg){
  if(bytesPorSeg === null || bytesPorSeg === undefined) return "—";
  var m = bytesPorSeg * 8 / 1000000;
  return m >= 100 ? Math.round(m) : m.toFixed(1).replace(".", ",");
}
function tvRede(){
  var r = monResumo(), u = r.u;
  var abertos = (typeof chamados !== "undefined" && chamados ? chamados : []).filter(function(c){ return !fechado(c); });
  var estour = typeof situacao === "function" ? abertos.filter(function(c){ try{ var sx = situacao(c); return sx && (sx.cls === "crit" || sx.cor === "crit"); }catch(e){ return false; } }).length : 0;
  var hoje = new Date(); hoje.setHours(0, 0, 0, 0);
  var novos = (typeof chamados !== "undefined" && chamados ? chamados : []).filter(function(c){ return new Date(c.aberto) >= hoje; }).length;
  var saude = u.saude_media;
  var mini = function(rot, val, cor){ return '<div class="tv-m ' + (cor || "") + '"><span>' + rot + "</span><b>" + val + "</b></div>"; };
  return tvCabecalho("TI Prospera · ao vivo") +
    '<div class="tv-grade">' +
      r.wans.map(function(w){
        var sub = w.status === 1
          ? (w.perda !== null && w.perda !== undefined ? "perda " + monN(w.perda, 1) + "% · " : "") + "↓ " + tvMbps(w.rx) + " ↑ " + tvMbps(w.tx) + " Mbps"
          : "sem resposta" + (w.velocidade ? " · " + esc(w.velocidade) : "");
        return tvBig(esc(w.nome), w.status === 1 ? monN(w.latencia) + "<small> ms</small>" : "FORA", w.status === 1 ? (w.latencia > 80 ? "warn" : "good") : "crit", sub);
      }).join("") +
      tvBig("Wi-Fi", r.aps.length ? r.apOk + "/" + r.aps.length + "<small> APs</small>" : "—", r.apOk === r.aps.length ? "good" : "crit",
        (u.wifi_total !== undefined && u.wifi_total !== null ? monN(u.wifi_total) + " aparelhos" : "")) +
      (saude !== undefined && saude !== null
        ? tvBig("Saúde da rede", monN(saude, 1) + "<small>%</small>", saude >= 95 ? "good" : (saude >= 85 ? "warn" : "crit"),
            (u.wifi_sinal_fraco ? u.wifi_sinal_fraco + " com sinal fraco" : "sinal bom em todos"))
        : tvBig("Telefonia", r.tel.length ? (r.telOk === r.tel.length ? "OK" : r.telOk + "/" + r.tel.length) : "—", !r.tel.length ? "" : (r.telOk === r.tel.length ? "good" : "crit"))) +
      tvBig("Chamados abertos", String(abertos.length), estour ? "warn" : "", novos + " novos hoje" + (estour ? " · " + estour + " fora do prazo" : "")) +
    "</div>" +
    '<div class="tv-mini">' +
      (u.lan_usuarios !== undefined && u.lan_usuarios !== null ? mini("Cabo", monN(u.lan_usuarios)) : "") +
      (u.wlan_usuarios !== undefined && u.wlan_usuarios !== null ? mini("Wi-Fi", monN(u.wlan_usuarios)) : "") +
      (u.wlan_convidados ? mini("Convidados", monN(u.wlan_convidados)) : "") +
      (u.www_latencia !== undefined && u.www_latencia !== null ? mini("Latência web", monN(u.www_latencia) + " ms", u.www_latencia > 80 ? "warn" : "good") : "") +
      (r.tel.length ? mini("Telefonia", r.telOk === r.tel.length ? "OK" : r.telOk + "/" + r.tel.length, r.telOk === r.tel.length ? "good" : "crit") : "") +
      (r.svc.length ? mini("Sistemas", r.svcOk === r.svc.length ? "OK" : r.svcOk + "/" + r.svc.length, r.svcOk === r.svc.length ? "good" : "warn") : "") +
      ((u.switches || []).length ? mini("Switches", (u.switches || []).length + ((u.poe_total_w) ? " · " + monN(u.poe_total_w, 1) + " W" : "")) : "") +
      ((u.portas_problema || []).length ? mini("Portas com erro", String((u.portas_problema || []).length), "warn") : "") +
      (u.desconexoes_24h ? mini("Quedas de Wi-Fi 24 h", monN(u.desconexoes_24h), u.desconexoes_24h > 200 ? "warn" : "") : "") +
    "</div>" +
    '<div class="tv-prob">' + (r.at.length ? r.at.slice().sort(function(a, b){ return b.severidade - a.severidade; }).slice(0, 4).map(function(e){
      return '<div class="tv-p ' + SEV_COR[e.severidade] + '"><b>' + esc(e.nome) + "</b><span>" + esc(e.host) + " · há " + monDur(e.inicio) + "</span></div>"; }).join("")
      : '<div class="tv-p good"><b>Tudo funcionando</b><span>nenhum problema ativo no monitoramento</span></div>') + "</div>";
}
/* ---- tela 2: chamados ---- */
function tvChamados(){
  var todos = (typeof chamados !== "undefined" && chamados) ? chamados : [];
  var abertos = todos.filter(function(c){ return !fechado(c); });
  var hoje = new Date(); hoje.setHours(0, 0, 0, 0);
  var novos = todos.filter(function(c){ return new Date(c.aberto) >= hoje; });
  var atraso = [], risco = [];
  abertos.forEach(function(c){
    if(typeof situacao !== "function") return;
    try{ var sx = situacao(c); if(!sx) return; if(sx.cls === "crit" || sx.cor === "crit") atraso.push(c); else if(sx.cls === "warn" || sx.cor === "warn") risco.push(c); }catch(e){}
  });
  var porPessoa = {};
  abertos.forEach(function(c){ var n = (c.responsavel || "—").split(" ")[0]; porPessoa[n] = (porPessoa[n] || 0) + 1; });
  var fila = Object.keys(porPessoa).sort(function(a, b){ return porPessoa[b] - porPessoa[a]; }).slice(0, 6);
  var lista = atraso.concat(risco).slice(0, 5);
  return tvCabecalho("Chamados · ao vivo") +
    '<div class="tv-grade">' +
      tvBig("Abertos", String(abertos.length), abertos.length ? "" : "good") +
      tvBig("Fora do prazo", String(atraso.length), atraso.length ? "crit" : "good") +
      tvBig("Vencendo", String(risco.length), risco.length ? "warn" : "good") +
      tvBig("Novos hoje", String(novos.length), "") +
    "</div>" +
    (fila.length ? '<div class="tv-fila">' + fila.map(function(n){
      return '<div class="tv-f"><b>' + esc(n) + "</b><span>" + porPessoa[n] + "</span></div>"; }).join("") + "</div>" : "") +
    '<div class="tv-prob">' + (lista.length ? lista.map(function(c){
      var cor = atraso.indexOf(c) >= 0 ? "crit" : "warn";
      return '<div class="tv-p ' + cor + '"><b>#' + esc(c.id) + " · " + esc(String(c.titulo || "").slice(0, 70)) + "</b><span>" + esc((c.responsavel || "sem responsável").split(" ")[0]) + " · aberto há " + monDur(c.aberto) + "</span></div>"; }).join("")
      : '<div class="tv-p good"><b>Nenhum chamado em atraso</b><span>tudo dentro do prazo</span></div>') + "</div>";
}
/* ---- tela 3: internet nas últimas horas ----
   Três decisões que vieram de olhar a tela na parede:
   1. Link sem história não ganha um quarto da tela. "FIBRA DEDICADA" fora há 3 h
      e "Vivo" com 2 leituras viravam cartões grandes e vazios; agora são uma
      faixa de uma linha no topo, e o espaço fica com quem tem o que mostrar.
   2. A escala vai até o percentil 95, não até o máximo. Um pico isolado de 18 ms
      num link que vive em 3 ms achatava a linha inteira contra o eixo.
   3. 180 leituras em 900 px viram serrilha a três metros de distância: os pontos
      são agrupados em ~40 colunas, com a faixa min–máx atrás da linha da média. */
function tvPerc(vals, p){
  var o = vals.filter(function(x){ return x !== null && x !== undefined; }).sort(function(a, b){ return a - b; });
  return o.length ? o[Math.min(o.length - 1, Math.floor(o.length * p))] : null;
}
function tvAgrupa(vals, alvo){
  var n = vals.length;
  if(n <= alvo) return vals.map(function(v){ return v === null || v === undefined ? null : {med: v, min: v, max: v}; });
  var tam = n / alvo, saida = [];
  for(var i = 0; i < alvo; i++){
    var a = Math.floor(i * tam), b = Math.max(Math.floor((i + 1) * tam), a + 1);
    var bl = vals.slice(a, b).filter(function(v){ return v !== null && v !== undefined; });
    saida.push(bl.length ? {med: bl.reduce(function(x, y){ return x + y; }, 0) / bl.length,
      min: Math.min.apply(null, bl), max: Math.max.apply(null, bl)} : null);
  }
  return saida;
}
function tvGrafico(vals, cor, unidade){
  var puros = vals.filter(function(x){ return x !== null && x !== undefined; });
  if(puros.length < 3) return '<div class="tv-sem">sem leitura suficiente no período</div>';
  var pico = Math.max.apply(null, puros), p95 = tvPerc(vals, 0.95);
  var teto = Math.max(p95 * 1.3, 1);
  if(pico <= teto) teto = Math.max(pico * 1.15, 1);
  var col = tvAgrupa(vals, 40), n = col.length;
  var px = function(i){ return (i / (n - 1) * 100).toFixed(2); };
  var py = function(v){ return (100 - Math.min(100, v / teto * 100)).toFixed(2); };
  var linha = "", cima = [], baixo = [], pen = false;
  col.forEach(function(c, i){
    if(!c){ pen = false; return; }
    linha += (pen ? "L" : "M") + px(i) + "," + py(c.med);
    cima.push(px(i) + "," + py(c.max)); baixo.unshift(px(i) + "," + py(c.min));
    pen = true;
  });
  var dec = function(v){ return monN(v, v < 10 ? 1 : 0); };
  return '<div class="tv-gw"><svg class="tv-g ' + (cor || "") + '" viewBox="0 0 100 100" preserveAspectRatio="none">' +
      '<line class="tv-eixo" x1="0" y1="50" x2="100" y2="50"/>' +
      (cima.length > 2 ? '<polygon class="tv-faixa" points="' + cima.concat(baixo).join(" ") + '"/>' : "") +
      '<path d="' + linha + '"/></svg>' +
      '<i class="tv-esc tv-t">' + dec(teto) + (unidade || "") + "</i>" +
      '<i class="tv-esc tv-m">' + dec(teto / 2) + "</i>" +
      (pico > teto ? '<i class="tv-pico">pico ' + dec(pico) + (unidade || "") + "</i>" : "") + "</div>";
}
function tvInternet(){
  var serie = MON.serie || [], horas = MON.serieHoras || 3;
  var nomes = [];
  serie.forEach(function(p){ ((p.dados || {}).wan || []).forEach(function(w){ if(nomes.indexOf(w.n) < 0) nomes.push(w.n); }); });
  var dados = nomes.map(function(nome){
    var lats = [], traf = [], foras = 0;
    serie.forEach(function(p){
      var w = ((p.dados || {}).wan || []).filter(function(x){ return x.n === nome; })[0];
      if(!w){ lats.push(null); return; }
      if(w.ok === 1){ lats.push(w.lat === null || w.lat === undefined ? null : w.lat); traf.push((w.rx || 0) + (w.tx || 0)); }
      else { lats.push(null); foras++; }
    });
    var bons = lats.filter(function(x){ return x !== null; });
    return {nome: nome, lats: lats, foras: foras, bons: bons.length, traf: traf,
      med: bons.length ? bons.reduce(function(a, b){ return a + b; }, 0) / bons.length : null,
      pico: traf.length ? Math.max.apply(null, traf) : 0};
  });
  /* com história própria de um lado; mudos do outro */
  var vivos = dados.filter(function(d){ return d.bons >= 10; });
  var mudos = dados.filter(function(d){ return d.bons < 10; });
  var dec = function(v){ return monN(v, v < 10 ? 1 : 0); };
  var dur = function(min){
    if(min < 60) return min + " min";
    var h = Math.floor(min / 60), m = min % 60;
    return h + " h" + (m ? " " + m + " min" : "");
  };
  var cartoes = vivos.map(function(d){
    var cor = d.med > 80 ? "warn" : "good";
    var queda = d.foras ? dur(d.foras) + " fora" : "sem queda";
    /* abaixo de 0,1 Mbps o número não diz nada e só ocupa a linha */
    var traf = d.pico * 8 / 1000000 >= 0.1 ? " · pico de tráfego " + tvMbps(d.pico) + " Mbps" : "";
    return '<div class="tv-gc"><div class="tv-gt"><b>' + esc(d.nome) + "</b>" +
      '<span>média ' + dec(d.med) + " ms · " + queda + traf + "</span></div>" +
      tvGrafico(d.lats, cor, " ms") + "</div>";
  });
  var wifi = serie.map(function(p){ var w = (p.dados || {}).wifi; return w === undefined ? null : w; });
  if(wifi.filter(function(x){ return x !== null; }).length > 2){
    cartoes.push('<div class="tv-gc"><div class="tv-gt"><b>Aparelhos no Wi-Fi</b><span>agora ' +
      monN(wifi[wifi.length - 1]) + " · pico " + monN(Math.max.apply(null, wifi.filter(function(x){ return x !== null; }))) +
      "</span></div>" + tvGrafico(wifi, "neutro", "") + "</div>");
  }
  var faixa = mudos.map(function(d){
    var fora = d.foras >= serie.length - 2;
    return '<div class="tv-mudo ' + (fora ? "crit" : "") + '"><b>' + esc(d.nome) + "</b><span>" +
      (fora ? "fora o período todo (" + dur(d.foras) + ")"
            : (d.bons ? "só " + d.bons + " leitura(s) no período" : "a ponte não leu este link")) + "</span></div>";
  }).join("");
  return tvCabecalho("Internet · últimas " + horas + " h") +
    (faixa ? '<div class="tv-mudos">' + faixa + "</div>" : "") +
    '<div class="tv-graf">' + (cartoes.length ? cartoes.join("") :
      '<div class="tv-sem">a ponte ainda não mandou leituras com história suficiente</div>') + "</div>";
}
/* ---- tela 4: computadores ---- */
function tvPcs(){
  var l = (MON.pcs && MON.pcs.lista) || [];
  var on = l.filter(function(p){ return p.disp === 1; }).length;
  var comP = l.filter(function(p){ return (p.problemas || []).length; });
  var disco = comP.filter(function(p){ return (p.problemas || []).some(function(x){ return /disco|disk|space|espaço/i.test(x); }); }).length;
  return tvCabecalho("Computadores · " + l.length + " máquinas") +
    '<div class="tv-grade">' +
      tvBig("Ligados agora", on + "<small>/" + l.length + "</small>", on ? "good" : "") +
      tvBig("Com problema", String(comP.length), comP.length ? "warn" : "good") +
      tvBig("Disco cheio", String(disco), disco ? "crit" : "good") +
    "</div>" +
    '<div class="tv-prob">' + (comP.length ? comP.slice(0, 5).map(function(p){
      return '<div class="tv-p warn"><b>' + esc(p.nome) + "</b><span>" + esc((p.problemas || [])[0] || "") + (p.usuario ? " · " + esc(p.usuario) : "") + "</span></div>"; }).join("")
      : '<div class="tv-p good"><b>Nenhum computador com alerta</b><span>todos dentro do esperado</span></div>') + "</div>";
}
/* ---- tela 5: Grafana ----
   O painel entra num iframe, e um iframe que não carrega vira um retângulo cinza
   com um ícone de página quebrada — foi o que apareceu na TV. A verificação
   antiga só olhava "http dentro de https"; o Grafana passou para https num IP
   interno, com certificado próprio, e escapou dela. Agora o alcance é testado
   de verdade antes de montar o quadro, e a falha vira um aviso que diz o que
   fazer na própria TV. */
function tvGrafanaUrl(){
  var g = MON.estado && MON.estado.grafana ? MON.estado.grafana.dados : null;
  var base = (load("ctip.grafanaBase", "") || (g && g.base) || "").replace(/\/+$/, "");
  var painel = load("ctip.grafanaPainel", "") || ((g && g.paineis && g.paineis[0]) ? g.paineis[0].url : "");
  if(!base || !painel) return "";
  return base + painel + (painel.indexOf("?") >= 0 ? "&" : "?") + "kiosk&theme=" + (document.documentElement.getAttribute("data-tema") === "claro" ? "light" : "dark");
}
function tvGrafanaBase(){
  var g = MON.estado && MON.estado.grafana ? MON.estado.grafana.dados : null;
  return (load("ctip.grafanaBase", "") || (g && g.base) || "").replace(/\/+$/, "");
}
function tvGfAviso(titulo, texto, extra){
  return tvCabecalho("Grafana") + '<div class="tv-prob"><div class="tv-p crit"><b>' + titulo + "</b><span>" + texto + "</span></div>" +
    (extra ? '<div class="tv-p"><b>O que fazer</b><span>' + extra + "</span></div>" : "") + "</div>";
}
/* fetch no-cors: resolve se o navegador consegue chegar ao servidor (mesmo sem
   poder ler a resposta), e rejeita quando o certificado é recusado ou o host
   não responde — que são justamente os dois casos do quadro cinza. */
function tvTestarGrafana(url){
  if(MON.tvGfTestando) return;
  MON.tvGfTestando = true;
  var fim = function(ok){
    MON.tvGfTestando = false; MON.tvGfOk = ok; MON.tvGfQuando = Date.now();
    if(MON.tv){ var c = $("monTVcorpo"); if(c) c.removeAttribute("data-tela"); monPintarTV(); }
  };
  fetch(url, {mode: "no-cors", cache: "no-store"}).then(function(){ fim(true); }, function(){ fim(false); });
}
function tvGrafana(){
  var url = tvGrafanaUrl(), base = tvGrafanaBase();
  if(!url) return tvGfAviso("Falta escolher o painel", "nenhum painel do Grafana foi escolhido ainda",
    "abra Monitoramento › Grafana no painel e escolha um");
  if(/^http:/i.test(url) && location.protocol === "https:")
    return tvGfAviso("O navegador não abre este painel aqui",
      "o Grafana responde em http e o PulseDesk está em https; o navegador recusa misturar os dois",
      "instalar o certificado no srv-monitoramento, ou tirar o Grafana do rodízio em Telas");
  /* o resultado vale por 5 min: se alguém aceitar o certificado na TV, volta sozinho */
  if(MON.tvGfOk !== undefined && MON.tvGfQuando && Date.now() - MON.tvGfQuando > 300000) MON.tvGfOk = undefined;
  if(MON.tvGfOk === undefined){ tvTestarGrafana(url); return tvCabecalho("Grafana") + '<div class="tv-sem">verificando o painel…</div>'; }
  if(MON.tvGfOk === false)
    return tvGfAviso("O navegador desta TV não chega no painel",
      "o Grafana usa https com certificado próprio e ainda não foi aceito neste navegador — ou o srv-monitoramento está fora",
      'abra <b>' + esc(base) + '</b> numa aba desta TV, siga em Avançado → Continuar, e volte; se nem lá abrir, o servidor é que está fora');
  return tvCabecalho("Grafana") + '<iframe class="tv-gf" src="' + esc(url) + '" referrerpolicy="no-referrer"></iframe>';
}
/* ---- pintura e controles ---- */
function monPintarTV(){
  var l = tvProntas(), id = tvAtualId(), t = tvTelaDe(id);
  var corpo = $("monTVcorpo");
  /* o iframe do Grafana não pode ser recriado a cada segundo: só troca quando a tela muda */
  if(corpo.getAttribute("data-tela") !== id || id !== "grafana"){
    corpo.innerHTML = t ? t.monta() : "";
    corpo.setAttribute("data-tela", id);
  }
  var ctl = $("tvCtl");
  if(ctl) ctl.innerHTML =
    '<div class="tv-qual">' + esc((t || {}).nome || "") + (l.length > 1 ? ' <i>' + (MON.tvAtual + 1) + "/" + l.length + "</i>" : " <i>só esta tela</i>") + "</div>" +
    '<div class="tv-pontos">' + l.map(function(x, i){
      return '<button type="button" class="tv-ponto' + (i === MON.tvAtual ? " on" : "") + '" data-tv-ir="' + i + '" title="' + esc((tvTelaDe(x) || {}).nome || x) + '"></button>'; }).join("") + "</div>" +
    '<div class="tv-barra"><i id="tvProg"></i></div>' +
    '<div class="tv-bts">' +
      '<button type="button" class="ghost" data-tv="voltar" title="Anterior (seta ←)">‹</button>' +
      '<button type="button" class="ghost" data-tv="pausar" title="Pausar ou continuar (espaço)">' + (MON.tvPausado ? "▶" : "❚❚") + "</button>" +
      '<button type="button" class="ghost" data-tv="avancar" title="Próxima (seta →)">›</button>' +
      '<button type="button" class="ghost" data-tv="config" title="Escolher as telas">Telas</button>' +
      '<button type="button" class="ghost" id="monTVsair">Sair</button>' +
    "</div>";
  tvBarra();
}
function tvConfig(){
  var m = $("monModal");
  m.innerHTML = '<div class="mon-mod"><h3 style="margin:0 0 10px">Telas do modo TV</h3>' +
    '<ul class="mon-cand">' + TV_TELAS.map(function(t){
      var marcada = tvEscolhidas().indexOf(t.id) >= 0;
      return "<li><label><input type=checkbox data-tv-tela=" + t.id + (marcada ? " checked" : "") + "> " + esc(t.nome) +
        (t.vale() ? "" : ' <span class="muted">(sem dados agora: será pulada)</span>') + "</label></li>"; }).join("") + "</ul>" +
    '<div class="mon-op"><label>Segundos em cada tela <input type="number" id="tvSeg" min="5" max="300" value="' + tvSegundos() + '" style="width:70px"></label></div>' +
    '<div style="display:flex;gap:8px;justify-content:flex-end;margin-top:12px"><button class="ghost" type="button" id="tvFechar">Fechar</button></div></div>';
  m.hidden = false;
  m.addEventListener("click", function sair(e){ if(e.target === m){ m.hidden = true; m.removeEventListener("click", sair); } });
  $("tvFechar").addEventListener("click", function(){ m.hidden = true; });
  $("tvSeg").addEventListener("change", function(){
    var v = Math.max(5, Math.min(300, Number(this.value) || TV_SEG_PADRAO));
    MON.tvSeg = v; this.value = v; save("ctip.tvSeg", v); MON.tvResta = v; monPintarTV();
  });
  Array.prototype.forEach.call(m.querySelectorAll("[data-tv-tela]"), function(c){
    c.addEventListener("change", function(){
      var id = c.getAttribute("data-tv-tela"), atuais = tvEscolhidas();
      var novas = c.checked ? atuais.concat([id]) : atuais.filter(function(x){ return x !== id; });
      if(!novas.length){ c.checked = true; return; }          /* pelo menos uma tela */
      MON.tvTelas = TV_TELAS.map(function(t){ return t.id; }).filter(function(x){ return novas.indexOf(x) >= 0; });
      save("ctip.tvTelas", MON.tvTelas);
      MON.tvAtual = 0; MON.tvResta = tvSegundos(); monPintarTV();
    });
  });
}

/* ================= montagem ================= */
(function espera(n){
  var nav = document.querySelector("nav.tabs"), ref = document.querySelector('nav.tabs button[data-tab="painel"]');
  if(!(nav && ref && typeof acPedir === "function" && typeof semAcento === "function")){ if(n < 300) setTimeout(function(){ espera(n + 1); }, 200); return; }
  if(!SERVIDOR.url) return;
  var b = document.createElement("button");
  b.setAttribute("role", "tab"); b.setAttribute("aria-selected", "false"); b.dataset.tab = "monitor"; b.textContent = "Monitoramento";
  b.title = "Monitoramento da rede, internet, telefonia e computadores";
  nav.insertBefore(b, ref.nextSibling);
  var s = document.createElement("section");
  s.id = "tab-monitor"; s.hidden = true;
  var sub = function(id, t){ return '<button type="button" class="mon-sub" data-mon-sub="' + id + '">' + t + "</button>"; };
  s.innerHTML = '<div class="mon-cab"><div><h2>Monitoramento</h2><p class="lead" style="margin:0">Internet, Wi-Fi e equipamentos da UniFi, problemas do Zabbix e os computadores, ao vivo e no tema do painel. <span id="monStatus"></span></p></div>' +
      '<button class="ghost" type="button" id="monTVbtn">Modo TV</button></div>' +
    '<div class="mon-subs">' + sub("mAgora", "Agora") + sub("mRede", "Rede (UniFi)") + sub("mPcs", "Computadores") + sub("mHist", "Histórico") + sub("mGrafana", "Grafana") + "</div>" +
    '<div class="mon-painel" id="mAgora"><div class="tile-linha mon-tiles" id="monTiles"></div>' +
      '<div class="card"><h3>Links de internet</h3><div class="mon-links" id="monLinks"></div></div>' +
      '<div class="mon-grade"><div class="card"><h3>Problemas ativos (Zabbix)</h3><div id="monProb"></div></div><div class="card"><h3>Incidentes</h3><div id="monIncs"></div>' +
        '<div class="hint">Incidente vivo: chamados ligados a um problema são encerrados juntos quando o monitoramento normaliza, e cada solicitante é avisado no Bitrix.</div></div></div>' +
      '<div class="mon-grade"><div class="card"><h3>O que a UniFi recomenda</h3><div id="monDiag"></div></div><div class="card"><h3>Normalizados nas últimas 24 h</h3><div id="monNorm"></div></div></div></div>' +
    '<div class="mon-painel" id="mRede" hidden><div class="card"><h3>Mapa da rede</h3><div id="monTopo"></div></div>' +
      '<div class="card"><h3>Equipamentos</h3><div id="monEquip"></div></div>' +
      '<div class="mon-grade"><div class="card"><h3>Wi-Fi</h3><div id="monWifi"></div></div><div class="card"><h3>Rádios dos APs</h3><div id="monRadios"></div></div></div>' +
      '<div class="mon-grade"><div class="card"><h3>Tráfego</h3><div id="monTrafego"></div></div><div class="card"><h3>Segurança e saúde</h3><div id="monSeg"></div></div></div></div>' +
    '<div class="mon-painel" id="mPcs" hidden><div class="card" style="padding:13px 16px"><div class="lote-topo" style="margin:0"><input type="text" id="monPcBusca" placeholder="Buscar computador, usuário, dono ou série" style="flex:1 1 240px">' +
      '<label class="avl-auto"><input type="checkbox" id="monPcProb"> só com problema</label><button class="ghost" type="button" id="monPcAtual">Atualizar</button></div></div><div class="card" id="mPcsCorpo"></div></div>' +
    '<div class="mon-painel" id="mHist" hidden><div class="card" style="padding:13px 16px"><div class="lote-topo" style="margin:0"><select id="monHoras"><option value="3">Últimas 3 h</option><option value="24" selected>Últimas 24 h</option><option value="168">Últimos 7 dias</option></select></div></div><div id="mHistCorpo"></div></div>' +
    '<div class="mon-painel" id="mGrafana" hidden><div class="card" style="padding:13px 16px"><div class="lote-topo" style="margin:0"><select id="monGfSel"></select>' +
      '<input type="text" id="monGfBase" placeholder="https://endereço-do-grafana" style="flex:1 1 220px" title="Endereço do Grafana neste navegador (em branco: o que a ponte manda)"></div><div class="hint" id="monGfAviso" style="margin:8px 0 0"></div></div>' +
      '<iframe id="monGfFrame" class="mon-gf" hidden referrerpolicy="no-referrer"></iframe></div>';
  ref.parentNode && $("tab-painel").parentNode.insertBefore(s, $("tab-painel").nextSibling);
  var modal = document.createElement("div"); modal.id = "monModal"; modal.className = "mon-modal"; modal.hidden = true; document.body.appendChild(modal);
  var tv = document.createElement("div"); tv.id = "monTV"; tv.hidden = true;
  tv.innerHTML = '<div id="monTVcorpo"></div><div id="tvCtl" class="tv-ctl"></div>'; document.body.appendChild(tv);

  function mostrar(){
    Array.prototype.forEach.call(document.querySelectorAll("nav.tabs button"), function(o){
      o.setAttribute("aria-selected", o === b ? "true" : "false");
      var sec = $("tab-" + o.dataset.tab); if(sec) sec.hidden = (o !== b);
    });
    var u = $("tab-usuarios"); if(u) u.hidden = true;
    monPintar(); monCarregar(); if(!MON.serie) monCarregarSerie(3);
  }
  b.addEventListener("click", mostrar);
  Array.prototype.forEach.call(document.querySelectorAll("nav.tabs button"), function(o){
    if(o === b) return;
    o.addEventListener("click", function(){ s.hidden = true; b.setAttribute("aria-selected", "false"); });
  });
  s.addEventListener("click", function(e){
    var t = e.target; if(!t.getAttribute) return;
    var v = t.getAttribute("data-mon-sub");
    if(v){ MON.sub = v; if(v === "mHist" && MON.serieHoras !== Number($("monHoras").value)) MON.serie = null; monPintar(); }
  });
  $("monHoras").addEventListener("change", function(){ MON.serie = null; MON.serieHoras = 0; monCarregarSerie(Number(this.value)); monPintar(); });
  $("monPcBusca").addEventListener("input", function(){ MON.busca = this.value; monPintar(); });
  $("monPcProb").addEventListener("change", function(){ MON.soProb = this.checked; monPintar(); });
  $("monPcAtual").addEventListener("click", function(){ monCarregarPcs(true); });
  $("monGfSel").addEventListener("change", function(){ save("ctip.grafanaPainel", this.value); monPintar(); });
  $("monGfBase").addEventListener("change", function(){ save("ctip.grafanaBase", this.value.trim()); monPintar(); });
  $("monTVbtn").addEventListener("click", function(){ monTV(true); var el = document.documentElement; if(el.requestFullscreen) el.requestFullscreen().catch(function(){}); });
  $("monTV").addEventListener("click", function(e){
    var t = e.target; if(!t || !t.getAttribute) return;
    if(t.id === "monTVsair"){ monTV(false); if(location.hash === "#tv") history.replaceState(null, "", location.pathname + location.search); return; }
    var ir = t.getAttribute("data-tv-ir");
    if(ir !== null){ MON.tvAtual = Number(ir); MON.tvResta = tvSegundos(); monPintarTV(); return; }
    var a = t.getAttribute("data-tv");
    if(a === "voltar") tvPassar(-1);
    else if(a === "avancar") tvPassar(1);
    else if(a === "pausar"){ MON.tvPausado = !MON.tvPausado; monPintarTV(); }
    else if(a === "config") tvConfig();
  });
  /* de longe, com teclado: setas passam, espaço pausa, Esc sai */
  document.addEventListener("keydown", function(e){
    if(!MON.tv || $("monModal") && !$("monModal").hidden) return;
    if(e.key === "ArrowRight"){ e.preventDefault(); tvPassar(1); }
    else if(e.key === "ArrowLeft"){ e.preventDefault(); tvPassar(-1); }
    else if(e.key === " "){ e.preventDefault(); MON.tvPausado = !MON.tvPausado; monPintarTV(); }
    else if(e.key === "Escape"){ monTV(false); }
  });
  document.addEventListener("keydown", function(e){ if(e.key === "Escape" && MON.tv) monTV(false); });

  /* ações (aba, aviso do Painel e janela do incidente) */
  document.addEventListener("click", function(e){
    var t = e.target; if(!t.getAttribute) return;
    var v;
    if((v = t.getAttribute("data-mon-inc"))) monIncidenteAbrir(v);
    if((v = t.getAttribute("data-mon-dispensa"))){ var d = load(MON_DISP, {}) || {}; d[v] = Date.now(); save(MON_DISP, d); monBanner(); }
    if((v = t.getAttribute("data-mon-abrir"))){
      e.preventDefault();
      var dt = document.querySelector('nav.tabs button[data-tab="documentar"]'); if(dt) dt.click();
      $("dChamado").value = v; carregarItem(v); window.scrollTo(0, 0);
    }
    if(t.getAttribute("data-mon-fechar") || t.id === "monModal") $("monModal").hidden = true;
    if((v = t.getAttribute("data-mon-encerrar")) || (v = t.getAttribute("data-mon-cancelar"))){
      var enc = !!t.getAttribute("data-mon-encerrar");
      if(t.getAttribute("data-certeza") !== "1"){ t.setAttribute("data-certeza", "1"); t.textContent = enc ? "confirmar encerramento" : "confirmar cancelamento"; return; }
      var fim = (etapasLista || []).filter(function(x){ return x.semantica === "S"; })[0];
      t.disabled = true;
      acPedir(enc ? {acao: "incidente.encerrar", eventid: Number(v), etapa_fim: fim ? fim.id : ""} : {acao: "incidente.cancelar", eventid: Number(v)}).then(function(j){
        toast(enc ? "Incidente encerrado: " + (j.resultado || "") : "Incidente cancelado (os chamados ficaram como estavam).");
        monCarregar(); if(enc && typeof carregarChamados === "function") carregarChamados();
      }, function(er){ t.disabled = false; toast(er.message); });
    }
    if(t.id === "monLigar"){
      var ids = Array.prototype.map.call(document.querySelectorAll("#monModal .mon-cand input:checked"), function(x){ return Number(x.value); });
      if(!ids.length){ $("monLigarSt").textContent = "Marque ao menos um chamado."; return; }
      var f = (etapasLista || []).filter(function(x){ return x.semantica === "S"; })[0];
      t.disabled = true; $("monLigarSt").textContent = "Juntando…";
      acPedir({acao: "incidente.ligar", eventid: Number(t.getAttribute("data-ev")), nome: t.getAttribute("data-nome"), inicio: t.getAttribute("data-ini"), chamados: ids,
        avisar: $("monAvisar").checked, encerrar_auto: $("monAuto").checked && !!f, etapa_fim: f ? f.id : "", resolucao: $("monRes").value}).then(function(j){
        $("monModal").hidden = true;
        toast(j.ligados + " chamado(s) no incidente" + (j.avisados ? ", " + j.avisados + " solicitante(s) avisado(s)" : "") + (j.encerrou ? ". Já tinha normalizado: " + j.encerrou.resultado : "."));
        monCarregar();
      }, function(er){ t.disabled = false; $("monLigarSt").textContent = er.message; });
    }
  });

  /* ficha: o que o monitoramento viu + saúde do PC */
  var tk = $("tkId") && $("tkId").closest(".ticket");
  if(tk){
    var cx = document.createElement("div"); cx.className = "card mon-ctx"; cx.id = "monCtx"; cx.hidden = true; cx.style.marginTop = "14px";
    tk.parentNode.insertBefore(cx, tk.nextSibling);
    setInterval(function(){ var a = document.querySelector('nav.tabs button[data-tab="documentar"]'); if(a && a.getAttribute("aria-selected") === "true") monContexto(); }, 700);
  }
  if(typeof invLinhaFicha === "function"){
    var linhaOrig = invLinhaFicha;
    invLinhaFicha = function(it){ var h = linhaOrig.apply(this, arguments); var x = monSaudePc(it); if(!x) return h; if(!MON.pcs) monCarregarPcs(); return h + x; };
  }

  if(typeof aposPainel !== "undefined" && aposPainel.push) aposPainel.push(function(){ monBanner(); });
  /* lê ao entrar e a cada minuto (com a aba do navegador visível) */
  (function vigia(k){
    if(typeof acEu !== "undefined" && acEu){ monCarregar(); setInterval(function(){ if(!document.hidden) monCarregar(); }, 60000); if(location.hash === "#tv") monTV(true); return; }
    if(k < 200) setTimeout(function(){ vigia(k + 1); }, 300);
  })(0);
  setInterval(function(){ if(MON.tv) monPintarTV(); }, 20000);

  var st = document.createElement("style");
  st.textContent = "nav.tabs button[data-tab=\"monitor\"]{--ic:url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='24' height='24' viewBox='0 0 24 24' fill='none' stroke='%23000' stroke-width='2' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='M22 12h-2.48a2 2 0 0 0-1.93 1.46l-2.35 8.36a.25.25 0 0 1-.48 0L9.24 2.18a.25.25 0 0 0-.48 0l-2.35 8.36A2 2 0 0 1 4.49 12H2'/%3E%3C/svg%3E\")}" +
    ".mon-cab{display:flex;justify-content:space-between;align-items:flex-start;gap:12px;margin-bottom:12px}.mon-cab h2{margin:0 0 4px}" +
    ".mon-subs{display:flex;gap:6px;flex-wrap:wrap;margin:0 0 14px}.mon-sub{border:1px solid var(--line);border-radius:999px;padding:6px 14px;font-size:.8rem;background:var(--surface);color:var(--fg);cursor:pointer}" +
    ".mon-sub.on{border-color:var(--accent);background:var(--accent-soft);font-weight:700}" +
    ".mon-tiles{margin:0 0 14px}.mon-tiles .tile,#monTV .tile,#tab-monitor .tile{cursor:default}.mon-tsub{display:block;font-style:normal;font-size:.68rem;color:var(--muted);margin-top:2px}" +
    ".mon-grade{display:grid;grid-template-columns:repeat(auto-fit,minmax(360px,1fr));gap:14px;align-items:start}" +
    ".mon-links{display:grid;grid-template-columns:repeat(auto-fit,minmax(260px,1fr));gap:10px}" +
    ".mon-link{border:1px solid var(--line);border-left:4px solid var(--good);border-radius:10px;padding:10px 12px;background:var(--surface)}.mon-link.fora{border-left-color:var(--crit)}" +
    ".mon-link-t{display:flex;justify-content:space-between;gap:8px}.mon-link-t span{font-size:.78rem;color:var(--muted)}.mon-link.fora .mon-link-t span{color:var(--crit);font-weight:700}" +
    ".mon-link-n{display:grid;grid-template-columns:repeat(4,1fr);gap:6px;margin-top:8px;font-size:.9rem;font-weight:700}.mon-link-n i,.mon-ctx-n i{display:block;font-style:normal;font-size:.66rem;font-weight:500;color:var(--muted);text-transform:uppercase;letter-spacing:.04em}" +
    ".mon-spark{width:100%;height:30px;margin-top:6px}.mon-spark polyline{fill:none;stroke:var(--accent);stroke-width:1.5;vector-effect:non-scaling-stroke}" +
    ".mon-lista{list-style:none;margin:0;padding:0;display:flex;flex-direction:column;gap:7px;max-height:480px;overflow:auto}" +
    ".mon-lista>li{display:flex;gap:10px;align-items:flex-start;padding:8px 10px;border:1px solid var(--line);border-radius:10px;background:var(--surface);font-size:.85rem}.mon-lista>li>div{flex:1;min-width:0}" +
    ".mon-lista.compacta>li{padding:6px 9px;font-size:.8rem}.mon-lista>li.fim{opacity:.7}" +
    ".mon-sev{flex:none;font-size:.66rem;font-weight:700;text-transform:uppercase;letter-spacing:.04em;padding:2px 7px;border-radius:999px;border:1px solid var(--line);color:var(--muted);margin-top:2px}" +
    ".mon-sev.crit{color:var(--crit);border-color:var(--crit)}.mon-sev.warn{color:var(--warn);border-color:var(--warn)}.mon-sev.good{color:var(--good);border-color:var(--good)}" +
    ".mon-acao{font-size:.78rem;color:var(--accent);margin-top:3px}.mon-acoes{display:flex;gap:4px;flex-wrap:wrap;flex:none}" +
    ".mon-chips{display:flex;gap:4px;flex-wrap:wrap;margin-top:5px}.mon-chip{font-size:.72rem;padding:1px 8px;border:1px solid var(--line);border-radius:999px;color:inherit;text-decoration:none;white-space:nowrap}" +
    ".mon-chip.ok{color:var(--good);border-color:var(--good)}.mon-chip.crit{color:var(--crit);border-color:var(--crit)}" +
    ".mon-dot{display:inline-block;width:9px;height:9px;border-radius:50%;background:var(--muted)}.mon-dot.ok{background:var(--good)}.mon-dot.fora{background:var(--crit);box-shadow:0 0 0 3px var(--crit-bg)}" +
    ".mon-t{width:100%;border-collapse:collapse;font-size:.82rem}.mon-t th,.mon-t td{padding:7px 9px;border-bottom:1px solid var(--line);text-align:left;vertical-align:top}" +
    ".mon-t th{font-size:.66rem;text-transform:uppercase;letter-spacing:.05em;color:var(--muted);font-weight:600}.mon-t td.crit{color:var(--crit);font-weight:700}" +
    "#tab-monitor h4{margin:14px 0 6px;font-size:.84rem;color:var(--muted)}.mon-lista>li>b{flex:none}" +
    ".mon-topo{width:100%;height:auto}.mon-topo line{stroke:var(--good);stroke-width:2;opacity:.55}.mon-topo line.fora{stroke:var(--crit);stroke-dasharray:6 5;opacity:.9}.mon-topo line.trac{stroke-dasharray:2 5}" +
    ".mon-topo .no circle{fill:var(--surface-2);stroke:var(--good);stroke-width:2.5}.mon-topo .no.fora circle{stroke:var(--crit);fill:var(--crit-bg)}.mon-topo .no.gw circle{stroke:var(--accent)}" +
    ".mon-topo .ic *{fill:none!important;stroke:var(--fg)!important;stroke-width:1.7!important;stroke-linecap:round;stroke-linejoin:round}.mon-topo .no.fora .ic *{stroke:var(--crit)!important}" +
    ".mon-topo .pulso{fill:none!important;stroke:var(--crit)!important;animation:monPulso 1.6s infinite;transform-box:fill-box;transform-origin:center}" +
    "@keyframes monPulso{from{transform:scale(1);opacity:.9}to{transform:scale(2.6);opacity:0}}" +
    ".mon-topo text{font-size:12px;fill:var(--fg);text-anchor:middle;font-weight:600;paint-order:stroke;stroke:var(--surface);stroke-width:4px;stroke-linejoin:round;stroke-opacity:.85}.mon-topo text.s{font-size:10.5px;fill:var(--muted);font-weight:400}" +
    ".mon-graf{width:100%;height:auto}.mon-graf path{fill:none;stroke-width:1.8}.mon-graf line.g{stroke:var(--line);stroke-dasharray:3 4}.mon-graf text{font-size:10px;fill:var(--muted)}.mon-graf .my{text-anchor:end}.mon-graf .mx{text-anchor:middle}" +
    ".mon-leg{display:flex;gap:12px;flex-wrap:wrap;font-size:.76rem;color:var(--muted)}.mon-leg i{display:inline-block;width:10px;height:10px;border-radius:2px;margin-right:5px;vertical-align:-1px}" +
    ".mon-gf{width:100%;height:78vh;border:1px solid var(--line);border-radius:10px;background:var(--surface)}" +
    ".mon-banner{margin:0 0 14px;padding:10px 14px;border:1px solid var(--crit);border-radius:12px;background:var(--crit-bg);font-size:.86rem}.mon-banner[hidden]{display:none}" +
    ".mon-ban-t{font-size:.68rem;text-transform:uppercase;letter-spacing:.08em;font-weight:700;color:var(--crit);margin-bottom:6px}" +
    ".mon-ban-l{display:flex;gap:10px;align-items:center;padding:5px 0}.mon-ban-l>div{flex:1}.mon-ban-l+.mon-ban-l{border-top:1px solid var(--line)}" +
    ".mon-modal{position:fixed;inset:0;z-index:80;background:rgba(3,8,20,.55);display:flex;align-items:flex-start;justify-content:center;padding:6vh 16px;overflow:auto}.mon-modal[hidden]{display:none}" +
    ".mon-mod{width:min(720px,100%);background:var(--bg);border:1px solid var(--line);border-radius:14px;padding:16px 18px;box-shadow:0 20px 60px rgba(0,0,0,.4)}" +
    ".mon-cand{list-style:none;margin:0 0 10px;padding:0;max-height:300px;overflow:auto;display:flex;flex-direction:column;gap:4px;font-size:.84rem}.mon-cand label{display:flex;gap:8px;align-items:baseline;cursor:pointer}" +
    ".mon-op{display:flex;gap:8px;align-items:baseline;font-size:.84rem;margin:6px 0}" +
    ".mon-ctx .mon-ctx-ok{font-size:.85rem;color:var(--good)}.mon-ctx-inc{font-size:.84rem;margin:0 0 8px;padding:6px 10px;border-radius:8px;background:var(--accent-soft)}" +
    ".mon-ctx-n{display:flex;gap:16px;flex-wrap:wrap;margin-top:10px;font-size:.85rem;font-weight:700}" +
    ".mon-pc{margin:6px 0 0;padding:6px 9px;border-radius:8px;background:var(--surface-2);font-size:.8rem}.mon-pc .mon-dot{margin-right:6px}" +
    "#monTV{position:fixed;inset:0;z-index:90;padding:28px 36px;overflow:auto;background:transparent}#monTV[hidden]{display:none}" +
    "html.mon-tv header.bar,html.mon-tv main{display:none!important}" +
    ".tv-topo{display:flex;justify-content:space-between;align-items:baseline;font-size:1.6rem;margin-bottom:22px}.tv-topo span{font-size:1.4rem;color:var(--muted)}.tv-topo em{color:var(--crit);font-style:normal}" +
    ".tv-grade{display:grid;grid-template-columns:repeat(auto-fit,minmax(260px,1fr));gap:18px}" +
    ".tv-b{padding:22px 24px;border:1px solid var(--line);border-left:6px solid var(--line);border-radius:16px;background:var(--surface)}.tv-b span{display:block;font-size:1rem;text-transform:uppercase;letter-spacing:.06em;color:var(--muted);font-weight:600}" +
    ".tv-b b{display:block;font-size:3.4rem;line-height:1.1;margin-top:6px}.tv-b b small{font-size:1.3rem;font-weight:600;color:var(--muted)}.tv-b i{display:block;font-style:normal;color:var(--muted);font-size:1rem;margin-top:4px}" +
    ".tv-b.good{border-left-color:var(--good)}.tv-b.good b{color:var(--good)}.tv-b.warn{border-left-color:var(--warn)}.tv-b.warn b{color:var(--warn)}.tv-b.crit{border-left-color:var(--crit)}.tv-b.crit b{color:var(--crit)}" +
    ".tv-prob{display:flex;flex-direction:column;gap:10px;margin-top:22px}.tv-p{padding:14px 20px;border-radius:12px;background:var(--surface);border-left:6px solid var(--line);display:flex;justify-content:space-between;gap:12px;font-size:1.3rem}" +
    ".tv-p span{color:var(--muted);font-size:1.05rem}.tv-p.crit{border-left-color:var(--crit)}.tv-p.crit b{color:var(--crit)}.tv-p.warn{border-left-color:var(--warn)}.tv-p.good{border-left-color:var(--good)}.tv-p.good b{color:var(--good)}" +
    ".mon-tv-sair{position:fixed;right:18px;bottom:14px;opacity:.35}.mon-tv-sair:hover{opacity:1}" +
    /* barra de controle do rodízio: discreta, para não roubar a tela da parede */
    ".tv-ctl{position:fixed;left:0;right:0;bottom:0;z-index:2;display:flex;align-items:center;gap:14px;padding:10px 20px;background:linear-gradient(transparent,rgba(0,0,0,.45));opacity:.55;transition:opacity .25s}" +
    "#monTV.tv-mostra .tv-ctl{opacity:1}" +
    ".tv-qual{font-size:1rem;font-weight:700;white-space:nowrap}.tv-qual i{font-style:normal;font-weight:600;color:var(--muted);margin-left:6px}" +
    "#monTVcorpo{min-height:calc(100vh - 56px);padding-bottom:56px;display:flex;flex-direction:column}" +   /* numa TV, o conteúdo ocupa a altura toda em vez de ficar amontoado em cima */
    "#monTVcorpo>.tv-prob,#monTVcorpo>.tv-graf{flex:1}" +
    "html.mon-tv .mon-modal{z-index:95}" +   /* a janela de telas precisa ficar ACIMA do modo TV (que é z-index 90) */
    ".tv-ctl:hover{opacity:1}#monTV:hover .tv-ctl{opacity:1}" +
    ".tv-pontos{display:flex;gap:7px}.tv-ponto{width:11px;height:11px;border-radius:50%;border:1px solid var(--muted);background:transparent;padding:0;cursor:pointer}" +
    ".tv-ponto.on{background:var(--accent);border-color:var(--accent)}" +
    ".tv-barra{flex:1;height:3px;border-radius:2px;background:var(--surface-2);overflow:hidden}.tv-barra i{display:block;height:100%;width:0;background:var(--accent);transition:width 1s linear}" +
    ".tv-bts{display:flex;gap:6px}.tv-bts button{font-size:.95rem;padding:4px 11px}" +
    /* telas novas */
    ".tv-fila{display:flex;gap:12px;flex-wrap:wrap;margin-top:18px}" +
    ".tv-mini{display:flex;gap:10px;flex-wrap:wrap;margin-top:14px}" +
    ".tv-m{flex:1 1 150px;padding:10px 14px;border:1px solid var(--line);border-radius:11px;background:var(--surface);display:flex;justify-content:space-between;align-items:baseline;gap:10px}" +
    ".tv-m span{font-size:.95rem;color:var(--muted);text-transform:uppercase;letter-spacing:.04em}.tv-m b{font-size:1.5rem;white-space:nowrap}" +
    ".tv-m.good b{color:var(--good)}.tv-m.warn b{color:var(--warn)}.tv-m.crit b{color:var(--crit)}" +
    ".tv-gr{margin-top:auto;padding-top:8px;font-size:1rem;color:var(--muted)}" +
    ".tv-sem{flex:1;display:flex;align-items:center;justify-content:center;color:var(--muted);font-size:1.15rem;text-align:center}" +
    ".tv-f{flex:1 1 130px;padding:12px 16px;border:1px solid var(--line);border-radius:12px;background:var(--surface);display:flex;justify-content:space-between;align-items:baseline}" +
    ".tv-f b{font-size:1.2rem}.tv-f span{font-size:1.8rem;font-weight:700;color:var(--accent)}" +
    ".tv-graf{display:grid;grid-template-columns:repeat(auto-fit,minmax(420px,1fr));grid-auto-rows:1fr;gap:18px}" +
    ".tv-mudos{display:flex;gap:10px;flex-wrap:wrap;margin-bottom:16px}" +
    ".tv-mudo{flex:1 1 260px;padding:10px 16px;border:1px solid var(--line);border-left:5px solid var(--muted);border-radius:11px;background:var(--surface);display:flex;justify-content:space-between;align-items:baseline;gap:12px}" +
    ".tv-mudo.crit{border-left-color:var(--crit)}.tv-mudo.crit b{color:var(--crit)}" +
    ".tv-mudo b{font-size:1.15rem;white-space:nowrap}.tv-mudo span{font-size:.95rem;color:var(--muted);text-align:right}" +
    ".tv-gc{padding:16px 22px;border:1px solid var(--line);border-radius:16px;background:var(--surface);display:flex;flex-direction:column;min-height:0;overflow:hidden}" +
    ".tv-gt{margin-bottom:12px;flex:none}.tv-gt b{display:block;font-size:1.45rem;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}" +
    ".tv-gt span{display:block;color:var(--muted);font-size:1.05rem;margin-top:3px}" +
    ".tv-gw{position:relative;flex:1;min-height:140px;margin-left:54px;border-left:1px solid var(--line);border-bottom:1px solid var(--line)}" +
    ".tv-g{position:absolute;inset:0;width:100%;height:100%;display:block}" +
    ".tv-g path{fill:none;stroke:var(--muted);stroke-width:2.4;vector-effect:non-scaling-stroke;stroke-linejoin:round}" +
    ".tv-g .tv-faixa{fill:var(--muted);opacity:.13;stroke:none}.tv-g .tv-eixo{stroke:var(--line);stroke-width:1;vector-effect:non-scaling-stroke;stroke-dasharray:4 5}" +
    ".tv-g.good path{stroke:var(--good)}.tv-g.good .tv-faixa{fill:var(--good)}" +
    ".tv-g.warn path{stroke:var(--warn)}.tv-g.warn .tv-faixa{fill:var(--warn)}" +
    ".tv-g.neutro path{stroke:var(--accent)}.tv-g.neutro .tv-faixa{fill:var(--accent)}" +
    ".tv-esc{position:absolute;left:-54px;width:46px;text-align:right;font-style:normal;font-size:.95rem;color:var(--muted);line-height:1}" +
    ".tv-esc.tv-t{top:-6px}.tv-esc.tv-m{top:calc(50% - 6px)}" +
    ".tv-gw:after{content:\"0\";position:absolute;left:-54px;bottom:-7px;width:46px;text-align:right;font-size:.95rem;color:var(--muted);line-height:1}" +
    ".tv-pico{position:absolute;right:4px;top:-7px;font-style:normal;font-size:.95rem;color:var(--warn)}" +
    ".tv-gf{width:100%;height:calc(100vh - 150px);border:0;border-radius:14px;background:var(--surface)}" +
    "@media (min-width:1400px){.tv-topo{font-size:2rem}.tv-b{padding:28px 30px}.tv-b b{font-size:4.4rem}.tv-b span{font-size:1.15rem}" +
    ".tv-p{padding:18px 24px}.tv-p b{font-size:1.5rem}.tv-p span{font-size:1.2rem}.tv-f{padding:16px 22px}.tv-f b{font-size:1.4rem}.tv-f span{font-size:2.2rem}}" +
    "@media (max-width:999px){.mon-cab{flex-direction:column}.mon-grade{grid-template-columns:1fr}.mon-link-n{grid-template-columns:repeat(2,1fr)}#monTV{padding:16px}.tv-b b{font-size:2.4rem}}";
  document.head.appendChild(st);
})(0);
