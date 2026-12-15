"use strict";
/* ---------------- v57: avaliação automática e aba Avaliações ----------------
   1. Ao encerrar um chamado pela ficha, o servidor manda sozinho, no chat do
      Bitrix, o pedido de avaliação para o solicitante do chamado (o que está no
      Bitrix, não o que a página acha). Um pedido por chamado; solicitante
      padrão "Atendimento e Suporte" e o próprio técnico ficam de fora. Pode ser
      desligado neste navegador na aba Avaliações.
   2. A avaliação tem duas perguntas: NPS (0 a 10, recomendaria a TI?) e a nota
      do chamado (1 a 5), mais comentário. Fica guardada no servidor.
   3. Aba Avaliações: NPS, satisfação, taxa de resposta, mês a mês, por técnico
      e por categoria; notas baixas para tratar (com registro do que foi feito);
      pedidos que o Bitrix recusou ou sem resposta (lembrar); e chamados
      encerrados sem pedido (fechados direto no portal, por exemplo). */

var AVL = {linhas: null, carregando: false, erro: "", periodo: "90", tecnico: "", verTratados: false, abertoTratar: null, auto: "ctip.avAuto"};
function avlLigado(){ return !!(SERVIDOR && SERVIDOR.url && typeof acPedir === "function"); }
function avlAuto(){ return load(AVL.auto, "sim") !== "nao"; }
function avlChamado(id){ var r = null; (chamados || []).forEach(function(c){ if(String(c.id) === String(id)) r = c; }); return r; }
function avlTecnico(a){
  if(a.tecnico_nome) return a.tecnico_nome;
  if(a.tecnico_id && typeof labelUsuario === "function" && labelUsuario(a.tecnico_id)) return labelUsuario(a.tecnico_id);
  var c = avlChamado(a.chamado);
  return c && typeof labelUsuario === "function" ? (labelUsuario(c.responsavelId) || "—") : "—";
}
function avlCategoria(a){
  if(a.categoria) return a.categoria;
  var c = avlChamado(a.chamado);
  return c && c.categoria ? c.categoria : "sem categoria";
}
function avlBaixa(a){ return a.respondido_em && ((a.nps !== null && a.nps !== undefined && a.nps <= 6) || (a.nota && a.nota <= 3)); }
function avlNum(x, casas){ return Number(x).toLocaleString("pt-BR", {minimumFractionDigits: casas || 0, maximumFractionDigits: casas || 0}); }
function avlDataHora(iso){
  var d = new Date(iso); if(isNaN(d.getTime())) return "";
  return ("0" + d.getDate()).slice(-2) + "/" + ("0" + (d.getMonth() + 1)).slice(-2) + "/" + d.getFullYear() + " " + ("0" + d.getHours()).slice(-2) + ":" + ("0" + d.getMinutes()).slice(-2);
}
function avlData(iso){ return avlDataHora(iso).slice(0, 10); }

/* NPS, média e taxa de um grupo de pedidos */
function avlConta(l){
  var resp = l.filter(function(a){ return a.respondido_em; });
  var comNps = resp.filter(function(a){ return a.nps !== null && a.nps !== undefined; });
  var pro = comNps.filter(function(a){ return a.nps >= 9; }).length, det = comNps.filter(function(a){ return a.nps <= 6; }).length;
  var comNota = resp.filter(function(a){ return a.nota; });
  var soma = 0; comNota.forEach(function(a){ soma += a.nota; });
  var enviados = l.filter(function(a){ return a.enviado_em || a.respondido_em || !a.envio_erro; }).length;
  return {pedidos: l.length, enviados: enviados, respostas: resp.length, nNps: comNps.length, pro: pro, neu: comNps.length - pro - det, det: det,
    nps: comNps.length ? Math.round((pro - det) / comNps.length * 100) : null, media: comNota.length ? soma / comNota.length : null,
    taxa: enviados ? resp.length / enviados : null, baixas: resp.filter(avlBaixa).filter(function(a){ return !a.tratado_em; }).length};
}
function avlCorNps(n){ return n === null ? "" : (n >= 50 ? "good" : (n >= 0 ? "warn" : "crit")); }
function avlCorMedia(m){ return m === null ? "" : (m >= 4.3 ? "good" : (m >= 3.5 ? "warn" : "crit")); }

/* período escolhido */
function avlDesde(){
  var h = new Date(), p = AVL.periodo;
  if(p === "mes") return new Date(h.getFullYear(), h.getMonth(), 1).getTime();
  if(p === "mesant") return new Date(h.getFullYear(), h.getMonth() - 1, 1).getTime();
  if(p === "tudo") return 0;
  return Date.now() - Number(p) * 86400000;
}
function avlAte(){ var h = new Date(); return AVL.periodo === "mesant" ? new Date(h.getFullYear(), h.getMonth(), 1).getTime() : Infinity; }
function avlNoPeriodo(a){ var t = new Date(a.pedido_em).getTime(); return t >= avlDesde() && t < avlAte(); }
function avlFiltradas(){
  return (AVL.linhas || []).filter(function(a){ return avlNoPeriodo(a) && (!AVL.tecnico || avlTecnico(a) === AVL.tecnico); });
}

function avlCarregar(){
  if(!avlLigado() || AVL.carregando) return;
  AVL.carregando = true;
  if($("avlStatus")) $("avlStatus").textContent = "Lendo as avaliações…";
  acPedir({acao: "avaliacao.listar"}).then(function(j){
    AVL.linhas = j.linhas || []; AVL.erro = "";
    if(typeof AV !== "undefined"){ AV.linhas = AVL.linhas; AV.quando = Date.now(); }
  }, function(e){ AVL.erro = e.message; }).then(function(){ AVL.carregando = false; avlPintar(); });
}

