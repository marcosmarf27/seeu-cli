<p align="center">
  <img src="docs/logo.png" alt="TecJustiça" width="104">
</p>

<h1 align="center">seeu</h1>

<p align="center">
  <em>O SEEU, sistema de execução penal, no terminal, pronto para o Claude Code e o Codex</em>
</p>

<p align="center">
  <img alt="Windows, WSL e Linux" src="https://img.shields.io/badge/Windows%20%7C%20WSL%20%7C%20Linux-0F172A?style=flat-square">
  <img alt="Skill para o Claude Code" src="https://img.shields.io/badge/Claude%20Code-skill%20inclu%C3%ADda-2563EB?style=flat-square">
  <img alt="Skill para o Codex" src="https://img.shields.io/badge/Codex-skill%20inclu%C3%ADda-2563EB?style=flat-square">
  <img alt="Só leitura" src="https://img.shields.io/badge/SEEU-s%C3%B3%20leitura-0F172A?style=flat-square">
  <a href="LICENSE"><img alt="Licença AGPL-3.0" src="https://img.shields.io/badge/licen%C3%A7a-AGPL--3.0-0F172A?style=flat-square"></a>
</p>

<p align="center">
  <a href="#instalar">Instalar</a> ·
  <a href="#usar-com-o-claude-code-ou-o-codex">Usar com o Claude Code ou o Codex</a> ·
  <a href="#no-terminal-sem-agente">No terminal</a> ·
  <a href="#seu-login-e-seus-dados">Seu login e seus dados</a> ·
  <a href="#onde-funciona">Onde funciona</a> ·
  <a href="#problemas-comuns">Problemas comuns</a>
</p>

O `seeu` entra no **SEEU** (Sistema Eletrônico de Execução Unificado, `seeu.pje.jus.br`)
com **o seu login** e lê um processo de execução penal pelo terminal: a capa, as
movimentações, os documentos de cada movimentação, o **texto** desses documentos e os
PDFs. Com a skill que vem junto, o **Claude Code** e o **Codex** fazem a linha do tempo
da execução, resumem decisões e cálculos de pena e dizem de onde tiraram cada afirmação:
a movimentação e o documento.

**Só leitura.** O `seeu` não assina, não junta, não movimenta e não peticiona. Ele usa
as mesmas telas que o SEEU mostra a você, uma requisição por vez.

<p align="center">
  <img src="docs/capa.png" alt="Ilustração com dados fictícios: o terminal com seeu movimentos, mostrando a tabela de movimentações de um processo de execução, e seeu ler, mostrando o texto de uma decisão de progressão de regime" width="860">
</p>

## Instalar

### Windows

Abra o **PowerShell** (menu Iniciar → digite *PowerShell*) e cole esta linha:

```powershell
irm https://raw.githubusercontent.com/marcosmarf27/seeu-cli/main/instalar.ps1 | iex
```

Não precisa de administrador, e tudo fica dentro do seu perfil. Quando terminar, **feche
e abra o terminal e o Claude Code (ou o Codex)**: o comando novo só aparece nos programas
abertos depois da instalação.

<p align="center">
  <img src="docs/instalacao.png" alt="A instalação no Windows PowerShell: Node.js, o código do seeu, o comando seeu, a skill do Claude Code e do Codex e o leitor de PDF, terminando em Pronto" width="860">
</p>

<details>
<summary><b>O que o instalador faz, passo a passo</b></summary>

| Passo | O que acontece |
|---|---|
| Node.js | Usa o da máquina. Se não houver o 22.4 ou mais novo, baixa um **Node portátil** para a pasta do `seeu`, conferido pelo SHA-256 oficial. |
| Código | Baixa este repositório para `%LOCALAPPDATA%\tecjustica-seeu\app`. |
| Comando `seeu` | Cria o comando e põe a pasta dele no PATH do seu usuário (nunca no da máquina). |
| Skill | Copia a skill `seeu-autos` para `%USERPROFILE%\.claude\skills` (onde o Claude Code a encontra) e para `%USERPROFILE%\.agents\skills` (onde o Codex a encontra). |
| Leitor de PDF | Instala o **Poppler** (versão fixa, SHA-256 conferido): o `pdftotext` tira o texto dos documentos e o `pdftoppm` deixa o Claude Code ler PDF com mais de 10 páginas. Se a rede bloquear, o resto funciona. |

