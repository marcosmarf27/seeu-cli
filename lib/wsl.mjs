// O `seeu` dentro do WSL e a sessão do Windows.
//
// Adaptado do `wsl.mjs` do CLI `pje` (github.com/marcosmarf27/pje-cli), onde o problema foi
// medido em 20/08/2026: no WSL o `login` precisa de um Chrome do LINUX (o do
// Windows abre a porta de depuração noutro espaço de rede), e a sessão de cada lado
// é um ARQUIVO diferente (`~/.tecjustica-seeu/sessao.json` ×
// `%LOCALAPPDATA%\tecjustica-seeu\sessao.json`). Quem loga pelo Windows e usa o
// Claude Code no WSL ficaria com "sem sessão" do lado de lá.
//
// A regra (a mesma do `pje`): a sessão do Windows é LEITURA DE RESERVA. Vale a
// MAIS RECENTE das duas (`capturadaEm`), e o arquivo do outro lado nunca é gravado
// nem apagado daqui — nem pelo `seeu logout`, nem quando o balanceador troca um
// cookie. Logar de qualquer lado passa a servir aos dois.
//
// DIFERENÇA DO `pje`: a sessão do `seeu` guarda `cookies` (objeto nome → valor),
// não `cookie`. Copiar a checagem de lá sem trocar o campo devolveria `null`
// sempre, em silêncio.
//
// A descoberta do caminho tem TETO e ALTERNATIVA: primeiro o próprio Windows diz
// onde fica o `%LOCALAPPDATA%` (`cmd.exe` pelo interop, 4 s), e o `wslpath`
// traduz; sem interop, procura em `/mnt/c/Users/*/AppData/Local/` — e só aceita
// se achar UM.

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";

const SUBPASTA = "tecjustica-seeu";
const BARRA = String.fromCharCode(92);

/** Este Node roda dentro do WSL? */
export function ehWsl(env = process.env, plataforma = process.platform, release = os.release()) {
  return plataforma === "linux" && (!!env.WSL_DISTRO_NAME || /microsoft/i.test(release));
}

/** Caminho do Windows absoluto (`C:` seguido de barra invertida)? Sem regex de barra. */
function ehCaminhoWindows(s) {
  return /^[A-Za-z]:/.test(s) && s.charAt(2) === BARRA;
}

/** O `%LOCALAPPDATA%` do Windows como caminho do WSL, ou `null`. */
export function pastaLocalDoWindows({ executar = spawnSync, existe = fs.existsSync, listar = fs.readdirSync } = {}) {
  try {
    // A pasta de trabalho em /mnt/c: rodado de dentro do Linux, o cmd reclama de
    // caminho UNC antes de responder.
    const r = executar("cmd.exe", ["/d", "/c", "echo %LOCALAPPDATA%"], {
      encoding: "utf8",
      timeout: 4000,
      windowsHide: true,
      cwd: existe("/mnt/c") ? "/mnt/c" : undefined,
    });
    const win = String((r && r.stdout) || "").trim();
    if (r && r.status === 0 && ehCaminhoWindows(win)) {
      const t = executar("wslpath", ["-u", win], { encoding: "utf8", timeout: 4000 });
      const unix = String((t && t.stdout) || "").trim();
      if (t && t.status === 0 && unix && existe(unix)) return unix;
    }
  } catch {
    /* sem interop: a alternativa abaixo */
  }
  try {
    const raiz = "/mnt/c/Users";
    const achados = listar(raiz)
      .map((u) => path.posix.join(raiz, u, "AppData", "Local"))
      .filter((p) => existe(path.posix.join(p, SUBPASTA, "sessao.json")));
    return achados.length === 1 ? achados[0] : null;
  } catch {
    return null;
  }
}

/** A sessão salva no lado Windows (`{arquivo, sessao}`), ou `null`. Só leitura. */
export function sessaoDoWindows(opts = {}) {
  const local = pastaLocalDoWindows(opts);
  if (!local) return null;
  const arquivo = path.posix.join(local, SUBPASTA, "sessao.json");
  try {
    const sessao = JSON.parse((opts.ler || fs.readFileSync)(arquivo, "utf8"));
    return sessao && sessao.cookies && typeof sessao.cookies === "object" ? { arquivo, sessao } : null;
  } catch {
    return null;
  }
}

/**
 * Entre a sessão daqui e a do Windows, a MAIS RECENTE. Puro.
 * Devolve `{sessao, deOnde: "local"|"windows", arquivo}` ou `null`.
 */
export function escolherSessao(local, doWindows) {
  if (!doWindows) return local ? { sessao: local, deOnde: "local", arquivo: null } : null;
  if (!local) return { sessao: doWindows.sessao, deOnde: "windows", arquivo: doWindows.arquivo };
  const t = (s) => Date.parse(s && s.capturadaEm) || 0;
  return t(doWindows.sessao) > t(local)
    ? { sessao: doWindows.sessao, deOnde: "windows", arquivo: doWindows.arquivo }
    : { sessao: local, deOnde: "local", arquivo: null };
}
