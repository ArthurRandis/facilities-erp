function Ler-CredencialDoPiloto($arquivo, $email) {
  if (-not [IO.File]::Exists($arquivo)) {return $null}
  try {
    $credencial = Import-Clixml -LiteralPath $arquivo -ErrorAction Stop
  } catch [System.Security.Cryptography.CryptographicException] {
    return $null
  }
  if ($credencial -isnot [PSCredential] -or $credencial.UserName -cne $email -or $credencial.Password.Length -lt 16) {
    throw ('Credencial inesperada em ' + $arquivo)
  }
  return $credencial
}

function Obter-CredencialDoPiloto($local, [ValidateSet('gestor','consulta','admin')]$perfil) {
  $email = $perfil + '@facilities.invalid'
  $identidade = [Security.Principal.WindowsIdentity]::GetCurrent()
  try {
    $pasta = Join-Path $local ('credenciais\' + [Environment]::MachineName + '-' + $identidade.User.Value)
  } finally {
    $identidade.Dispose()
  }
  $nome = $perfil + '.cred.xml'
  $destino = Join-Path $pasta $nome
  $credencial = Ler-CredencialDoPiloto $destino $email
  if ($credencial) {return $credencial}

  $credencial = Ler-CredencialDoPiloto (Join-Path $local $nome) $email
  if (-not $credencial) {
    $gerador = [Security.Cryptography.RandomNumberGenerator]::Create()
    try {
      $bytes = New-Object byte[] 24
      $gerador.GetBytes($bytes)
      $segura = [Net.NetworkCredential]::new('', [Convert]::ToBase64String($bytes)).SecurePassword
      $credencial = [PSCredential]::new($email, $segura)
    } finally {
      $gerador.Dispose()
    }
  }

  [void][IO.Directory]::CreateDirectory($pasta)
  $temporario = Join-Path $pasta ([IO.Path]::GetRandomFileName())
  try {
    $credencial | Export-Clixml -LiteralPath $temporario -ErrorAction Stop
    $verificada = Ler-CredencialDoPiloto $temporario $email
    if (-not $verificada) {throw 'O Windows nao conseguiu proteger a nova credencial neste perfil.'}
    if ([IO.File]::Exists($destino)) {
      $backup = Join-Path $pasta ($perfil + '.' + [IO.Path]::GetRandomFileName() + '.bak')
      [IO.File]::Replace($temporario, $destino, $backup)
    } else {
      [IO.File]::Move($temporario, $destino)
    }
    return $verificada
  } finally {
    if ([IO.File]::Exists($temporario)) {[IO.File]::Delete($temporario)}
  }
}
