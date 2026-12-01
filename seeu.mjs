#!/usr/bin/env node
// `seeu` — o SEEU (Sistema Eletrônico de Execução Unificado) pelo terminal.
//
// Irmão do CLI `pje` (github.com/marcosmarf27/pje-cli). Sem dependências npm, Node 22+.
// Só LÊ: nenhum comando salva, assina, junta ou movimenta nada no SEEU.

import fs from "node:fs";
import path from "node:path";
import { lerConfig, gravarSessaoSalva, lerSessaoSalva, apagarSessaoSalva, apagarPerfil, CAMINHOS } from "./lib/config.mjs";
import { cmdLogin } from "./lib/login.mjs";
import { criarCliente, SessaoExpirada } from "./lib/seeu-http.mjs";
import { sessaoViva } from "./lib/sessao.mjs";
import { abrirProcesso, listarDocumentos, interpretarIds, ErroDeUso } from "./lib/processo.mjs";
import { publico } from "./lib/paginas.mjs";
import { ehPdf, ehCms, extrairTexto } from "./lib/pdf.mjs";
import { jsonAscii, csv, tabela } from "./lib/saida.mjs";
import { lerArgs, OPCOES, problemaDasOpcoes } from "./lib/argumentos.mjs";
import { sair, protegerPipes } from "./lib/sair.mjs";
import { ehWsl, sessaoDoWindows, escolherSessao } from "./lib/wsl.mjs";

const VERSAO = "0.2.1";
const SAIDA = { OK: 0, USO: 1, SESSAO: 2, FALHAS: 3, REDE: 4 };

// ---------------------------------------------------------------------------
// Saída: no modo --json, texto para gente vai ao stderr e o stdout é só o JSON.
// ---------------------------------------------------------------------------

function falante(args) {
  return args.json ? (...x) => console.error(...x) : (...x) => console.log(...x);
}

/**
 * A sessão a usar: a deste lado e, no WSL, também a do Windows — vale a mais
 * recente (ver lib/wsl.mjs). `{sessao, deOnde, arquivo}` ou `null`.
 */
function sessaoEscolhida() {
  return escolherSessao(lerSessaoSalva(), ehWsl() ? sessaoDoWindows() : null);
}

function cliente(diz) {
  const e = sessaoEscolhida();
  if (!e) {
    diz("Sem sessão do SEEU guardada. Rode:  seeu login");
    return null;
  }
  return { ...e, cli: criarCliente(e.sessao) };
}

// O servidor pode trocar cookie do balanceador no meio; regrava o pote no fim.
// Só a sessão DESTE lado: a do Windows, lida pelo WSL, nunca é gravada daqui.
function regravarSeMudou(c) {
  if (c && c.deOnde === "local" && c.cli.poteMudou()) {
    c.sessao.cookies = c.cli.poteAtual();
    gravarSessaoSalva(c.sessao);
  }
}

/**
 * `--csv arquivo.csv`: o PRÓPRIO CLI grava os bytes (BOM + UTF-8), sem passar pelo
 * redirecionamento do shell — o `>` do PowerShell 5.1 regrava em UTF-16 (ver
 * lib/argumentos.mjs). Com `--json`, o stdout diz onde ficou.
 */
function gravarPlanilha(args, conteudo, cnj, total, rotulo, diz) {
  const arquivo = path.resolve(args.csv);
  fs.mkdirSync(path.dirname(arquivo), { recursive: true });
  fs.writeFileSync(arquivo, conteudo, "utf8");
  if (args.json) console.log(jsonAscii({ cnj, arquivo, total }));
  else diz("Planilha gravada: " + arquivo + " (" + total + " " + rotulo + ")");
}

// ---------------------------------------------------------------------------
// Comandos
// ---------------------------------------------------------------------------

