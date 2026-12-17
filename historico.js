"use strict";
/* ---------------- histórico do período carregado ----------------
   O resto do dashboard responde "como está a fila agora" e por isso olha só o
   que está aberto. Este bloco responde outra pergunta — "como foi o período" —
   e portanto conta TUDO que foi carregado, fechado inclusive, sem passar pelos
   filtros da tela. Misturar as duas leituras numa só foi o que me fez separar.

   Só aparece quando a carga trouxe mais que os recentes: com 300 chamados de
   três meses, um gráfico "por mês" diria mais sobre o limite da carga do que
   sobre o ano. */
var MESES_CURTO = ["jan","fev","mar","abr","mai","jun","jul","ago","set","out","nov","dez"];
/* mesmo desenho dos contadores do painel, sem o clique: aqui é leitura, não filtro */
function histKpi(rotulo, valor, cor){
  return '<div class="tile-grupo"><div class="tile-linha"><div class="tile ' + (cor || "") + '">' +
    "<span>" + esc(rotulo) + "</span><b>" + esc(valor) + "</b></div></div></div>";
}
function histBarras(alvoId, pares, vazio){
  var alvo = $(alvoId); if(!alvo) return;
  if(!pares.length){ alvo.innerHTML = '<div class="vazio-mini">' + vazio + "</div>"; return; }
  var maior = pares.reduce(function(m, p){ return Math.max(m, p[1]); }, 0) || 1;
  alvo.innerHTML = pares.map(function(p){
    return '<div class="hist-mes' + (p[1] === maior && maior > 0 ? " pico" : "") + '"><b>' + esc(p[0]) + "</b>" +
      '<div class="hist-bar"><i style="width:' + Math.round(p[1] / maior * 100) + '%"></i></div>' +
      "<span>" + p[1] + "</span></div>";
  }).join("");
}
function renderHistorico(){
  var bloco = $("blocoHistorico"); if(!bloco) return;
  var modo = typeof periodoAtual === "function" ? periodoAtual() : "recentes";
  if(modo === "recentes" || !chamados.length){ bloco.hidden = true; return; }
  bloco.hidden = false;
  if($("histPeriodo")) $("histPeriodo").textContent = "· " + periodoRotulo().toLowerCase() + " · " + chamados.length + " chamados";

  var abertos = chamados.filter(function(c){ return !fechado(c); }).length;
  var fechados = chamados.length - abertos;
  /* tempo até a conclusão: só dos que fecharam, e em horas úteis, a mesma régua do SLA */
  var tempos = chamados.filter(function(c){ return fechado(c) && c.movido; })
    .map(function(c){ return horasUteis(new Date(c.aberto), new Date(c.movido)); })
    .filter(function(h){ return isFinite(h) && h >= 0; });
  var medio = tempos.length ? tempos.reduce(function(a, b){ return a + b; }, 0) / tempos.length : null;
  var noPrazo = chamados.filter(function(c){ var s = situacao(c); return s.limite && s.gasto <= s.limite; }).length;
  var comPrazo = chamados.filter(function(c){ return situacao(c).limite; }).length;

  if($("histKpis")) $("histKpis").innerHTML =
    histKpi("Chamados no período", chamados.length) +
    histKpi("Concluídos", fechados) +
    histKpi("Ainda abertos", abertos, abertos ? "warn" : "ok") +
    (medio !== null ? histKpi("Média até concluir", medio.toFixed(1).replace(".", ",") + " h úteis") : "") +
    (comPrazo ? histKpi("Dentro do prazo", Math.round(noPrazo * 100 / comPrazo) + "%",
      noPrazo * 100 / comPrazo >= 90 ? "ok" : (noPrazo * 100 / comPrazo >= 75 ? "warn" : "crit")) : "");

  /* por mês, na ordem do calendário e sem buraco no meio */
  var porMes = {};
  chamados.forEach(function(c){
    var d = String(c.aberto || "").slice(0, 7);
    if(/^\d{4}-\d{2}$/.test(d)) porMes[d] = (porMes[d] || 0) + 1;
  });
  var chaves = Object.keys(porMes).sort();
  var meses = [];
  if(chaves.length){
    var ini = chaves[0], fim = chaves[chaves.length - 1];
    var a = Number(ini.slice(0, 4)), m = Number(ini.slice(5, 7));
    while(true){
      var k = a + "-" + String(m).padStart(2, "0");
      meses.push([MESES_CURTO[m - 1] + "/" + String(a).slice(2), porMes[k] || 0]);
      if(k === fim || meses.length > 36) break;
      m++; if(m > 12){ m = 1; a++; }
    }
  }
  histBarras("histMeses", meses, "Sem datas de abertura legíveis.");

  var conta = function(fn){
    var m = {};
    chamados.forEach(function(c){ var k = fn(c) || "— sem —"; m[k] = (m[k] || 0) + 1; });
    return Object.keys(m).map(function(k){ return [k, m[k]]; })
      .sort(function(x, y){ return y[1] - x[1]; }).slice(0, 10);
  };
  histBarras("histCategorias", conta(function(c){ return c.categoria; }), "Sem categoria preenchida.");
  histBarras("histPessoas", conta(function(c){ return labelUsuario(c.responsavelId); }), "Sem responsável.");

  if($("histNota")) $("histNota").textContent =
    "Conta tudo que foi carregado, concluídos inclusive, e não segue os filtros da tela — " +
    "os filtros valem para a lista e para o resto do dashboard. Para levar para planilha, use Exportar CSV.";
}
aposPainel.push(renderHistorico);