Rodar a mesma linha de novo **atualiza**: a sessão do SEEU e o que você já baixou ficam.

</details>

### WSL, Linux ou macOS

```sh
curl -fsSL https://raw.githubusercontent.com/marcosmarf27/seeu-cli/main/instalar.sh | sh
```

Instala o `seeu` e a skill sem `sudo`, e avisa o que falta e precisa de `sudo`: o Poppler
(`sudo apt install -y poppler-utils`) e, para a janela de login, um **Chrome do Linux**.

> **No WSL, o login do Windows serve.** O `seeu` do WSL usa a sessão mais recente entre a
> dele e a do Windows: faça o login no Windows (`seeu login` no PowerShell) e trabalhe no
> WSL, sem precisar do Chrome do Linux. `seeu status` diz de onde veio a sessão.

### Primeiro uso, em três passos

1. **Instale** com a linha acima e reabra o terminal (e o Claude Code ou o Codex).
2. **Entre no SEEU**: `seeu login` abre uma janela do Chrome. Faça o login (Login
   Corporativo PDPJ) e **escolha a área de atuação** — esse passo é **obrigatório**: a
   área liga a sessão a uma vara, e o `seeu` só guarda a sessão depois que a mesa do SEEU
   abre. Escolha a área da vara com que você trabalha (no teste, um processo de outra
   área da mesma vara também abriu). Com um agente, você nem precisa digitar o comando:
   ele abre a janela quando a sessão faltar.
3. **Use**: peça ao agente (*faça a linha do tempo da execução …*) ou rode `seeu status`
   para conferir a sessão e `seeu ajuda` para ver tudo.

Quando o SEEU encerrar a sessão (ele encerra depois de um tempo), é só `seeu login` de novo.

## Usar com o Claude Code ou o Codex

Abra o Claude Code ou o Codex numa pasta qualquer e peça em português, do seu jeito. A
skill `seeu-autos` entra sozinha quando o pedido fala de SEEU ou de execução penal; no
Codex você também pode chamá-la pelo nome, com `$seeu-autos`. Por exemplo:

> faça a linha do tempo da execução 0000000-00.0000.0.00.0000 e diga o que está pendente

<p align="center">
  <img src="docs/conversa.png" alt="Ilustração com dados fictícios: no Claude Code, o pedido da linha do tempo; o seeu lista as movimentações e lê dois documentos; a resposta traz os atos em ordem, cada um com a movimentação e o documento de onde saiu, e um ponto de atenção" width="860">
</p>

| Peça assim | O que você recebe |
|---|---|
| *faça a linha do tempo desta execução* | Os atos em ordem, com a movimentação e o documento de cada um |
| *o que diz a última decisão?* | O texto lido do documento, com o resumo e a fonte |
| *tem pedido de progressão pendente?* | O pedido, o que veio depois dele, ou o aviso de que não está nas movimentações |
| *baixe os documentos da movimentação 12* | Os PDFs numa pasta, com um `indice.json` |

### No Codex

O Codex roda os comandos num **sandbox sem rede**, que só grava na pasta do projeto. O
`seeu` precisa de rede: quando o Codex pedir, **aprove a execução fora do sandbox**. Se ela
for barrada, o `seeu` sai com o código 4 ("Sem rede até o SEEU"), que não é sessão
expirada. Para baixar PDFs dentro do projeto, use `--destino ./autos-seeu`.

## No terminal, sem agente