async function cmdStatus(args) {
  const diz = falante(args);
  const e = sessaoEscolhida();
  if (!e) {
    if (args.json) console.log(jsonAscii({ sessao: "ausente", wsl: ehWsl() }));
    else {
      diz("Sem sessão guardada. Rode:  seeu login");
      if (ehWsl()) diz("(no WSL vale também a sessão do Windows — logar no PowerShell serve)");
    }
    return SAIDA.SESSAO;
  }
  const s = e.sessao;
  const c = { ...e, cli: criarCliente(s) };
  let r;
  try {
    r = await sessaoViva(c.cli);
  } catch (erro) {
    if (erro instanceof SessaoExpirada) r = { viva: false, motivo: "redirecionou para o login" };
    else throw erro;
  }
  regravarSeMudou(c);
  if (args.json) {
    console.log(jsonAscii({ sessao: r.viva ? "viva" : "expirada", motivo: r.motivo, capturadaEm: s.capturadaEm || null, deOnde: e.deOnde, wsl: ehWsl() }));
  } else {
    diz("  arquivo ...... " + (e.deOnde === "windows" ? e.arquivo : CAMINHOS.sessao));
    if (e.deOnde === "windows") diz("  origem ....... a do Windows, a mais recente — só lida daqui");
    diz("  capturada em . " + (s.capturadaEm || "?"));
    diz("  estado ....... " + (r.viva ? "viva" : "expirada — rode `seeu login`") + " (" + r.motivo + ")");
  }
  return r.viva ? SAIDA.OK : SAIDA.SESSAO;
}

async function cmdCapa(args) {
  const diz = falante(args);
  const c = cliente(diz);
  if (!c) return SAIDA.SESSAO;
  const proc = await abrirProcesso(c.cli, args._[0]);
  regravarSeMudou(c);
  if (args.json) {
    console.log(jsonAscii({ cnj: proc.cnj, ...proc.capa, avisos: proc.avisos }));
    return SAIDA.OK;
  }
  diz(proc.capa.titulo || proc.cnj);
  for (const [k, v] of Object.entries(proc.capa.campos)) diz("  " + k + ": " + v);
  return SAIDA.OK;
}

const COLS_MOV = [
  { chave: "seq", titulo: "Seq" },
  { chave: "data", titulo: "Data" },
  { chave: "evento", titulo: "Evento", max: 46 },
  { chave: "clipe", titulo: "Doc" },
  { chave: "movimentadoPor", titulo: "Por", max: 26 },
  { chave: "complemento", titulo: "Complemento", max: 70 },
];

async function cmdMovimentos(args) {
  const diz = falante(args);
  const c = cliente(diz);
  if (!c) return SAIDA.SESSAO;
  const proc = await abrirProcesso(c.cli, args._[0]);
  regravarSeMudou(c);
  const lista = publico(proc.movimentos);
  const planilha = () => csv(lista, [...COLS_MOV.filter((x) => x.chave !== "clipe"), { chave: "papel", titulo: "Papel" }, { chave: "temArquivo", titulo: "Tem documento" }]);
  if (typeof args.csv === "string") {
    gravarPlanilha(args, planilha(), proc.cnj, lista.length, "movimentação(ões)", diz);
  } else if (args.json) {
    console.log(jsonAscii({ cnj: proc.cnj, total: lista.length, movimentos: lista, avisos: proc.avisos }));
  } else if (args.csv) {
    process.stdout.write(planilha());
  } else {
    diz(proc.cnj + " — " + lista.length + " movimentação(ões)\n");
    diz(tabela(lista.map((m) => ({ ...m, clipe: m.temArquivo ? "sim" : "" })), COLS_MOV));
  }
  for (const a of proc.avisos) console.error("Aviso: " + a);
  return SAIDA.OK;
}

const COLS_DOC = [
  { chave: "id", titulo: "Id" },
  { chave: "dataMovimento", titulo: "Data" },
  { chave: "descricao", titulo: "Descrição", max: 34 },
  { chave: "tipoDocumento", titulo: "Tipo", max: 26 },
  { chave: "assinatura", titulo: "Assinatura", max: 34 },
  { chave: "arquivo", titulo: "Arquivo", max: 24 },
  { chave: "sigilo", titulo: "Sigilo" },
];

/** Os documentos do processo (todos, ou das movimentações em `seqs`). */
async function documentosDoProcesso(c, entrada, diz, seqs) {
  const proc = await abrirProcesso(c.cli, entrada);
  const comArquivo = proc.movimentos.filter((m) => m.temArquivo && (!seqs || seqs.has(m.seq))).length;
  if (comArquivo > 3) diz("Abrindo " + comArquivo + " movimentação(ões) com documento, uma por vez...");
  const r = await listarDocumentos(c.cli, proc, {
    seqs,
    aoProgresso: (f, t) => {
      if (t > 3 && (f === t || f % 10 === 0)) diz("  " + f + "/" + t);
    },
  });
  return { proc, ...r };
}

