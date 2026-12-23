# Download de Vídeos do YouTube

Aplicação web para baixar vídeos do YouTube a partir do link: vídeo em várias
qualidades (MP4/WebM), **vídeo + áudio já juntados num MP4 com som**, só o
áudio (M4A/WebM), legendas (VTT/SRT/TXT) e a miniatura. Também junta, no
navegador, arquivos de vídeo e áudio que você baixou separados. Interface inspirada na lógica e na identidade visual do
[TurboScribe Downloader](https://turboscribe.ai/pt/downloader/youtube/video)
(barra e botão azuis `#007bff`, fundo cinza-claro com linhas diagonais, campo
único de URL + botão **BAIXAR**, cartões de recursos e seção explicativa).

É a versão **estática** (GitHub Pages) da aplicação. Também existe uma versão
completa, com servidor, no espaço "Download de Vídeos do YouTube" do Muse —
ela junta vídeo+áudio num MP4 único e impõe limite de 150 MB por arquivo.

## Como publicar no GitHub Pages

1. Suba `index.html`, `README.md` e `.nojekyll` para a raiz do repositório,
   na branch `main`.
2. No GitHub: **Settings → Pages → Build and deployment**:
   Source **Deploy from a branch**, Branch **`main`**, pasta **`/ (root)`**, salvar.
3. O site fica em `https://<usuario>.github.io/<repositorio>/`.

Não há build: `index.html`, `styles.css` e `app.js` são servidos diretamente pelo GitHub Pages.

## Como funciona

Sem servidor, tudo roda no navegador do visitante:

1. O link colado (watch, `youtu.be` ou Shorts) é reduzido ao ID do vídeo.
2. A página descobre instâncias públicas do [Invidious](https://invidious.io)
   em `https://api.invidious.io/instances.json`, filtrando as que têm API e
   CORS ativos, e consulta `GET /api/v1/videos/<id>` na primeira que responder
   (com fallback para uma instância conhecida caso a descoberta falhe).
3. Os formatos retornados são organizados em: progressivos com áudio (quando
   existirem), vídeo adaptativo por qualidade/container, melhor áudio por
   container, legendas e miniatura — com tamanho estimado de cada arquivo.
4. Legendas vêm em VTT da instância e são convertidas no navegador para
   SRT/TXT; a miniatura é baixada como arquivo. Vídeo e áudio avulsos são
   **links diretos** para os servidores do YouTube (googlevideo).
5. **Juntar vídeo + áudio:** o botão "Baixar vídeo + áudio juntos (MP4 com
   som)" baixa as duas faixas (vídeo MP4/H.264 na qualidade escolhida +
   melhor áudio M4A/AAC) **pelo domínio da instância**
   (`/videoplayback?...&local=true`, que responde com CORS — o link direto
   do googlevideo não tem CORS e o `fetch` seria bloqueado) e junta as
   faixas no navegador com [ffmpeg.wasm](https://ffmpegwasm.netlify.app/)
   (`-c copy`, sem recodificar), entregando um único MP4. O ffmpeg.wasm
   (~32 MB de `.wasm`) é carregado sob demanda de um CDN público
   (jsDelivr, com fallback unpkg) só na primeira junção e fica em cache;
   é a build single-thread, que não exige COOP/COEP (o GitHub Pages não
   permite esses cabeçalhos).
6. **Juntar arquivos já baixados:** a seção "Juntar áudio com vídeo já
   baixados" aceita o arquivo de vídeo e o de áudio selecionados do disco
   e faz a mesma junção localmente — nenhum arquivo sai do navegador.
   Se o MP4 recusar as faixas como estão (ex.: áudio Opus), só o áudio é
   convertido para AAC; último recurso é gerar MKV com cópia das faixas.
7. O histórico (título, miniatura e link dos últimos 20 vídeos) fica no
   `localStorage` do navegador; nenhum arquivo é guardado.

## Limitações da versão estática

- **Vídeo e áudio separados na fonte:** o YouTube entrega as qualidades em
  faixas separadas (nos testes, `formatStreams` veio vazio), então os
  arquivos de vídeo listados **não têm som** — a interface marca cada formato
  como "com áudio" ou "sem áudio". O botão de juntar (automático ou com
  arquivos já baixados) resolve isso no navegador; o par oferecido é vídeo
  MP4 (H.264, ou AV1 quando não há H.264 na qualidade) + áudio M4A (AAC),
  que é o par compatível com MP4 sem recodificar.
- **Juntar usa memória:** as duas faixas e o resultado ficam na memória do
  navegador durante a junção. A página bloqueia pares acima de ~500 MB
  somados; vídeos longos/em 4K podem falhar mesmo abaixo disso em aparelhos
  com pouca RAM — escolha uma qualidade menor ou use a versão com servidor
  (espaço do Muse, limite de 150 MB).
- **Primeira junção baixa ~32 MB** (ffmpeg.wasm de CDN público; depois fica
  em cache do navegador).
- **Links diretos:** como os arquivos avulsos vêm de outro domínio sem CORS,
  o botão de download abre o arquivo na fonte; alguns navegadores reproduzem
  em vez de salvar — nesse caso, botão direito → "Salvar vídeo como…".
- **Dependência de instâncias públicas:** se nenhuma instância com API+CORS
  estiver no ar, ou o vídeo for privado, com restrição de idade ou live em
  andamento, a busca falha com aviso na tela. O download das faixas para
  juntar depende do proxy da instância (`local=true`) responder com CORS;
  se ele falhar, a página avisa e indica o caminho manual (baixar separado
  e juntar os arquivos), que não depende de instância nenhuma.
- Histórico é local por navegador/dispositivo, sem sincronização.

## Testes realizados (23/12/2026)

- Descoberta de instâncias: `api.invidious.io` respondeu com CORS `*`;
  na data, 1 instância pública com API+CORS ativos
  (`yt.chocolatemoo53.com`) — as demais estavam com API desligada ou 403.
- Resolução de formatos com vídeos reais nessa instância:
  - `jNQXAC9IVRw` ("Me at the zoo"): 16 formatos adaptativos (144p/240p,
    áudios M4A/WebM), 2 legendas, 9 miniaturas; `formatStreams` vazio.
  - `aqz-KE-bpKQ` ("Big Buck Bunny 60fps 4K"): vídeo de 144p a 2160p60,
    áudios, 1 legenda automática, miniaturas; `formatStreams` vazio.
- Legendas: endpoint da instância retornou VTT com CORS `*` (conversão para
  SRT/TXT é feita no cliente). Miniatura: JPG com CORS `*`.
- Link direto de vídeo (googlevideo): respondeu 200, sem CORS e sem
  `Content-Disposition` — por isso o download é link direto, como descrito
  nas limitações. O proxy da instância (`?local=true`) retornou 403 e não é
  usado.
- Sintaxe do JavaScript validada com `node --check` e página servida
  localmente via `python3 -m http.server` (HTTP 200).

### Recurso de juntar (testes de 23/12/2026, madrugada)

- Instância `yt.chocolatemoo53.com` respondeu 403 a requisições sem
  User-Agent de navegador e 200 com `Access-Control-Allow-Origin: *` com
  User-Agent de navegador (que é o que o navegador do visitante envia).
- Link direto do googlevideo (com `Origin`): 206, **sem CORS** — `fetch`
  seria bloqueado. O mesmo arquivo pelo domínio da instância
  (`/videoplayback?...&local=true`): redireciona (307, com CORS) para um
  host da instância que responde 206 com `Access-Control-Allow-Origin: *`
  — é essa a rota usada para baixar as faixas e juntar.
- Download real das duas faixas de `jNQXAC9IVRw` por essa rota (vídeo
  itag 133, 240p H.264, 433.081 bytes; áudio itag 140, AAC ~130 kbps,
  309.288 bytes) e junção com o mesmo comando que a página usa
  (`ffmpeg -i video.mp4 -i audio.m4a -c copy -movflags +faststart`):
  MP4 válido de 744.413 bytes, faixas H.264 320×240 + AAC, 19,06 s
  (conferido com `ffprobe`).
- Par WebM (VP9) + Opus gerado localmente: cópia para MP4 funcionou no
  ffmpeg do sistema (9.1); como o núcleo do ffmpeg.wasm é mais antigo, a
  página tem a cadeia de reserva (converter só o áudio para AAC, depois
  MKV) caso a cópia direta seja recusada.
- CDN do ffmpeg.wasm conferido: `@ffmpeg/ffmpeg@0.12.15`,
  `@ffmpeg/util@0.12.2` e `@ffmpeg/core@0.12.10` (UMD) respondem 200 com
  CORS `*` no jsDelivr (e unpkg como reserva); o `.wasm` tem 32.232.419
  bytes (~32 MB).
- Funções de seleção de par e montagem da URL do proxy exercitadas no Node
  com a resposta real da instância (pares 240p/144p H.264 + AAC escolhidos
  corretamente). A junção dentro do navegador (ffmpeg.wasm) não foi
  executada neste ambiente sem navegador — o comando e as rotas foram
  validados como descrito acima.

## Uso responsável

Baixe apenas conteúdo próprio ou com autorização do detentor dos direitos,
respeitando os Termos de Serviço do YouTube e a legislação de direitos
autorais.

## Estrutura dos arquivos

- `index.html` contém a estrutura semântica e o conteúdo da página.
- `styles.css` contém a apresentação visual e os estilos responsivos.
- `app.js` contém a interatividade e a lógica executada no navegador.

Os arquivos CSS e JavaScript são carregados por caminhos relativos, compatíveis com publicação na raiz do GitHub Pages.