/* ---------- desenho da aba ---------- */
function avlPintar(){
  var s = $("tab-avaliacoes"); if(!s || s.hidden) return;
  $("avlStatus").textContent = AVL.erro ? "Não consegui ler as avaliações: " + AVL.erro : (AVL.linhas ? AVL.linhas.length + " pedidos guardados no total." : "Lendo as avaliações…");
  if(!AVL.linhas) return;
  var tecs = {}; AVL.linhas.forEach(function(a){ tecs[avlTecnico(a)] = 1; });
  var sel = $("avlTecnico"), atual = AVL.tecnico;
  sel.innerHTML = '<option value="">Todos os técnicos</option>' + Object.keys(tecs).filter(function(t){ return t !== "—"; }).sort().map(function(t){
    return '<option value="' + esc(t) + '"' + (t === atual ? " selected" : "") + ">" + esc(t) + "</option>"; }).join("");
  var l = avlFiltradas(), k = avlConta(l);
  /* números */
  var tile = function(rot, val, cor, tit){ return '<div class="tile ' + (cor || "") + (val === "—" ? " zero" : "") + '"' + (tit ? ' title="' + esc(tit) + '"' : "") + "><span>" + rot + "</span><b>" + val + "</b></div>"; };
  $("avlKpis").innerHTML =
    tile("NPS", k.nps === null ? "—" : (k.nps > 0 ? "+" : "") + k.nps, avlCorNps(k.nps), "% de promotores (9 e 10) menos % de detratores (0 a 6). Vai de -100 a +100.") +
    tile("Promotores", k.nNps ? Math.round(k.pro / k.nNps * 100) + "%" : "—", "good", k.pro + " de " + k.nNps + " deram 9 ou 10") +
    tile("Neutros", k.nNps ? Math.round(k.neu / k.nNps * 100) + "%" : "—", "", k.neu + " deram 7 ou 8") +
    tile("Detratores", k.nNps ? Math.round(k.det / k.nNps * 100) + "%" : "—", k.det ? "crit" : "", k.det + " deram de 0 a 6") +
    tile("Satisfação (1 a 5)", k.media === null ? "—" : avlNum(k.media, 1), avlCorMedia(k.media), "Média da nota dada ao chamado") +
    tile("Taxa de resposta", k.taxa === null ? "—" : Math.round(k.taxa * 100) + "%", k.taxa === null ? "" : (k.taxa >= 0.4 ? "good" : "warn"), k.respostas + " responderam de " + k.enviados + " pedidos") +
    tile("Pedidos", k.pedidos ? String(k.pedidos) : "—", "", "Avaliações pedidas no período") +
    tile("Para tratar", String(k.baixas), k.baixas ? "crit" : "good", "Notas baixas (NPS até 6 ou nota até 3) ainda sem tratamento");
  avlPintarMeses();
  $("avlTec").innerHTML = avlTabela(l, avlTecnico, "Técnico");
  $("avlCat").innerHTML = avlTabela(l, avlCategoria, "Categoria");
  avlPintarTratar(l);
  avlPintarRespostas(l);
  avlPintarPendentes();
  avlPintarSemPedido();
}
function avlTabela(l, chave, titulo){
  var g = {}; l.forEach(function(a){ var c = chave(a); (g[c] = g[c] || []).push(a); });
  var ks = Object.keys(g).sort(function(a, b){ return g[b].length - g[a].length; });
  if(!ks.length) return '<div class="vazio-mini">Nada no período.</div>';
  return '<div class="tablewrap"><table class="avl-t"><thead><tr><th>' + titulo + "</th><th>Pedidos</th><th>Respostas</th><th>NPS</th><th>Nota 1–5</th><th>Baixas</th></tr></thead><tbody>" +
    ks.map(function(c){ var k = avlConta(g[c]);
      return "<tr><td>" + esc(c) + "</td><td>" + k.pedidos + "</td><td>" + k.respostas + (k.taxa !== null ? ' <span class="hint" style="margin:0">(' + Math.round(k.taxa * 100) + "%)</span>" : "") + "</td>" +
        '<td class="avl-' + avlCorNps(k.nps) + '">' + (k.nps === null ? "—" : (k.nps > 0 ? "+" : "") + k.nps) + "</td>" +
        '<td class="avl-' + avlCorMedia(k.media) + '">' + (k.media === null ? "—" : avlNum(k.media, 1)) + "</td><td>" + (k.baixas || "—") + "</td></tr>";
    }).join("") + "</tbody></table></div>";
}
/* mês a mês: últimos 12 meses (o filtro de técnico vale; o de período não) */
function avlPintarMeses(){
  var h = new Date(), meses = [];
  for(var i = 11; i >= 0; i--){ var d = new Date(h.getFullYear(), h.getMonth() - i, 1); meses.push({ano: d.getFullYear(), mes: d.getMonth(), l: []}); }
  (AVL.linhas || []).forEach(function(a){
    if(AVL.tecnico && avlTecnico(a) !== AVL.tecnico) return;
    var d = new Date(a.pedido_em);
    meses.forEach(function(m){ if(m.ano === d.getFullYear() && m.mes === d.getMonth()) m.l.push(a); });
  });
  var nomes = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];
  var W = 720, H = 250, meio = 112, escala = 80, larg = W / 12;
  var barras = meses.map(function(m, i){
    var k = avlConta(m.l), x = i * larg + larg * 0.2, w = larg * 0.6, txt = "";
    if(k.nps !== null){
      var alt = Math.max(2, Math.abs(k.nps) / 100 * escala), y = k.nps >= 0 ? meio - alt : meio;
      txt = '<rect x="' + x.toFixed(1) + '" y="' + y.toFixed(1) + '" width="' + w.toFixed(1) + '" height="' + alt.toFixed(1) + '" rx="3" class="avl-b-' + avlCorNps(k.nps) + '"><title>' +
        nomes[m.mes] + "/" + m.ano + ": NPS " + k.nps + ", " + k.respostas + " respostas de " + k.enviados + "</title></rect>" +
        '<text x="' + (x + w / 2).toFixed(1) + '" y="' + (k.nps >= 0 ? y - 5 : y + alt + 13).toFixed(1) + '" class="avl-v">' + (k.nps > 0 ? "+" : "") + k.nps + "</text>";
    }
    return txt + '<text x="' + (x + w / 2).toFixed(1) + '" y="' + (H - 26) + '" class="avl-m">' + nomes[m.mes] + "</text>" +
      '<text x="' + (x + w / 2).toFixed(1) + '" y="' + (H - 8) + '" class="avl-n">' + (k.media !== null ? avlNum(k.media, 1) + "★ · " : "") + k.respostas + "/" + k.enviados + "</text>";
  }).join("");
  var tem = meses.some(function(m){ return m.l.length; });
  $("avlMeses").innerHTML = tem ? '<svg viewBox="0 0 ' + W + " " + H + '" class="avl-svg" role="img" aria-label="NPS por mês nos últimos 12 meses">' +
    '<line x1="0" x2="' + W + '" y1="' + meio + '" y2="' + meio + '" class="avl-zero"/>' +
    '<line x1="0" x2="' + W + '" y1="' + (meio - escala * 0.5) + '" y2="' + (meio - escala * 0.5) + '" class="avl-guia"/>' +
    '<text x="2" y="' + (meio - escala * 0.5 - 3) + '" class="avl-g">+50</text><text x="2" y="' + (meio - 3) + '" class="avl-g">0</text>' + barras + "</svg>" +
    '<div class="hint">Barra = NPS do mês (pedidos feitos naquele mês). Embaixo: nota média do chamado e respostas/pedidos. Acima de +50 é excelente; abaixo de 0, há mais detratores que promotores.</div>'
    : '<div class="vazio-mini">Ainda não há avaliações nos últimos 12 meses.</div>';
}
function avlLinhaChamado(a){
  return '<a href="#" data-avl-abrir="' + esc(a.chamado) + '">#' + esc(a.chamado) + "</a> " + esc(a.titulo || "");
}
function avlNotas(a){
  return (a.nps !== null && a.nps !== undefined ? '<span class="avl-chip avl-' + avlCorNps(a.nps >= 9 ? 100 : (a.nps >= 7 ? 0 : -1)) + '">NPS ' + a.nps + "</span> " : "") +
    (a.nota ? '<span class="avl-chip avl-' + avlCorMedia(a.nota) + '">' + a.nota + "/5</span>" : "");
}
function avlPintarTratar(l){
  var baixas = l.filter(avlBaixa).filter(function(a){ return AVL.verTratados || !a.tratado_em; })
    .sort(function(a, b){ return a.respondido_em < b.respondido_em ? 1 : -1; });
  $("avlTratar").innerHTML = !baixas.length ? '<div class="vazio-mini">' + (AVL.verTratados ? "Nenhuma nota baixa no período." : "Nenhuma nota baixa esperando tratamento no período.") + "</div>"
    : '<ul class="avl-lista">' + baixas.map(function(a){
      var aberto = String(AVL.abertoTratar) === String(a.id);
      return "<li><div class=\"avl-topo\"><b>" + avlLinhaChamado(a) + "</b><span>" + avlNotas(a) + "</span></div>" +
        '<div class="hint" style="margin:2px 0 0">' + esc(a.solicitante_nome || "solicitante") + " · técnico: " + esc(avlTecnico(a)) + " · respondeu em " + esc(avlDataHora(a.respondido_em)) + "</div>" +
        (a.comentario ? '<div class="avl-coment">“' + esc(a.comentario) + "”</div>" : '<div class="hint" style="margin:4px 0 0">Sem comentário.</div>') +
        (a.tratado_em ? '<div class="avl-tratado">Tratado por ' + esc(a.tratado_nome || "") + " em " + esc(avlData(a.tratado_em)) + ": " + esc(a.tratado_obs || "") +
          ' <button class="mini" type="button" data-avl-destratar="' + a.id + '">reabrir</button></div>'
          : (aberto ? '<div class="avl-form"><input type="text" id="avlObs" maxlength="300" placeholder="O que foi feito? (ex.: liguei, expliquei a demora, refiz a configuração)">' +
              '<button class="primary" type="button" data-avl-salvar="' + a.id + '">Salvar</button><button class="ghost" type="button" data-avl-cancelar="1">Cancelar</button></div>'
            : '<div class="row-end" style="justify-content:flex-start;margin-top:6px"><button class="mini" type="button" data-avl-tratar="' + a.id + '">Marcar como tratado</button></div>')) + "</li>";
    }).join("") + "</ul>";
  var o = $("avlObs"); if(o) o.focus();
}
/* ---------- a resposta por inteiro ----------
   A lista mostrava só as notas, e o comentário quando havia. Mas o formulário
   faz três perguntas, e quem lê a lista não sabe o que foi perguntado nem o que
   o número quer dizer. Expandir mostra a avaliação como a pessoa a preencheu —
   e diz com todas as letras quando ela não escreveu nada, em vez de omitir a
   pergunta e deixar a dúvida. */
