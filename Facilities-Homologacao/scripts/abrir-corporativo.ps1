$ErrorActionPreference = 'Stop'
$piloto = Split-Path -Parent $PSScriptRoot
Set-Location -LiteralPath $piloto
# Confira o engine antes de preparar credenciais vinculadas ao usuario do Windows.
if (-not (Get-Command docker.exe -ErrorAction SilentlyContinue)) {
  throw 'Docker Desktop nao foi encontrado neste Windows.'
}
$preferenciaAnterior = $ErrorActionPreference
try {
  $ErrorActionPreference = 'Continue'
  $diagnostico = @(& docker.exe version --format '{{.Server.Version}}' 2>&1)
  $codigoDocker = $LASTEXITCODE
} finally {
  $ErrorActionPreference = $preferenciaAnterior
}
if ($codigoDocker -ne 0) {
  $motivo = (($diagnostico | ForEach-Object { $_.ToString() }) -join ' ').Trim()
  if ($motivo -match 'permission denied|access (is )?denied|acesso negado') {
    throw ('O Docker Desktop negou acesso ao engine para esta sessao do Windows. ' + $motivo)
  }
  throw ('O Docker Desktop nao respondeu. ' + $motivo)
}
$local = Join-Path $piloto '.local\corporativo'
[void][IO.Directory]::CreateDirectory($local)
. (Join-Path $PSScriptRoot 'credenciais-corporativas.ps1')
$senhas = @{}
try {
  try {
    $trava = [IO.File]::Open((Join-Path $local 'inicializacao.lock'), 'OpenOrCreate', 'Write', 'None')
  } catch [IO.IOException] {
    if (($_.Exception.GetBaseException().HResult -band 65535) -ne 32) {throw}
    throw 'O piloto ja esta sendo preparado em outra janela. Aguarde essa abertura terminar.'
  }
  try {
    # Atualiza apenas o processo Node anterior, identificado pela porta, app e comando.
    $anterior = $null
    try { $anterior = Invoke-RestMethod -Uri 'http://127.0.0.1:5193/api/pronto' -TimeoutSec 2 } catch [System.Net.WebException] {}
    if ($anterior -and $anterior.app -eq 'facilities-carteiras' -and $anterior.convites -ne $true) {
      $ouvintes = @(Get-NetTCPConnection -LocalPort 5193 -State Listen | Where-Object { $_.LocalAddress -eq '127.0.0.1' })
      if ($ouvintes.Count -ne 1) {throw 'Nao foi possivel identificar com seguranca o servidor antigo.'}
      $processoAntigo = Get-CimInstance Win32_Process -Filter ("ProcessId=" + $ouvintes[0].OwningProcess)
      if ($processoAntigo.Name -ne 'node.exe' -or $processoAntigo.CommandLine -notmatch '(?i)server[\\/]corporativo\.mjs(?:["\s]|$)') {
        throw 'Feche manualmente o servidor antigo de Facilities e abra novamente.'
      }
      Stop-Process -Id $processoAntigo.ProcessId
    }
    foreach ($perfil in @('gestor','consulta','admin')) {
      $credencial = Obter-CredencialDoPiloto $local $perfil
      $senhas[$perfil] = $credencial.GetNetworkCredential().Password
    }
    $autorizadas = @()
    while ($true) {
      $senhas | ConvertTo-Json -Compress | node scripts/preparar-corporativo.mjs @autorizadas
      $codigo = $LASTEXITCODE
      if ($codigo -eq 0) {break}
      if ($codigo -notin @(21,22,23)) {exit 1}
      $perfil = @{21='gestor';22='consulta';23='admin'}[$codigo]
      $opcao = '--recuperar=' + $perfil
      if ($autorizadas -contains $opcao) {throw ('A recuperacao da conta ' + $perfil + ' nao foi concluida.')}
      $resposta = Read-Host ('A senha anterior de ' + $perfil + '@facilities.invalid deixara de funcionar. Redefinir a senha desta conta de teste? [s/N]')
      if ($resposta.Trim() -ine 's') {exit 1}
      $autorizadas += $opcao
    }
  } finally {
    $trava.Dispose()
  }
  $url = 'http://127.0.0.1:5193'
  function Testar-Servidor {
    try {
      $info = Invoke-RestMethod -Uri ($url + '/api/pronto') -TimeoutSec 2
      if ($info.app -eq 'facilities-carteiras' -and $info.convites -eq $true) {return $true}
      throw 'Outra aplicacao esta usando a porta 5193.'
    } catch [System.Net.WebException] {return $false}
  }
  if (-not (Testar-Servidor)) {throw 'O servidor seguro da porta 5193 nao respondeu.'}
  Write-Host 'Contas de teste: gestor@facilities.invalid, consulta@facilities.invalid e admin@facilities.invalid'
  $escolha = Read-Host 'Copiar a senha de teste? 1 = gestor, 2 = consulta, 3 = administrador, Enter = apenas abrir'
  if ($escolha -in @('1','2','3')) {
    $perfil = @{'1'='gestor';'2'='consulta';'3'='admin'}[$escolha]
    Set-Clipboard -Value $senhas[$perfil]
    Write-Host ('Senha copiada para ' + $perfil + '@facilities.invalid')
  }
  Start-Process $url
} finally {
  $senhas.Clear()
}
