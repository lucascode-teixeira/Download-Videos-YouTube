# Relatório de análise do projeto

**Data da análise:** 23/12/2026  
**Projeto:** Download de Vídeos do YouTube  
**Estado do repositório:** branch `main`, árvore de trabalho limpa; commits recentes adicionaram o site estático e a junção de faixas.

## Resumo executivo

O repositório contém uma aplicação web estática publicada pelo GitHub Pages. A estrutura da página está em `index.html`, a apresentação em `styles.css` e a lógica do navegador em `app.js`; `README.md` descreve instalação, funcionamento, limitações e validações anteriores. Não há servidor, sistema de build, dependências locais ou testes automatizados.

O fluxo principal recebe um ID de vídeo, consulta instâncias públicas do Invidious, organiza formatos e oferece downloads de faixas, legendas e miniatura. A junção de áudio e vídeo acontece localmente no navegador usando ffmpeg.wasm. O projeto está funcionalmente bem documentado, mas sua maior fragilidade operacional é depender de serviços públicos de terceiros (descoberta e instância Invidious, além do CDN do FFmpeg). A confiabilidade do download automático varia conforme esses serviços.

## Mapa do projeto

| Arquivo | Papel |
|---|---|
| `index.html` | Estrutura semântica e conteúdo da página. |
| `styles.css` | Apresentação visual e regras responsivas. |
| `app.js` | Parsing do link, consulta à API, formatos, downloads, histórico e junção. |
| `README.md` | Instruções para GitHub Pages, arquitetura, limitações e notas de testes manuais. |
| `.nojekyll` | Evita processamento Jekyll no GitHub Pages. |

## Fluxos identificados

1. **Busca:** o formulário extrai o ID e percorre instâncias Invidious descobertas em `api.invidious.io`, com uma instância fixa como fallback.
2. **Listagem:** os formatos adaptativos são separados em vídeo, áudio e faixas progressivas; legendas e miniaturas vêm dos dados da instância.
3. **Download avulso:** vídeo e áudio usam links externos; legendas e miniaturas são buscadas e salvas como Blob no navegador.
4. **Junção automática:** baixa as faixas via proxy da instância e executa FFmpeg no navegador. O núcleo é carregado sob demanda de CDN.
5. **Junção manual:** lê dois arquivos selecionados localmente e gera o arquivo combinado no navegador.
6. **Histórico:** título, miniatura, URL e horário dos últimos 20 itens são mantidos no `localStorage`.

## Pontos fortes

- Publicação simples: sem build ou backend próprio.
- A junção manual dá uma alternativa quando o proxy público falha e mantém os arquivos locais no dispositivo.
- A interface informa limitações de formatos, memória e instâncias públicas.
- Há fallback entre CDNs e tratamento de erros em operações de rede e FFmpeg.
- O README registra evidências de integração real, incluindo formatos e uma junção MP4 validada externamente.

## Riscos e lacunas para priorizar

### P1 — Disponibilidade depende de uma instância fixa

`FALLBACK` contém apenas `yt.chocolatemoo53.com`. A descoberta pública pode estar indisponível, retornar instâncias temporariamente quebradas ou não representar a melhor opção para o proxy de mídia. Como o download automático usa a mesma instância que resolveu os metadados, uma API funcional não garante que `/videoplayback?...&local=true` funcione. Isso é uma dependência central sem controle operacional do projeto.

**Próximo passo sugerido:** separar seleção de instância para metadados e proxy, adicionar limites/telemetria visual por tentativa e manter uma lista de fallback verificável ou uma alternativa manual clara.

### P1 — Memória real pode exceder o limite anunciado

O limite de 500 MiB soma apenas os tamanhos estimados das duas faixas. `baixarFaixa` acumula pedaços e depois copia tudo para um novo `Uint8Array`; o FFmpeg ainda mantém arquivos e saída em memória. O pico real pode ser várias vezes o total informado. Se `clen` não vier, a checagem pode não bloquear arquivos grandes.

**Próximo passo sugerido:** medir e documentar melhor o pico; bloquear ou avisar quando tamanho for desconhecido; avaliar streaming ou reduzir o limite conforme o ambiente.

### P2 — Parsing de URL aceita entradas fora do domínio

`extrairId` aceita qualquer trecho de 11 caracteres que corresponda ao padrão quando o parsing de domínio não encontra um ID. Também usa `endsWith("youtube.com")`, que pode aceitar hosts como `evil-youtube.com`. Isso pode causar consultas inesperadas e mensagens confusas.

**Próximo passo sugerido:** validar hostname por igualdade ou subdomínio (`host === domínio || host.endsWith("." + domínio)`), validar caminhos conhecidos e remover o fallback genérico que procura IDs em qualquer texto.

### P2 — Links de mídia externos não têm estratégia de salvamento uniforme

O atributo `download` em links cross-origin não é confiável em todos os navegadores; o README já menciona que alguns reproduzem o arquivo. É uma limitação do modelo de link direto, sem feedback de progresso ou confirmação de salvamento.

**Próximo passo sugerido:** manter a explicação próxima aos botões e verificar se os provedores oferecem endpoints compatíveis com CORS antes de prometer download forçado.

### P2 — Dependências carregadas em runtime sem integridade fixada

O FFmpeg é carregado de CDN público e a aplicação depende de globals UMD e versões específicas. Embora as versões estejam fixadas na URL, não há Subresource Integrity nem pacote local. Interrupções, mudanças de distribuição ou bloqueios de rede impedem a junção.

**Próximo passo sugerido:** documentar a política de dependências e avaliar hospedagem dos artefatos com versão e hashes, considerando o tamanho do site.

### P3 — Falta de validação repetível

Os testes descritos no README são manuais e datados. Não há suíte de testes ou checklist curto para funções puras como extração de ID, conversão VTT, escolha de formatos e montagem da URL de proxy. Mudanças podem quebrar essas partes sem detecção rápida.

**Próximo passo sugerido:** extrair ou expor as funções puras para testes e criar casos de regressão para URLs válidas/inválidas e formatos comuns.

## Plano de trabalho sugerido

1. **Endurecer a entrada:** corrigir validação de domínio e ID; cobrir com casos automatizados.
2. **Melhorar falhas de rede:** identificar em separado falha de descoberta, API e proxy; informar qual etapa falhou e oferecer retry útil.
3. **Rever proteção de memória:** tratar tamanhos ausentes e considerar o pico de memória, não apenas o tamanho estimado dos arquivos.
4. **Criar testes básicos:** parsing, seleção de faixas, conversão de legendas e construção de URL.
5. **Revisar UX de download:** deixar explícito quando o link abre outra aba e melhorar estados de progresso/erro.
6. **Atualizar documentação:** manter limitações e verificações de serviços de terceiros atualizadas, removendo resultados que já não representam o estado atual.

## Critérios de pronto para a primeira rodada

- Links com domínio parecido, ID malformado e caminhos não suportados são rejeitados com mensagem clara.
- Falhas no proxy podem ser distinguidas de falhas na consulta de metadados.
- Tamanhos desconhecidos não contornam silenciosamente o limite de memória.
- Testes repetíveis cobrem as funções de parsing e transformação sem depender de instâncias públicas.
- README descreve o comportamento observado e os passos de publicação atuais.

## Limites desta análise

Esta é uma revisão estática dos arquivos e da documentação presentes no repositório. Não executei testes nem fiz requisições a serviços externos nesta análise; as verificações de integração descritas acima são as registradas anteriormente no README.

