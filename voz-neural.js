/* ---------------- v70: voz neural offline ----------------
   Roda um modelo VITS (Piper) dentro da própria página: fonemizador e
   inferência compilados para WebAssembly, modelo de 63 MB baixado uma vez e
   guardado no disco do navegador (OPFS). Depois disso fala sem rede, sem conta,
   sem cota e sem mandar o texto para servidor nenhum.

   Por que isto existe: a máquina não tem voz em português instalada — só a
   Microsoft Zira, inglesa — e as vozes naturais do Narrador ficam numa caixa
   fechada que o WebView2 não enxerga. O Azure resolveria, mas não há assinatura.
   Esta é a saída que não depende de nada disso.

   O módulo não decide nada sozinho: só baixa quando alguém chama preparar(),
   porque 63 MB sem avisar, numa máquina de trabalho, é falta de educação. */
import { TtsSession, CachedFileReader } from "https://cdn.jsdelivr.net/npm/@jtsage/piper-tts-web@1.2.0/dist/piper-tts-web.js";

var ID = "pt_BR-cadu-medium";
var ARQUIVO = "pt_BR-cadu-medium.onnx";
/* o catálogo embutido da biblioteca é um espelho antigo e não tem o cadu, então
   o caminho vai à mão, para o repositório oficial da rhasspy */
var CAMINHO = "pt/pt_BR/cadu/medium/pt_BR-cadu-medium.onnx";
var PREFIXO = "rhasspy/piper-voices/resolve/main";

var VN = {
  id: ID,
  nome: "Cadu",
  mb: 63,
  estado: "ausente",   /* ausente | no_disco | baixando | abrindo | pronta | erro */
  pct: 0,
  erro: "",
  aoMudar: null,       /* a tela põe uma função aqui para se redesenhar */
  sessao: null,
  pedido: null
};

function mudou(estado){
  if(estado) VN.estado = estado;
  try{ if(typeof VN.aoMudar === "function") VN.aoMudar(VN); }catch(e){}
}

/* Responde se o modelo já está no disco deste navegador, sem baixar nada.
   É o que deixa a tela dizer "pronta" em vez de "baixar 63 MB" na segunda vez. */
VN.jaTem = function(){
  if(!(navigator.storage && navigator.storage.getDirectory)) return Promise.resolve(false);
  return navigator.storage.getDirectory()
    .then(function(raiz){ return raiz.getDirectoryHandle("piper"); })
    .then(function(dir){ return dir.getFileHandle(ARQUIVO); })
    .then(function(){ return true; }, function(){ return false; });
};

/* Baixa (se precisar) e deixa a sessão de pé. Chamar de novo devolve a mesma
   promessa: duas chamadas juntas não viram dois downloads de 63 MB. */
VN.preparar = function(){
  if(VN.pedido) return VN.pedido;
  VN.erro = ""; VN.pct = 0;
  /* "abrindo" e "baixando" são coisas diferentes para quem olha a tela: um leva
     segundos, o outro leva 63 MB. Por isso o estado inicial depende do disco. */
  mudou(VN.estado === "no_disco" ? "abrindo" : "baixando");
  var leitor = new CachedFileReader({
    modelPathPrefix: PREFIXO,
    pathMap: (function(){ var m = {}; m[ID] = CAMINHO; return m; })(),
    progress: function(p){
      if(p && p.total){ VN.pct = Math.round(p.loaded * 100 / p.total); mudou(); }
    }
  });
  VN.pedido = TtsSession.create({voiceId: ID, fileReader: leitor}).then(function(s){
    VN.sessao = s; VN.pct = 100; mudou("pronta"); return s;
  }, function(e){
    VN.pedido = null;                       /* deixa tentar de novo */
    VN.erro = String((e && e.message) || e).slice(0, 160);
    mudou("erro");
    throw e;
  });
  return VN.pedido;
};

/* Devolve um Blob de áudio. Quem chama decide o que fazer com ele — assim este
   módulo não precisa saber nada de volume, fila de fala ou interrupção. */
VN.falar = function(texto){
  return VN.preparar().then(function(s){ return s.predict(String(texto || "")); });
};

/* Apaga o modelo do disco, para quem quiser os 63 MB de volta. */
VN.apagar = function(){
  if(!(navigator.storage && navigator.storage.getDirectory)) return Promise.resolve(false);
  return navigator.storage.getDirectory()
    .then(function(raiz){ return raiz.getDirectoryHandle("piper"); })
    .then(function(dir){ return dir.removeEntry(ARQUIVO); })
    .then(function(){
      VN.sessao = null; VN.pedido = null; VN.pct = 0; mudou("ausente"); return true;
    }, function(){ return false; });
};

window.vozNeural = VN;
VN.jaTem().then(function(tem){ if(tem && VN.estado === "ausente") mudou("no_disco"); });
window.dispatchEvent(new Event("voz-neural-carregada"));
