// Texto de um PDF pelo `pdftotext` (Poppler), sem dependência npm.
//
// Onde procurar, nesta ordem: a variável `SEEU_PDFTOTEXT`, o PATH e o Poppler
// que vem com o Git para Windows (`mingw64\bin`) — numa máquina com Git Bash ele
// já existe, só não está no PATH do PowerShell (visto em 01/12/2026).
//
// Página sem camada de texto (digitalizada) NÃO é "vazia": é dita como
// digitalizada, com o número da página, para quem lê saber que falta conteúdo.

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";

const EXE = process.platform === "win32" ? "pdftotext.exe" : "pdftotext";

function candidatos() {
  const lista = [];
  if (process.env.SEEU_PDFTOTEXT) lista.push(process.env.SEEU_PDFTOTEXT);
  for (const dir of String(process.env.PATH || "").split(path.delimiter)) if (dir) lista.push(path.join(dir, EXE));
  if (process.platform === "win32") {
    const pf = process.env.ProgramFiles || "C:\\Program Files";
    const local = process.env.LOCALAPPDATA || path.join(os.homedir(), "AppData", "Local");
    lista.push(path.join(pf, "Git", "mingw64", "bin", EXE), path.join(local, "Programs", "Git", "mingw64", "bin", EXE));
    // O Poppler que os instaladores do `seeu` e do `pje` baixam: o zip abre em
    // `poppler\<versão>\Library\bin`. Procurado aqui porque, logo depois da
    // instalação, o PATH novo ainda não chegou aos terminais já abertos.
    for (const app of ["tecjustica-seeu", "tecjustica-pje"]) {
      const raiz = path.join(local, app, "poppler");
      try {
        for (const v of fs.readdirSync(raiz)) lista.push(path.join(raiz, v, "Library", "bin", EXE));
      } catch {
        /* não instalado */
      }
    }
  }
  return lista;
}

let cache;
/** Caminho do `pdftotext`, ou `null`. */
export function acharPdftotext() {
  if (cache !== undefined) return cache;
  cache = candidatos().find((c) => {
    try {
      return fs.statSync(c).isFile();
    } catch {
      return false;
    }
  }) || null;
  return cache;
}

// OID 1.2.840.113549.1.7.2 (PKCS#7 / CMS SignedData), codificado em DER.
const OID_SIGNED_DATA = Buffer.from([0x06, 0x09, 0x2a, 0x86, 0x48, 0x86, 0xf7, 0x0d, 0x01, 0x07, 0x02]);

/**
 * Os bytes são um envelope CMS/PKCS#7 assinado? É o que vem nas opções "Versão
 * assinada"/"Versão original" do SEEU (arquivo `.p7z` no S3) — MEDIDO em
 * 01/12/2026: começa com `30 80 06 09 2a 86 48 86 f7 0d 01 07 02`.
 */
export function ehCms(bytes) {
  const b = Buffer.from(bytes || []);
  return b[0] === 0x30 && b.subarray(0, 64).includes(OID_SIGNED_DATA);
}

/**
 * Os bytes são de um PDF? Assinatura `%PDF-` nos primeiros 1024 bytes — e NÃO é
 * um envelope CMS: o `.p7z` do SEEU carrega o PDF embutido logo após o
 * cabeçalho (o `%PDF-` aparece no byte 65), e sem esta exclusão passaria por PDF.
 */
export function ehPdf(bytes) {
  const b = Buffer.from(bytes || []);
  if (ehCms(b)) return false;
  return b.subarray(0, 1024).includes(Buffer.from("%PDF-"));
}

// O CARIMBO DO SEEU põe texto em TODA página, inclusive na digitalizada — medido
// em 01/12/2026: uma sentença de 6 páginas escaneadas devolvia ~577 caracteres
// por página, todos de carimbo, e a regra "menos de 20 caracteres = sem texto"
// a apresentava como lida. Para decidir se a página tem conteúdo, o carimbo sai.
//
//   SEEU   "SEEU - Processo: … - Assinado digitalmente por … [1.8] …"
//          "Documento assinado digitalmente, conforme MP nº 2.200-2/2001, Lei nº
//           11.419/2006. Validação em https://seeu.pje.jus.br/seeu/ - Identificador: …"
//   origem "fls. 151" e "Este documento é cópia do original assinado
//          digitalmente por … Para conferir o original, acesse o site … e o código …"
const RE_CARIMBO_SEEU = [
  /SEEU\s*-\s*Processo:.*Assinado digitalmente/i,
  /Documento assinado digitalmente, conforme MP/i,
  /Valida(ç|c)ão em https?:\/\/\S+.*Identificador/i,
];
const RE_CARIMBO_ORIGEM = [
  /^\s*fls?\.\s*\d+\s*$/i,
  /c(ó|o)pia do original assinado digitalmente|Para conferir o original|informe o processo .* e o c(ó|o)digo/i,
];

