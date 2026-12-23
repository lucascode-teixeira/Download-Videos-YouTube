"use strict";
/* ---------- utilidades ---------- */
const $ = (s) => document.querySelector(s);
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
function fmtBytes(n){
  n = Number(n); if(!n || !isFinite(n)) return "—";
  const u = ["B","KB","MB","GB"]; let i = 0;
  while(n >= 1024 && i < u.length - 1){ n /= 1024; i++; }
  return n.toFixed(n >= 100 ? 0 : 1).replace(".", ",") + " " + u[i];
}
function fmtDur(s){
  s = Number(s) || 0; const h = Math.floor(s/3600), m = Math.floor(s%3600/60), seg = s%60;
  return (h ? h + ":" + String(m).padStart(2,"0") : m) + ":" + String(seg).padStart(2,"0");
}
function extrairId(texto){
  texto = (texto || "").trim();
  if(/^[A-Za-z0-9_-]{11}$/.test(texto)) return texto;
  try{
    const u = new URL(texto.startsWith("http") ? texto : "https://" + texto);
    const host = u.hostname.replace(/^(www\.|m\.|music\.)/, "");
    if(host === "youtu.be") return u.pathname.split("/")[1] || null;
    if(host.endsWith("youtube.com") || host.endsWith("youtube-nocookie.com")){
      if(u.searchParams.get("v")) return u.searchParams.get("v");
      const m = u.pathname.match(/\/(shorts|embed|live|v)\/([A-Za-z0-9_-]{11})/);
      if(m) return m[2];
    }
  }catch(e){ /* não é URL */ }
  const m = texto.match(/[A-Za-z0-9_-]{11}/);
  return m ? m[0] : null;
}
function nomeArquivo(titulo, ext){
  const base = (titulo || "video").replace(/[\\/:*?"<>|]/g, "").trim().slice(0, 80) || "video";
  return base + "." + ext;
}
function baixarBlob(blob, nome){
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob); a.download = nome;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
}

/* ---------- instâncias Invidious (descoberta + fallback) ---------- */
const FALLBACK = ["https://yt.chocolatemoo53.com"];
async function descobrirInstancias(){
  try{
    const r = await fetch("https://api.invidious.io/instances.json?sort_by=type,users",
      {signal: AbortSignal.timeout(8000)});
    const lista = await r.json();
    const boas = lista
      .filter(([, d]) => d && d.type === "https" && d.api === true && d.cors === true)
      .map(([, d]) => d.uri.replace(/\/$/, ""));
    return [...new Set([...boas, ...FALLBACK])];
  }catch(e){
    return FALLBACK;
  }
}
async function buscarVideo(id){
  const instancias = await descobrirInstancias();
  let ultimoErro = null;
  for(const base of instancias){
    try{
      const r = await fetch(base + "/api/v1/videos/" + encodeURIComponent(id),
        {signal: AbortSignal.timeout(20000)});
      if(!r.ok) throw new Error("HTTP " + r.status);
      const dados = await r.json();
      if(dados && dados.error) throw new Error(dados.error);
      if(!dados || !dados.title) throw new Error("resposta vazia");
      return {dados, base};
    }catch(e){ ultimoErro = e; }
  }
  throw ultimoErro || new Error("nenhuma instância respondeu");
}

/* ---------- organização dos formatos ---------- */
function codecDe(f){
  const t = f.type || "";
  if(t.includes("avc1")) return "H.264";
  if(t.includes("vp9") || t.includes("vp09")) return "VP9";
  if(t.includes("av01")) return "AV1";
  if(t.includes("mp4a")) return "AAC";
  if(t.includes("opus")) return "Opus";
  return "";
}
function alturaDe(rotulo){
  const m = String(rotulo || "").match(/(\d+)p/);
  return m ? Number(m[1]) : 0;
}
function organizar(dados){
  // progressivos (vídeo+áudio juntos), quando existirem
  const progressivos = (dados.formatStreams || [])
    .filter(f => f.url)
    .map(f => ({rotulo: f.qualityLabel || f.resolution || "Vídeo", container: f.container || "mp4",
                codec: codecDe(f), tamanho: f.clen || f.size, url: f.url, comAudio: true}))
    .sort((a, b) => alturaDe(b.rotulo) - alturaDe(a.rotulo));

  const adapt = dados.adaptiveFormats || [];
  // vídeo adaptativo: 1 por qualidade+container, preferindo H.264/VP9
  const mapaVideo = new Map();
  for(const f of adapt){
    if(!(f.type || "").startsWith("video/") || !f.url) continue;
    const rotulo = f.qualityLabel || f.resolution;
    if(!rotulo) continue;
    const container = f.container || (f.type.includes("webm") ? "webm" : "mp4");
    const chave = rotulo + "|" + container;
    const atual = mapaVideo.get(chave);
    const pref = (x) => (codecDe(x) === "H.264" || codecDe(x) === "VP9") ? 1 : 0;
    if(!atual || pref(f) > pref(atual._f)){
      mapaVideo.set(chave, {_f: f, rotulo, container, codec: codecDe(f),
        tamanho: f.clen || f.size, url: f.url, comAudio: false});
    }
  }
  const videos = [...mapaVideo.values()]
    .sort((a, b) => alturaDe(b.rotulo) - alturaDe(a.rotulo) || a.container.localeCompare(b.container));

  // áudio adaptativo: melhor por container
  const mapaAudio = new Map();
  for(const f of adapt){
    if(!(f.type || "").startsWith("audio/") || !f.url) continue;
    const container = f.container || (f.type.includes("webm") ? "webm" : "m4a");
    const bitrate = Number(f.bitrate) || 0;
    const atual = mapaAudio.get(container);
    if(!atual || bitrate > atual.bitrate){
      mapaAudio.set(container, {rotulo: "Áudio " + container.toUpperCase(), container,
        codec: codecDe(f), bitrate, tamanho: f.clen || f.size, url: f.url, comAudio: true});
    }
  }
  const audios = [...mapaAudio.values()].sort((a, b) => b.bitrate - a.bitrate);
  return {progressivos, videos, audios};
}

/* ---------- juntar vídeo + áudio (ffmpeg.wasm, sob demanda) ---------- */
// Pares preferidos para MP4: vídeo H.264 (mp4) + áudio AAC (m4a).
function paresParaJuntar(dados){
  const adapt = dados.adaptiveFormats || [];
  const audiosM4a = adapt.filter(f => (f.type || "").startsWith("audio/mp4") && f.url)
    .sort((a, b) => (Number(b.bitrate) || 0) - (Number(a.bitrate) || 0));
  const audiosWebm = adapt.filter(f => (f.type || "").startsWith("audio/webm") && f.url)
    .sort((a, b) => (Number(b.bitrate) || 0) - (Number(a.bitrate) || 0));
  const audio = audiosM4a[0] || audiosWebm[0] || null;
  if(!audio) return {opcoes: [], audio: null};
  const videosMp4 = adapt.filter(f => (f.type || "").startsWith("video/mp4") && f.url && f.qualityLabel);
  // 1 por qualidade, preferindo H.264 (avc1) a AV1
  const mapa = new Map();
  for(const f of videosMp4){
    const atual = mapa.get(f.qualityLabel);
    const pref = (x) => (x.type || "").includes("avc1") ? 1 : 0;
    if(!atual || pref(f) > pref(atual)) mapa.set(f.qualityLabel, f);
  }
  const opcoes = [...mapa.values()]
    .sort((a, b) => alturaDe(b.qualityLabel) - alturaDe(a.qualityLabel))
    .map(f => ({rotulo: f.qualityLabel, codec: codecDe(f), video: f, audio,
                tamanho: (Number(f.clen) || 0) + (Number(audio.clen) || 0)}));
  return {opcoes, audio};
}
// As faixas vêm do googlevideo sem CORS; pelo domínio da instância
// (/videoplayback?...&local=true) a resposta traz CORS e o fetch funciona.
function urlProxy(base, url){
  try{
    const u = new URL(url);
    return base + u.pathname + u.search + (u.search ? "&" : "?") + "local=true";
  }catch(e){ return url; }
}
async function baixarFaixa(url, tamanhoEsperado, aoProgredir){
  const r = await fetch(url);
  if(!r.ok) throw new Error("HTTP " + r.status);
  const total = Number(r.headers.get("content-length")) || Number(tamanhoEsperado) || 0;
  if(!r.body || !r.body.getReader) return new Uint8Array(await r.arrayBuffer());
  const leitor = r.body.getReader();
  const pedacos = []; let recebido = 0;
  for(;;){
    const {done, value} = await leitor.read();
    if(done) break;
    pedacos.push(value); recebido += value.length;
    if(aoProgredir) aoProgredir(recebido, total);
  }
  const tudo = new Uint8Array(recebido); let pos = 0;
  for(const p of pedacos){ tudo.set(p, pos); pos += p.length; }
  return tudo;
}
let ffmpegPronto = null;
function carregarScript(src){
  return new Promise((resolve, reject) => {
    const s = document.createElement("script");
    s.src = src; s.onload = resolve; s.onerror = () => reject(new Error("falha ao carregar " + src));
    document.head.appendChild(s);
  });
}
async function carregarFFmpeg(aoProgredir){
  if(ffmpegPronto) return ffmpegPronto;
  const cdns = ["https://cdn.jsdelivr.net/npm", "https://unpkg.com"];
  let ultimoErro = null;
  for(const cdn of cdns){
    try{
      if(aoProgredir) aoProgredir("Baixando o juntador (ffmpeg.wasm, ~32 MB na primeira vez)…");
      if(!window.FFmpegWASM) await carregarScript(cdn + "/@ffmpeg/ffmpeg@0.12.15/dist/umd/ffmpeg.js");
      if(!window.FFmpegUtil) await carregarScript(cdn + "/@ffmpeg/util@0.12.2/dist/umd/index.js");
      const {FFmpeg} = window.FFmpegWASM;
      const {toBlobURL} = window.FFmpegUtil;
      const ffmpeg = new FFmpeg();
      const nucleo = cdn + "/@ffmpeg/core@0.12.10/dist/umd";
      await ffmpeg.load({
        coreURL: await toBlobURL(nucleo + "/ffmpeg-core.js", "text/javascript"),
        wasmURL: await toBlobURL(nucleo + "/ffmpeg-core.wasm", "application/wasm"),
        classWorkerURL: await toBlobURL(cdn + "/@ffmpeg/ffmpeg@0.12.15/dist/umd/814.ffmpeg.js", "text/javascript"),
      });
      ffmpegPronto = ffmpeg;
      return ffmpeg;
    }catch(e){ ultimoErro = e; }
  }
  throw ultimoErro || new Error("não foi possível carregar o juntador");
}
// Junta sem recodificar; se o MP4 recusar as faixas (ex.: Opus), converte só
// o áudio para AAC; último recurso: MKV com cópia das faixas.
async function juntarFaixas(videoBytes, extVideo, audioBytes, extAudio, aoProgredir){
  const ffmpeg = await carregarFFmpeg(aoProgredir);
  const entradaV = "video." + (extVideo || "mp4");
  const entradaA = "audio." + (extAudio || "m4a");
  const aoProgresso = ({progress}) => {
    if(aoProgredir && progress > 0 && progress <= 1)
      aoProgredir("Juntando vídeo e áudio… " + Math.round(progress * 100) + "%", progress);
  };
  ffmpeg.on("progress", aoProgresso);
  try{
    await ffmpeg.writeFile(entradaV, videoBytes);
    await ffmpeg.writeFile(entradaA, audioBytes);
    const tentativas = [
      {saida: "junto.mp4", tipo: "video/mp4", ext: "mp4",
       args: ["-i", entradaV, "-i", entradaA, "-c", "copy", "-movflags", "+faststart", "junto.mp4"]},
      {saida: "junto.mp4", tipo: "video/mp4", ext: "mp4",
       args: ["-i", entradaV, "-i", entradaA, "-c:v", "copy", "-c:a", "aac", "-b:a", "160k",
              "-movflags", "+faststart", "junto.mp4"]},
      {saida: "junto.mkv", tipo: "video/x-matroska", ext: "mkv",
       args: ["-i", entradaV, "-i", entradaA, "-c", "copy", "junto.mkv"]},
    ];
    let ultimoErro = null;
    for(const t of tentativas){
      try{
        const codigo = await ffmpeg.exec(t.args);
        if(codigo !== 0) throw new Error("ffmpeg retornou " + codigo);
        const dados = await ffmpeg.readFile(t.saida);
        if(!dados || !dados.length) throw new Error("arquivo final vazio");
        return {blob: new Blob([dados], {type: t.tipo}), ext: t.ext};
      }catch(e){ ultimoErro = e; }
    }
    throw ultimoErro || new Error("a junção falhou");
  }finally{
    ffmpeg.off("progress", aoProgresso);
    for(const nome of [entradaV, entradaA, "junto.mp4", "junto.mkv"]){
      try{ await ffmpeg.deleteFile(nome); }catch(e){}
    }
  }
}
function mostrarProgresso(prefixo, texto, fracao){
  const caixa = $("#prog-" + prefixo), barra = caixa.querySelector(".barra-prog");
  caixa.style.display = "block";
  barra.style.width = fracao == null ? "100%" : Math.min(100, Math.round(fracao * 100)) + "%";
  $("#prog-" + prefixo + "-texto").textContent = texto || "";
}
function esconderProgresso(prefixo){
  $("#prog-" + prefixo).style.display = "none";
  $("#prog-" + prefixo + "-texto").textContent = "";
}
const LIMITE_JUNTAR = 500 * 1024 * 1024; // memória do navegador

/* ---------- legendas: VTT -> SRT / TXT ---------- */
function vttParaSrt(vtt){
  return vtt.replace(/^WEBVTT.*\n/, "")
            .replace(/^(Kind|Language):.*\n/gm, "")
            .replace(/(\d{2}:\d{2}:\d{2})\.(\d{3})/g, "$1,$2")
            .replace(/^\s+/, "");
}
function vttParaTxt(vtt){
  return vtt.split(/\n\s*\n/)
    .map(bloco => bloco.split("\n").filter(l =>
      l && !l.startsWith("WEBVTT") && !l.includes("-->") && !/^\d+$/.test(l.trim()) &&
      !l.startsWith("Kind:") && !l.startsWith("Language:")))
    .flat().join("\n").replace(/<[^>]+>/g, "").trim() + "\n";
}

/* ---------- histórico local ---------- */
const CHAVE_HIST = "baixavideo-historico";
function lerHistorico(){ try{ return JSON.parse(localStorage.getItem(CHAVE_HIST)) || []; }catch(e){ return []; } }
function salvarHistorico(item){
  const hist = [item, ...lerHistorico().filter(h => h.id !== item.id)].slice(0, 20);
  try{ localStorage.setItem(CHAVE_HIST, JSON.stringify(hist)); }catch(e){}
  renderHistorico();
}
function renderHistorico(){
  const hist = lerHistorico();
  $("#historico").style.display = hist.length ? "block" : "none";
  $("#hist-lista").innerHTML = hist.map(h =>
    '<div class="hist-item">' +
      (h.thumb ? '<img src="' + esc(h.thumb) + '" alt="">' : "") +
      '<div class="hist-detalhes"><strong>' + esc(h.titulo) + '</strong><br>' +
      '<span class="quando">' + esc(new Date(h.quando).toLocaleString("pt-BR")) + "</span></div>" +
      '<button data-reabrir="' + esc(h.url) + '">Buscar de novo</button>' +
    "</div>").join("");
  document.querySelectorAll("[data-reabrir]").forEach(b => b.addEventListener("click", () => {
    $("#url").value = b.dataset.reabrir;
    $("#form").requestSubmit();
    window.scrollTo({top: 0, behavior: "smooth"});
  }));
}
$("#hist-limpar").addEventListener("click", () => {
  try{ localStorage.removeItem(CHAVE_HIST); }catch(e){}
  renderHistorico();
});

/* ---------- interface ---------- */
function mostrarStatus(tipo, html){
  const el = $("#status");
  el.className = "status " + tipo;
  el.innerHTML = html;
}
function esconderStatus(){ $("#status").className = "status"; $("#status").innerHTML = ""; }

function tabelaFormatos(itens, titulo){
  if(!itens.length) return "";
  const linhas = itens.map(f =>
    "<tr><td><strong>" + esc(f.rotulo) + "</strong> " +
      (f.comAudio ? '<span class="tag com-audio">com áudio</span>' : '<span class="tag sem-audio">sem áudio</span>') +
    "</td><td>" + esc((f.container || "").toUpperCase()) + (f.codec ? " · " + esc(f.codec) : "") +
      (f.bitrate ? " · " + Math.round(f.bitrate / 1000) + " kbps" : "") + "</td>" +
    "<td>" + fmtBytes(f.tamanho) + "</td>" +
    '<td class="alinhar-direita"><a class="btn-dl" href="' + esc(f.url) + '" target="_blank" rel="noopener" download>Download</a></td></tr>'
  ).join("");
  return '<div class="grupo"><h3>' + esc(titulo) + "</h3>" +
    "<table><thead><tr><th>Qualidade</th><th>Formato</th><th>Tamanho</th><th></th></tr></thead>" +
    "<tbody>" + linhas + "</tbody></table></div>";
}

let videoAtual = null; // {dados, base, id}

function renderResultado(dados, base, id){
  videoAtual = {dados, base, id};
  const thumbs = dados.videoThumbnails || [];
  const thumb = thumbs.find(t => t.quality === "maxres") || thumbs[0];
  $("#thumb").src = thumb ? thumb.url : "";
  $("#thumb").style.display = thumb ? "block" : "none";
  $("#titulo").textContent = dados.title || "Vídeo";
  $("#meta").innerHTML =
    (dados.author ? esc(dados.author) + " · " : "") +
    (dados.lengthSeconds ? fmtDur(dados.lengthSeconds) + " · " : "") +
    '<a href="https://www.youtube.com/watch?v=' + esc(id) + '" target="_blank" rel="noopener">ver no YouTube</a>';

  const {progressivos, videos, audios} = organizar(dados);
  const pares = paresParaJuntar(dados);
  videoAtual.pares = pares.opcoes;
  const seletorManual = $("#sel-juntar-manual");
  const botaoAutomatico = $("#btn-juntar-auto-manual");
  if(seletorManual && botaoAutomatico){
    seletorManual.innerHTML = pares.opcoes.length
      ? pares.opcoes.map((p, i) => '<option value="' + i + '">' + esc(p.rotulo) + " MP4" +
        (p.codec ? " (" + esc(p.codec) + ")" : "") + " + áudio " +
        (pares.audio.container || "m4a").toUpperCase() + (p.tamanho ? " · ~" + fmtBytes(p.tamanho) : "") + "</option>").join("")
      : "<option>Este vídeo não oferece um par de faixas compatível</option>";
    seletorManual.disabled = !pares.opcoes.length;
    botaoAutomatico.disabled = !pares.opcoes.length;
  }
  let html = "";
  if(pares.opcoes.length){
    const opcoesHtml = pares.opcoes.map((p, i) =>
      '<option value="' + i + '">' + esc(p.rotulo) + " MP4" + (p.codec ? " (" + esc(p.codec) + ")" : "") +
      " + áudio " + (pares.audio.container || "m4a").toUpperCase() +
      (p.tamanho ? " · ~" + fmtBytes(p.tamanho) : "") + "</option>").join("");
    html += '<div class="grupo"><h3>Vídeo + áudio juntos (MP4 com som)</h3>' +
      '<p class="nota">A página baixa as duas faixas e junta no seu navegador, sem recodificar. Na primeira vez baixa também o juntador (~32 MB, fica em cache).</p>' +
      '<div class="juntar-linha"><select id="sel-juntar" aria-label="Qualidade do MP4 com som">' + opcoesHtml + "</select>" +
      '<button class="btn-juntar" id="btn-juntar-auto">BAIXAR VÍDEO + ÁUDIO JUNTOS</button></div>' +
      '<div class="progresso" id="prog-auto"><div class="barra-prog"></div></div>' +
      '<div class="progresso-texto" id="prog-auto-texto"></div></div>';
  }
  if(progressivos.length){
    html += tabelaFormatos(progressivos, "Vídeo com áudio (pronto para baixar)");
  }
  if(videos.length){
    html += '<div class="grupo"><h3>Vídeo (sem áudio)</h3>' +
      '<p class="nota">O YouTube entrega estas qualidades em faixa separada do som. Baixe também o áudio abaixo, ou use um formato “com áudio” quando houver.</p></div>' +
      tabelaFormatos(videos, "Qualidades de vídeo").replace(/<h3>.*?<\/h3>/, "");
  }
  html += tabelaFormatos(audios, "Áudio");

  const legendas = dados.captions || [];
  if(legendas.length){
    const linhas = legendas.map((c, i) =>
      "<tr><td><strong>" + esc(c.label || c.language_code || "Legenda") + "</strong></td>" +
      "<td>VTT · SRT · TXT</td><td>—</td>" +
      '<td class="alinhar-direita-sem-quebra">' +
        '<button class="btn-dl" data-legenda="' + i + '" data-formato="vtt">VTT</button> ' +
        '<button class="btn-dl" data-legenda="' + i + '" data-formato="srt">SRT</button> ' +
        '<button class="btn-dl" data-legenda="' + i + '" data-formato="txt">TXT</button>' +
      "</td></tr>").join("");
    html += '<div class="grupo"><h3>Legendas</h3><table><thead><tr><th>Idioma</th><th>Formatos</th><th></th><th></th></tr></thead><tbody>' +
      linhas + "</tbody></table></div>";
  }

  if(thumb){
    html += '<div class="grupo"><h3>Miniatura</h3><table><tbody><tr>' +
      "<td><strong>Capa do vídeo</strong> " + (thumb.width ? '<span class="tag">' + thumb.width + "×" + thumb.height + "</span>" : "") + "</td>" +
      "<td>JPG</td><td>—</td>" +
      '<td class="alinhar-direita"><button class="btn-dl" id="btn-thumb">Download</button></td>' +
      "</tr></tbody></table></div>";
  }

  if(!progressivos.length && !videos.length && !audios.length){
    html = '<div class="grupo"><p class="nota">Nenhum formato de download foi retornado para este vídeo (pode ser live, privado ou com restrição).</p></div>';
  }
  $("#grupos").innerHTML = html;
  $("#resultado").style.display = "block";

  document.querySelectorAll("[data-legenda]").forEach(btn =>
    btn.addEventListener("click", () => baixarLegenda(Number(btn.dataset.legenda), btn.dataset.formato)));
  const btnThumb = $("#btn-thumb");
  if(btnThumb) btnThumb.addEventListener("click", baixarMiniatura);
  const btnJuntar = $("#btn-juntar-auto");
  if(btnJuntar) btnJuntar.addEventListener("click", baixarJunto);

  salvarHistorico({id, titulo: dados.title || id, thumb: thumb ? thumb.url : "",
    url: "https://www.youtube.com/watch?v=" + id, quando: Date.now()});
}

async function baixarLegenda(indice, formato){
  if(!videoAtual) return;
  const {dados, base} = videoAtual;
  const legenda = (dados.captions || [])[indice];
  if(!legenda) return;
  try{
    mostrarStatus("info", '<span class="girando"></span>Preparando legenda…');
    const url = legenda.url.startsWith("http") ? legenda.url : base + legenda.url;
    const r = await fetch(url, {signal: AbortSignal.timeout(20000)});
    if(!r.ok) throw new Error("HTTP " + r.status);
    const vtt = await r.text();
    const conteudo = formato === "srt" ? vttParaSrt(vtt) : formato === "txt" ? vttParaTxt(vtt) : vtt;
    baixarBlob(new Blob([conteudo], {type: "text/plain;charset=utf-8"}),
      nomeArquivo(dados.title + " - " + (legenda.label || "legenda"), formato));
    esconderStatus();
  }catch(e){
    mostrarStatus("erro", "Não consegui baixar essa legenda agora (" + esc(e.message) + "). Tente de novo em alguns instantes.");
  }
}

async function baixarMiniatura(){
  if(!videoAtual) return;
  const thumbs = videoAtual.dados.videoThumbnails || [];
  const thumb = thumbs.find(t => t.quality === "maxres") || thumbs[0];
  if(!thumb) return;
  try{
    const r = await fetch(thumb.url, {signal: AbortSignal.timeout(20000)});
    if(!r.ok) throw new Error("HTTP " + r.status);
    baixarBlob(await r.blob(), nomeArquivo(videoAtual.dados.title + " - miniatura", "jpg"));
  }catch(e){
    window.open(thumb.url, "_blank", "noopener");
  }
}

async function baixarJunto(event){
  if(!videoAtual || !videoAtual.pares) return;
  const origemManual = event && event.currentTarget && event.currentTarget.id === "btn-juntar-auto-manual";
  const seletor = origemManual ? $("#sel-juntar-manual") : $("#sel-juntar");
  const par = videoAtual.pares[Number(seletor && seletor.value)] || videoAtual.pares[0];
  if(!par) return;
  if(par.tamanho && par.tamanho > LIMITE_JUNTAR){
    mostrarStatus("aviso", "Esse par soma ~" + fmtBytes(par.tamanho) + ", acima do limite seguro de ~500 MB para juntar no navegador (memória). Escolha uma qualidade menor, ou baixe as faixas separadas.");
    return;
  }
  const btn = origemManual ? $("#btn-juntar-auto-manual") : $("#btn-juntar-auto");
  const prefixo = origemManual ? "auto-manual" : "auto";
  btn.disabled = true;
  try{
    const totalV = Number(par.video.clen) || 0, totalA = Number(par.audio.clen) || 0;
    const total = totalV + totalA;
    mostrarProgresso(prefixo, "Baixando a faixa de vídeo…", 0);
    const videoBytes = await baixarFaixa(urlProxy(videoAtual.base, par.video.url), totalV,
      (recebido, tot) => mostrarProgresso(prefixo,
        "Baixando vídeo… " + fmtBytes(recebido) + (tot ? " de " + fmtBytes(tot) : ""),
        total ? recebido / total * 0.8 : null));
    mostrarProgresso(prefixo, "Baixando a faixa de áudio…", total ? totalV / total * 0.8 : null);
    const audioBytes = await baixarFaixa(urlProxy(videoAtual.base, par.audio.url), totalA,
      (recebido, tot) => mostrarProgresso(prefixo,
        "Baixando áudio… " + fmtBytes(recebido) + (tot ? " de " + fmtBytes(tot) : ""),
        total ? (totalV + recebido) / total * 0.8 : null));
    const {blob, ext} = await juntarFaixas(videoBytes, "mp4", audioBytes,
      par.audio.container || "m4a",
      (texto, fracao) => mostrarProgresso(prefixo, texto, fracao == null ? 0.85 : 0.8 + fracao * 0.2));
    baixarBlob(blob, nomeArquivo(videoAtual.dados.title + " (" + par.rotulo + " com áudio)", ext));
    mostrarProgresso(prefixo, "Pronto! MP4 com som baixado (" + fmtBytes(blob.size) + ").", 1);
    esconderStatus();
  }catch(e){
    esconderProgresso(prefixo);
    mostrarStatus("erro",
      "Não consegui baixar e juntar as faixas agora (" + esc(e.message || e) + "). " +
      "A instância pública pode estar fora do ar ou bloqueando o download. " +
      "Alternativa: baixe o vídeo e o áudio separados nas listas abaixo e junte na seção " +
      '<a href="#juntar">Juntar áudio com vídeo já baixados</a>.');
  }finally{
    btn.disabled = false;
  }
}

/* ---------- juntar arquivos já baixados (manual) ---------- */
function extensaoDe(nome, padrao){
  const m = String(nome || "").toLowerCase().match(/\.([a-z0-9]{2,4})$/);
  return m ? m[1] : padrao;
}
function atualizarNomeArquivo(input, rotulo){
  const arq = input.files && input.files[0];
  $(rotulo).textContent = arq ? arq.name + " · " + fmtBytes(arq.size) : "Nenhum arquivo selecionado";
}
$("#arq-video").addEventListener("change", (e) => atualizarNomeArquivo(e.target, "#nome-video"));
$("#arq-audio").addEventListener("change", (e) => atualizarNomeArquivo(e.target, "#nome-audio"));
$("#btn-juntar-manual").addEventListener("click", juntarArquivosManuais);
$("#btn-juntar-auto-manual").addEventListener("click", baixarJunto);
async function juntarArquivosManuais(){
  const arqVideo = $("#arq-video").files[0];
  const arqAudio = $("#arq-audio").files[0];
  const status = $("#status-manual");
  const mostrar = (tipo, html) => { status.className = "status " + tipo; status.innerHTML = html; };
  if(!arqVideo || !arqAudio){
    mostrar("aviso", "Selecione os dois arquivos: o de vídeo (sem som) e o de áudio.");
    return;
  }
  if(arqVideo.size + arqAudio.size > LIMITE_JUNTAR){
    mostrar("aviso", "Os arquivos somam " + fmtBytes(arqVideo.size + arqAudio.size) +
      ", acima do limite seguro de ~500 MB para juntar no navegador (memória). Tente uma qualidade menor.");
    return;
  }
  const btn = $("#btn-juntar-manual");
  btn.disabled = true;
  status.className = "status"; status.innerHTML = "";
  try{
    mostrarProgresso("manual", "Lendo os arquivos…", 0.05);
    const videoBytes = new Uint8Array(await arqVideo.arrayBuffer());
    const audioBytes = new Uint8Array(await arqAudio.arrayBuffer());
    const {blob, ext} = await juntarFaixas(videoBytes, extensaoDe(arqVideo.name, "mp4"),
      audioBytes, extensaoDe(arqAudio.name, "m4a"),
      (texto, fracao) => mostrarProgresso("manual", texto, fracao == null ? 0.15 : 0.15 + fracao * 0.85));
    const baseNome = arqVideo.name.replace(/\.[^.]+$/, "") + " (com áudio)";
    baixarBlob(blob, nomeArquivo(baseNome, ext));
    mostrarProgresso("manual", "Pronto! Arquivo juntado baixado (" + fmtBytes(blob.size) + ").", 1);
  }catch(e){
    esconderProgresso("manual");
    mostrar("erro", "Não consegui juntar esses arquivos (" + esc(e.message || e) + "). " +
      "Confira se o primeiro é mesmo o vídeo e o segundo é o áudio do mesmo vídeo. " +
      "O par mais confiável é vídeo MP4 (H.264) + áudio M4A (AAC).");
  }finally{
    btn.disabled = false;
  }
}

$("#form").addEventListener("submit", async (ev) => {
  ev.preventDefault();
  const id = extrairId($("#url").value);
  if(!id){
    mostrarStatus("erro", "Não reconheci esse link. Cole um link válido do YouTube (watch, youtu.be ou Shorts).");
    return;
  }
  const btn = $("#btn");
  btn.disabled = true; btn.textContent = "BUSCANDO…";
  $("#resultado").style.display = "none";
  mostrarStatus("info", '<span class="girando"></span>Buscando os formatos do vídeo…');
  try{
    const {dados, base} = await buscarVideo(id);
    if(dados.liveNow){
      mostrarStatus("aviso", "Este vídeo é uma <strong>live em andamento</strong> — o download só fica disponível depois que ela terminar.");
      return;
    }
    esconderStatus();
    renderResultado(dados, base, id);
  }catch(e){
    mostrarStatus("erro",
      "Não consegui buscar este vídeo agora. Ele pode ser privado, ter restrição de idade, ou as instâncias públicas estão fora do ar. " +
      "Tente novamente em alguns minutos. <em>(" + esc(e.message || e) + ")</em>");
  }finally{
    btn.disabled = false; btn.textContent = "BAIXAR";
  }
});

renderHistorico();


