$ErrorActionPreference = 'Stop'
$root = Split-Path $PSScriptRoot -Parent
$logDirectory = Join-Path $root '.data'
$logPath = Join-Path $logDirectory 'install-wsl-package.log'

function Test-Administrator {
  $identity = [Security.Principal.WindowsIdentity]::GetCurrent()
  $principal = [Security.Principal.WindowsPrincipal]::new($identity)
  return $principal.IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)
}

if (-not (Test-Administrator)) {
  $arguments = @('-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', ('"{0}"' -f $PSCommandPath))
  $process = Start-Process powershell.exe -Verb RunAs -ArgumentList $arguments -Wait -PassThru
  exit $process.ExitCode
}

New-Item -ItemType Directory -Path $logDirectory -Force | Out-Null
Start-Transcript -Path $logPath -Force
try {
  winget install `
    --exact `
    --id Microsoft.WSL `
    --accept-package-agreements `
    --accept-source-agreements `
    --silent
  if ($LASTEXITCODE -ne 0) {
    throw "winget terminó con el código $LASTEXITCODE."
  }
  Write-Host 'Paquete Microsoft.WSL instalado.' -ForegroundColor Green
} finally {
  Stop-Transcript
}
