---
name: seeu-autos
description: Usa o comando `seeu` (login do próprio usuário no SEEU, numa janela do Chrome) para CONSULTAR processos de EXECUÇÃO PENAL no SEEU (seeu.pje.jus.br) — capa, movimentações, documentos, texto dos documentos e download dos PDFs. Só leitura. Use quando o usuário falar em SEEU, execução penal, execução da pena, sentenciado, apenado, guia de execução, progressão de regime, livramento condicional, remição, cálculo de pena ou atestado de pena, ou pedir "seeu login" / disser que a sessão do SEEU expirou. Se vier só um número de processo (CNJ) sem dizer o sistema, use esta skill apenas se o contexto for execução penal; na dúvida, pergunte se é SEEU ou PJe. NÃO use para processos do PJe (para eles existe a skill pje-autos), nem para assinar, juntar, movimentar ou peticionar — o `seeu` não grava nada no SEEU.
---

# O SEEU pelo comando `seeu`

O `seeu` entra no SEEU (Sistema Eletrônico de Execução Unificado, o sistema de
execução penal dos tribunais) com o login do próprio usuário e **só lê**: capa,
movimentações, documentos, o texto dos documentos e os PDFs. Ele fala só com o
SEEU; nada passa por servidor de terceiros. Serve ao Claude Code e ao Codex, no
Windows, no WSL e no Linux.

## 1. Chamar o comando

Use o **caminho completo**: logo depois da instalação, o PATH do terminal ainda
não foi atualizado.

| Onde | Comando |
|---|---|
| Windows, Bash (Git Bash, o do Claude Code) | `"$LOCALAPPDATA/tecjustica-seeu/bin/seeu"` |
| Windows, PowerShell (o do Codex) | `& "$env:LOCALAPPDATA/tecjustica-seeu/bin/seeu.cmd"` |
| WSL, Linux, macOS | `~/.local/bin/seeu` |

Daqui em diante, `seeu` quer dizer esse caminho. Se o arquivo não existir, o
comando não está instalado: diga isso ao usuário e ofereça a instalação. **Só
rode com o OK dele.**

- Windows (PowerShell): `irm https://raw.githubusercontent.com/marcosmarf27/seeu-cli/main/instalar.ps1 | iex`
- WSL, Linux, macOS: `curl -fsSL https://raw.githubusercontent.com/marcosmarf27/seeu-cli/main/instalar.sh | sh`

**Para ler o resultado, use `--json`.** O stdout traz só o JSON, em ASCII (os
acentos vêm como `\u00e9`, imunes à página de código do terminal). As mensagens
para gente vão ao stderr.

| Saída | Significado | O que fazer |
|---|---|---|
| 0 | tudo certo | seguir |
| 1 | erro de uso (número inválido, opção errada, id que não existe) | ler a mensagem |
| 2 | sessão: não há login, ou expirou | login (seção 3) |
| 3 | concluído, mas algo ficou de fora | dizer ao usuário o que faltou (`falhas`, `erro`) |
| 4 | sem rede até o SEEU | seção 2 (sandbox) ou internet |

**Um `seeu` por vez.** Nunca rode dois em paralelo, nem em segundo plano ao
mesmo tempo: o SEEU derruba sessões que recebem rajadas de requisições, e o
usuário teria de logar de novo. Dentro de um comando o próprio `seeu` espaça as
requisições.

## 2. Se você é o Codex: o sandbox

No sandbox padrão do Codex a rede é barrada e só a pasta do projeto aceita
gravação. O `seeu` precisa de rede (e o `baixar` grava em `~/autos-seeu`).

- Saída **4** ("Sem rede até o SEEU") dentro do sandbox **não é sessão
  expirada**: não mande o usuário logar de novo.
- Rode o `seeu` **pedindo permissão para sair do sandbox** (com rede). Sem essa
  aprovação, peça ao usuário para rodar o comando num terminal comum e colar a
  saída.
- Para baixar dentro do projeto: `seeu baixar <CNJ> --destino ./autos-seeu`.

## 3. A sessão e o login

Comece por `seeu status --json`: `{"sessao": "viva"}` (saída 0) ou
`"expirada"` / `"ausente"` (saída 2).

Sem sessão viva:

