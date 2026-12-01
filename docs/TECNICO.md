# Notas técnicas do `seeu`

O que foi **medido** no SEEU e nas plataformas, com data. Afirmação nova entra
aqui com a data da medição; o que ainda não foi medido fica na lista do fim.

## O SEEU por dentro (medido em 01/12/2026, SEEU em produção)

O SEEU é Struts, herdeiro do Projudi/TJPR. Não há API JSON para os autos: a "API
interna" são as rotas `*.do` que devolvem HTML.

| Fato | Valor |
|---|---|
| Login | Keycloak do PDPJ (`sso.cloud.pje.jus.br`, realm `pje`, client `seeu-frontend`). Depois do login, a pessoa escolhe a área de atuação (`postLogon.do`) e cai na mesa (`usuario/mesa*.do`). Frames, em ordem: `logon.do` (carregando) → `postLogon.do` (escolha da área) → `areaAtuacao.do > mesaAnalistaVep.do`. |
| Área de atuação | Amarra a sessão a uma vara: as rotas internas passam a levar `codVara`/`codTribunal`. Com uma área escolhida, abriu um processo de **outra área da mesma vara**. O `seeu login` a trata como **obrigatória** (só guarda a sessão depois da mesa). Não medido: as rotas de leitura ANTES da escolha, e processo de outra vara. |
| Sessão | Basta o pote de cookies do host. O SEEU está atrás de um AWS ALB com sticky session (`AWSALB*`) e o `JSESSIONID` é preso ao pod — vão todos juntos. |
| Charset | ISO-8859-1. `Response.text()` estraga os acentos; o CLI decodifica os bytes como latin1. |
| Página do processo | `GET /seeu/visualizacaoProcesso.do?actionType=visualizar&numeroUnico=<20 dígitos>` — sem `_tj`. **Com máscara no número, o SEEU responde "Erro geral".** Abriu um processo de outra área de atuação da mesma vara. |
| Movimentações | Tabela no HTML: `Seq. \| Data \| Evento \| Ações Auto. \| Movimentado Por`, duas `<tr>` por movimentação (principal `id="mov1Grau , TIPO, , SEMARQUIVO, …"` + detalhe `rowmovimentacoesN`). `movimentacoesPageSize` = 500. |
| Quais têm documento | A flag `SEMARQUIVO` no `id` da linha — sem requisição. |
| Documentos | `POST /seeu/processo/movimentacaoArquivoDocumento.do?_tj=…` com corpo `tipoLayout=1` (o `_tj` vem no `<script>` da linha). Devolve uma `<tr>` por documento: `5.1 Descrição`, `Tipo de Documento`, `Ass.:`, link e sigilo. |
| Download | `arquivo.do?_tj=…` responde **302** para uma URL pré-assinada do S3. O link padrão (`online.pdf`) leva ao PDF **carimbado** (`%PDF-`). "Versão assinada"/"Versão original" levam a um `.p7z` que é **CMS/PKCS#7 SignedData**, não PDF. O S3 não tem CORS: no navegador, `fetch` da página falha; no Node, funciona. |
| `_tj` | Token gerado pelo servidor, um por link. Não se monta: colhe-se do HTML e usa-se na mesma execução. **Nunca vai para disco, log ou `--json`.** |
| Sessão inválida | As rotas internas respondem **200** com 524 bytes e `<title>A sessao expirou</title>` — não redirecionam. Vale também para `arquivo.do`. |
| Sonda de sessão | `processo/buscaProcesso.do?actionType=iniciarSimples`: com sessão traz o formulário `processoBuscaForm`. `logon.do?actionType=inicio` **não serve**: mostra "Login Corporativo" mesmo logado. |
| Carimbo | Todo PDF traz o carimbo do SEEU em todas as páginas. Página escaneada tem ~577 caracteres, todos de carimbo; o CLI tira o carimbo antes de decidir se a página tem texto. |
| Exportar | O menu "Exportar ▼" oferece "Capa" e "Processo" (`/seeu/processo/exportar.do`). **Não usado** (gera carga no servidor). |

### Cuidados medidos

- **Ritmo:** uma requisição por vez, com 400 ms entre elas. Numa sessão de
  navegador, 16 POSTs seguidos do autocompletar da busca foram seguidos da queda
  da sessão (causa não isolada).
- **Não recarregar a aba do usuário:** o frameset do topo é estático e sempre
  carrega `logon.do?actionType=inicio`; recarregar volta à escolha de área, e em
  alguns casos ao login. Por isso o `seeu login` espera de forma passiva (lê a
  árvore de frames pelo CDP, sem requisição ao SEEU) e usa um perfil próprio do
  Chrome.
- **Download sem sessão:** `arquivo.do` responde 200 `text/html` com "A sessao
  expirou". O CLI recusa todo download que vem como HTML do SEEU. O `_tj`
  sozinho, sem a sessão, não dá acesso ao arquivo.
- **Sessões simultâneas:** a sessão do Chrome dedicado (CLI) e a do Chrome normal
  do mesmo usuário conviveram no teste.

## Portabilidade (medido em 01/12/2026)