var AVL_ROTULO = ["", "Muito ruim", "Ruim", "Regular", "Bom", "Ótimo"];
var AVL_P1 = "De 0 a 10, quanto você recomendaria o atendimento da TI a um colega?";
var AVL_P2 = "E com este chamado, como você ficou?";
var AVL_P3 = "Quer contar alguma coisa? (opcional)";
function avlRegua(nps){
  var casas = "";
  for(var i = 0; i <= 10; i++)
    casas += '<i class="' + (i === nps ? "on " : "") + (i >= 9 ? "pro" : (i >= 7 ? "neu" : "det")) + '">' + i + "</i>";
  return '<div class="avl-regua">' + casas + "</div>" +
    '<div class="avl-regua-l"><span>0 = nada provável</span><span>10 = com certeza</span></div>';
}
function avlDemora(a){
  var ini = a.enviado_em || a.pedido_em;
  if(!ini || !a.respondido_em) return "";
  var m = Math.round((new Date(a.respondido_em).getTime() - new Date(ini).getTime()) / 60000);
  if(m < 0) return "";
  if(m < 2) return "respondeu na hora";
  if(m < 60) return "respondeu " + m + " min depois do pedido";
  if(m < 1440) return "respondeu " + Math.floor(m / 60) + " h depois do pedido";
  return "respondeu " + Math.floor(m / 1440) + " dia(s) depois do pedido";
}
function avlCanal(c){ return c === "bitrix" ? "chat do Bitrix" : (c || "—"); }
function avlDetalhe(a){
  var fic = function(r, v){ return '<div class="avl-d"><span>' + r + "</span><b>" + v + "</b></div>"; };
  var demora = avlDemora(a);
  return '<div class="avl-exp">' +
    '<div class="avl-p">' + AVL_P1 + "</div>" +
    (a.nps === null || a.nps === undefined ? '<div class="avl-nao">não respondeu esta</div>'
      : avlRegua(a.nps) + '<div class="avl-r">' + a.nps + " de 10 — " +
        (a.nps >= 9 ? "promotor" : (a.nps >= 7 ? "neutro" : "detrator")) + "</div>") +
    '<div class="avl-p">' + AVL_P2 + "</div>" +
    (a.nota ? '<div class="avl-r">' + a.nota + " de 5 — " + AVL_ROTULO[a.nota] + "</div>"
      : '<div class="avl-nao">não respondeu esta</div>') +
    '<div class="avl-p">' + AVL_P3 + "</div>" +
    (a.comentario ? '<div class="avl-coment">“' + esc(a.comentario) + "”</div>"
      : '<div class="avl-nao">deixou em branco</div>') +
    '<div class="avl-ficha">' +
      fic("Categoria", esc(a.categoria || "—")) +
      fic("Técnico", esc(avlTecnico(a))) +
      fic("Solicitante", esc(a.solicitante_nome || "—")) +
      fic("Pedido em", esc(avlDataHora(a.enviado_em || a.pedido_em))) +
      fic("Respondido em", esc(avlDataHora(a.respondido_em))) +
      (demora ? fic("Demora", demora) : "") +
      fic("Canal", esc(avlCanal(a.canal))) +
    "</div></div>";
}
function avlPintarRespostas(l){
  var r = l.filter(function(a){ return a.respondido_em; }).sort(function(a, b){ return a.respondido_em < b.respondido_em ? 1 : -1; }).slice(0, 30);
  var comTexto = r.filter(function(a){ return a.comentario; }).length;
  $("avlResp").innerHTML = !r.length ? '<div class="vazio-mini">Nenhuma resposta no período.</div>'
    : (r.length > 1 ? '<div class="hint" style="margin:0 0 8px">Clique numa resposta para ver o que a pessoa respondeu. ' +
        (comTexto ? comTexto + " de " + r.length + " escreveram um comentário." : "Nenhuma escreveu comentário: todas responderam só as notas.") + "</div>" : "") +
      '<ul class="avl-lista' + (AVL.aberta ? " solta" : "") + '">' + r.map(function(a){
      var aberta = String(AVL.aberta) === String(a.id);
      return '<li class="avl-ex' + (aberta ? " aberta" : "") + '" data-avl-expandir="' + a.id + '" role="button" tabindex="0" aria-expanded="' + aberta + '">' +
        "<div class=\"avl-topo\"><span>" + avlLinhaChamado(a) + "</span><span>" + avlNotas(a) +
        '<i class="avl-seta">' + (aberta ? "▾" : "▸") + "</i></span></div>" +
        '<div class="hint" style="margin:2px 0 0">' + esc(a.solicitante_nome || "") + (a.solicitante_nome ? " · " : "") + "técnico: " + esc(avlTecnico(a)) + " · " + esc(avlDataHora(a.respondido_em)) + "</div>" +
        (aberta ? avlDetalhe(a)
          : (a.comentario ? '<div class="avl-coment avl-corta">“' + esc(a.comentario) + "”</div>" : "")) + "</li>";
    }).join("") + "</ul>";
}
/* pedidos que o Bitrix recusou, e sem resposta há 3 dias ou mais */
function avlPintarPendentes(){
  var agora = Date.now();
  var rec = (AVL.linhas || []).filter(function(a){ return !a.respondido_em && !a.enviado_em && a.envio_erro; });
  var sem = (AVL.linhas || []).filter(function(a){ return !a.respondido_em && a.enviado_em && agora - new Date(a.enviado_em).getTime() > 3 * 86400000 && agora - new Date(a.enviado_em).getTime() < 30 * 86400000; });
  var linha = function(a, recusado){
    return "<li><div class=\"avl-topo\"><span>" + avlLinhaChamado(a) + "</span><span>" +
      '<button class="mini" type="button" data-avl-enviar="' + a.chamado + '"' + (recusado ? "" : ' data-avl-lembrar="1"') + ">" + (recusado ? "tentar de novo" : "lembrar") + "</button></span></div>" +
      '<div class="hint" style="margin:2px 0 0">' + esc(a.solicitante_nome || "") + (recusado ? " · o Bitrix recusou: " + esc(a.envio_erro) : " · pedido em " + esc(avlData(a.enviado_em)) + ", sem resposta") + "</div>" +
      '<div class="avl-link" id="avlLink' + a.chamado + '"></div></li>';
  };
  $("avlPend").innerHTML = (!rec.length && !sem.length) ? '<div class="vazio-mini">Nada pendente: nenhum pedido recusado e nenhum sem resposta há mais de 3 dias.</div>'
    : (rec.length ? "<h4>O Bitrix recusou a mensagem (" + rec.length + ")</h4><ul class=\"avl-lista\">" + rec.map(function(a){ return linha(a, true); }).join("") + "</ul>" : "") +
      (sem.length ? "<h4>Sem resposta há mais de 3 dias (" + sem.length + ")</h4><ul class=\"avl-lista\">" + sem.map(function(a){ return linha(a, false); }).join("") + "</ul>" : "") +
      '<div class="hint">"Lembrar" manda de novo, no chat do Bitrix, o mesmo link. Quando o Bitrix recusa, o link aparece aqui para copiar e mandar por outro caminho.</div>';
}
/* chamados encerrados nos últimos 30 dias sem nenhum pedido (fechados no portal, por exemplo) */
function avlSemPedido(){
  var com = {}; (AVL.linhas || []).forEach(function(a){ com[String(a.chamado)] = 1; });
  var desde = Date.now() - 30 * 86400000;
  return (chamados || []).filter(function(c){
    if(c.origem !== "bitrix" || !fechado(c) || com[String(c.id)]) return false;
    var t = new Date(typeof concluidoEm === "function" ? concluidoEm(c) : c.movido).getTime();
    return t >= desde;
  }).sort(function(a, b){ return Number(b.id) - Number(a.id); });
}
function avlPintarSemPedido(){
  var l = avlSemPedido(), box = $("avlSem");
  if(!(chamados || []).length){ box.innerHTML = '<div class="vazio-mini">Carregue o Painel para ver os chamados encerrados.</div>'; return; }
  box.innerHTML = !l.length ? '<div class="vazio-mini">Todos os chamados encerrados nos últimos 30 dias já têm pedido de avaliação.</div>'
    : '<div class="lote-topo" style="margin:0 0 8px"><button class="ghost" type="button" id="avlTodos">Pedir para todos (' + l.length + ")</button><span class=\"hint\" id=\"avlTodosSt\" style=\"margin:0\"></span></div>" +
      '<ul class="avl-lista">' + l.slice(0, 40).map(function(c){
        return '<li><div class="avl-topo"><span><a href="#" data-avl-abrir="' + esc(c.id) + '">#' + esc(c.id) + "</a> " + esc(c.titulo || "") + "</span>" +
          '<button class="mini" type="button" data-avl-enviar="' + esc(c.id) + '">pedir agora</button></div>' +
          '<div class="hint" style="margin:2px 0 0">' + esc(c.solicitante || "") + " · técnico: " + esc(typeof labelUsuario === "function" ? (labelUsuario(c.responsavelId) || "—") : "—") + "</div>" +
          '<div class="avl-link" id="avlLink' + esc(c.id) + '"></div></li>';
      }).join("") + "</ul>" +
      '<div class="hint">Encerrados nos últimos 30 dias sem pedido (por exemplo, fechados direto no Bitrix). Quem não tem solicitante, ou tem o padrão Atendimento e Suporte, é pulado.</div>';
}

