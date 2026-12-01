// `seeu login`: abre o SEEU num Chrome de perfil dedicado, a pessoa faz o login
// (PDPJ / Jus.br, Keycloak) e o CLI guarda os cookies.
//
// Adaptado do `cmdLogin` do CLI `pje`. As lições de lá valem aqui:
//
//   * ENQUANTO A PESSOA LOGA, NÃO SE TOCA NO SEEU. A espera é passiva — só CDP,
//     que fala com o NAVEGADOR, não com o tribunal. Requisição paralela durante o
//     SSO pode reiniciar o fluxo (visto no PJe).
//   * Ter `JSESSIONID` não é estar logado: ele nasce no primeiro acesso. Quem
//     atesta o SSO concluído é o cookie do Keycloak (`KEYCLOAK_IDENTITY`).
//   * Numa espera longa, nenhuma chamada isolada pode ser fatal.
//
// DIFERENÇA DO SEEU: o endereço do topo é `/seeu/` logado ou não (o frameset é
// estático e SEMPRE carrega `usuario/logon.do?actionType=inicio`), então a URL da
// aba não diz se o login terminou. Quem diz é a ÁRVORE DE FRAMES, lida pelo CDP —
// sem nenhuma requisição ao SEEU: quando algum frame mostra uma tela interna
// (mesa, processo), a pessoa já entrou E escolheu a área de atuação.
//
// Por que não uma sonda HTTP aqui: a sonda natural (`logon.do?actionType=inicio`)
// é o que um "recarregar" do navegador faz, e pode devolver a sessão à escolha
// de área — justo depois de a pessoa escolher.

import { abrirChrome, Cdp, colherCookies, estadoDoSso } from "./chrome.mjs";
import { CAMINHOS, URL_SEEU, gravarConfig, gravarSessaoSalva } from "./config.mjs";
import { criarCliente, SessaoExpirada } from "./seeu-http.mjs";
import { sessaoViva } from "./sessao.mjs";
import { ehWsl } from "./wsl.mjs";

const sono = (ms) => new Promise((r) => setTimeout(r, ms));
const HOST = "seeu.pje.jus.br";

// Telas que só existem DEPOIS do login e da escolha da área de atuação.
const RE_TELA_INTERNA = /\/seeu\/(usuario\/mesa[A-Za-z]*\.do|processo\/|visualizacaoProcesso\.do)/i;

/** Os caminhos (sem query) de todos os frames da 1ª aba do SEEU. Só CDP. */
async function caminhosDosFrames(cdp) {
  const { targetInfos } = await cdp.enviar("Target.getTargets", {}, 6000);
  const aba = (targetInfos || []).find((t) => t.type === "page" && /seeu\.pje\.jus\.br/.test(t.url));
  if (!aba) return [];
  const { sessionId } = await cdp.enviar("Target.attachToTarget", { targetId: aba.targetId, flatten: true }, 6000);
  try {
    const { frameTree } = await cdp.enviar("Page.getFrameTree", {}, 6000, sessionId);
    const out = [];
    const andar = (no) => {
      if (!no) return;
      if (no.frame && no.frame.url) out.push(semQuery(no.frame.url));
      for (const f of no.childFrames || []) andar(f);
    };
    andar(frameTree);
    return out;
  } finally {
    try {
      await cdp.enviar("Target.detachFromTarget", { sessionId }, 3000);
    } catch {
      /* a aba pode ter fechado */
    }
  }
}

/** Caminho da URL sem a query (onde mora o `_tj`), para mostrar progresso. */
function semQuery(u) {
  try {
    const x = new URL(u);
    return x.host + x.pathname;
  } catch {
    return String(u || "").split("?")[0];
  }
}

/**
 * Linux sem tela gráfica (SSH, servidor, WSL sem WSLg): o Chrome não teria onde
 * abrir a janela de login — e o CLI esperaria 24 s por uma porta que não abre.
 * PURO: devolve a mensagem, ou `null` se há tela.
 */
export function faltaTela(plataforma = process.platform, env = process.env, wsl = ehWsl()) {
  if (plataforma !== "linux" || env.DISPLAY || env.WAYLAND_DISPLAY) return null;
  const linhas = [
    "Não há tela gráfica aqui (DISPLAY e WAYLAND_DISPLAY vazios): o login precisa abrir",
    "uma janela do Chrome para você entrar no SEEU.",
  ];
  if (wsl) {
    linhas.push(
      "",
      "No WSL: faça o login pelo WINDOWS (PowerShell:  seeu login) e volte aqui —",
      "o seeu do WSL usa a sessão do Windows sozinho. Ou atualize o WSL (wsl --update)",
      "para ter o WSLg."
    );
  } else {
    linhas.push("Rode `seeu login` numa máquina com tela; a sessão fica em ~/.tecjustica-seeu/sessao.json.");
  }
  return linhas.join(String.fromCharCode(10));
}

