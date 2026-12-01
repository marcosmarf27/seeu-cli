#!/bin/sh
# Instalador do `seeu` para WSL, Linux e macOS: o CLI do SEEU (execucao penal)
# e a skill que ensina o Claude Code e o Codex a usa-lo.
#
# UMA LINHA (sem sudo):
#
#   curl -fsSL https://raw.githubusercontent.com/marcosmarf27/seeu-cli/main/instalar.sh | sh
#
# Rodar de novo ATUALIZA: o codigo e a skill sao trocados; a sessao do SEEU e o
# que ja foi baixado ficam.
#
# O QUE ELE FAZ (tudo dentro do $HOME):
#   1. Node.js 22.4+: usa o da maquina; sem ele, baixa um Node PORTATIL para
#      ~/.local/share/tecjustica-seeu/node, conferido pelo SHASUMS256 oficial.
#   2. o codigo (tarball do repositorio publico) em ~/.local/share/tecjustica-seeu/app
#   3. o comando `seeu` em ~/.local/bin
#   4. a skill em ~/.claude/skills/seeu-autos (Claude Code) e em
#      ~/.agents/skills/seeu-autos (Codex)
#
# O que ele NAO faz, e so AVISA, porque exige sudo: instalar o Poppler (o
# `seeu ler` tira o texto dos PDFs com o `pdftotext`) e um Chrome do Linux (o
# `seeu login` abre a janela de login nele). No WSL o login feito no Windows
# serve: o `seeu` daqui usa a sessao mais recente dos dois lados.
#
# Adaptado do instalador do CLI irmao `pje` (marcosmarf27/pje-cli). O clone so
# vale quando este ARQUIVO e executado de dentro dele: sob `curl | sh` o $0 e
# "sh", e a pasta atual da pessoa nunca e tomada por clone.

set -eu

REPO_TGZ="https://github.com/marcosmarf27/seeu-cli/archive/refs/heads/main.tar.gz"
NODE_SHAS="https://nodejs.org/dist/latest-v22.x/SHASUMS256.txt"
BASE="${XDG_DATA_HOME:-$HOME/.local/share}/tecjustica-seeu"
APP="$BASE/app"
NODEDIR="$BASE/node"
BIN="$HOME/.local/bin"
SKILL="$HOME/.claude/skills/seeu-autos"
SKILLCODEX="$HOME/.agents/skills/seeu-autos"
TMP="$(mktemp -d 2>/dev/null || echo "/tmp/seeu-instalar-$$")"
mkdir -p "$TMP"
trap 'rm -rf "$TMP"' EXIT

passo() { printf '\n=> %s\n' "$1"; }
feito() { printf '   %s\n' "$1"; }
aviso() { printf '   %s\n' "$1"; }
falhar() {
  printf '\n   A instalacao parou: %s\n' "$1" >&2
  printf '   Rode o mesmo comando de novo; o que ja foi feito e reaproveitado.\n' >&2
  exit 1
}

baixar() { # url destino
  if command -v curl >/dev/null 2>&1; then curl -fsSL "$1" -o "$2"
  elif command -v wget >/dev/null 2>&1; then wget -qO "$2" "$1"
  else falhar "preciso do curl ou do wget"; fi
}

sha256() {
  if command -v sha256sum >/dev/null 2>&1; then sha256sum "$1" | cut -d' ' -f1
  else shasum -a 256 "$1" | cut -d' ' -f1; fi
}

# 22.4+: o `seeu login` fala com o Chrome pelo WebSocket GLOBAL do Node, estavel
# so a partir da 22.4.
node_serve() {
  [ -x "$1" ] || command -v "$1" >/dev/null 2>&1 || return 1
  "$1" -e 'const [a,b]=process.versions.node.split(".").map(Number);process.exit(a>22||(a===22&&b>=4)?0:1)' 2>/dev/null
}

printf 'Instalador do seeu -- o SEEU para o Claude Code e o Codex\n'
mkdir -p "$BASE"

# --- 1. Node ---------------------------------------------------------------
passo "Node.js"
NODE=""
if command -v node >/dev/null 2>&1 && node_serve "$(command -v node)"; then
  NODE="$(command -v node)"
  feito "usando o Node da maquina: $NODE"
elif node_serve "$NODEDIR/bin/node"; then
  NODE="$NODEDIR/bin/node"
  feito "usando o Node portatil ja instalado"
else
  case "$(uname -s)" in
    Linux) SO=linux ;;
    Darwin) SO=darwin ;;
    *) falhar "sistema nao suportado: $(uname -s)" ;;
  esac
  case "$(uname -m)" in
    x86_64|amd64) ARQ=x64 ;;
    aarch64|arm64) ARQ=arm64 ;;
    *) falhar "processador nao suportado: $(uname -m)" ;;
  esac
  aviso "Node 22.4+ nao encontrado -- baixando um Node portatil (~30 MB, sem sudo)"
  baixar "$NODE_SHAS" "$TMP/SHASUMS256.txt"
  LINHA="$(grep -E "^[0-9a-f]{64}  node-v22[.][0-9]+[.][0-9]+-$SO-$ARQ[.]tar[.]gz$" "$TMP/SHASUMS256.txt" | head -1)"
  [ -n "$LINHA" ] || falhar "nao achei o Node 22 para $SO-$ARQ em nodejs.org"
  HASH="${LINHA%% *}"
  NOME="${LINHA##* }"
  baixar "${NODE_SHAS%SHASUMS256.txt}$NOME" "$TMP/$NOME"
  [ "$(sha256 "$TMP/$NOME")" = "$HASH" ] || falhar "o Node baixado nao confere com o SHA-256 publicado"
  mkdir -p "$TMP/node"
  tar -xzf "$TMP/$NOME" -C "$TMP/node"
  rm -rf "$NODEDIR"
  mv "$TMP/node/${NOME%.tar.gz}" "$NODEDIR"
  NODE="$NODEDIR/bin/node"
  node_serve "$NODE" || falhar "o Node portatil nao respondeu depois de instalado"
  feito "Node portatil em $NODEDIR"