async function cmdDocumentos(args) {
  const diz = falante(args);
  const c = cliente(diz);
  if (!c) return SAIDA.SESSAO;
  const seqs = args.mov ? interpretarIds([args.mov]).seqs : null;
  const { proc, documentos, falhas } = await documentosDoProcesso(c, args._[0], diz, seqs);
  regravarSeMudou(c);
  const lista = publico(documentos);
  const planilha = () => csv(lista, [...COLS_DOC, { chave: "movimento", titulo: "Movimento" }, { chave: "evento", titulo: "Evento" }]);
  if (typeof args.csv === "string") {
    gravarPlanilha(args, planilha(), proc.cnj, lista.length, "documento(s)", diz);
  } else if (args.json) {
    console.log(jsonAscii({ cnj: proc.cnj, total: lista.length, documentos: lista, falhas, avisos: proc.avisos }));
  } else if (args.csv) {
    process.stdout.write(planilha());
  } else {
    diz(proc.cnj + " — " + lista.length + " documento(s)\n");
    diz(tabela(lista, COLS_DOC));
  }
  for (const f of falhas) console.error("Falhou a movimentação " + f.movimento + ": " + f.erro);
  for (const a of proc.avisos) console.error("Aviso: " + a);
  return falhas.length ? SAIDA.FALHAS : SAIDA.OK;
}

/** Qual link baixar: o padrão (carimbado, o mesmo do "online.pdf"), a versão assinada ou a original. */
function caminhoDe(doc, args) {
  if (args.original) return doc.interno.versaoOriginal || null;
  if (args.assinada) return doc.interno.versaoAssinada || null;
  return doc.interno.download;
}

async function baixarDoc(c, doc, args) {
  const caminho = caminhoDe(doc, args);
  if (!caminho) throw new Error("o documento " + doc.id + " não tem essa versão para baixar");
  // A versão assinada/original sai por `post(...)` no SEEU; o link padrão é GET.
  const viaPost = caminho !== doc.interno.download;
  return c.cli.arquivo(caminho, viaPost ? { method: "POST", corpo: "" } : {});
}

async function cmdLer(args) {
  const diz = falante(args);
  const c = cliente(diz);
  if (!c) return SAIDA.SESSAO;
  const { seqs, casa } = interpretarIds(args._.slice(1));
  const { proc, documentos, falhas } = await documentosDoProcesso(c, args._[0], diz, seqs);
  const alvo = documentos.filter(casa);
  if (!alvo.length) {
    diz("Nenhum documento com esse id em " + proc.cnj + ". Veja os ids com:  seeu documentos " + proc.cnj);
    return SAIDA.USO;
  }
  const saida = [];
  for (const doc of alvo) {
    const item = { ...publico([doc])[0] };
    try {
      const arq = await baixarDoc(c, doc, args);
      item.bytes = arq.bytes.length;
      if (ehCms(arq.bytes)) {
        item.erro =
          "esta versão é o envelope de assinatura (CMS/PKCS#7), não um PDF legível — " +
          "leia sem --assinada/--original, ou guarde-o com `seeu baixar` (sai como .p7s)";
      } else if (!ehPdf(arq.bytes)) {
        item.erro = "o arquivo não é PDF (tipo " + (arq.tipo || "?") + ") — use `seeu baixar` para guardá-lo";
      } else {
        const t = extrairTexto(arq.bytes, { layout: !!args.layout });
        item.paginas = t.paginas.length;
        item.paginasDigitalizadas = t.digitalizadas;
        item.texto = t.texto;
        // Página digitalizada é conteúdo que FALTA, não página vazia: diz o caminho.
        if (t.digitalizadas.length) {
          item.aviso =
            (t.digitalizadas.length === t.paginas.length ? "documento digitalizado (só imagem)" : "páginas sem texto: " + t.digitalizadas.join(", ")) +
            " — baixe com `seeu baixar " + proc.cnj + " " + doc.id + "` e leia o PDF como imagem";
        }
      }
    } catch (e) {
      if (e instanceof SessaoExpirada) throw e;
      item.erro = e.message;
    }
    saida.push(item);
  }
  regravarSeMudou(c);
  if (args.json) {
    console.log(jsonAscii({ cnj: proc.cnj, documentos: saida, falhas }));
  } else {
    for (const d of saida) {
      console.log("=".repeat(78));
      console.log(proc.cnj + " · documento " + d.id + " · " + d.descricao + " (" + d.tipoDocumento + ")");
      console.log("movimentação " + d.movimento + " · " + d.dataMovimento + " · " + d.evento);
      if (d.assinatura) console.log("Ass.: " + d.assinatura);
      if (d.paginas) console.log(d.paginas + " página(s)");
      if (d.aviso) console.log("ATENÇÃO: " + d.aviso);
      console.log("-".repeat(78));
      console.log(d.erro ? "[não foi possível ler: " + d.erro + "]" : d.texto);
      console.log("");
    }
  }
  const comErro = saida.filter((d) => d.erro).length + falhas.length;
  return comErro ? SAIDA.FALHAS : SAIDA.OK;
}