/* ---------- enviar ---------- */
function avlEnviar(id, reenviar){
  var c = avlChamado(id);
  return acPedir({acao: "avaliacao.enviar", chamado: Number(id), reenviar: !!reenviar,
    tecnico: c && typeof labelUsuario === "function" ? (labelUsuario(c.responsavelId) || "") : "", categoria: c ? (c.categoria || "") : ""});
}
function avlMostrarLink(id, token){
  var d = $("avlLink" + id); if(!d || !token) return;
  var link = location.href.split("#")[0].split("?")[0].replace(/[^\/]*$/, "") + "avaliar.html?t=" + encodeURIComponent(token);
  d.innerHTML = '<input type="text" readonly value="' + esc(link) + '"><button class="mini" type="button" data-avl-copiar="' + esc(link) + '">copiar link</button>';
}
/* depois do encerramento pela ficha */
function avlAposEncerrar(id){
  if(!avlLigado() || !avlAuto()) return;
  avlEnviar(id, false).then(function(j){
    if(j.enviado) toast("Pedido de avaliação enviado no Bitrix para " + (j.solicitante || "o solicitante") + ".");
    else if(j.token) toast("A avaliação não foi pelo Bitrix (" + j.motivo + "). O link está na aba Avaliações.");
    else if(!/já /.test(j.motivo || "")) toast("Avaliação não pedida: " + j.motivo + ".");
    avlCarregar();
  }, function(e){ toast("Não consegui pedir a avaliação: " + e.message); });
}

