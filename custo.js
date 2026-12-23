"use strict";
/* Prospera PulseDesk v77 — custo da parada (dashboard)

   Pergunta que o relatório não respondia: quanto a empresa perdeu quando a
   rede caiu, e quanto a redundância evitou. A regra, para poder ser conferida:

     horas-pessoa perdidas = minutos SEM NENHUM link de internet ativo
                             × pessoas conectadas naquele momento

   - "Link ativo" é o que funcionou pelo menos uma vez no período: um link que
     ficou fora o tempo todo (hoje, a FIBRA DEDICADA) não conta como queda, senão
     o painel mostraria "fora" 100% do tempo.
   - Um link caído com outro segurando é CONTINGÊNCIA: não custa horas, mas
     aparece, porque mostra quanto a redundância trabalhou.
   - Access point fora pesa só a fração dos APs que caiu (estimativa: o painel
     não sabe quem estava em qual AP).
   - Intervalo sem ponto por mais de 45 min fica de fora (não se sabe o que
     houve) e é dito na nota.
   Fonte: a série do monitoramento (ponte do servidor), últimos 7 dias. */
(function(){
  if(window.custoIniciado) return;
  window.custoIniciado = true;
  if(typeof aposPainel === "undefined" || !$("blocoHistorico")) return;

  var CU = {serie: null, em: 0, carregando: false, erro: ""};
  var BURACO_MIN = 45, PASSO_MAX_MIN = 30;

  function custoCalcular(pontos){
    var ps = (pontos || []).filter(function(p){ return p && p.em && p.dados; })
      .slice().sort(function(a, b){ return new Date(a.em) - new Date(b.em); });
    var r = {pontos: ps.length, minSem: 0, minContingencia: 0, minAp: 0, horasPessoa: 0, horasPessoaAp: 0, minDesconhecido: 0,
             ignorados: [], quedas: [], passoMedio: 0, de: ps.length ? ps[0].em : null, ate: ps.length ? ps[ps.length - 1].em : null, pessoasMediana: 0};
    if(ps.length < 2) return r;
    /* links que funcionaram em algum momento */
    var visto = {}, nomes = {};
    ps.forEach(function(p){ (p.dados.wan || []).forEach(function(w){ nomes[w.n] = 1; if(w.ok === 1) visto[w.n] = 1; }); });
    r.ignorados = Object.keys(nomes).filter(function(n){ return !visto[n]; });
    var cli = ps.map(function(p){ return Number(p.dados.clientes) || 0; }).filter(function(x){ return x > 0; }).sort(function(a, b){ return a - b; });
    r.pessoasMediana = cli.length ? cli[Math.floor(cli.length / 2)] : 0;
    var somaPasso = 0, nPasso = 0, queda = null;
    for(var i = 0; i < ps.length - 1; i++){
      var p = ps[i], gap = (new Date(ps[i + 1].em) - new Date(p.em)) / 60000;
      if(!(gap > 0)) continue;
      if(gap > BURACO_MIN){ r.minDesconhecido += gap; if(queda){ r.quedas.push(queda); queda = null; } continue; }
      var dt = Math.min(gap, PASSO_MAX_MIN); somaPasso += gap; nPasso++;
      var ativos = (p.dados.wan || []).filter(function(w){ return visto[w.n]; });
      var fora = ativos.filter(function(w){ return w.ok !== 1; }).length;
      var pessoas = Number(p.dados.clientes) || r.pessoasMediana;
      if(ativos.length && fora === ativos.length){
        r.minSem += dt; r.horasPessoa += dt / 60 * pessoas;
        if(!queda) queda = {inicio: p.em, min: 0, pessoas: 0};
        queda.min += dt; queda.pessoas = Math.max(queda.pessoas, pessoas);
      } else {
        if(queda){ r.quedas.push(queda); queda = null; }
        if(fora > 0) r.minContingencia += dt;
      }
      var aps = p.dados.aps;
      if(Array.isArray(aps) && aps[1] > 0 && aps[0] < aps[1]){
        r.minAp += dt; r.horasPessoaAp += dt / 60 * pessoas * (aps[1] - aps[0]) / aps[1];
      }
    }
    if(queda) r.quedas.push(queda);
    r.passoMedio = nPasso ? somaPasso / nPasso : 0;
    return r;
  }
  window.custoCalcular = custoCalcular;   /* para os testes */

  function fmtMin(m){
    m = Math.round(m);
    if(m < 60) return m + " min";
    var h = Math.floor(m / 60), r = m % 60;
    return h + " h" + (r ? " " + r + " min" : "");
  }
  function fmtH(h){ return h < 0.05 ? "0 h" : (h < 10 ? h.toFixed(1).replace(".", ",") : Math.round(h)) + " h"; }
  function fmtData(iso){ var d = new Date(iso); return ("0" + d.getDate()).slice(-2) + "/" + ("0" + (d.getMonth() + 1)).slice(-2) + " " + ("0" + d.getHours()).slice(-2) + ":" + ("0" + d.getMinutes()).slice(-2); }

  /* cartão próprio, logo depois do histórico do período */
  var card = document.createElement("div");
  card.className = "card"; card.id = "blocoCusto";
  card.innerHTML = '<h3>Custo da parada <span class="hint" id="custoPeriodo" style="margin:0;font-weight:400"></span></h3>' +
    '<div class="kpis" id="custoKpis"></div><div id="custoQuedas"></div><p class="hint" id="custoNota" style="margin:10px 0 0"></p>';
  $("blocoHistorico").parentNode.insertBefore(card, $("blocoHistorico").nextSibling);

  function carregar(){
    if(CU.carregando || (CU.serie && Date.now() - CU.em < 600000)) return;
    if(typeof acPedir !== "function") return;
    CU.carregando = true;
    acPedir({acao: "monitor.serie", horas: 168}).then(function(j){
      CU.serie = j.pontos || []; CU.em = Date.now(); CU.erro = "";
    }, function(e){ CU.erro = String(e && e.message || e); }).then(function(){ CU.carregando = false; pintar(); });
  }

  function pintar(){
    var kp = $("custoKpis"); if(!kp) return;
    if(!CU.serie){
      kp.innerHTML = '<div class="vazio-mini">' + (CU.erro ? "Não consegui ler o monitoramento: " + esc(CU.erro) : "Lendo o monitoramento…") + "</div>";
      $("custoQuedas").innerHTML = ""; $("custoNota").textContent = ""; carregar(); return;
    }
    var r = custoCalcular(CU.serie);
    if(r.pontos < 2){
      kp.innerHTML = '<div class="vazio-mini">O monitoramento ainda não mandou histórico suficiente.</div>';
      $("custoQuedas").innerHTML = ""; $("custoNota").textContent = ""; return;
    }
    var dias = Math.max(1, Math.round((new Date(r.ate) - new Date(r.de)) / 86400000));
    $("custoPeriodo").textContent = "· últimos " + dias + " dia" + (dias > 1 ? "s" : "") + " · regra: minutos sem internet × pessoas conectadas";
    var k = typeof histKpi === "function" ? histKpi : function(a, b){ return "<div><span>" + esc(a) + "</span> <b>" + esc(b) + "</b></div>"; };
    kp.innerHTML = k("Sem internet", fmtMin(r.minSem), r.minSem > 0 ? "crit" : "good") +
      k("Horas-pessoa perdidas", fmtH(r.horasPessoa), r.horasPessoa > 0 ? "crit" : "good") +
      k("Em contingência (um link segurou)", fmtMin(r.minContingencia), r.minContingencia > 0 ? "warn" : "") +
      k("Access point fora", fmtMin(r.minAp) + (r.horasPessoaAp >= 0.05 ? " · ~" + fmtH(r.horasPessoaAp) : ""), r.minAp > 0 ? "warn" : "");
    $("custoQuedas").innerHTML = r.quedas.length ? '<div class="bloco" style="margin-top:8px"><h3>Quedas sem internet</h3>' +
      r.quedas.slice(-8).reverse().map(function(q){
        return '<div style="display:flex;gap:14px;align-items:baseline;padding:5px 0;border-top:1px solid var(--line,rgba(255,255,255,.08))">' +
          '<b style="min-width:92px">' + esc(fmtData(q.inicio)) + "</b><span>" + esc(fmtMin(q.min)) + " sem internet · até " + q.pessoas +
          " pessoas conectadas · <b>" + esc(fmtH(q.min / 60 * q.pessoas)) + "</b> perdidas</span></div>";
      }).join("") + "</div>" : "";
    var nota = [];
    if(!r.quedas.length) nota.push("Nenhuma queda total de internet no período" + (r.minContingencia > 0 ? ": a redundância segurou " + fmtMin(r.minContingencia) + " com um link fora." : "."));
    nota.push("Pessoas conectadas: mediana de " + r.pessoasMediana + ".");
    if(r.ignorados.length) nota.push("Fora da conta por não terem funcionado nenhuma vez no período: " + r.ignorados.join(", ") + ".");
    if(r.minDesconhecido >= 60) nota.push("Sem dado do monitoramento por " + fmtMin(r.minDesconhecido) + " (não entra na conta).");
    nota.push("Um ponto a cada ~" + Math.round(r.passoMedio) + " min: quedas mais curtas que isso podem não aparecer.");
    $("custoNota").textContent = nota.join(" ");
  }

  aposPainel.push(pintar);
  pintar();
})();
