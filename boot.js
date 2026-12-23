"use strict";
/* v56: fundo vivo (canvas animado atrás da página, ver fundo.js) */
(function(){
  var s = document.createElement("script");
  s.src = "fundo.js";
  document.body.appendChild(s);
})();

/* v36: tema renovado (fonte, ícones, menu lateral, tela larga) por cima do
   estilo.css; tirar estas linhas volta ao visual anterior (ver tema.css) */
(function(){
  var l = document.createElement("link");
  l.rel = "stylesheet"; l.href = "tema.css";
  document.head.appendChild(l);
  /* v47: cantos arredondados, sombras e números em destaque (ver visual.css) */
  var v = document.createElement("link");
  v.rel = "stylesheet"; v.href = "visual.css";
  document.head.appendChild(v);
  /* menu lateral recolhido em ícones, lembrado neste navegador */
  var curto = load("ctip.menu", "") === "curto";
  if(curto) document.documentElement.setAttribute("data-menu", "curto");
  var bt = document.createElement("button");
  bt.className = "ghost"; bt.id = "btnMenu"; bt.type = "button";
  var pinta = function(){
    var c = document.documentElement.getAttribute("data-menu") === "curto";
    bt.textContent = c ? "Expandir menu" : "Recolher menu";
    bt.title = c ? "Mostrar os nomes das abas" : "Deixar só os ícones e ganhar espaço";
  };
  pinta();
  $("btnTema").parentNode.insertBefore(bt, $("btnTema"));
  bt.addEventListener("click", function(){
    var c = document.documentElement.getAttribute("data-menu") === "curto";
    if(c) document.documentElement.removeAttribute("data-menu"); else document.documentElement.setAttribute("data-menu", "curto");
    save("ctip.menu", c ? "" : "curto"); pinta();
  });
  /* no menu recolhido, o nome da aba aparece ao passar o mouse */
  Array.prototype.forEach.call(document.querySelectorAll("nav.tabs button"), function(b){ if(!b.title) b.title = b.textContent.replace(/\d+$/, "").trim(); });
})();

/* ---------------- início ---------------- */
montarSelectsLote();   /* antes do renderFila: a fila desenha os seletores dela */
montarSelectsAplicar();
renderFila(); renderPainel(); renderSelectChamados();
montarSelectsAbrir();
if(load(K.wh, "")) $("statusCarga").textContent = "Webhook conectado. Abra o painel para carregar.";
$("capQuem").focus();

/* partes que se penduram na página depois do início: favoritos, cópia de
   segurança, meu desempenho (ver extras.js) */
(function(){
  var s = document.createElement("script");
  s.src = "extras.js";
  document.body.appendChild(s);
})();

/* inventário de TI: equipamentos na ficha, aba Parque, QR da etiqueta (ver
   inventario.js). O gerador de QR (qr.js) só é lido na hora de imprimir. */
(function(){
  var s = document.createElement("script");
  s.src = "inventario.js";
  document.body.appendChild(s);
})();

/* v32: feriados, respostas prontas, relatórios, termo de responsabilidade e
   leitor de QR (ver mais.js). Espera o inventario.js sozinho. */
(function(){
  var s = document.createElement("script");
  s.src = "mais.js";
  document.body.appendChild(s);
})();

/* v33: avaliação de satisfação, histórico de equipamento, rotinas e
   vencimentos (ver servico.js). Só aparece com o servidor de acesso. */
(function(){
  var s = document.createElement("script");
  s.src = "servico.js";
  document.body.appendChild(s);
})();

/* v34: aba Parque mais limpa: ações da linha num menu, cartões que minimizam e
   a visão Kanban do inventário (ver parque.js). Espera o mais.js sozinho. */
(function(){
  var s = document.createElement("script");
  s.src = "parque.js";
  document.body.appendChild(s);
})();

/* v49: Parque separado por tipo (notebooks, celulares…) e nomes das opções no
   lugar dos números quando a leitura falhava (ver segmento.js). Espera o
   parque.js sozinho. */
(function(){
  var s = document.createElement("script");
  s.src = "segmento.js";
  document.body.appendChild(s);
})();

/* v50: anexar imagem no chamado (Documentar) e termo assinado no equipamento
   (Parque › editar). Grava pelo servidor (ver anexar.js). Espera o segmento.js. */
