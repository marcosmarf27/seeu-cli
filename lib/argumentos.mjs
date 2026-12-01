// Argumentos da linha de comando. PURO (sem disco nem rede), para testar todas as
// ordens possíveis sem precisar de sessão.

import { formatarCnj } from "./paginas.mjs";

// Flags SEM valor precisam ser declaradas: senão `--json 0000000-...` comeria o CNJ.
export const FLAGS = new Set(["json", "ajuda", "help", "h", "perfil", "layout", "original", "assinada", "versao"]);

// Valor OPCIONAL: `--csv` sozinho manda a planilha ao stdout; `--csv arquivo.csv`
// faz o próprio CLI gravar o arquivo. O segundo jeito existe por causa do
// PowerShell 5.1 — MEDIDO em 01/12/2026: `seeu movimentos <cnj> --csv > x.csv`
// lá regrava a saída em UTF-16 (começa com `ff fe`) e o Excel abre torto; no
// pwsh 7 e no bash os bytes passam intactos (`ef bb bf`).
//
// O token seguinte só é o arquivo se NÃO for outra opção nem um número de
// processo: `seeu movimentos --csv <cnj>` continua sendo "planilha no stdout".
const VALOR_OPCIONAL = new Set(["csv"]);

export function lerArgs(argv) {
  const a = { _: [] };
  for (let i = 0; i < argv.length; i++) {
    const t = argv[i];
    if (!t.startsWith("--")) {
      a._.push(t);
      continue;
    }
    const nome = t.slice(2);
    const prox = argv[i + 1];
    const temProx = prox !== undefined && !prox.startsWith("--");
    if (FLAGS.has(nome)) a[nome] = true;
    else if (VALOR_OPCIONAL.has(nome)) {
      if (temProx && !formatarCnj(prox)) a[nome] = argv[++i];
      else a[nome] = true;
    } else if (temProx) a[nome] = argv[++i];
    else a[nome] = true;
  }
  return a;
}

// Opção que o comando não conhece é RECUSADA, nunca ignorada.
export const OPCOES = {
  login: ["chrome"],
  logout: ["perfil"],
  status: ["json"],
  capa: ["json"],
  movimentos: ["json", "csv"],
  documentos: ["json", "csv", "mov"],
  ler: ["json", "layout", "original", "assinada"],
  baixar: ["json", "destino", "original", "assinada"],
};

export const POSICIONAIS = {
  login: [0, 0],
  logout: [0, 0],
  status: [0, 0],
  capa: [1, 1],
  movimentos: [1, 1],
  documentos: [1, 1],
  ler: [2, 999],
  baixar: [1, 999],
};

/** O que está errado nas opções de `comando`, ou `null`. */
export function problemaDasOpcoes(comando, args) {
  const aceitas = OPCOES[comando];
  if (!aceitas) return null;
  const desconhecidas = Object.keys(args).filter((k) => k !== "_" && !aceitas.includes(k));
  if (desconhecidas.length) return "Opção desconhecida para `seeu " + comando + "`: " + desconhecidas.map((k) => "--" + k).join(", ") + ". Veja: seeu ajuda";
  const [min, max] = POSICIONAIS[comando];
  const n = args._.length;
  if (n < min) return "Falta argumento para `seeu " + comando + "`. Veja: seeu ajuda";
  if (n > max) return "Argumento sobrando para `seeu " + comando + "`: " + args._.slice(max).join(" ") + ". Veja: seeu ajuda";
  return null;
}