export async function cmdLogin(args, config, diz = console.log) {
  const semTela = faltaTela();
  if (semTela) {
    diz(semTela);
    return 2;
  }
  diz("Abrindo o Chrome num perfil dedicado ao SEEU...");
  diz("(é um perfil separado do seu Chrome normal — o Chrome 136+ não");
  diz(" permite depuração remota no perfil padrão)");

  let chrome;
  try {
    chrome = await abrirChrome({
      perfil: CAMINHOS.perfil,
      url: URL_SEEU,
      chrome: args.chrome || config.chrome,
      headless: false,
    });
  } catch (e) {
    // Sem navegador não é falha do CLI: é o que instalar (a dica vem por plataforma).
    if (/não achei o (Chrome|navegador)/i.test(String(e && e.message))) {
      diz("");
      diz(e.message);
      return 2;
    }
    throw e;
  }
  if (chrome.reusado) diz("Reusando a janela que já estava aberta.");

  const cdp = await Cdp.conectar(chrome.versao.webSocketDebuggerUrl);
  // Traz a janela para a frente: aberta atrás das outras, ela passa despercebida
  // e o CLI espera dez minutos por um login que ninguém está vendo.
  try {
    const { targetInfos } = await cdp.enviar("Target.getTargets", {}, 5000);
    const aba = (targetInfos || []).find((t) => t.type === "page" && /seeu\.pje\.jus\.br/.test(t.url));
    if (aba) await cdp.enviar("Target.activateTarget", { targetId: aba.targetId }, 5000);
  } catch {
    /* não é essencial */
  }
  diz("");
  diz("Faça o login no SEEU na janela que abriu (Login Corporativo PDPJ).");
  diz("Depois de entrar, escolha a área de atuação normalmente.");
  diz("Estou esperando... (Ctrl+C cancela)");

  const TETO_MS = 10 * 60 * 1000;
  const inicio = Date.now();
  let urlAnterior = "";
  let framesAnteriores = "";
  let avisouLeituraLenta = false;
  let avisouArea = false;
  let avisouExpirada = false;
  let ultimaProva = 0;

  try {
    while (Date.now() - inicio < TETO_MS) {
      await sono(1500);

      let urls = [];
      try {
        const { targetInfos } = await cdp.enviar("Target.getTargets");
        urls = (targetInfos || []).filter((t) => t.type === "page").map((t) => t.url);
      } catch {
        diz("\n  A janela do navegador foi fechada. Nada foi guardado.");
        return 2;
      }
      const atual = urls.find((u) => u && u !== "about:blank") || "";
      if (atual && semQuery(atual) !== urlAnterior) {
        urlAnterior = semQuery(atual);
        diz("  . navegando: " + urlAnterior.slice(0, 90));
      }
      // Na tela do SSO não há o que validar ainda.
      if (/sso\.cloud\.pje\.jus\.br|openid-connect|\/realms\//i.test(atual)) continue;

      let cookies, sso;
      try {
        cookies = await colherCookies(cdp, HOST);
        sso = cookies.has("JSESSIONID") ? await estadoDoSso(cdp) : null;
      } catch {
        if (!avisouLeituraLenta) {
          avisouLeituraLenta = true;
          diz("  (o navegador demorou a responder a leitura dos cookies — sigo tentando)");
        }
        continue;
      }
      if (!cookies.has("JSESSIONID")) continue;
      if (!sso || !sso.concluido) continue;

      // SSO concluído. Falta a pessoa chegar a uma tela interna (área escolhida).
      let frames = [];
      try {
        frames = await caminhosDosFrames(cdp);
      } catch {
        continue;
      }
      const chave = frames.join(" | ");
      if (chave !== framesAnteriores) {
        framesAnteriores = chave;
        diz("  . frames: " + frames.map((f) => f.replace(/^seeu\.pje\.jus\.br/, "")).join("  >  ").slice(0, 120));
      }
      if (!frames.some((f) => RE_TELA_INTERNA.test("/" + f.split("/").slice(1).join("/")))) {
        if (!avisouArea) {
          avisouArea = true;
          diz("  Login feito. Agora escolha a área de atuação na janela.");
        }
        continue;
      }

      // Colhe de novo, AGORA: a escolha da área pode ter trocado cookie do
      // balanceador (AWSALB) — e o JSESSIONID é preso ao pod.
      const final = await colherCookies(cdp, HOST);
      const sessao = {
        cookies: Object.fromEntries(final),
        userAgent: (chrome.versao["User-Agent"] || "").replace(/Headless/g, "") || null,
        origem: "login",
        capturadaEm: new Date().toISOString(),
      };

      // PROVA antes de gravar: a tela interna na janela não garante sessão viva
      // (janela dedicada deixada aberta na mesa, com a sessão já expirada no
      // servidor). Uma só sonda, e só agora — a pessoa já terminou de logar.
      // Espaçada: se falhar, a pessoa volta a logar, e não se martela o SEEU
      // a cada volta do laço enquanto isso.
      if (Date.now() - ultimaProva < 15000) continue;
      ultimaProva = Date.now();
      const cli = criarCliente(sessao);
      let prova;
      try {
        prova = await sessaoViva(cli);
      } catch (e) {
        prova = { viva: false, motivo: e instanceof SessaoExpirada ? "sessão expirada" : e.message };
      }
      if (!prova.viva) {
        if (!avisouExpirada) {
          avisouExpirada = true;
          diz("  A janela mostra o SEEU, mas o servidor não reconhece a sessão (" + prova.motivo + ").");
          diz("  Recarregue a página (F5) e faça o login de novo nessa janela. Continuo esperando.");
        }
        framesAnteriores = "";
        continue;
      }
      sessao.cookies = cli.poteAtual();
      gravarSessaoSalva(sessao);
      gravarConfig({ chrome: chrome.exe });
      diz("");
      diz("Pronto. Sessão do SEEU guardada em " + CAMINHOS.sessao);
      diz("Pode fechar a janela do navegador.");
      diz("");
      diz("Agora:  seeu movimentos 0000000-00.0000.0.00.0000");
      return 0;
    }
  } finally {
    cdp.fechar();
  }
  diz("");
  diz("Passei 10 minutos esperando e a sessão não ficou válida.");
  return 2;
}