(function(){
  var s = document.createElement("script");
  s.src = "anexar.js";
  document.body.appendChild(s);
})();

/* v51: termo de responsabilidade com aceite eletrônico (Parque › editar), com a
   página pública assinar.html. Espera o anexar.js (ver termos.js). */
(function(){
  var s = document.createElement("script");
  s.src = "termos.js";
  document.body.appendChild(s);
})();

/* v35: Captura com menos trabalho manual: classificação sugerida, canal
   WhatsApp, vários de uma vez e conversa recebida pelo compartilhar do celular
   (ver captura.js). Usa o app.js e o importar.js, que já carregaram. */
(function(){
  var s = document.createElement("script");
  s.src = "captura.js";
  /* v43: solicitante escolhido entre os colaboradores do Bitrix e encerrar
     voltando ao painel (ver solicitante.js). Vem depois do captura.js, que ele
     embrulha por fora. */
  s.onload = s.onerror = function(){
    var t = document.createElement("script");
    t.src = "solicitante.js";
    /* v45: áudio do WhatsApp vira texto (ver audio.js) */
    t.onload = t.onerror = function(){
      var a = document.createElement("script");
      a.src = "audio.js";
      /* v47: tempo de atendimento automático com ajuste à mão e revisão da
         resolução com IA (ver tempo.js) */
      a.onload = a.onerror = function(){
        var tp = document.createElement("script");
        tp.src = "tempo.js";
        /* v48: botão do WhatsApp Web com várias conversas e mais dias, e a IA
           lendo as conversas juntas (ver varias.js) */
        tp.onload = tp.onerror = function(){
          var vr = document.createElement("script");
          vr.src = "varias.js";
          /* v55: mais usos da IA grátis (ia2.js) e a aba Conhecimento, a base
             de conhecimento (conhecimento.js) */
          vr.onload = vr.onerror = function(){
            var i2 = document.createElement("script");
            i2.src = "ia2.js";
            i2.onload = i2.onerror = function(){
              var kb = document.createElement("script");
              kb.src = "conhecimento.js";
              /* v57: avaliação pedida sozinha ao encerrar e a aba Avaliações (avaliacoes.js) */
              kb.onload = kb.onerror = function(){
                var av = document.createElement("script");
                av.src = "avaliacoes.js";
                /* v58: monitoramento no painel, incidente vivo e rede viva (monitor.js) */
                av.onload = av.onerror = function(){
                  var mo = document.createElement("script");
                  mo.src = "monitor.js";
                  /* v73: print vira chamado na Captura (print.js) */
                  mo.onload = mo.onerror = function(){
                    var pr = document.createElement("script");
                    pr.src = "print.js";
                    /* v74: barra de comandos Ctrl+K (comandos.js) */
                    pr.onload = pr.onerror = function(){
                      var cm = document.createElement("script");
                      cm.src = "comandos.js";
                      /* v77: custo da parada no dashboard (custo.js) */
                      cm.onload = cm.onerror = function(){
                        var cu = document.createElement("script");
                        cu.src = "custo.js";
                        /* v78: dashboard redesenhado (painel-visual.js). Tirar esta parte volta ao visual anterior. */
                        cu.onload = cu.onerror = function(){
                          var pv = document.createElement("script");
                          pv.src = "painel-visual.js";
                          document.body.appendChild(pv);
                        };
                        document.body.appendChild(cu);
                      };
                      document.body.appendChild(cm);
                    };
                    document.body.appendChild(pr);
                  };
                  document.body.appendChild(mo);
                };
                document.body.appendChild(av);
              };
              document.body.appendChild(kb);
            };
            document.body.appendChild(i2);
          };
          document.body.appendChild(vr);
        };
        document.body.appendChild(tp);
      };
      document.body.appendChild(a);
    };
    document.body.appendChild(t);
  };
  document.body.appendChild(s);
})();

/* com servidor de acesso configurado, a tela de entrar vem antes de tudo. A
   página fica escondida até ela decidir o que mostrar. */
if(SERVIDOR.url){
  document.body.style.visibility = "hidden";
  (function(){
    var s = document.createElement("script");
    s.src = "acesso.js";
    s.onerror = function(){
      document.body.style.visibility = "";
      toast("Não consegui carregar a tela de acesso. Confira a internet e recarregue a página.");
    };
    document.body.appendChild(s);
  })();
}
