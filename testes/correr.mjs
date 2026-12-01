// Testes dos parsers com HTML SINTÉTICO — a estrutura medida em 01/12/2026, com
// dados fictícios. Nenhum dado real (CNJ, nome, CPF) entra aqui.
// Uso: node testes/correr.mjs
import assert from "node:assert/strict";
import { movimentos, documentos, capa, paginacao, conferirPaginaDoProcesso, formatarCnj, publico } from "../lib/paginas.mjs";
import { texto, celulas, entidades } from "../lib/html.mjs";
import { interpretarIds } from "../lib/processo.mjs";
import { lerArgs, problemaDasOpcoes } from "../lib/argumentos.mjs";
import { ehWsl, escolherSessao, sessaoDoWindows } from "../lib/wsl.mjs";
import { pastaBase } from "../lib/config.mjs";
import { dicaSemChrome } from "../lib/chrome.mjs";
import { dicaSemPdftotext } from "../lib/pdf.mjs";
import { faltaTela, etapaDoLogin, lembretesDoLogin } from "../lib/login.mjs";
import { csv, jsonAscii } from "../lib/saida.mjs";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

// Sem barra invertida no fonte (armadilha de edição do CLAUDE.md).
const BARRA = String.fromCharCode(92);
const CR = String.fromCharCode(13);
const LF = String.fromCharCode(10);

const CNJ = "0000000-00.0000.0.00.0000";
const TJ = "_tj=" + "ab".repeat(32);

const linhaMov = (n, seq, flags, evento, complemento, por, papel, comArquivo) => `
<tr class="even" id="mov1Grau
  , ${flags.join(",\n  ")},
  ">
  <td>${
    comArquivo
      ? `<a href="javascript://nop/" class="linkArquivosmovimentacoes${n}"><img onclick="showDetail('rowmovimentacoes${n}', 'iconmovimentacoes${n}')" src="/seeu/img/themes/default/iPlus.gif"></a>
  <script type="text/javascript"> var aj_null = new AjaxJspTag.HtmlContent( "/seeu/processo/movimentacaoArquivoDocumento.do?${TJ}", { sourceClass: "linkArquivosmovimentacoes${n}", parameters: "tipoLayout=1", doPost: true, target: "divArquivosMovimentacaoProcessomovimentacoes${n}" }); </script>`
      : " "
  }</td>
  <td> ${seq} </td>
  <td> 26/08/2026
       12:16:45 </td>
  <td> <b> <div title="Não é possível movimentar"> ${evento} </div> </b> ${complemento} </td>
  <td> </td>
  <td> <img src="/seeu/img/themes/default/seta.png" style="display: none"> ${por} <br> <font size="1"><b>${papel}</b></font> </td>
</tr>
<tr id="rowmovimentacoes${n}" class="even" style="display:none"><td colspan="5"><div id="divArquivosMovimentacaoProcessomovimentacoes${n}">Carregando...</div></td></tr>`;

const PROC = `<html><head><title>
  ${CNJ}
</title></head><body>
<h3>Execução ${CNJ} <small>12 dia(s) em tramitação</small></h3>
<table>
 <tr><td>Juízo:</td><td>Vara Fictícia (Regime Aberto)</td></tr>
 <tr><td>Classe Processual:</td><td><a href="#">0000</a> - Execução da Pena</td></tr>
 <tr><td>Nível de Sigilo:</td><td>P&uacute;blico</td></tr>
</table>
<input type="hidden" name="movimentacoesPageSize" value="500">
<input type="hidden" name="movimentacoesPageNumber" value="1">
<table><thead><tr><th>Seq.</th><th>Data</th><th>Evento</th><th>Ações Auto.</th><th>Movimentado Por</th></tr></thead><tbody>
${linhaMov(0, 3, ["OUTROS", "", "SEMARQUIVO", "", ""], "DECORRIDO PRAZO", "Referente ao evento (seq. 2)", "SISTEMA SEEU", "", false)}
${linhaMov(1, 2, ["JUIZ", "", "", ""], "DECIS&Atilde;O INTERLOCUT&Oacute;RIA", "", "Fulano de Tal", "Magistrado(a)", true)}
${linhaMov(2, 1, ["OUTROS", "", "", ""], "JUNTADA DE PETIÇÃO DE INICIAL", "", "Beltrana", "Servidor(a)", true)}
</tbody></table>
<h4>Realces</h4><table><tr><td>Realçar Movimentos de:</td><td>x</td></tr></table>
</body></html>`;