/* a ficha mostra NPS e nota */
function avlFicha(){
  var info = $("avInfo"); if(!info || typeof maisChamadoAtual !== "function") return;
  var c = maisChamadoAtual(); if(!c){ info.textContent = ""; return; }
  var l = (AVL.linhas || (typeof AV !== "undefined" ? AV.linhas : null) || []).filter(function(a){ return String(a.chamado) === String(c.id); });
  if(!l.length){ info.textContent = ""; return; }
  var r = l.filter(function(a){ return a.respondido_em; })[0], p = l[0];
  info.innerHTML = r ? "Avaliação de quem pediu: " + avlNotas(r) + (r.comentario ? " — “" + esc(r.comentario) + "”" : "") + "."
    : (p.enviado_em ? "Avaliação pedida no Bitrix em " + esc(avlDataHora(p.enviado_em)) + ", ainda sem resposta."
      : (p.envio_erro ? "O Bitrix recusou o pedido de avaliação (" + esc(p.envio_erro) + "). Veja na aba Avaliações." : "Avaliação pedida em " + esc(avlDataHora(p.pedido_em)) + ", ainda sem resposta."));
}

function avlCsv(){
  var l = avlFiltradas(), q = function(v){ v = String(v == null ? "" : v).replace(/"/g, '""'); return /[;"\n\r]/.test(v) ? '"' + v + '"' : v; };
  var L = ["chamado;titulo;solicitante;tecnico;categoria;pedido_em;enviado_em;canal;respondido_em;nps;nota;comentario;tratado_em;tratado_por;tratado_obs"];
  l.forEach(function(a){
    L.push([a.chamado, a.titulo, a.solicitante_nome, avlTecnico(a), avlCategoria(a), avlDataHora(a.pedido_em), avlDataHora(a.enviado_em), a.canal || (a.enviado_em ? "" : "manual"),
      avlDataHora(a.respondido_em), a.nps == null ? "" : a.nps, a.nota || "", a.comentario || "", avlDataHora(a.tratado_em), a.tratado_nome || "", a.tratado_obs || ""].map(q).join(";"));
  });
  baixarCsv("avaliacoes-" + new Date().toISOString().slice(0, 10) + ".csv", L);
}

