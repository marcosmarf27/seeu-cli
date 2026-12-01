// Utilitários PUROS de HTML, sem dependência: o SEEU devolve HTML renderizado no
// servidor e o CLI não tem DOM. Regex sobre HTML é frágil em geral; aqui é
// aceitável porque os alvos são poucos, estáveis e conferidos contra fixtures
// reais (ver `testes/`). Se o SEEU mudar a marcação, os testes quebram primeiro.

const NOMEADAS = {
  nbsp: " ", amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", ordm: "º", ordf: "ª", deg: "°",
  aacute: "á", eacute: "é", iacute: "í", oacute: "ó", uacute: "ú",
  Aacute: "Á", Eacute: "É", Iacute: "Í", Oacute: "Ó", Uacute: "Ú",
  acirc: "â", ecirc: "ê", ocirc: "ô", Acirc: "Â", Ecirc: "Ê", Ocirc: "Ô",
  atilde: "ã", otilde: "õ", Atilde: "Ã", Otilde: "Õ",
  agrave: "à", Agrave: "À", ccedil: "ç", Ccedil: "Ç", uuml: "ü", Uuml: "Ü",
  ndash: "–", mdash: "—", hellip: "…", laquo: "«", raquo: "»", sect: "§",
};

/** Decodifica entidades HTML (nomeadas comuns e numéricas). */
export function entidades(s) {
  return String(s || "").replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e) => {
    if (e[0] === "#") {
      const n = e[1] === "x" || e[1] === "X" ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
      return Number.isFinite(n) ? String.fromCodePoint(n) : m;
    }
    return Object.prototype.hasOwnProperty.call(NOMEADAS, e) ? NOMEADAS[e] : m;
  });
}

// Marca de quebra de linha VISUAL, posta antes de colapsar o espaço do fonte
// (um caractere de uso privado, montado por código para não virar byte cru no fonte).
const QUEBRA = String.fromCharCode(0xe000);
const RE_QUEBRA = new RegExp(" *" + QUEBRA + "[ " + QUEBRA + "]*", "g"); // depois do colapso só sobram espaço e QUEBRA

/**
 * Texto visível de um trecho de HTML: sem script/style/tags, espaços colapsados.
 * Como no navegador, a quebra de linha do FONTE é só espaço; quebra de verdade
 * vem de `<br>` e do fim de blocos (`</div>`, `</p>`, `</li>`, `</tr>`) — é ela
 * que separa, por exemplo, o nome do papel em "Movimentado Por".
 */
export function texto(html) {
  return entidades(
    String(html || "")
      .replace(/<script[\s\S]*?<\/script>/gi, " ")
      .replace(/<style[\s\S]*?<\/style>/gi, " ")
      .replace(/<br\s*\/?>|<\/(?:div|p|li|tr|h\d)>/gi, QUEBRA)
      .replace(/<[^>]+>/g, " ")
      .replace(/\s+/g, " ")
  )
    .replace(RE_QUEBRA, "\n")
    .replace(/ {2,}/g, " ")
    .trim();
}

/** Valor de um atributo dentro de uma tag (primeira ocorrência). */
export function atributo(tag, nome) {
  const m = String(tag || "").match(new RegExp("\\b" + nome + "\\s*=\\s*(\"([^\"]*)\"|'([^']*)'|([^\\s>]+))", "i"));
  if (!m) return null;
  return entidades(m[2] ?? m[3] ?? m[4] ?? "");
}

/**
 * As células `<td>` de uma linha `<tr>` de PRIMEIRO nível — ignora tabelas
 * aninhadas dentro das células (o menu de contexto do SEEU é uma tabela dentro
 * de um td). Devolve o HTML interno de cada célula.
 */
export function celulas(trHtml) {
  const s = String(trHtml || "");
  const out = [];
  let i = 0;
  let prof = 0; // profundidade de <table> aninhada
  let inicioCel = -1;
  const re = /<(\/?)(table|td)\b[^>]*>/gi;
  let m;
  while ((m = re.exec(s))) {
    const fecha = m[1] === "/";
    const tag = m[2].toLowerCase();
    if (tag === "table") {
      prof += fecha ? -1 : 1;
      continue;
    }
    if (prof > 0) continue;
    if (!fecha) inicioCel = m.index + m[0].length;
    else if (inicioCel >= 0) {
      out.push(s.slice(inicioCel, m.index));
      inicioCel = -1;
    }
    i++;
  }
  return out;
}