const docLinha = (id, desc, tipo, ass, arq) => `
<tr>
 <td width="34%"> ${id} Descrição: ${desc} </td>
 <td width="34%"> ${id} Tipo de Documento: ${tipo} </td>
 <td>&nbsp;</td>
 <td width="25%">Ass.: ${ass}</td>
 <td>&nbsp;</td>
 <td width="30%"> <img class="contextMenu" alt="menu" onclick="toggle()" src="/seeu/img/themes/olive/iMenu.png" />
  <div id="m"><div><table class="contextMenu"> <tr onclick="post('/seeu/arquivo.do?${TJ}1', '_blank');"><td style="" >Versão assinada</td></tr> <tr onclick="post('/seeu/arquivo.do?${TJ}2', '_blank');"><td style="" >Verso original</td></tr> </table></div></div>
  <a target="_blank" href="/seeu/arquivo.do?${TJ}3" class="link" title="Clique para baixar o arquivo"> ${arq} </a> </td>
 <td>&nbsp;</td>
 <td style="padding-right: 5px;"> &nbsp; Público </td>
</tr>`;

const MOV = `<table class="form"><tbody>${docLinha("1.1", "Carta Precatória", "Carta Precatória", "Fulano (certificado por SEEU)", "capa.pdf")}${docLinha(
  "1.2",
  "Decisão",
  "Outros Documentos",
  "Beltrana - ***.***.000-00",
  "online.pdf"
)}</tbody></table>`;

let ok = 0;
const t = (nome, fn) => {
  try {
    fn();
    ok++;
    console.log("  ok  " + nome);
  } catch (e) {
    console.log("  FALHOU  " + nome + "\n" + e.stack);
    process.exitCode = 1;
  }
};

t("formatarCnj aceita dígitos e máscara", () => {
  assert.equal(formatarCnj("00000000000000000000"), CNJ);
  assert.equal(formatarCnj(CNJ), CNJ);
  assert.equal(formatarCnj("123"), null);
});

t("entidades e texto", () => {
  assert.equal(entidades("DECIS&Atilde;O &amp; P&uacute;blico &#233;"), "DECISÃO & Público é");
  assert.equal(texto("<b> a </b>\n\n <i>b</i>"), "a b");
});

t("celulas ignora tabela aninhada", () => {
  const cs = celulas("<tr><td>1</td><td><table><tr><td>x</td></tr></table>2</td><td>3</td></tr>");
  assert.equal(cs.length, 3);
  assert.equal(texto(cs[1]).split(String.fromCharCode(10)).join("|"), "x|2"); // o </tr> aninhado é fim de bloco
});

t("conferirPaginaDoProcesso", () => {
  assert.equal(conferirPaginaDoProcesso(PROC, CNJ).ok, true);
  const erro = "<html><title>SEEU</title><h3>Alguns erros foram encontrados:</h3><ul><li>Erro geral</li></ul></html>";
  assert.deepEqual(conferirPaginaDoProcesso(erro, CNJ), { ok: false, motivo: "erro do SEEU: Erro geral" });
});

t("paginacao", () => assert.deepEqual(paginacao(PROC), { tamanho: 500, pagina: 1 }));

t("capa: campos e corte nos filtros", () => {
  const c = capa(PROC);
  assert.equal(c.diasEmTramitacao, 12);
  assert.equal(c.campos["Juízo"], "Vara Fictícia (Regime Aberto)");
  assert.equal(c.campos["Nível de Sigilo"], "Público");
  assert.equal("Realçar Movimentos de" in c.campos, false);
});

