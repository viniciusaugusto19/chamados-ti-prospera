"use strict";
/* ---------------- service worker ----------------
   Duas coisas, e só elas:

   1. Sempre que há rede, busca os arquivos da página conferindo com o servidor
      em vez de confiar na cópia do navegador. Versão nova passa a chegar
      sozinha, sem Ctrl+Shift+R.
   2. Guarda uma cópia do que buscou. Sem rede, a página abre com essa cópia —
      a Captura rápida funciona, e o que for anotado fica na fila até a rede
      voltar.

   Nunca toca no que vai para o Bitrix: só responde a GET do próprio site.
   Chamada a outro endereço, e qualquer POST, passam direto, sem cópia. */

var CACHE = "chamados-ti-1";
var ARQUIVOS = ["./", "estilo.css", "tema.css", "manifest.webmanifest", "icone.svg", "visual.css",
  "config.js", "util.js", "bitrix.js", "painel.js", "dash.js", "etiquetas.js", "kanban.js", "relatorio.js",
  "importar.js", "doc.js", "tarefas.js", "parecidos.js", "diagnostico.js", "cronometro.js",
  "app.js", "modelos.js", "boot.js", "instalar.js", "extras.js", "inventario.js", "qr.js", "mais.js", "servico.js", "parque.js", "segmento.js", "anexar.js", "termos.js", "captura.js", "solicitante.js", "audio.js", "tempo.js", "varias.js", "ia2.js", "conhecimento.js", "avaliacoes.js", "monitor.js", "fundo.js", "acesso.js", "avaliar.html", "assinar.html"];

self.addEventListener("install", function(e){
  /* um arquivo que falhe não impede os outros: a cópia se completa no uso */
  e.waitUntil(caches.open(CACHE).then(function(c){
    return Promise.all(ARQUIVOS.map(function(a){
      return fetch(a, {cache: "no-cache"}).then(function(r){ if(r && r.ok) return c.put(a, r); })
        .catch(function(){});
    }));
  }).then(function(){ return self.skipWaiting(); }));
});
self.addEventListener("activate", function(e){
  e.waitUntil(caches.keys().then(function(ks){
    return Promise.all(ks.filter(function(k){ return k !== CACHE; }).map(function(k){ return caches.delete(k); }));
  }).then(function(){ return self.clients.claim(); }));
});
/* "compartilhar" do celular (página instalada no Android): o WhatsApp manda a
   conversa exportada para ./compartilhar. Guarda o texto na cópia local e abre a
   Captura, que lê e apaga (ver captura.js). Nada sai do aparelho. */
/* v45: conversa com mídia (.zip) e áudio vêm inteiros, guardados à parte na
   cópia local; a Captura (audio.js) abre o .zip, transcreve os áudios e apaga. */
var BIN_MAX = 60 * 1024 * 1024;
function ehBinario(f){
  return /zip|audio\//i.test(f.type || "") || /\.(zip|opus|ogg|oga|m4a|mp3|aac|wav|amr|webm|3gp)$/i.test(f.name || "");
}
/* v73: print compartilhado vai para chave própria; a Captura (print.js) lê com a IA */
var IMG_MAX = 15 * 1024 * 1024;
function ehImagem(f){
  return /^image\//i.test(f.type || "") || /\.(png|jpe?g|webp)$/i.test(f.name || "");
}
function guardarImagens(c, imagens, texto){
  return Promise.all(imagens.slice(0, 10).map(function(f, i){
    if(f.size > IMG_MAX) return null;
    var chave = "./__compartilhado-img-" + i;
    return c.put(chave, new Response(f, {headers: {"Content-Type": f.type || "image/jpeg"}}))
      .then(function(){ return {nome: f.name || "print.jpg", chave: chave, tipo: f.type || ""}; });
  })).then(function(l){
    return c.put("./__compartilhado-img.json", new Response(JSON.stringify({imagens: l.filter(Boolean), texto: texto}), {headers: {"Content-Type": "application/json"}}));
  });
}
function receberCompartilhado(req){
  var destino = "./?compartilhado=1#captura";
  return req.formData().then(function(fd){
    var todos = fd.getAll("arquivos").filter(function(f){ return f && typeof f !== "string"; });
    var imagens = todos.filter(ehImagem);
    var arquivos = todos.filter(function(f){ return !ehImagem(f); });
    var temBin = arquivos.some(ehBinario);
    var textoSolto = [fd.get("titulo"), fd.get("texto")].filter(function(x){ return typeof x === "string" && x.trim(); }).join("\n");
    return caches.open(CACHE).then(function(c){
      /* só print (com ou sem legenda): a legenda vai junto da imagem, não vira anotação à parte */
      if(imagens.length && !arquivos.length) return guardarImagens(c, imagens, textoSolto);
      var antes = imagens.length ? guardarImagens(c, imagens, "") : Promise.resolve();
      return antes.then(function(){ return Promise.all(arquivos.slice(0, 20).map(function(f, i){
        if(ehBinario(f)){
          if(f.size > BIN_MAX) return {nome: f.name || "arquivo", texto: "", grande: true};
          var chave = "./__compartilhado-bin-" + i;
          return c.put(chave, new Response(f, {headers: {"Content-Type": f.type || "application/octet-stream"}}))
            .then(function(){ return {nome: f.name || "arquivo", chave: chave, tipo: f.type || ""}; });
        }
        if(f.size > 5 * 1024 * 1024) return {nome: f.name || "arquivo", texto: ""};
        return f.text().then(function(t){ return {nome: f.name || "conversa.txt", texto: t}; });
      })); }).then(function(lidos){
        if(temBin) destino = "./?compartilhadoAudio=1#captura";
        return c.put(temBin ? "./__compartilhado-bin.json" : "./__compartilhado.json",
          new Response(JSON.stringify({arquivos: lidos, texto: textoSolto}), {headers: {"Content-Type": "application/json"}}));
      });
    });
  }).catch(function(){}).then(function(){
    return Response.redirect(new URL(destino, self.registration.scope).href, 303);
  });
}
self.addEventListener("fetch", function(e){
  var req = e.request;
  if(req.method === "POST" && /\/compartilhar\/?$/.test(new URL(req.url).pathname)){
    e.respondWith(receberCompartilhado(req));
    return;
  }
  if(req.method !== "GET") return;
  if(new URL(req.url).origin !== self.location.origin) return;
  e.respondWith(
    fetch(req, {cache: "no-cache"}).then(function(resp){
      if(resp && resp.ok){
        var copia = resp.clone();
        caches.open(CACHE).then(function(c){ c.put(req, copia); });
      }
      return resp;
    }).catch(function(){
      /* sem rede: a cópia guardada; para a própria página, a raiz serve */
      return caches.match(req, {ignoreSearch: true}).then(function(r){
        return r || (req.mode === "navigate" ? caches.match("./") : Response.error());
      });
    })
  );
});
