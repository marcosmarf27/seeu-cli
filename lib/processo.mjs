// Orquestração de leitura de UM processo: página → movimentos → documentos →
// arquivo. Tudo em série (o cliente já impõe o ritmo) e só de leitura.

import { SessaoExpirada } from "./seeu-http.mjs";
import {
  formatarCnj,
  conferirPaginaDoProcesso,
  movimentos as lerMovimentos,
  documentos as lerDocumentos,
  paginacao,
  capa as lerCapa,
} from "./paginas.mjs";

export class ErroDeUso extends Error {}

/** Abre a página do processo e lê capa e movimentos. */
export async function abrirProcesso(cli, entrada) {
  const cnj = formatarCnj(entrada);
  if (!cnj) throw new ErroDeUso("número de processo inválido: " + entrada + " (use NNNNNNN-DD.AAAA.J.TR.OOOO)");
  const digitos = cnj.replace(/\D/g, "");
  // A única rota montável: é a que o próprio SEEU usa no "abrir em nova guia".
  // O número vai SÓ com dígitos — com máscara o SEEU responde "Erro geral".
  const p = await cli.pagina("/seeu/visualizacaoProcesso.do?actionType=visualizar&numeroUnico=" + digitos);
  if (p.status !== 200) throw new Error("o SEEU respondeu " + p.status + " ao abrir " + cnj);
  const conf = conferirPaginaDoProcesso(p.html, cnj);
  if (!conf.ok) {
    if (conf.motivo === "login") throw new SessaoExpirada();
    throw new Error("o SEEU não abriu o processo " + cnj + " — " + conf.motivo);
  }
  const movimentos = lerMovimentos(p.html);
  const pag = paginacao(p.html);
  const avisos = [];
  if (pag.tamanho && movimentos.length >= pag.tamanho) {
    avisos.push(
      "Vieram " + movimentos.length + " movimentações, o limite de uma página do SEEU: pode haver mais " +
        "(a paginação ainda não foi implementada)."
    );
  }
  return { cnj, movimentos, capa: lerCapa(p.html), avisos };
}

/**
 * Expande as movimentações com arquivo (todas, ou só as de `seqs`) e lê os
 * documentos. Uma movimentação que falha não derruba as outras; sessão expirada
 * derruba tudo (não adianta continuar).
 */
export async function listarDocumentos(cli, proc, { seqs = null, aoProgresso } = {}) {
  const alvo = proc.movimentos.filter((m) => m.temArquivo && (!seqs || seqs.has(m.seq)));
  const documentos = [];
  const falhas = [];
  let feitas = 0;
  for (const m of alvo) {
    try {
      const e = m.interno.expansao;
      const r = await cli.pagina(e.caminho, e.post ? { method: "POST", corpo: e.corpo } : {});
      if (r.status !== 200) throw new Error("status " + r.status);
      const docs = lerDocumentos(r.html);
      if (!docs.length) throw new Error("a movimentação não trouxe documentos");
      for (const d of docs) documentos.push({ ...d, movimento: m.seq, dataMovimento: m.data, evento: m.evento });
    } catch (err) {
      if (err instanceof SessaoExpirada) throw err;
      falhas.push({ movimento: m.seq, erro: err.message });
    }
    feitas++;
    if (aoProgresso) aoProgresso(feitas, alvo.length);
  }
  return { documentos, falhas };
}

/**
 * Interpreta os ids pedidos (`5.1`, `5`) → `{ seqs: Set de movimentos, ids: Set
 * de documentos ou null para "todos do movimento" }`.
 */
export function interpretarIds(lista) {
  const seqs = new Set();
  const exatos = new Set();
  const inteiros = new Set();
  for (const bruto of lista) {
    for (const t of String(bruto).split(",").map((x) => x.trim()).filter(Boolean)) {
      const m = t.match(/^(\d+)(?:\.(\d+))?$/);
      if (!m) throw new ErroDeUso("id de documento inválido: " + t + " (use 5.1, ou 5 para todos da movimentação 5)");
      seqs.add(Number(m[1]));
      if (m[2]) exatos.add(t);
      else inteiros.add(Number(m[1]));
    }
  }
  const casa = (doc) => exatos.has(doc.id) || inteiros.has(doc.movimento);
  return { seqs, casa };
}
