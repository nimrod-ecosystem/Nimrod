# start_team.ps1 - start the research worker on this computer: Kiwix, the coordinator and two workers (row 2.551, 2.567).
#
# What it starts, each a hidden background program, each skipped when it is already running:
#   kiwix-serve        offline Wikipedia, on this computer only (127.0.0.1), the date job's evidence
#   the coordinator    web/team/coordinator.py, on this computer only, its data and team key in ~/.nimrod_team
#   worker "desk"      does the jobs this computer is allowed (dates in Kiwix)
#   worker "desk-check" checks another worker's answers (a check must come from another device name)
# Logs go to -Logs, one pair of files per program, replaced on each start.
#
# Run by hand:   powershell -ExecutionPolicy Bypass -File web\team\start_team.ps1 -Kiwix <kiwix-serve.exe> -Zim <file.zim>
# As a login item: a shortcut in the Startup folder running the same line with -WindowStyle Hidden (the steps are in
# the person's to-do list, not here). Running it twice is harmless.
#
# Every path is a parameter: nothing about one computer is fixed here.
param(
  [Parameter(Mandatory = $true)] [string] $Kiwix,
  [Parameter(Mandatory = $true)] [string] $Zim,
  [string] $Logs = (Join-Path $HOME 'nimrod_team_logs'),
  [int] $KiwixPort = 8095,
  [int] $Port = 8799,
  [string] $Python = 'py',
  [string] $PythonVersion = '-3.13',
  [switch] $Threads      # the AI office also shows the AI sessions open here (team/threads.py says what is told)
)
$ErrorActionPreference = 'Stop'
$web = Split-Path -Parent $PSScriptRoot
New-Item -ItemType Directory -Force -Path $Logs | Out-Null

function Test-Listening([int] $p) {
  try { return [bool](Get-NetTCPConnection -State Listen -LocalPort $p -ErrorAction Stop) } catch { return $false }
}
function Start-Hidden([string] $name, [string] $exe, [string[]] $argv, [string] $dir) {
  Start-Process -FilePath $exe -ArgumentList $argv -WorkingDirectory $dir -WindowStyle Hidden `
    -RedirectStandardOutput (Join-Path $Logs "$name.out.txt") -RedirectStandardError (Join-Path $Logs "$name.err.txt") | Out-Null
  Write-Output "started $name"
}
function Test-Worker([string] $device) {
  $hit = Get-CimInstance Win32_Process -Filter "Name like 'py%.exe'" -ErrorAction SilentlyContinue |
    Where-Object { $_.CommandLine -match 'team\.worker' -and $_.CommandLine -match "--device $device(\s|$)" }
  return [bool]$hit
}

if (Test-Listening $KiwixPort) { Write-Output "kiwix already on $KiwixPort" }
else { Start-Hidden 'kiwix' $Kiwix @('--address=127.0.0.1', "--port=$KiwixPort", "`"$Zim`"") (Split-Path -Parent $Kiwix) }

if (Test-Listening $Port) { Write-Output "coordinator already on $Port" }
else {
  $argv = @($PythonVersion, '-m', 'team.coordinator', '--port', "$Port")
  if ($Threads) { $argv += '--threads' }
  Start-Hidden 'coordinator' $Python $argv $web
}

# The workers join the coordinator; give it a moment to be listening.
for ($i = 0; $i -lt 40 -and -not (Test-Listening $Port); $i++) { Start-Sleep -Milliseconds 250 }
$book = [IO.Path]::GetFileNameWithoutExtension($Zim)
foreach ($d in @('desk', 'desk-check')) {
  if (Test-Worker $d) { Write-Output "worker $d already running" ; continue }
  Start-Hidden "worker_$d" $Python @($PythonVersion, '-m', 'team.worker', '--coordinator', "http://127.0.0.1:$Port",
    '--device', $d, '--kiwix', "http://127.0.0.1:$KiwixPort", '--book', $book) $web
}