t("movimentos", () => {
  const ms = movimentos(PROC);
  assert.equal(ms.length, 3);
  assert.deepEqual(ms.map((m) => m.seq), [3, 2, 1]);
  assert.equal(ms[0].temArquivo, false);
  assert.equal(ms[0].tipo, "OUTROS");
  assert.equal(ms[0].complemento, "Referente ao evento (seq. 2)");
  assert.equal(ms[1].evento, "DECISÃO INTERLOCUTÓRIA");
  assert.equal(ms[1].data, "26/08/2026 12:16:45");
  assert.equal(ms[1].movimentadoPor, "Fulano de Tal");
  assert.equal(ms[1].papel, "Magistrado(a)");
  assert.equal(ms[1].temArquivo, true);
  assert.equal(ms[1].interno.expansao.corpo, "tipoLayout=1");
  assert.equal(ms[1].interno.expansao.post, true);
});

t("documentos", () => {
  const ds = documentos(MOV);
  assert.equal(ds.length, 2);
  assert.deepEqual(
    { id: ds[1].id, d: ds[1].descricao, t: ds[1].tipoDocumento, a: ds[1].assinatura, f: ds[1].arquivo, s: ds[1].sigilo },
    { id: "1.2", d: "Decisão", t: "Outros Documentos", a: "Beltrana - ***.***.000-00", f: "online.pdf", s: "Público" }
  );
  assert.match(ds[0].interno.download, /arquivo\.do\?_tj=.*3$/);
  assert.match(ds[0].interno.versaoAssinada, /1$/);
  assert.match(ds[0].interno.versaoOriginal, /2$/);
});

t("publico() tira todo _tj", () => {
  const s = JSON.stringify([...publico(movimentos(PROC)), ...publico(documentos(MOV))]);
  assert.equal(/_tj|arquivo\.do|movimentacaoArquivo/.test(s), false);
});

t("interpretarIds", () => {
  const { seqs, casa } = interpretarIds(["5.1", "8"]);
  assert.deepEqual([...seqs].sort(), [5, 8]);
  assert.equal(casa({ id: "5.1", movimento: 5 }), true);
  assert.equal(casa({ id: "5.2", movimento: 5 }), false);
  assert.equal(casa({ id: "8.3", movimento: 8 }), true);
  assert.throws(() => interpretarIds(["5.x"]));
});

// ---------------------------------------------------------------------------
// Portabilidade (Windows, WSL, Linux, macOS) — revisão de 01/12/2026
// ---------------------------------------------------------------------------

t("lerArgs: --csv sem arquivo não come o CNJ, nas quatro ordens", () => {
  assert.deepEqual(lerArgs(["--csv", CNJ]), { _: [CNJ], csv: true });
  assert.deepEqual(lerArgs([CNJ, "--csv"]), { _: [CNJ], csv: true });
  assert.deepEqual(lerArgs(["--csv", "00000000000000000000"]), { _: ["00000000000000000000"], csv: true });
  assert.deepEqual(lerArgs(["--csv", "--json", CNJ]), { _: [CNJ], csv: true, json: true });
});

t("lerArgs: --csv arquivo, antes ou depois do CNJ", () => {
  assert.deepEqual(lerArgs([CNJ, "--csv", "saida.csv"]), { _: [CNJ], csv: "saida.csv" });
  assert.deepEqual(lerArgs(["--csv", "saida.csv", CNJ]), { _: [CNJ], csv: "saida.csv" });
  assert.equal(problemaDasOpcoes("movimentos", lerArgs(["--csv", "saida.csv", CNJ])), null);
});

t("lerArgs: flag sem valor não come o CNJ; opção de valor come", () => {
  assert.deepEqual(lerArgs(["--json", CNJ]), { _: [CNJ], json: true });
  assert.deepEqual(lerArgs([CNJ, "--mov", "5,8"]), { _: [CNJ], mov: "5,8" });
  assert.match(problemaDasOpcoes("ler", lerArgs([CNJ, "5.1", "--csv"])), /desconhecida/);
});