fi

# --- 2. Codigo -------------------------------------------------------------
passo "Codigo do seeu"
AQUI=""
case "$0" in
  */instalar.sh|instalar.sh) AQUI="$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)" ;;
esac
if [ -n "$AQUI" ] && [ -f "$AQUI/seeu.mjs" ]; then
  APP="$AQUI"
  feito "usando o clone deste diretorio: $APP"
else
  baixar "$REPO_TGZ" "$TMP/seeu-cli.tar.gz"
  mkdir -p "$TMP/codigo"
  tar -xzf "$TMP/seeu-cli.tar.gz" -C "$TMP/codigo"
  NOVO="$(find "$TMP/codigo" -mindepth 1 -maxdepth 1 -type d | head -1)"
  [ -n "$NOVO" ] && [ -f "$NOVO/seeu.mjs" ] || falhar "o pacote baixado nao tem seeu.mjs"
  # So o `app` e trocado: a sessao e o config moram fora dele (~/.tecjustica-seeu).
  rm -rf "$APP"
  mv "$NOVO" "$APP"
  feito "codigo em $APP"
fi

# --- 3. Comando seeu -------------------------------------------------------
passo "Comando seeu"
mkdir -p "$BIN"
printf '#!/bin/sh\nexec "%s" "%s" "$@"\n' "$NODE" "$APP/seeu.mjs" > "$BIN/seeu"
chmod +x "$BIN/seeu"
"$BIN/seeu" ajuda >/dev/null 2>&1 || falhar "o comando seeu nao respondeu"
feito "seeu em $BIN/seeu"

# --- 4. Skill --------------------------------------------------------------
passo "Skill do Claude Code e do Codex"
[ -f "$APP/skill/seeu-autos/SKILL.md" ] || falhar "a skill nao veio no pacote"
for ALVO in "$SKILL" "$SKILLCODEX"; do
  rm -rf "$ALVO"
  mkdir -p "$(dirname "$ALVO")"
  cp -R "$APP/skill/seeu-autos" "$ALVO"
  feito "skill seeu-autos em $ALVO"
done

# --- 5. PATH ---------------------------------------------------------------
passo "PATH"
case ":$PATH:" in
  *":$BIN:"*) feito "$BIN ja esta no PATH" ;;
  *)
    RC="$HOME/.bashrc"
    [ "$(basename "${SHELL:-}")" = "zsh" ] && RC="$HOME/.zshrc"
    LINHA_PATH='export PATH="$HOME/.local/bin:$PATH"'
    if [ -f "$RC" ] && grep -qF "$LINHA_PATH" "$RC"; then
      feito "$RC ja tinha a linha do PATH"
    else
      printf '\n# seeu (SEEU pelo terminal)\n%s\n' "$LINHA_PATH" >> "$RC"
      feito "adicionado ao $RC"
    fi
    aviso "Abra um terminal NOVO (ou: . $RC) para o comando seeu existir."
    ;;
esac

# --- 6. O que fica por conta da pessoa ---------------------------------------
if ! command -v pdftotext >/dev/null 2>&1 || ! command -v pdftoppm >/dev/null 2>&1; then
  passo "Falta o Poppler (o seeu ler tira o texto dos PDFs com ele)"
  if [ "$(uname -s)" = "Darwin" ]; then aviso "brew install poppler"
  else aviso "sudo apt install -y poppler-utils"; fi
fi
if [ "$(uname -s)" = "Linux" ]; then
  ACHOU=""
  for c in google-chrome google-chrome-stable chromium chromium-browser microsoft-edge; do
    command -v "$c" >/dev/null 2>&1 && ACHOU=1
  done
  [ -x /opt/google/chrome/chrome ] && ACHOU=1
  if [ -z "$ACHOU" ]; then
    passo "Falta um Chrome do Linux (o seeu login abre a janela de login nele)"
    if [ -n "${WSL_DISTRO_NAME:-}" ]; then
      aviso "No WSL ha um atalho: faca o login no WINDOWS (seeu login no PowerShell)."
      aviso "O seeu daqui usa a sessao mais recente dos dois lados, sozinho."
      aviso "Ou instale o Chrome do Linux:"
    fi
    aviso "wget https://dl.google.com/linux/direct/google-chrome-stable_current_amd64.deb"
    aviso "sudo apt install -y ./google-chrome-stable_current_amd64.deb"
  fi
fi

cat <<EOF

Pronto.

No Claude Code ou no Codex, e so pedir, por exemplo:
  faca a linha do tempo da execucao 0000000-00.0000.0.00.0000 no SEEU
No Codex, aprove o seeu fora do sandbox: ele precisa de rede.

Na primeira vez ele abre a janela do SEEU para voce entrar e escolher a area de atuacao.

Sem agente:
  seeu login
  seeu movimentos 0000000-00.0000.0.00.0000
  seeu ajuda

Atualizar: rode a mesma linha da instalacao de novo.
Desinstalar: seeu logout --perfil ; rm -rf "$BASE" "$BIN/seeu" "$SKILL" "$SKILLCODEX" ~/.tecjustica-seeu
EOF
