// Onde o CLI `seeu` guarda o que precisa sobreviver entre execuções.
//
// TUDO FORA DO REPOSITÓRIO, em `%LOCALAPPDATA%\tecjustica-seeu\` (ou
// `~/.tecjustica-seeu` fora do Windows). Pasta PRÓPRIA, separada da do CLI
// `pje` (`tecjustica-pje`): perfis de Chrome distintos não brigam pelo mesmo
// `--user-data-dir`, e `seeu logout` não apaga a sessão do PJe.
//
//   config.json   preferências (destino, caminho do Chrome). Inócuo.
//   sessao.json   CREDENCIAL AO PORTADOR. Quem a tiver entra no SEEU como o
//                 usuário. `seeu logout` apaga.
//   perfil/       o perfil do Chrome dedicado — um LOGIN PERSISTENTE em disco.

import fs from "node:fs";
import os from "node:os";
import path from "node:path";

// Decide pela PLATAFORMA, não pela existência de `LOCALAPPDATA`: no WSL a
// variável pode chegar do Windows (pelo `WSLENV`) com um caminho `C:` que o Linux
// não entende. Fora do Windows, sempre a pasta oculta no home.
export function pastaBase(plataforma = process.platform, env = process.env, home = os.homedir()) {
  if (plataforma === "win32") {
    return path.win32.join(env.LOCALAPPDATA || path.win32.join(home, "AppData", "Local"), "tecjustica-seeu");
  }
  return path.posix.join(home, ".tecjustica-seeu");
}

export const CAMINHOS = {
  get base() {
    return pastaBase();
  },
  get config() {
    return path.join(pastaBase(), "config.json");
  },
  get sessao() {
    return path.join(pastaBase(), "sessao.json");
  },
  get perfil() {
    return path.join(pastaBase(), "perfil");
  },
};

function garantirPasta() {
  fs.mkdirSync(pastaBase(), { recursive: true });
}

function lerJson(arquivo) {
  try {
    return JSON.parse(fs.readFileSync(arquivo, "utf8"));
  } catch {
    // Ausente e corrompido caem no mesmo ramo: em ambos não há nada confiável.
    return null;
  }
}

function gravarJson(arquivo, valor, mode) {
  garantirPasta();
  // Temporário + rename: atômico no mesmo volume, nunca deixa JSON pela metade.
  const tmp = arquivo + ".tmp";
  fs.writeFileSync(tmp, JSON.stringify(valor, null, 2), mode ? { encoding: "utf8", mode } : "utf8");
  fs.renameSync(tmp, arquivo);
}

// Destino ABSOLUTO: rodar `seeu baixar` de pastas diferentes não espalha arquivos.
export const DESTINO_PADRAO = path.join(os.homedir(), "autos-seeu");

export const URL_SEEU = "https://seeu.pje.jus.br/seeu/";

const PADROES = {
  destino: DESTINO_PADRAO,
  chrome: null,
};

export function lerConfig() {
  return { ...PADROES, ...(lerJson(CAMINHOS.config) || {}) };
}

export function gravarConfig(parcial) {
  const atual = lerJson(CAMINHOS.config) || {};
  gravarJson(CAMINHOS.config, { ...atual, ...parcial });
}

/** A sessão DESTE lado (no WSL há também a do Windows — ver wsl.mjs). */
export function lerSessaoSalva() {
  const s = lerJson(CAMINHOS.sessao);
  return s && s.cookies && typeof s.cookies === "object" ? s : null;
}

// `mode` 0600 onde o sistema respeita (POSIX). No Windows a proteção real é o
// arquivo morar no perfil do usuário, sob a ACL da conta.
export function gravarSessaoSalva(sessao) {
  gravarJson(CAMINHOS.sessao, sessao, 0o600);
}

export function apagarSessaoSalva() {
  try {
    fs.unlinkSync(CAMINHOS.sessao);
    return true;
  } catch {
    return false;
  }
}

export function apagarPerfil() {
  try {
    fs.rmSync(CAMINHOS.perfil, { recursive: true, force: true });
    return true;
  } catch {
    return false;
  }
}