1. Explique ao usuário, ANTES de rodar, os dois passos na janela do Chrome que
   vai abrir: (1) entrar pelo Login Corporativo PDPJ, como sempre; (2) **escolher
   a área de atuação — obrigatório**: o `seeu` só guarda a sessão depois que a
   mesa do SEEU abre. Você nunca digita nem pede a senha.
2. Rode `seeu login` em PRIMEIRO PLANO, com tempo de espera longo (até 10
   minutos): ele espera a pessoa terminar e prova a sessão antes de guardá-la.
3. Saída 0: siga. Saída 2: o login não terminou; pergunte o que aconteceu.

Se o usuário disser que já entrou e o `seeu login` segue esperando: quase sempre
falta escolher a área de atuação (o terminal mostra "FALTA UM PASSO"). Se a área
já foi escolhida, peça para ele clicar no menu **Processo** do SEEU na mesma
janela: o `seeu` reconhece essa tela e termina o login.

No **WSL**, o login feito no Windows (`seeu login` no PowerShell) já serve: o
`seeu` do WSL usa a sessão mais recente entre a dele e a do Windows. Sem tela
gráfica ou sem Chrome do Linux, o próprio `seeu login` explica esse caminho.

## 4. Ler um processo

| Comando | O que devolve (`--json`) |
|---|---|
| `seeu capa <CNJ>` | `{cnj, titulo, diasEmTramitacao, campos: {Juízo, Classe Processual, ...}, avisos}` |
| `seeu movimentos <CNJ>` | `{cnj, total, movimentos: [{seq, data, evento, complemento, movimentadoPor, papel, tipo, temArquivo}], avisos}` — da mais recente para a mais antiga |
| `seeu documentos <CNJ> [--mov 5,8]` | `{cnj, total, documentos: [{id, descricao, tipoDocumento, assinatura, arquivo, sigilo, movimento, dataMovimento, evento}], falhas, avisos}` |
| `seeu ler <CNJ> <id...>` | `{cnj, documentos: [{id, ..., paginas, paginasDigitalizadas, texto, aviso, erro}], falhas}` |
| `seeu baixar <CNJ> [id...] [--destino <pasta>]` | os PDFs e um `indice.json` em `~/autos-seeu/<CNJ>/`; `{cnj, pasta, documentos: [{..., arquivoLocal}], falhas}` |

O caminho econômico, nesta ordem:

1. `seeu movimentos <CNJ> --json`: a linha do tempo sai daqui, sem abrir
   documento. `temArquivo: true` diz quais movimentações têm documento.
2. `seeu documentos <CNJ> --mov <seqs> --json`: só das movimentações que
   interessam. Sem `--mov`, ele abre **todas** as que têm documento, uma
   requisição por movimentação; num processo grande isso demora.
3. `seeu ler <CNJ> <ids> --json`: o texto. O id é `5.1` (documento 1 da
   movimentação 5) ou `5` (todos os documentos da movimentação 5).

**Cite a fonte** de cada afirmação: a movimentação e o documento, como
"(mov. 5, doc. 5.1)". Se algo não está nos autos lidos, diga que não está.

### Cuidados

- **Página digitalizada não é página vazia.** `paginasDigitalizadas` lista as
  páginas sem camada de texto, e `aviso` diz o que fazer: baixe o documento com
  `seeu baixar <CNJ> <id>` e leia o PDF como imagem. Não conclua nada a partir
  do que não foi lido.
- `--assinada` e `--original` trazem o **envelope de assinatura** (CMS/PKCS#7,
  gravado como `.p7s`), não um PDF legível. Para ler, use a versão padrão.
- O aviso "Vieram 500 movimentações" significa que pode haver mais: a
  paginação além de 500 ainda não existe. Diga isso ao usuário.
- `falhas` lista as movimentações que não abriram: relate-as, não as esconda.

## 5. Privacidade e limites

- Um processo de execução identifica uma pessoa presa, e a capa traz dados
  pessoais (CPF, filiação, local de prisão). Não copie esses dados para fora do
  necessário, nem grave as saídas em pasta compartilhada.
- O `seeu` **só lê**. Para assinar, juntar, movimentar ou peticionar, o usuário
  usa o próprio SEEU: diga isso, não tente contornar.
