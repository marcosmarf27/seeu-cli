# CLAUDE.md — CLI `seeu`

CLI de linha de comando para o SEEU (execução penal), para uso no Claude Code, no
Codex e em outros agentes. **Não é extensão de navegador** (decisão de 01/12/2026).
Irmão do CLI `pje` ([marcosmarf27/pje-cli](https://github.com/marcosmarf27/pje-cli)):
de lá vieram `lib/chrome.mjs`, `lib/saida.mjs`, o `lib/wsl.mjs` e os instaladores.
Copie se precisar; não importe nada de lá.

Tudo o que foi medido no SEEU e nas plataformas, com data, está em
`docs/TECNICO.md`. Afirmação nova sobre o SEEU entra lá **com a data da medição**.
O `README.md` é para quem USA (público); detalhe técnico vai para o `docs/`.

## Regras

- **Só leitura.** Nenhum comando salva, assina, junta, movimenta ou chama
  `exportar.do`. Rotas novas: lista fechada, só GET/POST de leitura.
- **`_tj` nunca sai**: nem em log, `--json`, `indice.json`, teste ou fixture
  versionada. Ele vive em `interno` e `publico()` o remove; o teste
  "publico() tira todo _tj" guarda isso.
- **Nenhum dado real** (CNJ, nome, CPF, comarca) em código, teste, README, imagem
  ou commit. Use `0000000-00.0000.0.00.0000`. Fixture com HTML real fica fora do
  repositório. O repositório é PÚBLICO.
- **Ritmo**: uma requisição por vez (o cliente já espaça 400 ms). Nada de
  `Promise.all` contra o SEEU.
- **Não recarregar nem navegar a aba do SEEU do usuário** no Chrome dele: volta à
  escolha de área e pode cair no login. Teste com a sessão do próprio CLI.
- Marcador **positivo** para "deu certo": no SEEU, login, "A sessao expirou" e
  "Erro geral" vêm todos com HTTP 200.
- Charset: decodificar bytes como latin1 (`decodificar()`), nunca `res.text()`.

## Portabilidade (Windows, WSL, Linux, macOS)

- **Encerrar só por `sair()`** (`lib/sair.mjs`), nunca `process.exit()`: no
  Linux o exit corta a saída num pipe (medido: 131072 de 5000001 bytes).
- Mensagem que muda por plataforma é função PURA que recebe a plataforma
  (`dicaSemChrome`, `dicaSemPdftotext`, `faltaTela`, `pastaBase`), para o teste no
  Windows cobrir as outras.
- No WSL a sessão do Windows é **só lida** (`lib/wsl.mjs`): nunca gravada nem
  apagada daqui. A sessão do `seeu` guarda `cookies` (objeto), não o `cookie` do `pje`.
- Fontes em **LF** (o teste "fontes em LF" e o `.gitattributes` guardam isso).
  Conte CR com Node: o `grep -c $'\r'` dentro de `"$(...)"` no Git Bash contou
  todas as linhas.
- Instaladores: o `.ps1` só em ASCII, compatível com o PowerShell 5.1, tudo
  dentro de `& { }` e sem `exit`; o `.sh` em POSIX (`dash -n` passa).

## Armadilha de edição (vista em 01/12/2026)

As ferramentas Write/Edit trocaram escapes por caracteres crus: `\u00a0` virou
NBSP dentro de um regex, `\\s` dentro de string JS perdeu a barra e `\n` virou
quebra de linha real numa string de teste. Prefira construções **sem barra
invertida** (`String.fromCharCode(0xa0)`, classes `[ ]`, linhas num array com
`join(QUEBRA)`) e, depois de editar, rode a varredura. Em Markdown também (01/12/2026): `\u00e9` virou `é` no README e na skill, e isso NENHUMA varredura de caractere cru pega — confira com `grep u00e9`. A varredura:

```
node -e "for (const f of ['seeu.mjs',...require('fs').readdirSync('lib').map(x=>'lib/'+x)]) { const s=require('fs').readFileSync(f,'utf8'); if ([...s].some(c=>{const k=c.codePointAt(0); return (k>=0xe000&&k<=0xf8ff)||(k<32&&k!==10&&k!==13)||k===0xa0||k===0xfeff})) console.log('CRU', f) }"
```

## Verificar

```
node testes/correr.mjs                 # parsers, argumentos, sessão do WSL, dicas, LF
for f in seeu.mjs lib/*.mjs; do node --check $f; done
seeu status                            # sessão viva?
```

No WSL, a partir do clone em `/mnt/c/...`: `wsl -d Ubuntu --exec bash -ic '...'`
(o Node do nvm só aparece em shell interativo) com os testes e `seeu --versao`.
Instaladores: `powershell.exe -ExecutionPolicy Bypass` com
`SEEU_INSTALAR_SEM_PATH=1` e `sh instalar.sh` rodam em modo clone.

Teste de ponta a ponta precisa de sessão real (`seeu login`) e de um processo
que o usuário indicar — nunca deixe o número escrito no repositório.
