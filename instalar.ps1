# Instalador do `seeu` para Windows: o CLI do SEEU (execucao penal) e a skill
# que ensina o Claude Code e o Codex a usa-lo.
#
# UMA LINHA, num PowerShell comum (nao precisa de administrador):
#
#   irm https://raw.githubusercontent.com/marcosmarf27/seeu-cli/main/instalar.ps1 | iex
#
# Rodar de novo ATUALIZA: o codigo e a skill sao trocados; a sessao do SEEU e o
# que ja foi baixado ficam.
#
# O QUE ELE FAZ, e nada alem disso (tudo dentro do perfil do usuario):
#   1. Node.js 22.4+: usa o da maquina; sem ele, baixa um Node PORTATIL para
#      %LOCALAPPDATA%\tecjustica-seeu\node, conferido pelo SHASUMS256 oficial.
#   2. o codigo (zip do repositorio publico) em %LOCALAPPDATA%\tecjustica-seeu\app
#   3. o comando `seeu` (seeu.cmd para PowerShell/cmd, `seeu` para o bash)
#   4. a skill em %USERPROFILE%\.claude\skills\seeu-autos (Claude Code) e em
#      %USERPROFILE%\.agents\skills\seeu-autos (Codex)
#   5. o Poppler: o `pdftotext`, com que o `seeu ler` tira o texto dos PDFs, e o
#      `pdftoppm`, que o Claude Code exige para PDF com mais de 10 paginas --
#      versao FIXA e SHA-256 conferido (a mesma do instalador do `pje`)
#   6. as pastas no PATH do USUARIO (nunca no da maquina)
#
# Adaptado do instalador do CLI irmao `pje` (marcosmarf27/pje-cli). As regras
# de la valem aqui, cada uma ja custou um defeito:
# - TUDO dentro de `& { ... }`, e nenhum `exit`: com `irm | iex` o script roda NA
#   SESSAO de quem colou. Um `exit` fecha a janela antes de a pessoa ler o erro.
# - So ASCII: o Windows PowerShell 5.1 le .ps1 sem BOM como ANSI.
# - Nada de here-string: exige o terminador na coluna zero e quebra quando o
#   arquivo chega em LF, que e como o GitHub o serve.
# - Compativel com o 5.1: sem `&&`, sem `?:`, sem `??`, e `Invoke-WebRequest`
#   sempre com `-UseBasicParsing`.
# - O clone so vale por $PSScriptRoot (rodando o ARQUIVO). Sob `iex` ele e vazio.