t("ehWsl", () => {
  assert.equal(ehWsl({ WSL_DISTRO_NAME: "Ubuntu" }, "linux", "6.6.0"), true);
  assert.equal(ehWsl({}, "linux", "6.6.87.2-microsoft-standard-WSL2"), true);
  assert.equal(ehWsl({}, "linux", "6.8.0-generic"), false);
  assert.equal(ehWsl({ WSL_DISTRO_NAME: "Ubuntu" }, "win32", "10.0"), false);
});

t("escolherSessao: vale a mais recente; a do Windows só como reserva", () => {
  const velha = { cookies: { a: "1" }, capturadaEm: "2026-01-01T00:00:00Z" };
  const nova = { cookies: { a: "2" }, capturadaEm: "2026-02-01T00:00:00Z" };
  assert.equal(escolherSessao(null, null), null);
  assert.equal(escolherSessao(velha, null).deOnde, "local");
  assert.equal(escolherSessao(null, { arquivo: "/w", sessao: nova }).deOnde, "windows");
  assert.equal(escolherSessao(velha, { arquivo: "/w", sessao: nova }).deOnde, "windows");
  assert.equal(escolherSessao(nova, { arquivo: "/w", sessao: velha }).deOnde, "local");
  assert.equal(escolherSessao(nova, { arquivo: "/w", sessao: nova }).deOnde, "local");
});

t("sessaoDoWindows: lê `cookies` (não o `cookie` do pje) e tem alternativa sem interop", () => {
  const local = ["C:", "Users", "fulano", "AppData", "Local"].join(BARRA);
  const unix = "/mnt/c/Users/fulano/AppData/Local";
  const executar = (cmd) => (cmd === "cmd.exe" ? { status: 0, stdout: local + CR + LF } : { status: 0, stdout: unix + LF });
  const comCookies = JSON.stringify({ cookies: { JSESSIONID: "x" }, capturadaEm: "2026-01-01T00:00:00Z" });
  const r = sessaoDoWindows({ executar, existe: () => true, ler: () => comCookies });
  assert.equal(r.arquivo, unix + "/tecjustica-seeu/sessao.json");
  assert.equal(r.sessao.cookies.JSESSIONID, "x");
  // O formato do pje (`cookie` em texto) NÃO é sessão do seeu.
  assert.equal(sessaoDoWindows({ executar, existe: () => true, ler: () => JSON.stringify({ cookie: "JSESSIONID=x" }) }), null);
  // Sem interop (cmd.exe falha): procura em /mnt/c/Users/*/AppData/Local e aceita UM.
  const semInterop = () => {
    throw new Error("sem interop");
  };
  const alvo = unix + "/tecjustica-seeu/sessao.json";
  const r2 = sessaoDoWindows({ executar: semInterop, existe: (p) => p === alvo, listar: () => ["fulano", "Public"], ler: () => comCookies });
  assert.equal(r2.arquivo, alvo);
});

t("pastaBase decide pela plataforma, não pelo LOCALAPPDATA", () => {
  const local = ["C:", "Users", "fulano", "AppData", "Local"].join(BARRA);
  assert.equal(pastaBase("win32", { LOCALAPPDATA: local }, "C:"), local + BARRA + "tecjustica-seeu");
  assert.equal(pastaBase("linux", { LOCALAPPDATA: local }, "/home/fulano"), "/home/fulano/.tecjustica-seeu");
  assert.equal(pastaBase("darwin", {}, "/Users/fulano"), "/Users/fulano/.tecjustica-seeu");
});