| Comando | O que faz |
|---|---|
| `seeu login` | Abre o SEEU num Chrome dedicado; você entra e escolhe a área de atuação. |
| `seeu status` | Diz se a sessão guardada ainda vale (e, no WSL, de onde ela veio). |
| `seeu capa <número>` | Juízo, sentenciado, classe e os demais campos da capa. |
| `seeu movimentos <número>` | As movimentações, da mais recente para a mais antiga. |
| `seeu documentos <número> [--mov 5,8]` | Os documentos (ids `5.1`, `5.2`…), de todas as movimentações ou das escolhidas. |
| `seeu ler <número> <id...>` | O **texto** dos documentos (`5.1`, ou `5` para todos da movimentação 5). |
| `seeu baixar <número> [id...]` | Os PDFs e um `indice.json` em `~/autos-seeu/<número>/` (`--destino` muda a pasta). |
| `seeu logout [--perfil]` | Apaga a sessão (e o perfil do Chrome dedicado). |

- `--json` dá a saída para agentes e scripts: só o JSON no stdout, em ASCII (acentos como
  `\u00e9`), e as mensagens no stderr.
- `--csv` dá uma planilha (movimentos, documentos) que o Excel abre com acento. No
  **PowerShell 5.1**, use `--csv planilha.csv`: o próprio `seeu` grava o arquivo, porque o
  `>` dessa versão estraga os acentos.
- Códigos de saída: `0` ok · `1` erro de uso · `2` sessão (rode `seeu login`) · `3`
  concluído com falhas · `4` sem rede.
- Rode **um `seeu` por vez**: dentro de um comando ele espaça as requisições; vários em
  paralelo martelam a mesma sessão.

Página digitalizada (só imagem) é dita como tal, com o número da página: o `seeu ler`
nunca a apresenta como lida. Para lê-la, baixe o PDF e abra como imagem.

## Seu login e seus dados

- **Você entra no SEEU pela janela do Chrome, como sempre.** O `seeu` nunca vê a sua
  senha: ele espera o login terminar, confere que a sessão vale e guarda os **cookies** que
  o SEEU deu ao navegador.
- **A sessão vale como o seu login.** Ela fica no seu perfil
  (`%LOCALAPPDATA%\tecjustica-seeu\sessao.json`, ou `~/.tecjustica-seeu/` no Linux). Não
  compartilhe essa pasta; `seeu logout` a apaga.
- **O Chrome do `seeu` é um perfil separado** do seu Chrome de sempre: desde o Chrome 136,
  só um perfil dedicado aceita ser controlado por programa. Os dois convivem.
- **Fala só com o SEEU.** A análise é feita pelo Claude Code ou pelo Codex, na sua conta.
- **Dados sensíveis.** Um processo de execução identifica uma pessoa presa, e a capa traz
  dados pessoais. Não grave as saídas em pasta compartilhada.

## Onde funciona