function semCarimbo(pagina, regras) {
  return pagina
    .split(/\r?\n/)
    .filter((l) => !regras.some((re) => re.test(l)))
    .join("\n");
}

// Sem barra invertida no fonte (armadilha de edição do CLAUDE.md).
const BARRA = String.fromCharCode(92);
const QUEBRA = String.fromCharCode(10);

/** O que instalar para ter o `pdftotext`, por plataforma. PURO, para testar todas no Windows. */
export function dicaSemPdftotext(plataforma = process.platform) {
  const linhas = ["não achei o pdftotext (Poppler) para ler o PDF."];
  if (plataforma === "win32") {
    const exemplo = ["C:", "caminho", "pdftotext.exe"].join(BARRA);
    linhas.push(
      "Instale o Git para Windows (traz o Poppler) ou o Poppler, ou aponte a variável:",
      "  PowerShell:  $env:SEEU_PDFTOTEXT = '" + exemplo + "'"
    );
  } else if (plataforma === "darwin") {
    linhas.push("Instale:  brew install poppler", "ou aponte:  export SEEU_PDFTOTEXT=/caminho/pdftotext");
  } else {
    linhas.push(
      "Instale:  sudo apt install poppler-utils   (Debian, Ubuntu, WSL)",
      "      ou  sudo dnf install poppler-utils   (Fedora)",
      "ou aponte:  export SEEU_PDFTOTEXT=/caminho/pdftotext"
    );
  }
  linhas.push("O arquivo pode ser baixado mesmo assim com `seeu baixar`.");
  return linhas.join(QUEBRA);
}

/** Mínimo de caracteres (sem espaço e sem carimbo) para a página contar como "com texto". */
const MINIMO_CONTEUDO = 40;

/**
 * `{ paginas: [texto, …], digitalizadas: [nº, …], texto }`. Lança se não houver
 * `pdftotext` (a mensagem diz o que instalar).
 */
export function extrairTexto(bytes, { layout = false } = {}) {
  const exe = acharPdftotext();
  if (!exe) throw new Error(dicaSemPdftotext());
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "seeu-"));
  const arq = path.join(tmp, "doc.pdf");
  try {
    fs.writeFileSync(arq, bytes);
    const args = ["-enc", "UTF-8", ...(layout ? ["-layout"] : []), arq, "-"];
    const r = spawnSync(exe, args, { encoding: "buffer", maxBuffer: 256 * 1024 * 1024, windowsHide: true });
    if (r.error) throw r.error;
    if (r.status !== 0) throw new Error("pdftotext falhou: " + String(r.stderr || "").slice(0, 300));
    const bruto = r.stdout.toString("utf8");
    // O pdftotext separa páginas com form feed; o último é seguido de nada.
    const paginas = bruto.split("\f");
    if (paginas.length > 1 && !paginas[paginas.length - 1].trim()) paginas.pop();
    const digitalizadas = [];
    paginas.forEach((p, i) => {
      const util = semCarimbo(p, [...RE_CARIMBO_SEEU, ...RE_CARIMBO_ORIGEM]);
      if (util.replace(/\s+/g, "").length < MINIMO_CONTEUDO) digitalizadas.push(i + 1);
    });
    // No texto entregue sai só o carimbo do SEEU (repetido a cada página, e a
    // assinatura já está no cabeçalho do documento). O "fls." fica: serve para citar.
    const limpas = paginas.map((p) => semCarimbo(p, RE_CARIMBO_SEEU).trim());
    const texto = limpas
      .map((p, i) =>
        digitalizadas.includes(i + 1)
          ? "[página " + (i + 1) + ": sem texto — digitalizada (imagem); abra o PDF para ler]" + (p ? "\n" + p : "")
          : p
      )
      .join("\n\n");
    return { paginas: limpas, digitalizadas, texto };
  } finally {
    try {
      fs.rmSync(tmp, { recursive: true, force: true });
    } catch {
      /* temporário: o SO limpa */
    }
  }
}
