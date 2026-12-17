param([Parameter(Mandatory=$true)][string]$PastaTeste)
$ErrorActionPreference = 'Stop'
. (Join-Path $PSScriptRoot '..\scripts\credenciais-corporativas.ps1')
Add-Type -AssemblyName System.Security

# Cifrar com entropia adicional reproduz um XML que Import-Clixml nao consegue abrir.
$legado = Join-Path $PastaTeste 'gestor.cred.xml'
$simulada = [Net.NetworkCredential]::new('', [Guid]::NewGuid().ToString()).SecurePassword
$credencial = [PSCredential]::new('gestor@facilities.invalid', $simulada)
$credencial | Export-Clixml -LiteralPath $legado
$xml = [xml][IO.File]::ReadAllText($legado)
$no = $xml.SelectSingleNode('//*[local-name()="SS" and @N="Password"]')
$inacessivel = [Security.Cryptography.ProtectedData]::Protect([byte[]](1,2), [byte[]](3,4), 'CurrentUser')
$no.InnerText = [BitConverter]::ToString($inacessivel).Replace('-', '')
$xml.Save($legado)
$original = [IO.File]::ReadAllBytes($legado)
if (Ler-CredencialDoPiloto $legado 'gestor@facilities.invalid') {throw 'A credencial de ensaio deveria ser ilegivel.'}

$primeira = Obter-CredencialDoPiloto $PastaTeste gestor
$segunda = Obter-CredencialDoPiloto $PastaTeste gestor
if ($primeira.GetNetworkCredential().Password -cne $segunda.GetNetworkCredential().Password) {throw 'Senha alterada na segunda abertura.'}
if ([Convert]::ToBase64String($original) -cne [Convert]::ToBase64String([IO.File]::ReadAllBytes($legado))) {throw 'Arquivo de origem alterado.'}

# Uma credencial legada legivel deve continuar dando acesso com a mesma senha.
$consulta = [PSCredential]::new('consulta@facilities.invalid', $simulada)
$consulta | Export-Clixml -LiteralPath (Join-Path $PastaTeste 'consulta.cred.xml')
$copiada = Obter-CredencialDoPiloto $PastaTeste consulta
if ($copiada.GetNetworkCredential().Password -cne $consulta.GetNetworkCredential().Password) {throw 'Senha valida substituida.'}

# Repetir a recuperacao quando o proprio perfil perdeu a chave de uma copia.
$copia = Get-ChildItem -LiteralPath (Join-Path $PastaTeste 'credenciais') -Filter 'gestor.cred.xml' -Recurse
[IO.File]::WriteAllBytes($copia.FullName, $original)
$nova = Obter-CredencialDoPiloto $PastaTeste gestor
if ($nova.GetNetworkCredential().Password -ceq $primeira.GetNetworkCredential().Password) {throw 'Recuperacao local incompleta.'}
if (@(Get-ChildItem -LiteralPath $copia.DirectoryName -Filter '*.bak').Count -ne 1) {throw 'Copia anterior ausente.'}