& {
  $ErrorActionPreference = "Stop"
  $ProgressPreference = "SilentlyContinue"   # a barra do 5.1 deixa o download 10x mais lento
  try {
    [Net.ServicePointManager]::SecurityProtocol = [Net.ServicePointManager]::SecurityProtocol -bor [Net.SecurityProtocolType]::Tls12
  } catch { }

  $REPO_ZIP = "https://github.com/marcosmarf27/seeu-cli/archive/refs/heads/main.zip"
  $NODE_SHAS = "https://nodejs.org/dist/latest-v22.x/SHASUMS256.txt"
  # Poppler para Windows. FIXO de proposito: um "latest" sem conferencia
  # instalaria qualquer coisa que aparecesse la.
  $POPPLER_URL = "https://github.com/oschwartz10612/poppler-windows/releases/download/v26.09.0-0/Release-26.09.0-0.zip"
  $POPPLER_SHA = "7a6f256a0ddf7536182246a5733331bf4677cbcc34f4663774947ad34556c8d0"

  $BASE    = Join-Path $env:LOCALAPPDATA "tecjustica-seeu"
  $APP     = Join-Path $BASE "app"
  $BIN     = Join-Path $BASE "bin"
  $NODEDIR = Join-Path $BASE "node"
  $POPDIR  = Join-Path $BASE "poppler"
  # O Poppler que o instalador do `pje` ja tenha baixado serve igual.
  $POPPJE  = Join-Path $env:LOCALAPPDATA "tecjustica-pje\poppler"
  $SKILL   = Join-Path $env:USERPROFILE ".claude\skills\seeu-autos"
  $SKILLCODEX = Join-Path $env:USERPROFILE ".agents\skills\seeu-autos"
  $TMP     = Join-Path $env:TEMP ("seeu-instalar-" + [guid]::NewGuid().ToString("N").Substring(0, 8))

  function Write-Passo($t) { Write-Host ""; Write-Host "=> $t" -ForegroundColor Cyan }
  function Write-Feito($t) { Write-Host "   $t" -ForegroundColor Green }
  function Write-Aviso($t) { Write-Host "   $t" -ForegroundColor Yellow }

  function Get-Download($url, $destino) {
    Invoke-WebRequest -UseBasicParsing -Uri $url -OutFile $destino
  }

  function Test-Sha256($arquivo, $esperado) {
    $h = (Get-FileHash -Algorithm SHA256 -Path $arquivo).Hash.ToLower()
    if ($h -ne $esperado.ToLower()) {
      throw ("o arquivo baixado nao confere (SHA-256 diferente do publicado): " + (Split-Path $arquivo -Leaf))
    }
  }

  # O tar.exe do Windows 10+ abre .zip e e muito mais rapido que o
  # Expand-Archive do 5.1 (o Poppler tem centenas de arquivos).
  function Expand-Zip($zip, $destino) {
    New-Item -ItemType Directory -Force -Path $destino | Out-Null
    $tar = Join-Path $env:SystemRoot "System32\tar.exe"
    if (Test-Path $tar) {
      & $tar -xf $zip -C $destino
      if ($LASTEXITCODE -eq 0) { return }
    }
    Expand-Archive -Path $zip -DestinationPath $destino -Force
  }

  # 22.4+: o `seeu login` fala com o Chrome pelo WebSocket GLOBAL do Node,
  # estavel so a partir da 22.4.
  function Test-NodeServe($exe) {
    if (-not $exe -or -not (Test-Path $exe)) { return $false }
    try { $v = & $exe -e "process.stdout.write(process.versions.node)" } catch { return $false }
    if (-not $v) { return $false }
    $p = $v.Split(".")
    return ([int]$p[0] -gt 22) -or ([int]$p[0] -eq 22 -and [int]$p[1] -ge 4)
  }

  # PATH do USUARIO, direto no registro, e NAO por
  # [Environment]::SetEnvironmentVariable: ele le o valor JA EXPANDIDO e grava
  # como REG_SZ -- o `%USERPROFILE%\...` que o Windows poe ali vira caminho fixo,
  # e o tipo REG_EXPAND_SZ se perde. Aqui o valor e lido CRU e gravado com o
  # tipo que tinha. SEEU_INSTALAR_SEM_PATH=1 pula o registro (teste).
  function Add-PathUsuario($pasta, $nome = "Path") {
    $env:Path = $env:Path + ";" + $pasta
    if ($env:SEEU_INSTALAR_SEM_PATH -eq "1") { return $false }
    $chave = [Microsoft.Win32.Registry]::CurrentUser.OpenSubKey("Environment", $true)
    try {
      $cru = $chave.GetValue($nome, "", [Microsoft.Win32.RegistryValueOptions]::DoNotExpandEnvironmentNames)
      $tipo = [Microsoft.Win32.RegistryValueKind]::ExpandString
      if ($chave.GetValueNames() -contains $nome) { $tipo = $chave.GetValueKind($nome) }
      if (($cru -split ";") -contains $pasta) { return $false }
      $chave.SetValue($nome, (($cru.TrimEnd(";") + ";" + $pasta).TrimStart(";")), $tipo)
    } finally {
      $chave.Close()
    }
    # Avisa o Windows (WM_SETTINGCHANGE), senao o terminal aberto pelo Iniciar
    # so ve o PATH novo depois de sair e entrar na conta. A variavel de aviso e
    # apagada pelo registro (no PowerShell 7 o $null vira texto vazio).
    [Environment]::SetEnvironmentVariable("SEEU_INSTALAR_AVISO", "1", "User")
    $chave = [Microsoft.Win32.Registry]::CurrentUser.OpenSubKey("Environment", $true)
    try { $chave.DeleteValue("SEEU_INSTALAR_AVISO", $false) } finally { $chave.Close() }
    return $true
  }

  # Onde ha um Poppler completo (pdftotext E pdftoppm), ou $null.
  function Find-Poppler {
    foreach ($raiz in @($POPDIR, $POPPJE)) {
      if (-not (Test-Path $raiz)) { continue }
      $p = Get-ChildItem $raiz -Recurse -Filter pdftotext.exe -ErrorAction SilentlyContinue | Select-Object -First 1
      if ($p -and (Test-Path (Join-Path $p.DirectoryName "pdftoppm.exe"))) { return $p.DirectoryName }
    }
    return $null
  }

  Write-Host "Instalador do seeu -- o SEEU para o Claude Code e o Codex"

  try {
    New-Item -ItemType Directory -Force -Path $BASE, $TMP | Out-Null
    $mudouPath = $false

    # --- 1. Node -------------------------------------------------------------
    Write-Passo "Node.js"
    $NODE = $null
    $doSistema = Get-Command node -ErrorAction SilentlyContinue
    if ($doSistema -and (Test-NodeServe $doSistema.Source)) {
      $NODE = $doSistema.Source
      Write-Feito "usando o Node da maquina: $NODE"
    } elseif (Test-NodeServe (Join-Path $NODEDIR "node.exe")) {
      $NODE = Join-Path $NODEDIR "node.exe"
      Write-Feito "usando o Node portatil ja instalado"
    } else {
      # PowerShell de 32 bits num Windows de 64 diz "x86" aqui e guarda o real
      # em PROCESSOR_ARCHITEW6432.
      $pa = $env:PROCESSOR_ARCHITECTURE
      if ($env:PROCESSOR_ARCHITEW6432) { $pa = $env:PROCESSOR_ARCHITEW6432 }
      $arq = switch ($pa) { "AMD64" { "x64" } "ARM64" { "arm64" } default { $null } }
      if (-not $arq) { throw "processador nao suportado: $pa (o Node 22 precisa de x64 ou ARM64)" }
      Write-Aviso "Node 22.4+ nao encontrado -- baixando um Node portatil (~30 MB, sem administrador)"
      $shas = (Invoke-WebRequest -UseBasicParsing -Uri $NODE_SHAS).Content
      if ($shas -is [byte[]]) { $shas = [Text.Encoding]::ASCII.GetString($shas) }
      # O nome e lido FORA do Where-Object: o $Matches de dentro dele nao e
      # garantido no escopo de quem chamou.
      $padrao = "^([0-9a-f]{64})[ ]+(node-v22[.][0-9]+[.][0-9]+-win-" + $arq + "[.]zip)[ ]*$"
      $linha = ($shas -split "`n") | ForEach-Object { $_.TrimEnd() } | Where-Object { $_ -match $padrao } | Select-Object -First 1
      if (-not $linha -or -not ($linha -match $padrao)) { throw "nao achei o Node 22 para Windows $arq em nodejs.org" }
      $hash = $Matches[1]
      $nome = $Matches[2]
      $zip = Join-Path $TMP $nome
      Get-Download ($NODE_SHAS.Substring(0, $NODE_SHAS.LastIndexOf("/") + 1) + $nome) $zip
      Test-Sha256 $zip $hash
      Expand-Zip $zip (Join-Path $TMP "node")
      $interna = Get-ChildItem (Join-Path $TMP "node") -Directory | Select-Object -First 1
      if (Test-Path $NODEDIR) { Remove-Item -Recurse -Force $NODEDIR }
      Move-Item $interna.FullName $NODEDIR
      $NODE = Join-Path $NODEDIR "node.exe"
      if (-not (Test-NodeServe $NODE)) { throw "o Node portatil nao respondeu depois de instalado" }
      Write-Feito ("Node portatil em " + $NODEDIR)
    }

    # --- 2. Codigo -----------------------------------------------------------
    Write-Passo "Codigo do seeu"
    if ($PSScriptRoot -and (Test-Path (Join-Path $PSScriptRoot "seeu.mjs"))) {
      $APP = $PSScriptRoot
      Write-Feito "usando o clone deste diretorio: $APP"
    } else {
      $zip = Join-Path $TMP "seeu-cli.zip"
      Get-Download $REPO_ZIP $zip
      Expand-Zip $zip (Join-Path $TMP "codigo")
      $novo = Get-ChildItem (Join-Path $TMP "codigo") -Directory | Select-Object -First 1
      if (-not $novo -or -not (Test-Path (Join-Path $novo.FullName "seeu.mjs"))) {
        throw "o pacote baixado nao tem seeu.mjs"
      }
      # So o `app` e trocado: a sessao (sessao.json), o perfil do Chrome e o
      # config moram em $BASE, fora dele, e sobrevivem a atualizacao.
      if (Test-Path $APP) { Remove-Item -Recurse -Force $APP }
      Move-Item $novo.FullName $APP
      Write-Feito "codigo em $APP"
    }
    $SEEU = Join-Path $APP "seeu.mjs"

    # --- 3. Comando seeu -----------------------------------------------------
    Write-Passo "Comando seeu"
    New-Item -ItemType Directory -Force -Path $BIN | Out-Null
    # UM .cmd so: vale no cmd e no PowerShell e devolve o codigo de saida do
    # node. ASCII porque o interpretador de lote nao entende BOM.
    Set-Content -Path (Join-Path $BIN "seeu.cmd") -Encoding ASCII -Value @(
      "@echo off",
      ('"' + $NODE + '" "' + $SEEU + '" %*')
    )
    Remove-Item (Join-Path $BIN "seeu.ps1") -ErrorAction SilentlyContinue
    # Para o bash do Windows (Git Bash -- o shell do Claude Code): ele nao roda
    # um .cmd pelo nome curto. Sem extensao, LF e sem BOM, senao `/bin/sh^M`.
    $barra = [string][char]92
    $nodeSh = $NODE.Replace($barra, "/")
    $seeuSh = $SEEU.Replace($barra, "/")
    [IO.File]::WriteAllText(
      (Join-Path $BIN "seeu"),
      ("#!/bin/sh`n" + 'exec "' + $nodeSh + '" "' + $seeuSh + '" "$@"' + "`n"),
      (New-Object System.Text.UTF8Encoding $false)
    )
    if (Add-PathUsuario $BIN) { $mudouPath = $true }
    $teste = & (Join-Path $BIN "seeu.cmd") ajuda 2>&1 | Select-Object -First 2
    if (-not ($teste -match "seeu")) { throw "o comando seeu nao respondeu: $teste" }
    Write-Feito "seeu em $BIN"

    # --- 4. Skill ------------------------------------------------------------
    Write-Passo "Skill do Claude Code e do Codex"
    $fonte = Join-Path $APP "skill\seeu-autos"
    if (-not (Test-Path (Join-Path $fonte "SKILL.md"))) { throw "a skill nao veio no pacote ($fonte)" }
    foreach ($alvo in @($SKILL, $SKILLCODEX)) {
      if (Test-Path $alvo) { Remove-Item -Recurse -Force $alvo }
      New-Item -ItemType Directory -Force -Path (Split-Path $alvo) | Out-Null
      Copy-Item -Recurse $fonte $alvo
      Write-Feito "skill seeu-autos em $alvo"
    }

    # --- 5. Poppler ----------------------------------------------------------
    # POR ULTIMO e NAO FATAL: numa maquina de tribunal, proxy ou antivirus podem
    # barrar um zip cheio de .exe. Sem ele, `seeu ler` explica o que falta e o
    # resto (movimentos, documentos, baixar) funciona.
    Write-Passo "Leitor de PDF (Poppler)"
    try {
      if ((Get-Command pdftotext -ErrorAction SilentlyContinue) -and (Get-Command pdftoppm -ErrorAction SilentlyContinue)) {
        Write-Feito "pdftotext ja disponivel"
      } else {
        $pasta = Find-Poppler
        if (-not $pasta) {
          Write-Aviso "baixando o Poppler (~44 MB) -- o seeu ler e o Claude Code o usam para ler PDF"
          $zip = Join-Path $TMP "poppler.zip"
          Get-Download $POPPLER_URL $zip
          Test-Sha256 $zip $POPPLER_SHA
          if (Test-Path $POPDIR) { Remove-Item -Recurse -Force $POPDIR }
          Expand-Zip $zip $POPDIR
          $pasta = Find-Poppler
          if (-not $pasta) { throw "o pacote do Poppler nao tem pdftotext.exe e pdftoppm.exe" }
        }
        if (Add-PathUsuario $pasta) { $mudouPath = $true }
        Write-Feito ("pdftotext em " + $pasta)
      }
    } catch {
      Write-Aviso ("O Poppler nao foi instalado: " + $_.Exception.Message)
      Write-Aviso "O seeu e a skill estao prontos; so a leitura do texto dos PDFs fica sem ele."
      Write-Aviso "Rode a linha da instalacao de novo mais tarde (ou numa rede sem bloqueio)."
    }

    # --- Fim -----------------------------------------------------------------
    Write-Host ""
    Write-Host "Pronto." -ForegroundColor Green
    Write-Host ""
    if ($mudouPath) {
      Write-Aviso "Feche e abra o terminal (e o Claude Code ou o Codex) para o PATH novo valer."
      Write-Host ""
    }
    @(
      "No Claude Code ou no Codex, e so pedir, por exemplo:",
      "  faca a linha do tempo da execucao 0000000-00.0000.0.00.0000 no SEEU",
      "No Codex, aprove o seeu fora do sandbox: ele precisa de rede.",
      "",
      "Na primeira vez ele abre a janela do SEEU para voce entrar e escolher a area de atuacao.",
      "",
      "Sem agente:",
      "  seeu login",
      "  seeu movimentos 0000000-00.0000.0.00.0000",
      "  seeu ajuda",
      "",
      "Atualizar: rode a mesma linha da instalacao de novo.",
      "Desinstalar: seeu logout --perfil, e apague $BASE, $SKILL e $SKILLCODEX"
    ) | ForEach-Object { Write-Host $_ }
  } catch {
    Write-Host ""
    Write-Host ("   A instalacao parou: " + $_.Exception.Message) -ForegroundColor Red
    Write-Host "   Rode o mesmo comando de novo; o que ja foi feito e reaproveitado." -ForegroundColor Red
  } finally {
    Remove-Item -Recurse -Force $TMP -ErrorAction SilentlyContinue
  }
}
