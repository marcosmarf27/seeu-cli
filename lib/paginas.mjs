// Leitura PURA das páginas do SEEU (sem disco nem rede).
//
// ESTRUTURA MEDIDA EM 01/12/2026 (SEEU em produção):
//
// Página do processo — `visualizacaoProcesso.do?actionType=visualizar&numeroUnico=…`
//   Movimentações numa tabela com cabeçalho `Seq. | Data | Evento | Ações Auto. |
//   Movimentado Por`. Cada movimentação são DUAS linhas:
//     <tr class="even" id="mov1Grau , JUIZ, , SEMARQUIVO, , , , , ">   ← principal
//       td0  link de expandir + <script> new AjaxJspTag.HtmlContent(
//              "/seeu/processo/movimentacaoArquivoDocumento.do?_tj=…",
//              { parameters: "tipoLayout=1", doPost: true, … })
//       td1  seq · td2 data e hora · td3 <b>evento</b> + complemento
//       td4  ações automáticas · td5 nome <br> papel (ex.: Magistrado(a))
//     <tr id="rowmovimentacoesN" style="display:none"> … Carregando… </tr> ← detalhe
//   A flag `SEMARQUIVO` no id diz, SEM requisição, que não há documento.
//   Paginação: campo `movimentacoesPageSize` (500 por padrão).
//
// Lista de documentos — resposta do POST de expansão (HTML parcial):
//   uma <tr> por documento:
//     "5.1 Descrição: Decisão" | "5.1 Tipo de Documento: Outros Documentos" |
//     "Ass.: <assinante>" | menu (Versão assinada / Versão original → post('/seeu/
//     arquivo.do?_tj=…')) + <a class="link" href="/seeu/arquivo.do?_tj=…">nome.pdf</a>
//     | nível de sigilo ("Público")
//
// O `_tj` de cada link vai em `interno`, NUNCA na saída: é credencial do recurso.

import { texto, celulas, atributo } from "./html.mjs";

export const TAMANHO_PAGINA_PADRAO = 500;

/** CNJ formatado ← 20 dígitos (ou já formatado). `null` se não for CNJ. */
export function formatarCnj(entrada) {
  const d = String(entrada || "").replace(/\D/g, "");
  if (d.length !== 20) return null;
  return d.slice(0, 7) + "-" + d.slice(7, 9) + "." + d.slice(9, 13) + "." + d.slice(13, 14) + "." + d.slice(14, 16) + "." + d.slice(16);
}

/** A página é a do processo pedido (e não erro/login)? `{ ok, motivo }`. */
export function conferirPaginaDoProcesso(html, cnj) {
  const s = String(html || "");
  if (/Login Corporativo/.test(s) && /keycloak/i.test(s)) return { ok: false, motivo: "login" };
  if (/Alguns erros foram encontrados/i.test(s)) {
    const m = s.match(/Alguns erros foram encontrados[\s\S]{0,400}?<li[^>]*>([\s\S]*?)<\/li>/i);
    return { ok: false, motivo: "erro do SEEU: " + (m ? texto(m[1]) : "sem detalhe") };
  }
  const titulo = (s.match(/<title>([^<]*)<\/title>/i) || [])[1] || "";
  if (cnj && !titulo.includes(cnj) && !s.includes(cnj)) return { ok: false, motivo: "página não é do processo " + cnj };
  return { ok: true, motivo: "" };
}

/** Os campos "Rótulo: valor" da capa (Informações Gerais). */
export function capa(html) {
  let s = String(html || "");
  // A capa termina onde começam os filtros das movimentações ("Realces"/"Filtros",
  // com campos "Realçar Movimentos de:", "Ocultar Movimentos:"…), que também têm
  // o formato "Rótulo:" mas são controles de tela, não dados do processo.
  const corte = s.search(/Real(?:ç|&ccedil;)ar Movimentos|>\s*Realces\s*</i);
  if (corte > 0) s = s.slice(0, corte);
  const titulo = texto((s.match(/<h3[^>]*>([\s\S]*?)<\/h3>/i) || [])[1] || "").replace(/\s+/g, " ");
  const campos = {};
  // Linhas de formulário: <td class="label?">Rótulo:</td><td>valor</td>
  const re = /<tr\b[^>]*>([\s\S]*?)<\/tr>/gi;
  let m;
  while ((m = re.exec(s))) {
    const cs = celulas(m[1]);
    if (cs.length < 2) continue;
    const rot = texto(cs[0]);
    if (!/^[A-ZÀ-Úa-zà-ú][^:]{1,40}:$/.test(rot)) continue;
    const chave = rot.slice(0, -1).trim();
    if (chave in campos) continue;
    const val = texto(cs.slice(1).join(" ")).replace(/\s*\n\s*/g, " ").trim();
    if (val) campos[chave] = val;
  }
  const dias = (titulo.match(/(\d+)\s*dia\(s\) em tramita/i) || [])[1];
  return { titulo, diasEmTramitacao: dias ? Number(dias) : null, campos };
}

/** Os valores dos campos de paginação das movimentações, se houver. */
export function paginacao(html) {
  const s = String(html || "");
  const val = (nome) => {
    const tag = s.match(new RegExp("<input[^>]*name=[\"']" + nome + "[\"'][^>]*>", "i"));
    return tag ? atributo(tag[0], "value") : null;
  };
  const tam = Number(val("movimentacoesPageSize"));
  const pag = Number(val("movimentacoesPageNumber"));
  return { tamanho: Number.isFinite(tam) && tam > 0 ? tam : null, pagina: Number.isFinite(pag) && pag > 0 ? pag : null };
}

