// Sair do processo SEM cortar a saída.
//
// MEDIDO EM 01/12/2026: `console.log` de 5 MB seguido de `process.exit()`, com o
// stdout num pipe —
//   Windows (Git Bash) ....... 5000001 de 5000001 bytes
//   WSL (Ubuntu, Node 24) .... 131072 de 5000001 bytes  (65536 com leitor lento)
// No Linux a escrita num pipe é ASSÍNCRONA: o `exit` mata o que ainda está na
// fila. Um `seeu movimentos --json | jq` num processo grande chegaria pela metade
// — JSON inválido, ou pior, válido e incompleto.
//
// A correção: o código vai em `process.exitCode` e a saída só acontece depois que
// stdout e stderr esvaziam. Um `write("", cb)` vazio entra no FIM da fila; o
// libuv conclui as escritas em ordem, então quando ele chama `cb` tudo o que veio
// antes já foi entregue.

let protegido = false;

/**
 * Quem lê a saída pode fechar o pipe antes do fim (`seeu ... | head`). Sem isto o
 * Node lança EPIPE e despeja um stack no terminal. Com isto: encerra calado.
 */
export function protegerPipes() {
  if (protegido) return;
  protegido = true;
  for (const s of [process.stdout, process.stderr]) {
    s.on("error", (e) => {
      if (e && e.code === "EPIPE") process.exit(process.exitCode ?? 0);
      throw e;
    });
  }
}

/** Encerra com `codigo` depois de esvaziar stdout e stderr. */
export function sair(codigo) {
  process.exitCode = codigo;
  let falta = 2;
  const fim = () => {
    falta -= 1;
    if (falta === 0) process.exit(codigo);
  };
  for (const s of [process.stdout, process.stderr]) {
    // Stream já destruído (pipe fechado): o `write` devolve erro no callback, que
    // também conta como "esvaziou".
    try {
      s.write("", fim);
    } catch {
      fim();
    }
  }
}
