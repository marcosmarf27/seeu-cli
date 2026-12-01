// A sessão está viva? — com marcador POSITIVO.
//
// MEDIDO EM 01/12/2026 (sessão real do CLI e controle sem cookie):
//
//   * `processo/buscaProcesso.do?actionType=iniciarSimples` (a tela "Busca por
//     Processo"), SEM `_tj`:
//       com sessão → 200, ~36 KB, com o formulário `processoBuscaForm`;
//       sem sessão → 200, 524 bytes, `<title>A sessao expirou</title>`.
//     É a sonda: só lê um formulário vazio, não muda área nem navegação.
//   * `usuario/logon.do?actionType=inicio` NÃO serve: devolve a tela de "Login
//     Corporativo" MESMO com sessão válida (o keycloak.js resolve no cliente).
//   * "200" sozinho não prova nada: tanto o login quanto o "A sessao expirou" e o
//     "Erro geral" vêm em 200.

export async function sessaoViva(cli) {
  const p = await cli.pagina("/seeu/processo/buscaProcesso.do?actionType=iniciarSimples", { redirect: "manual" });
  if (p.status !== 200) return { viva: false, motivo: "status " + p.status };
  if (/processoBuscaForm/.test(p.html)) return { viva: true, motivo: "tela de busca respondeu" };
  return { viva: false, motivo: "resposta sem o formulário de busca" };
}
