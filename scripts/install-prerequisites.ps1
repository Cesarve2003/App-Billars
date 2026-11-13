$ErrorActionPreference = 'Stop'

function Test-Administrator {
  $identity = [Security.Principal.WindowsIdentity]::GetCurrent()
  $principal = [Security.Principal.WindowsPrincipal]::new($identity)
  return $principal.IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)
}

if (-not (Test-Administrator)) {
  Write-Host 'Solicitando permisos de administrador...'
  $arguments = @(
    '-NoProfile',
    '-ExecutionPolicy', 'Bypass',
    '-File', ('"{0}"' -f $PSCommandPath)
  )
  $process = Start-Process powershell.exe -Verb RunAs -ArgumentList $arguments -Wait -PassThru
  exit $process.ExitCode
}

Write-Host 'Habilitando Windows Subsystem for Linux...'
Enable-WindowsOptionalFeature `
  -Online `
  -FeatureName Microsoft-Windows-Subsystem-Linux `
  -All `
  -NoRestart | Out-Host

Write-Host 'Habilitando Virtual Machine Platform...'
Enable-WindowsOptionalFeature `
  -Online `
  -FeatureName VirtualMachinePlatform `
  -All `
  -NoRestart | Out-Host

Write-Host 'Instalando Docker Desktop...'
winget install `
  --exact `
  --id Docker.DockerDesktop `
  --accept-package-agreements `
  --accept-source-agreements `
  --silent

if ($LASTEXITCODE -ne 0) {
  throw "winget terminó con el código $LASTEXITCODE."
}

Write-Host ''
Write-Host 'Instalación base completada.' -ForegroundColor Green
Write-Host 'Reinicie Windows antes de abrir Docker Desktop.' -ForegroundColor Yellow
