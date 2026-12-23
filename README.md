# Download de Vídeos do YouTube

Aplicação web para baixar vídeos do YouTube a partir do link: vídeo em várias
qualidades (MP4/WebM), só o áudio (M4A/WebM), legendas (VTT/SRT/TXT) e a
miniatura. Interface inspirada na lógica e na identidade visual do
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

Não há build: é um único `index.html` com CSS e JavaScript embutidos.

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
   SRT/TXT; a miniatura é baixada como arquivo. Vídeo e áudio são **links
   diretos** para os servidores do YouTube (googlevideo).
5. O histórico (título, miniatura e link dos últimos 20 vídeos) fica no
   `localStorage` do navegador; nenhum arquivo é guardado.

## Limitações da versão estática

- **Vídeo e áudio separados:** o YouTube entrega as qualidades em faixas
  separadas (nos testes, `formatStreams` veio vazio) e, sem servidor para
  juntar as faixas, os arquivos de vídeo listados **não têm som**. A interface
  marca cada formato como "com áudio" ou "sem áudio" e oferece o áudio à
  parte. Para MP4 já com áudio em qualquer qualidade, use a versão com
  servidor (espaço do Muse).
- **Links diretos:** como os arquivos vêm de outro domínio sem CORS, o botão
  de download abre o arquivo na fonte; alguns navegadores reproduzem em vez
  de salvar — nesse caso, botão direito → "Salvar vídeo como…".
- **Dependência de instâncias públicas:** se nenhuma instância com API+CORS
  estiver no ar, ou o vídeo for privado, com restrição de idade ou live em
  andamento, a busca falha com aviso na tela.
- **Sem limite de tamanho** imposto pela página (a versão com servidor limita
  a 150 MB); arquivos 4K podem ser muito grandes.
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

## Uso responsável

Baixe apenas conteúdo próprio ou com autorização do detentor dos direitos,
respeitando os Termos de Serviço do YouTube e a legislação de direitos
autorais.