| Onde | Situação |
|---|---|
| ✅ **SEEU, perfil de Analista Judiciário** | Testado num processo real (versão 0.1.0, dezembro de 2026): login, capa, movimentações, documentos, leitura do texto (com página digitalizada detectada) e download. |
| ➖ **Outros perfis** (magistrado, outros cargos, MP, defensoria) | Devem funcionar, mas a tela depois da área de atuação pode ser outra, e o `seeu login` pode não perceber que terminou. Se testar no seu, [conte aqui](https://github.com/marcosmarf27/seeu-cli/issues/new?template=perfil.yml). |
| ➖ **Processo com mais de 500 movimentações** | Vêm as 500 primeiras, com um aviso: a paginação ainda não existe. |
| ➖ **Documento sigiloso** | Ainda não testado. |
| ✅ **Windows 10 e 11** · ✅ **WSL (Ubuntu)** · ➖ **Linux nativo** · ➖ **macOS** | No Windows e no WSL, testados os comandos, a sessão do Windows lida pelo WSL e os dois instaladores. O login com Chrome do Linux, o Linux nativo e o macOS ainda não foram testados. |
| ➖ **Codex** | A skill é instalada para ele; uma conversa completa ainda não foi testada. |

Os detalhes do que foi medido, com data, estão em [docs/TECNICO.md](docs/TECNICO.md).

## Problemas comuns

<details>
<summary><b>O <code>seeu login</code> continua esperando depois que eu entrei</b></summary>

Confira se você **escolheu a área de atuação**: sem ela o `seeu` não guarda a sessão, e ele
avisa isso no terminal ("FALTA UM PASSO").

Se você já escolheu e ele segue esperando, o seu perfil caiu numa tela que o `seeu` ainda
não conhece. Clique no menu **Processo** do SEEU nessa mesma janela: a tela de busca ele
reconhece, e o login termina. Depois, se puder, copie as linhas `. frames:` que ele
mostrou e [abra uma issue](https://github.com/marcosmarf27/seeu-cli/issues/new?template=perfil.yml),
sem número de processo nem nome.
</details>

<details>
<summary><b>"A janela mostra o SEEU, mas o servidor não reconhece a sessão"</b></summary>

A janela dedicada ficou aberta e a sessão expirou no servidor. Recarregue a página (F5)
nessa janela e faça o login de novo; o `seeu` continua esperando.
</details>

<details>
<summary><b>"o navegador não abriu a porta de depuração"</b></summary>

Uma política da máquina (ou o antivírus) bloqueia o controle do Chrome por programa.
</details>

<details>
<summary><b>"não achei o pdftotext (Poppler)"</b></summary>

No Windows, rode a linha de instalação de novo e reabra o terminal. No Linux,
`sudo apt install -y poppler-utils`; no macOS, `brew install poppler`. Os outros comandos
funcionam sem ele.
</details>

<details>
<summary><b>"esta versão é o envelope de assinatura (CMS/PKCS#7)"</b></summary>

`--assinada` e `--original` trazem o arquivo assinado, que não é um PDF legível. Para ler,
use a versão padrão (sem essas opções). Para guardá-lo, use `seeu baixar` (sai como `.p7s`).
</details>

<details>
<summary><b>"Sem rede até o SEEU" (saída 4)</b></summary>

O comando rodou num sandbox sem rede (o do Codex, ou o do Claude Code, quando ligado), ou
a internet caiu. Não é a sessão: aprove a execução do `seeu` fora do sandbox, ou rode o
comando num terminal comum.
</details>

<details>
<summary><b>"seeu não é reconhecido como comando"</b></summary>

Abra um terminal novo: o PATH muda só nos terminais abertos depois da instalação.
</details>

## Atualizar e desinstalar

- **Atualizar:** rode a mesma linha da instalação. A sessão e o que já foi baixado ficam.
- **Desinstalar no Windows:** `seeu logout --perfil`; apague as pastas
  `%LOCALAPPDATA%\tecjustica-seeu`, `%USERPROFILE%\.claude\skills\seeu-autos` e
  `%USERPROFILE%\.agents\skills\seeu-autos`; e tire do PATH do usuário as entradas que
  começam por `%LOCALAPPDATA%\tecjustica-seeu` (Configurações → *Editar as variáveis de
  ambiente da sua conta*).
- **Desinstalar no Linux:** `seeu logout --perfil`, e depois
  `rm -rf ~/.local/share/tecjustica-seeu ~/.local/bin/seeu ~/.claude/skills/seeu-autos ~/.agents/skills/seeu-autos ~/.tecjustica-seeu`.

## Para quem desenvolve

Sem dependências npm, Node 22.4+. Clone e rode:

```sh
node testes/correr.mjs                     # testes com HTML sintético e dados fictícios
node seeu.mjs ajuda
```

As regras do projeto (só leitura, nenhum dado real no repositório, o `_tj` nunca sai, uma
requisição por vez) estão no [CLAUDE.md](CLAUDE.md); o que foi medido no SEEU, em
[docs/TECNICO.md](docs/TECNICO.md).

## Licença e projeto

[AGPL-3.0-or-later](LICENSE). O `seeu` faz parte do projeto **TecJustiça**, irmão do
[`pje`](https://github.com/marcosmarf27/pje-cli), o mesmo jeito de trabalhar para os autos
e o painel do PJe. Problemas e sugestões, por
[issue](https://github.com/marcosmarf27/seeu-cli/issues/new/choose).