/**
 * As movimentações da página do processo, na ordem em que aparecem (a mais
 * recente primeiro). Cada item: `{ seq, data, evento, complemento,
 * movimentadoPor, papel, tipo, temArquivo, interno: { expansao } }`.
 */
export function movimentos(html) {
  const s = String(html || "");
  const out = [];
  const reInicio = /<tr\b[^>]*\bid\s*=\s*"(mov[^"]*)"[^>]*>/gi;
  const inicios = [];
  let m;
  while ((m = reInicio.exec(s))) inicios.push({ i: m.index, fimTag: m.index + m[0].length, id: m[1] });
  for (let k = 0; k < inicios.length; k++) {
    const { i, fimTag, id } = inicios[k];
    // A linha principal termina onde começa a de detalhe (ou a próxima principal).
    const prox = k + 1 < inicios.length ? inicios[k + 1].i : s.length;
    const det = s.slice(fimTag, prox).search(/<tr\b[^>]*\bid\s*=\s*"rowmovimentacoes/i);
    const fim = det >= 0 ? fimTag + det : prox;
    const linha = s.slice(i, fim);
    const cs = celulas(linha);
    if (cs.length < 6) continue;

    const flags = id.split(",").map((x) => x.trim()).filter(Boolean);
    const seq = Number(texto(cs[1]));
    const eventoHtml = (cs[3].match(/<b\b[^>]*>([\s\S]*?)<\/b>/i) || [])[1];
    const evento = texto(eventoHtml || cs[3]).split("\n")[0].trim();
    const complemento = texto(eventoHtml ? cs[3].replace(eventoHtml, "") : "")
      .replace(/\s*\n\s*/g, " ")
      .trim();
    const quem = texto(cs[5]).split("\n").map((x) => x.trim()).filter(Boolean);

    const sc = cs[0].match(/HtmlContent\(\s*"([^"]+)"\s*,\s*\{([\s\S]*?)\}\s*\)/);
    const expansao = sc
      ? {
          caminho: sc[1],
          corpo: ((sc[2].match(/parameters\s*:\s*"([^"]*)"/) || [])[1] || "").trim(),
          post: !/doPost\s*:\s*false/.test(sc[2]),
        }
      : null;

    out.push({
      seq: Number.isFinite(seq) ? seq : null,
      data: texto(cs[2]).replace(/\s+/g, " "),
      evento,
      complemento,
      acoesAutomaticas: texto(cs[4]) || "",
      movimentadoPor: quem[0] || "",
      papel: quem.slice(1).join(" "),
      tipo: flags[1] || "",
      temArquivo: !flags.includes("SEMARQUIVO") && !!expansao,
      interno: { expansao },
    });
  }
  return out;
}

/**
 * Os documentos de UMA movimentação, a partir do HTML devolvido pela expansão.
 * Cada item: `{ id: "5.1", descricao, tipoDocumento, assinatura, arquivo,
 * sigilo, interno: { download, versaoAssinada, versaoOriginal } }`.
 */
export function documentos(htmlExpansao) {
  const s = String(htmlExpansao || "");
  const out = [];
  const reDesc = /(\d+\.\d+)\s*Descri(?:ç|&ccedil;|c)(?:ã|&atilde;|a)o\s*:/gi;
  const pos = [];
  let m;
  while ((m = reDesc.exec(s))) pos.push({ i: m.index, id: m[1] });
  for (let k = 0; k < pos.length; k++) {
    // Recorta do início da <tr> do documento até a próxima.
    const ini = s.lastIndexOf("<tr", pos[k].i);
    const fim = k + 1 < pos.length ? s.lastIndexOf("<tr", pos[k + 1].i) : s.length;
    const bloco = s.slice(ini >= 0 ? ini : pos[k].i, fim > pos[k].i ? fim : s.length);
    const cs = celulas(bloco);
    const tx = cs.map((c) => texto(c));
    const achar = (re) => {
      for (const t of tx) {
        const r = t.match(re);
        if (r) return r[1].trim();
      }
      return "";
    };
    const link = bloco.match(/<a\b[^>]*href\s*=\s*"(\/seeu\/arquivo\.do\?[^"]+)"[^>]*>([\s\S]*?)<\/a>/i);
    const posts = [...bloco.matchAll(/post\('(\/seeu\/arquivo\.do\?[^']+)'[^)]*\)[^>]*>\s*<td[^>]*>([\s\S]*?)<\/td>/gi)].map((p) => ({
      caminho: p[1],
      rotulo: texto(p[2]),
    }));
    const versao = (re) => (posts.find((p) => re.test(p.rotulo)) || {}).caminho || null;
    const sigilo = tx.filter((t) => t && !/Descri|Tipo de Documento|Ass\.:|\.pdf|Versão/i.test(t)).pop() || "";

    out.push({
      id: pos[k].id,
      descricao: achar(/Descri\S*o\s*:\s*(.+)$/i),
      tipoDocumento: achar(/Tipo de Documento\s*:\s*(.+)$/i),
      assinatura: achar(/Ass\.\s*:\s*(.+)$/i),
      arquivo: link ? texto(link[2]) : "",
      sigilo,
      interno: {
        download: link ? link[1].replace(/&amp;/g, "&") : null,
        versaoAssinada: versao(/assinad/i),
        versaoOriginal: versao(/original/i),
      },
    });
  }
  return out;
}

/** Tira os campos `interno` (com `_tj`) — o que pode ir para a saída. */
export function publico(itens) {
  return itens.map(({ interno, ...resto }) => resto);
}