t("dicas por plataforma (Chrome, pdftotext, tela)", () => {
  const dobrada = BARRA + BARRA;
  const win = dicaSemChrome("win32", false);
  assert.ok(win.includes("C:" + BARRA + "Program Files" + BARRA + "Google"), win);
  assert.equal(win.includes(dobrada), false);
  assert.match(dicaSemChrome("darwin", false), /Applications/);
  assert.equal(dicaSemChrome("linux", false).includes("WINDOWS"), false);
  assert.match(dicaSemChrome("linux", true), /WINDOWS/);
  assert.match(dicaSemPdftotext("linux"), /apt install poppler-utils/);
  assert.match(dicaSemPdftotext("darwin"), /brew install poppler/);
  assert.ok(dicaSemPdftotext("win32").includes("C:" + BARRA + "caminho"));
  assert.equal(dicaSemPdftotext("win32").includes(dobrada), false);
  assert.equal(faltaTela("win32", {}, false), null);
  assert.equal(faltaTela("linux", { DISPLAY: ":0" }, true), null);
  assert.equal(faltaTela("linux", { WAYLAND_DISPLAY: "wayland-0" }, false), null);
  assert.match(faltaTela("linux", {}, true), /WINDOWS/);
  assert.match(faltaTela("linux", {}, false), /tela/);
});

t("etapaDoLogin: as sequências de frames medidas no login real", () => {
  const H = "seeu.pje.jus.br";
  assert.equal(etapaDoLogin([H + "/seeu/", "blank", H + "/seeu/usuario/logon.do"]), "carregando");
  assert.equal(etapaDoLogin([H + "/seeu/", "blank", H + "/seeu/usuario/postLogon.do"]), "area");
  assert.equal(etapaDoLogin([H + "/seeu/", "blank", H + "/seeu/usuario/areaAtuacao.do", H + "/seeu/usuario/mesaAnalistaVep.do"]), "dentro");
  // Outro perfil: área escolhida, tela que o seeu não conhece; o menu Processo resolve.
  assert.equal(etapaDoLogin([H + "/seeu/", "blank", H + "/seeu/usuario/areaAtuacao.do", H + "/seeu/usuario/outraTela.do"]), "desconhecida");
  assert.equal(etapaDoLogin([H + "/seeu/", "blank", H + "/seeu/usuario/areaAtuacao.do", H + "/seeu/processo/buscaProcesso.do"]), "dentro");
  assert.equal(etapaDoLogin([]), "carregando");
});

t("lembretesDoLogin: área obrigatória dita na hora, lembrada em 1 e 3 min, uma vez cada", () => {
  const ditos = new Set();
  const chaves = (etapa, ms) => lembretesDoLogin(etapa, ms, ditos).map((x) => x.chave);
  assert.deepEqual(chaves("area", 0), ["area"]);
  ditos.add("area");
  assert.deepEqual(chaves("area", 30000), []);
  assert.deepEqual(chaves("area", 61000), ["area-1min"]);
  ditos.add("area-1min");
  assert.deepEqual(chaves("area", 181000), ["area-3min"]);
  assert.match(lembretesDoLogin("area", 0, new Set())[0].linhas.join(" "), /obrigatório/);
  assert.deepEqual(chaves("desconhecida", 5000), []);
  assert.match(lembretesDoLogin("desconhecida", 21000, ditos)[0].linhas.join(" "), /menu Processo/);
  assert.deepEqual(chaves("carregando", 999999), []);
});

t("csv com BOM e CRLF; json só ASCII", () => {
  const c = csv([{ a: "DECISÃO" }], [{ chave: "a", titulo: "Evento" }]);
  assert.equal(c.charCodeAt(0), 0xfeff);
  assert.ok(c.endsWith(CR + LF));
  assert.equal(/[^ -~]/.test(jsonAscii({ e: "AUDIÊNCIA" }).split(LF).join("")), false);
});

t("fontes em LF (CRLF quebra o shebang no Linux/WSL)", () => {
  const raiz = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
  const fontes = ["seeu.mjs", ...fs.readdirSync(path.join(raiz, "lib")).map((x) => "lib/" + x), "testes/correr.mjs"].filter((f) => f.endsWith(".mjs"));
  const comCr = fontes.filter((f) => fs.readFileSync(path.join(raiz, f), "utf8").includes(CR));
  assert.deepEqual(comCr, []);
  assert.ok(fs.readFileSync(path.join(raiz, "seeu.mjs"), "utf8").startsWith("#!/usr/bin/env node" + LF));
});

console.log(LF + ok + " teste(s) ok" + (process.exitCode ? " — HÁ FALHAS" : ""));
