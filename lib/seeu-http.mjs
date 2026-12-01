// O cliente HTTP do SEEU: cookies, ritmo, charset e download.
//
// O QUE FOI MEDIDO (01/12/2026, SEEU em produção, sessão real):
//
//   * O SEEU é Struts (herdeiro do Projudi/TJPR): rotas `*.do?actionType=...`,
//     páginas em frames e HTML renderizado no servidor. Não há API JSON para os
//     autos; a "API interna" É o HTML dessas rotas.
//   * As páginas vêm em ISO-8859-1. `Response.text()` decodifica como UTF-8 e
//     estraga todo acento — por isso aqui o corpo é SEMPRE lido em bytes e
//     decodificado como latin1 (no Node, o rótulo "latin1" é o windows-1252,
//     superconjunto que também cobre aspas e travessões "inteligentes").
//   * Quase toda rota leva um `_tj`: token gerado pelo servidor e embutido no
//     HTML, que diz QUAL recurso o link abre. Não se monta: colhe-se do HTML e
//     usa-se na mesma execução. NUNCA vai para disco, log ou `--json` — é
//     credencial de acesso a um recurso.
//   * Exceção montável: `visualizacaoProcesso.do?actionType=visualizar&
//     numeroUnico=<20 dígitos>`, que o próprio SEEU usa no "abrir em nova guia".
//   * `arquivo.do?_tj=...` responde 302 para uma URL PRÉ-ASSINADA do S3
//     (`seeu-transfer.s3.sa-east-1.amazonaws.com`). O S3 não precisa — e não
//     deve receber — cookie do SEEU.
//
// RITMO: uma requisição por vez, com um intervalo mínimo entre elas. Numa sessão
// de navegador, 16 POSTs seguidos de autocompletar foram seguidos da queda da
// sessão (causa não isolada). Um cliente educado custa segundos; uma sessão
// derrubada custa um novo login.

export const ORIGEM = "https://seeu.pje.jus.br";
const ESPACO_MS = 400;

const sono = (ms) => new Promise((r) => setTimeout(r, ms));

/** Erro tipado: a sessão não vale mais (redirecionou para o login). */
export class SessaoExpirada extends Error {
  constructor(msg = "a sessão do SEEU expirou — rode `seeu login`") {
    super(msg);
    this.name = "SessaoExpirada";
  }
}

/** Decodifica bytes do SEEU (ISO-8859-1/windows-1252) em texto. */
export function decodificar(buf) {
  return new TextDecoder("latin1").decode(buf);
}

/** O redirecionamento aponta para a tela de login? */
function ehLogin(location) {
  return /\/usuario\/logon\.do|\/login|openid-connect|\/realms\//i.test(String(location || ""));
}

/**
 * `sessao`: `{ cookies: {nome: valor}, userAgent }` — o que o `seeu login` grava.
 */