(function espera(n){
  var nav = document.querySelector("nav.tabs"), ref = document.querySelector('nav.tabs button[data-tab="conhecimento"]') || document.querySelector('nav.tabs button[data-tab="documentar"]');
  if(!(nav && ref && typeof acPedir === "function" && typeof gravarNoBitrix === "function")){ if(n < 300) setTimeout(function(){ espera(n + 1); }, 200); return; }
  if(!SERVIDOR.url) return;

  /* encerrar pela ficha pede a avaliação (embrulha por fora o do solicitante.js) */
  var gravarOrig = gravarNoBitrix;
  gravarNoBitrix = function(fields, oque){
    var id = $("dChamado").value, p = gravarOrig.apply(this, arguments);
    if(oque === "Chamado encerrado" && /^\d+$/.test(String(id))){
      var feito = false, ini = Date.now();
      var vai = function(){ if(feito) return; feito = true; avlAposEncerrar(id); };
      var olhar = setInterval(function(){
        if(feito || Date.now() - ini > 60000){ clearInterval(olhar); return; }
        if(/^Chamado encerrado em/.test(($("docAviso") || {}).textContent || "")){ clearInterval(olhar); vai(); }
      }, 200);
      p.then(vai, function(){ if(/^Chamado encerrado em/.test(($("docAviso") || {}).textContent || "")) vai(); });
    }
    return p;
  };
  if(typeof avPintarFicha === "function") avPintarFicha = avlFicha;

  var b = document.createElement("button");
  b.setAttribute("role", "tab"); b.setAttribute("aria-selected", "false"); b.dataset.tab = "avaliacoes"; b.textContent = "Avaliações";
  b.title = "Avaliações dos atendimentos (NPS)";
  nav.insertBefore(b, ref.nextSibling);
  var s = document.createElement("section");
  s.id = "tab-avaliacoes"; s.hidden = true;
  s.innerHTML = "<h2>Avaliações dos atendimentos</h2>" +
    '<p class="lead">Ao encerrar um chamado, quem pediu recebe no chat do Bitrix um link com duas perguntas: de 0 a 10, quanto recomendaria a TI (NPS), e a nota do chamado, de 1 a 5. ' +
    "As respostas ficam guardadas no servidor para comparar por mês, técnico e categoria.</p>" +
    '<div class="card" style="padding:13px 16px"><div class="lote-topo" style="margin:0">' +
      '<select id="avlPeriodo"><option value="30">Últimos 30 dias</option><option value="90" selected>Últimos 90 dias</option><option value="mes">Este mês</option>' +
        '<option value="mesant">Mês anterior</option><option value="365">Últimos 12 meses</option><option value="tudo">Tudo</option></select>' +
      '<select id="avlTecnico"><option value="">Todos os técnicos</option></select>' +
      '<button class="ghost" type="button" id="avlAtualizar">Atualizar</button><button class="ghost" type="button" id="avlCsv">Exportar CSV</button>' +
      '<label class="avl-auto"><input type="checkbox" id="avlAuto"> pedir avaliação sozinho ao encerrar</label>' +
      '<span class="hint" id="avlStatus" style="margin:0"></span></div></div>' +
    '<div class="tile-linha avl-kpis" id="avlKpis"></div>' +
    '<div class="card"><h3>NPS mês a mês (últimos 12 meses)</h3><div id="avlMeses"></div></div>' +
    '<div class="avl-grade"><div class="card"><h3>Por técnico</h3><div id="avlTec"></div></div><div class="card"><h3>Por categoria</h3><div id="avlCat"></div></div></div>' +
    '<div class="avl-grade"><div class="card"><div class="lote-topo" style="margin:0 0 10px"><h3 style="margin:0">Notas baixas para tratar</h3><span style="flex:1"></span>' +
        '<label class="avl-auto"><input type="checkbox" id="avlVerTratados"> mostrar tratadas</label></div><div id="avlTratar"></div>' +
        '<div class="hint">NPS de 0 a 6 ou nota até 3. Fale com a pessoa, resolva o que faltou e registre aqui o que foi feito.</div></div>' +
      '<div class="card"><h3>Últimas respostas</h3><div id="avlResp"></div></div></div>' +
    '<div class="avl-grade"><div class="card"><h3>Pedidos pendentes</h3><div id="avlPend"></div></div>' +
      '<div class="card"><h3>Encerrados sem pedido de avaliação</h3><div id="avlSem"></div></div></div>';
  var depois = $("tab-conhecimento") || $("tab-documentar");
  depois.parentNode.insertBefore(s, depois.nextSibling);
  $("avlAuto").checked = avlAuto();

  function mostrar(){
    Array.prototype.forEach.call(document.querySelectorAll("nav.tabs button"), function(o){
      o.setAttribute("aria-selected", o === b ? "true" : "false");
      var sec = $("tab-" + o.dataset.tab); if(sec) sec.hidden = (o !== b);
    });
    var u = $("tab-usuarios"); if(u) u.hidden = true;
    avlPintar(); avlCarregar();
  }
  b.addEventListener("click", mostrar);
  Array.prototype.forEach.call(document.querySelectorAll("nav.tabs button"), function(o){
    if(o === b) return;
    o.addEventListener("click", function(){ s.hidden = true; b.setAttribute("aria-selected", "false"); });
  });
  $("avlPeriodo").addEventListener("change", function(){ AVL.periodo = this.value; avlPintar(); });
  $("avlTecnico").addEventListener("change", function(){ AVL.tecnico = this.value; avlPintar(); });
  $("avlAtualizar").addEventListener("click", avlCarregar);
  $("avlCsv").addEventListener("click", function(){ if(!AVL.linhas){ toast("Ainda lendo as avaliações."); return; } avlCsv(); });
  $("avlAuto").addEventListener("change", function(){ save(AVL.auto, this.checked ? "sim" : "nao"); toast(this.checked ? "Ao encerrar, o pedido de avaliação vai sozinho." : "Ao encerrar, o pedido de avaliação não vai mais sozinho (neste navegador)."); });
  $("avlVerTratados").addEventListener("change", function(){ AVL.verTratados = this.checked; avlPintar(); });

  var confirmaTodos = false;
  /* a linha toda abre, mas o link do chamado continua levando ao chamado */
  var expandir = function(t){
    var li = t.closest ? t.closest("[data-avl-expandir]") : null;
    if(!li) return false;
    var id = li.getAttribute("data-avl-expandir");
    AVL.aberta = String(AVL.aberta) === String(id) ? null : id;
    avlPintar();
    if(AVL.aberta){
      var novo = document.querySelector('[data-avl-expandir="' + id + '"]');
      if(novo){ novo.focus(); if(novo.scrollIntoView) novo.scrollIntoView({block: "nearest"}); }
    }
    return true;
  };
  s.addEventListener("keydown", function(e){
    if(e.key !== "Enter" && e.key !== " ") return;
    var t = e.target;
    if(t && t.getAttribute && t.getAttribute("data-avl-expandir")){ e.preventDefault(); expandir(t); }
  });
  s.addEventListener("click", function(e){
    var t = e.target; if(!t.getAttribute) return;
    var v;
    if((v = t.getAttribute("data-avl-abrir"))){
      e.preventDefault();
      var d = document.querySelector('nav.tabs button[data-tab="documentar"]'); if(d) d.click();
      $("dChamado").value = v; carregarItem(v); window.scrollTo(0, 0);
    }
    if((v = t.getAttribute("data-avl-tratar"))){ AVL.abertoTratar = v; avlPintar(); }
    if(t.getAttribute("data-avl-cancelar")){ AVL.abertoTratar = null; avlPintar(); }
    expandir(t);
    if((v = t.getAttribute("data-avl-salvar"))){
      var obs = ($("avlObs") || {}).value || "";
      if(!obs.trim()){ toast("Diga o que foi feito."); return; }
      t.disabled = true;
      acPedir({acao: "avaliacao.tratar", id: Number(v), obs: obs}).then(function(){ AVL.abertoTratar = null; toast("Registrado como tratado."); avlCarregar(); },
        function(er){ t.disabled = false; toast("Não registrou: " + er.message); });
    }
    if((v = t.getAttribute("data-avl-destratar"))){
      acPedir({acao: "avaliacao.tratar", id: Number(v), desfazer: true}).then(avlCarregar, function(er){ toast(er.message); });
    }
    if((v = t.getAttribute("data-avl-copiar"))){
      try{ navigator.clipboard.writeText(v).then(function(){ toast("Link copiado."); }); }catch(er){ prompt("Copie:", v); }
    }
    if((v = t.getAttribute("data-avl-enviar"))){
      var lembrar = !!t.getAttribute("data-avl-lembrar"), id = v;
      t.disabled = true; t.textContent = "enviando…";
      avlEnviar(id, lembrar).then(function(j){
        if(j.enviado){ toast("Enviado no Bitrix para " + (j.solicitante || "o solicitante") + "."); avlCarregar(); return; }
        t.disabled = false; t.textContent = "tentar de novo";
        toast("Não foi: " + j.motivo + ".");
        if(j.token) avlMostrarLink(id, j.token); else if(!/já /.test(j.motivo || "")) avlCarregar();
      }, function(er){ t.disabled = false; t.textContent = "tentar de novo"; toast(er.message); });
    }
    if(t.id === "avlTodos"){
      var l = avlSemPedido();
      if(!confirmaTodos){ confirmaTodos = true; t.textContent = "Confirmar: mandar " + l.length + " mensagens no Bitrix"; setTimeout(function(){ if(confirmaTodos){ confirmaTodos = false; avlPintarSemPedido(); } }, 8000); return; }
      confirmaTodos = false; t.disabled = true;
      var ok = 0, nao = 0, i = 0;
      var proximo = function(){
        if(i >= l.length){ toast("Pedidos de avaliação: " + ok + " enviados, " + nao + " pulados ou recusados (veja em Pedidos pendentes)."); avlCarregar(); return; }
        if($("avlTodosSt")) $("avlTodosSt").textContent = "Enviando " + (i + 1) + " de " + l.length + "…";
        var c = l[i++];
        avlEnviar(c.id, false).then(function(j){ if(j.enviado) ok++; else nao++; }, function(){ nao++; }).then(function(){ setTimeout(proximo, 400); });
      };
      proximo();
    }
  });
  if(typeof aposPainel !== "undefined" && aposPainel.push) aposPainel.push(function(){ if(!s.hidden) avlPintarSemPedido(); });

  var st = document.createElement("style");
  st.textContent = "nav.tabs button[data-tab=\"avaliacoes\"]{--ic:url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='24' height='24' viewBox='0 0 24 24' fill='none' stroke='%23000' stroke-width='2' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='M11.525 2.295a.53.53 0 0 1 .95 0l2.31 4.679a2.123 2.123 0 0 0 1.595 1.16l5.166.756a.53.53 0 0 1 .294.904l-3.736 3.638a2.123 2.123 0 0 0-.611 1.878l.882 5.14a.53.53 0 0 1-.771.56l-4.618-2.428a2.122 2.122 0 0 0-1.973 0L6.396 21.01a.53.53 0 0 1-.77-.56l.881-5.139a2.122 2.122 0 0 0-.611-1.879L2.16 9.795a.53.53 0 0 1 .294-.906l5.165-.755a2.122 2.122 0 0 0 1.597-1.16z'/%3E%3C/svg%3E\")}" +
    "#tab-avaliacoes .avl-kpis{margin:0 0 14px;grid-template-columns:repeat(auto-fit,minmax(118px,1fr))}#tab-avaliacoes .avl-kpis .tile{cursor:default}" +
    "#tab-avaliacoes .avl-grade{display:grid;grid-template-columns:repeat(auto-fit,minmax(340px,1fr));gap:14px;align-items:start}" +
    "#tab-avaliacoes select{width:auto}.avl-auto{display:inline-flex;align-items:center;gap:6px;font-size:.8rem;color:var(--muted)}" +
    ".avl-svg{width:100%;height:auto;display:block}.avl-svg text{font-size:11px;text-anchor:middle;fill:var(--muted)}.avl-svg .avl-v{fill:var(--fg);font-weight:700;font-size:12px}" +
    ".avl-svg .avl-g{text-anchor:start;font-size:10px}.avl-zero{stroke:var(--line);stroke-width:1.5}.avl-guia{stroke:var(--line);stroke-dasharray:3 4}" +
    ".avl-b-good{fill:var(--good)}.avl-b-warn{fill:var(--warn)}.avl-b-crit{fill:var(--crit)}.avl-b-{fill:var(--muted)}" +
    "td.avl-good,.avl-chip.avl-good{color:var(--good)}td.avl-warn,.avl-chip.avl-warn{color:var(--warn)}td.avl-crit,.avl-chip.avl-crit{color:var(--crit)}td.avl-good,td.avl-warn,td.avl-crit{font-weight:700}" +
    ".avl-t{width:100%;border-collapse:collapse;font-size:.84rem}.avl-t th,.avl-t td{padding:7px 9px;border-bottom:1px solid var(--line);text-align:left}" +
    ".avl-t th{font-size:.68rem;text-transform:uppercase;letter-spacing:.05em;color:var(--muted);font-weight:600}" +
    ".avl-lista{list-style:none;margin:0 0 8px;padding:0;display:flex;flex-direction:column;gap:8px;max-height:520px;overflow:auto}" +
    ".avl-lista.solta{max-height:none;overflow:visible}" +
    ".avl-lista>li{padding:9px 11px;border:1px solid var(--line);border-radius:10px;background:var(--surface);font-size:.85rem}" +
    ".avl-topo{display:flex;justify-content:space-between;gap:10px;align-items:baseline}.avl-topo a{color:inherit}" +
    ".avl-chip{display:inline-block;padding:1px 7px;border:1px solid currentColor;border-radius:999px;font-size:.72rem;font-weight:700;margin-left:4px;white-space:nowrap}" +
    ".avl-coment{margin-top:6px;white-space:pre-wrap}.avl-tratado{margin-top:6px;font-size:.8rem;color:var(--good)}" +
    ".avl-ex{cursor:pointer}.avl-ex:hover{border-color:var(--accent)}.avl-ex:focus-visible{outline:2px solid var(--accent);outline-offset:2px}" +
    ".avl-ex.aberta{border-color:var(--accent);background:var(--surface-2)}" +
    ".avl-seta{font-style:normal;color:var(--muted);margin-left:7px}" +
    ".avl-corta{display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}" +
    ".avl-exp{margin-top:10px;padding-top:10px;border-top:1px solid var(--line);cursor:default}" +
    ".avl-p{font-size:.78rem;color:var(--muted);margin:10px 0 4px}.avl-p:first-child{margin-top:0}" +
    ".avl-r{font-size:.95rem;font-weight:700}.avl-nao{font-size:.85rem;color:var(--muted);font-style:italic}" +
    ".avl-regua{display:flex;gap:3px;margin:2px 0 5px;flex-wrap:wrap}" +
    ".avl-regua i{flex:1 1 24px;min-width:24px;text-align:center;font-style:normal;font-size:.76rem;padding:3px 0;border-radius:5px;border:1px solid var(--line);color:var(--muted)}" +
    ".avl-regua i.on{font-weight:700;color:var(--bg)}.avl-regua i.on.pro{background:var(--good);border-color:var(--good)}" +
    ".avl-regua i.on.neu{background:var(--warn);border-color:var(--warn)}.avl-regua i.on.det{background:var(--crit);border-color:var(--crit)}" +
    ".avl-regua-l{display:flex;justify-content:space-between;font-size:.7rem;color:var(--muted);margin-bottom:2px}" +
    ".avl-ficha{display:grid;grid-template-columns:repeat(auto-fit,minmax(170px,1fr));gap:6px 14px;margin-top:12px;padding-top:10px;border-top:1px solid var(--line)}" +
    ".avl-d span{display:block;font-size:.68rem;text-transform:uppercase;letter-spacing:.04em;color:var(--muted)}.avl-d b{font-size:.84rem;font-weight:600}" +
    ".avl-form{display:flex;gap:6px;margin-top:8px;flex-wrap:wrap}.avl-form input{flex:1 1 220px}" +
    ".avl-link{display:flex;gap:6px;margin-top:6px}.avl-link:empty{display:none}.avl-link input{flex:1;font-size:.78rem}" +
    "#avlPend h4{margin:0 0 8px;font-size:.86rem}";
  document.head.appendChild(st);
})(0);
