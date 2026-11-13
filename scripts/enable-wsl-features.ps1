$ErrorActionPreference = 'Stop'
$logDirectory = Join-Path (Split-Path $PSScriptRoot -Parent) '.data'
$logPath = Join-Path $logDirectory 'enable-wsl-features.log'

function Test-Administrator {
  $identity = [Security.Principal.WindowsIdentity]::GetCurrent()
  $principal = [Security.Principal.WindowsPrincipal]::new($identity)
  return $principal.IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)
}

if (-not (Test-Administrator)) {
  $arguments = @(
    '-NoProfile',
    '-ExecutionPolicy', 'Bypass',
    '-File', ('"{0}"' -f $PSCommandPath)
  )
  $process = Start-Process powershell.exe -Verb RunAs -ArgumentList $arguments -Wait -PassThru
  exit $process.ExitCode
}

New-Item -ItemType Directory -Path $logDirectory -Force | Out-Null
Start-Transcript -Path $logPath -Force
try {
  Write-Host 'Habilitando Microsoft-Windows-Subsystem-Linux...'
  & dism.exe /Online /Enable-Feature /FeatureName:Microsoft-Windows-Subsystem-Linux /All /NoRestart
  if ($LASTEXITCODE -notin @(0, 3010)) {
    throw "DISM WSL terminó con el código $LASTEXITCODE."
  }

  Write-Host 'Habilitando VirtualMachinePlatform...'
  & dism.exe /Online /Enable-Feature /FeatureName:VirtualMachinePlatform /All /NoRestart
  if ($LASTEXITCODE -notin @(0, 3010)) {
    throw "DISM VirtualMachinePlatform terminó con el código $LASTEXITCODE."
  }

  & dism.exe /Online /Get-FeatureInfo /FeatureName:Microsoft-Windows-Subsystem-Linux
  & dism.exe /Online /Get-FeatureInfo /FeatureName:VirtualMachinePlatform
  Write-Host 'Características habilitadas. Se requiere reiniciar Windows.' -ForegroundColor Green
} finally {
  Stop-Transcript
}