function nomeSeguro(s, max = 60) {
  return String(s || "")
    .normalize("NFC")
    .replace(/[<>:"/\\|?*\x00-\x1f]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, max)
    .replace(/[. ]+$/, "");
}

async function cmdBaixar(args, config) {
  const diz = falante(args);
  const c = cliente(diz);
  if (!c) return SAIDA.SESSAO;
  const pedidos = args._.slice(1);
  const filtro = pedidos.length ? interpretarIds(pedidos) : null;
  const { proc, documentos, falhas } = await documentosDoProcesso(c, args._[0], diz, filtro ? filtro.seqs : null);
  const alvo = filtro ? documentos.filter(filtro.casa) : documentos;
  if (!alvo.length) {
    diz("Nenhum documento para baixar em " + proc.cnj + ".");
    return pedidos.length ? SAIDA.USO : SAIDA.OK;
  }
  const destino = path.resolve(args.destino || config.destino, proc.cnj);
  fs.mkdirSync(destino, { recursive: true });
  diz("Baixando " + alvo.length + " documento(s) para " + destino);
  const gravados = [];
  for (const doc of alvo) {
    const item = publico([doc])[0];
    try {
      const arq = await baixarDoc(c, doc, args);
      // A extensão sai dos BYTES, nunca do nome no SEEU ("online.pdf" pode ser um
      // envelope CMS na versão assinada).
      const ext = ehCms(arq.bytes) ? ".p7s" : ehPdf(arq.bytes) ? ".pdf" : ".bin";
      const nome = nomeSeguro(doc.id + " - " + (doc.descricao || doc.tipoDocumento || "documento")) + ext;
      fs.writeFileSync(path.join(destino, nome), arq.bytes);
      gravados.push({ ...item, arquivoLocal: nome, bytes: arq.bytes.length });
      diz("  ok  " + nome + " (" + Math.round(arq.bytes.length / 1024) + " KB)");
    } catch (e) {
      if (e instanceof SessaoExpirada) throw e;
      gravados.push({ ...item, erro: e.message });
      diz("  ERRO " + doc.id + ": " + e.message);
    }
  }
  // Índice ao lado dos arquivos: movimentos e documentos, sem nenhum `_tj`.
  const indice = {
    cnj: proc.cnj,
    geradoEm: new Date().toISOString(),
    capa: proc.capa,
    movimentos: publico(proc.movimentos),
    documentos: gravados,
    falhas,
    avisos: proc.avisos,
  };
  fs.writeFileSync(path.join(destino, "indice.json"), JSON.stringify(indice, null, 2), "utf8");
  regravarSeMudou(c);
  if (args.json) console.log(jsonAscii({ cnj: proc.cnj, pasta: destino, documentos: gravados, falhas }));
  else diz("\nÍndice: " + path.join(destino, "indice.json"));
  const comErro = gravados.filter((d) => d.erro).length + falhas.length;
  return comErro ? SAIDA.FALHAS : SAIDA.OK;
}

// ---------------------------------------------------------------------------

const AJUDA = `seeu ${VERSAO} — o SEEU (execução penal) pelo terminal. Só leitura.

  seeu login                    Abre o SEEU num Chrome dedicado. Faça o login (PDPJ)
                                e escolha a área de atuação — obrigatório: a sessão
                                só é guardada depois que a mesa do SEEU abre.
  seeu status                   A sessão guardada ainda vale?
  seeu logout [--perfil]        Apaga a sessão (e o perfil do Chrome dedicado).

  seeu capa <cnj>               Dados da capa (juízo, sentenciado, classe...).
  seeu movimentos <cnj>         As movimentações, da mais recente para a mais antiga.
  seeu documentos <cnj>         Os documentos (ids 5.1, 5.2...). --mov 5,8 limita.
  seeu ler <cnj> <id...>        O TEXTO dos documentos (ex.: seeu ler <cnj> 5.1 8).
                                --layout preserva colunas.
  seeu baixar <cnj> [id...]     Grava os PDFs e um indice.json em ~/autos-seeu/<cnj>/
                                (--destino muda a pasta). Sem id: todos.

  Em ler/baixar: --assinada ou --original escolhe a versão (padrão: a do link
  do SEEU, carimbada).

  --json   saída para agentes (ASCII, acentos como \\uXXXX); mensagens vão ao stderr.
  --csv [arquivo.csv]
           planilha (movimentos, documentos), para o Excel. Com arquivo, o
           próprio seeu grava — use assim no PowerShell 5.1, cujo ">" estraga
           os acentos.

  Rode UM seeu por vez: o ritmo educado (uma requisição a cada 400 ms) vale
  dentro de um comando; vários em paralelo martelam a mesma sessão do SEEU.

  No WSL: o login pode ser feito no Windows (PowerShell) ou num Chrome do Linux;
  o seeu do WSL usa a sessão mais recente das duas.

Saídas: 0 ok · 1 erro de uso · 2 sessão (rode seeu login) · 3 concluído com
falhas · 4 sem rede.`;

function ehErroDeRede(e) {
  const cod = e && (e.code || (e.cause && e.cause.code));
  return /ENOTFOUND|ECONNREFUSED|ECONNRESET|ETIMEDOUT|EACCES|EAI_AGAIN|UND_ERR/i.test(String(cod || "")) || /fetch failed/i.test(String(e && e.message));
}

async function principal() {
  const [comando, ...resto] = process.argv.slice(2);
  const args = lerArgs(resto);
  const config = lerConfig();
  if (comando && OPCOES[comando]) {
    const problema = problemaDasOpcoes(comando, args);
    if (problema) {
      console.error(problema);
      return SAIDA.USO;
    }
  }
  switch (comando) {
    case "login":
      return cmdLogin(args, config);
    case "logout": {
      const apagou = apagarSessaoSalva();
      console.log(apagou ? "Sessão apagada de " + CAMINHOS.sessao : "Não havia sessão guardada.");
      if (args.perfil) console.log(apagarPerfil() ? "Perfil do Chrome dedicado apagado." : "Não consegui apagar o perfil (o Chrome dedicado está aberto?).");
      // A do Windows NUNCA é apagada daqui (lib/wsl.mjs): ela é do outro lado.
      if (ehWsl()) {
        const win = sessaoDoWindows();
        if (win) {
          console.log("Atenção: a sessão do Windows continua valendo aqui no WSL (" + win.arquivo + ").");
          console.log("Para encerrá-la, rode  seeu logout  no PowerShell.");
        }
      }
      return SAIDA.OK;
    }
    case "status":
      return cmdStatus(args);
    case "capa":
      return cmdCapa(args);
    case "movimentos":
      return cmdMovimentos(args);
    case "documentos":
      return cmdDocumentos(args);
    case "ler":
      return cmdLer(args);
    case "baixar":
      return cmdBaixar(args, config);
    case "--versao":
    case "versao":
      console.log(VERSAO);
      return SAIDA.OK;
    case undefined:
    case "ajuda":
    case "--ajuda":
    case "--help":
    case "-h":
      console.log(AJUDA);
      return SAIDA.OK;
    default:
      console.error("Comando desconhecido: " + comando + "\n");
      console.error(AJUDA);
      return SAIDA.USO;
  }
}

// `sair()` e não `process.exit()`: no Linux o exit cortava a saída num pipe
// (lib/sair.mjs). É o ÚNICO lugar que encerra o processo.
protegerPipes();
principal().then(
  (codigo) => sair(codigo ?? 0),
  (e) => {
    if (e instanceof SessaoExpirada) {
      console.error("A sessão do SEEU expirou ou não vale. Rode:  seeu login");
      return sair(SAIDA.SESSAO);
    }
    if (e instanceof ErroDeUso) {
      console.error(e.message);
      return sair(SAIDA.USO);
    }
    if (ehErroDeRede(e)) {
      console.error("Sem rede até o SEEU (" + ((e.cause && e.cause.code) || e.message) + ").");
      return sair(SAIDA.REDE);
    }
    console.error("Erro: " + (e && e.message ? e.message : e));
    return sair(SAIDA.FALHAS);
  }
);