export function criarCliente(sessao, { espacoMs = ESPACO_MS } = {}) {
  const pote = new Map(Object.entries((sessao && sessao.cookies) || {}));
  const ua =
    (sessao && sessao.userAgent) ||
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36";
  let ultimo = 0;
  let mudouPote = false;

  async function ritmo() {
    const falta = ultimo + espacoMs - Date.now();
    if (falta > 0) await sono(falta);
    ultimo = Date.now();
  }

  function cabecalhoCookie() {
    return [...pote].map(([k, v]) => k + "=" + v).join("; ");
  }

  // O servidor pode trocar ou acrescentar cookie no meio (balanceador). O pote
  // acompanha, e `poteAtual()` permite regravar a sessão no fim do comando.
  function absorver(resp) {
    const lista = typeof resp.headers.getSetCookie === "function" ? resp.headers.getSetCookie() : [];
    for (const sc of lista) {
      const par = sc.split(";")[0];
      const i = par.indexOf("=");
      if (i <= 0) continue;
      const k = par.slice(0, i).trim();
      const v = par.slice(i + 1).trim();
      if (/max-age=0\b/i.test(sc) || /expires=thu, 01 jan 1970/i.test(sc)) pote.delete(k);
      else pote.set(k, v);
      mudouPote = true;
    }
  }

  /**
   * Uma requisição ao SEEU. Só aceita caminhos do próprio SEEU (nunca manda o
   * cookie para outro host). `redirect: "manual"` por padrão: um 302 para o
   * login vira `SessaoExpirada`, em vez de 200 com a tela de login no corpo.
   */
  async function pedir(caminho, { method = "GET", corpo, redirect = "manual", cabecalhos = {} } = {}) {
    const url = new URL(caminho, ORIGEM);
    if (url.origin !== ORIGEM) throw new Error("rota fora do SEEU recusada: " + url.origin);
    await ritmo();
    const h = {
      "User-Agent": ua,
      Cookie: cabecalhoCookie(),
      "Accept-Language": "pt-BR,pt;q=0.9",
      ...cabecalhos,
    };
    if (corpo !== undefined) h["Content-Type"] = "application/x-www-form-urlencoded; charset=UTF-8";
    const r = await fetch(url, { method, headers: h, body: corpo, redirect });
    absorver(r);
    return r;
  }

  /**
   * Página HTML do SEEU, já decodificada. Lança `SessaoExpirada` no 302 → login
   * e na página "A sessao expirou" — MEDIDO (01/12/2026): sem sessão, as rotas
   * internas respondem 200 com 524 bytes e esse título, não um redirect.
   */
  async function pagina(caminho, opts = {}) {
    const r = await pedir(caminho, opts);
    const location = r.headers.get("location");
    if (r.status >= 300 && r.status < 400 && ehLogin(location)) throw new SessaoExpirada();
    const html = decodificar(await r.arrayBuffer());
    if (/<title>\s*A sess(?:a|ã|&atilde;)o expirou/i.test(html)) throw new SessaoExpirada();
    return { status: r.status, location, html };
  }

  /**
   * Baixa um arquivo a partir do caminho `arquivo.do?_tj=...` colhido do HTML.
   * Segue UM redirecionamento à mão: se for para o S3 (ou qualquer host fora do
   * SEEU), busca SEM cookie e sem cabeçalho do SEEU.
   */
  // MEDIDO (01/12/2026): sem sessão, `arquivo.do` responde 200 `text/html` com a
  // página "A sessao expirou" (524 bytes) — não redireciona. Download que vem
  // como HTML do SEEU NUNCA é arquivo: vira `SessaoExpirada` ou erro, senão o
  // `baixar` gravaria a página de erro com nome de PDF e diria "ok".
  function recusarHtml(bytes, tipo) {
    const ini = bytes.subarray(0, 512).toString("latin1").trimStart().toLowerCase();
    const pareceHtml = /^text\/html/i.test(tipo || "") || ini.startsWith("<!doctype html") || ini.startsWith("<html");
    if (!pareceHtml) return;
    const html = decodificar(bytes);
    if (/<title>\s*A sess(?:a|ã|&atilde;)o expirou/i.test(html)) throw new SessaoExpirada();
    const titulo = ((html.match(/<title>([^<]*)<\/title>/i) || [])[1] || "").trim();
    throw new Error("o SEEU devolveu uma página em vez do arquivo" + (titulo ? " (" + titulo.slice(0, 60) + ")" : ""));
  }

  async function arquivo(caminho, { method = "GET", corpo } = {}) {
    const r = await pedir(caminho, { method, corpo, redirect: "manual" });
    const location = r.headers.get("location");
    if (r.status >= 300 && r.status < 400) {
      if (!location) throw new Error("o SEEU redirecionou o download sem destino");
      if (ehLogin(location)) throw new SessaoExpirada();
      const destino = new URL(location, ORIGEM);
      if (destino.origin === ORIGEM) {
        // Redirecionamento interno: mais uma volta, ainda com cookie.
        return arquivo(destino.pathname + destino.search);
      }
      const s3 = await fetch(destino, { redirect: "follow" });
      if (!s3.ok) throw new Error("o armazenamento de arquivos respondeu " + s3.status);
      const bytes = Buffer.from(await s3.arrayBuffer());
      const tipo = (s3.headers.get("content-type") || "").split(";")[0];
      if (!bytes.length) throw new Error("o armazenamento devolveu um arquivo vazio");
      return { bytes, tipo, disposicao: s3.headers.get("content-disposition") || "", hostArmazenamento: destino.host };
    }
    if (!r.ok) throw new Error("o SEEU respondeu " + r.status + " ao download");
    const bytes = Buffer.from(await r.arrayBuffer());
    const tipo = (r.headers.get("content-type") || "").split(";")[0];
    recusarHtml(bytes, tipo);
    if (!bytes.length) throw new Error("o SEEU devolveu um arquivo vazio");
    return { bytes, tipo, disposicao: r.headers.get("content-disposition") || "", hostArmazenamento: null };
  }

  return {
    pedir,
    pagina,
    arquivo,
    poteAtual: () => Object.fromEntries(pote),
    poteMudou: () => mudouPote,
  };
}