| Fato | Medida | O que o CLI faz |
|---|---|---|
| `process.exit()` corta a saída num pipe no Linux | `console.log` de 5 MB + `exit`: Windows 5000001 de 5000001 bytes; **WSL 131072** (65536 com leitor lento) | `lib/sair.mjs`: código em `process.exitCode`, saída só depois de stdout e stderr esvaziarem. Medido de novo: 5000001 de 5000001, código de saída preservado, `\| head` termina calado. |
| O `>` do PowerShell 5.1 regrava a saída em UTF-16 | `seeu ... --csv > x.csv` começa com `ff fe`; no pwsh 7 e no bash, `ef bb bf` | `--csv arquivo.csv`: o próprio CLI grava (UTF-8 com BOM, `ef bb bf`). |
| No WSL, o atalho do Git Bash do Windows aparece no PATH | `seeu` resolvia para `/mnt/c/.../seeu` → `MODULE_NOT_FOUND` (Node do Linux com caminho `C:/`) | O `instalar.sh` grava `~/.local/bin/seeu`, que vem antes no PATH. |
| Sessão do Windows lida no WSL | `seeu status` no WSL achou `%LOCALAPPDATA%\tecjustica-seeu\sessao.json` pelo interop e disse a origem; o arquivo do Windows ficou intocado | `lib/wsl.mjs`: vale a mais recente; a do Windows só é lida. |
| Node do nvm fora do PATH em shell não interativo | `bash -c`: `node` ausente; `bash -ic`: v24 do nvm | O `instalar.sh` grava o caminho ABSOLUTO do Node no lançador. |
| Instaladores | Modo clone: `instalar.ps1` no PowerShell 5.1 (baixou o Poppler, SHA-256 conferido) e `instalar.sh` no Ubuntu do WSL. As duas **linhas publicadas** (`irm … \| iex` e `curl … \| sh`) rodaram a partir do GitHub: comando, skill e Poppler reaproveitado; o atalho de Git Bash e o `seeu.cmd` (PowerShell 5.1 e 7) responderam; o app baixado passou nos testes no WSL | — |
| Fim de linha num clone do Windows | `git clone` com `core.autocrlf=true`: fontes e `instalar.sh` saem em LF, os 20 testes passam | `.gitattributes` com `eol=lf`. |

**Armadilha de medição:** no Git Bash desta máquina, `grep -c $'\r'` dentro de
`"$(...)"` contou TODAS as linhas de cada arquivo, como se todo fonte estivesse
em CRLF. Contado com Node, só dois arquivos estavam. Conte bytes com Node.

## Ainda não medido

- Processo com mais de 500 movimentações (paginação). O CLI avisa quando vêm 500.
- Documento sigiloso (nível de sigilo diferente de "Público").
- A tela de chegada depois da área de atuação foi medida em UM perfil
  (`mesaAnalistaVep.do`, Analista Judiciário). O `login` espera por
  `usuario/mesa*.do`, `processo/…` ou `visualizacaoProcesso.do`; outro perfil
  (juiz, outro cargo, MP, defensoria) pode cair noutra tela e o login não
  terminar.
- A prova da sessão no fim do `login` (uma sonda antes de gravar) ainda não rodou
  num login real.
- `seeu login` com Chrome do Linux (WSLg ou Linux nativo), macOS, e o Chromium em
  snap (o confinamento do snap pode recusar o perfil em `~/.tecjustica-seeu`).
- A versão 0.2.0 (escolha de sessão no WSL, `sair()`, `--csv arquivo`) contra um
  SEEU vivo.
- A remoção do carimbo foi medida em PDFs com carimbo do SEEU e de origem eSAJ;
  outras origens podem ter outro texto.
- `--assinada` e `--original` levaram ao MESMO objeto no teste; o `.p7s` não é
  desempacotado.
- Uma conversa completa no Codex usando a skill.
- O passo do `instalar.ps1` que grava o PATH do usuário no registro (copiado do
  instalador do `pje`): nas rodadas de 01/12/2026 ele foi pulado com
  `SEEU_INSTALAR_SEM_PATH=1`.

## Mapa do código

| arquivo | papel |
|---|---|
| `seeu.mjs` | comandos e saídas |
| `lib/argumentos.mjs` | argumentos (puro, testado) |
| `lib/login.mjs` | `seeu login`: Chrome dedicado, espera passiva por CDP, prova da sessão |
| `lib/chrome.mjs` | piloto do Chrome por CDP (veio do CLI `pje`) |
| `lib/seeu-http.mjs` | cliente: cookies, ritmo, latin1, sessão expirada, download pelo S3 |
| `lib/sessao.mjs` | sonda de sessão com marcador positivo |
| `lib/wsl.mjs` | no WSL, a sessão do Windows como reserva |
| `lib/paginas.mjs` | leitura PURA do HTML: capa, movimentos, documentos |
| `lib/processo.mjs` | orquestração: abrir processo → documentos |
| `lib/pdf.mjs` | texto pelo `pdftotext`, com detecção de página digitalizada |
| `lib/html.mjs` | utilitários de HTML sem DOM |
| `lib/saida.mjs` | JSON ASCII, CSV e tabela (veio do CLI `pje`) |
| `lib/sair.mjs` | encerrar sem cortar a saída |
| `lib/config.mjs` | onde ficam sessão, perfil e preferências |
| `skill/seeu-autos/` | a skill do Claude Code e do Codex |
| `instalar.ps1`, `instalar.sh` | instaladores de uma linha |
| `testes/correr.mjs` | testes com HTML **sintético** e dados fictícios |
