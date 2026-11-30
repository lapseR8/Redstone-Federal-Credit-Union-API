# Builds "Redstone Local" for Windows: stages desktop/ + app/ into a folder, installs Electron there,
# and creates a Start Menu shortcut (plus a Desktop one with -Desktop). Windows PowerShell 5.1+ / PowerShell 7.
# Needs Node.js 18+ and npm on PATH. Nothing is installed globally.
#   powershell -ExecutionPolicy Bypass -File local-viewer\build_windows.ps1 [-Desktop] [-Dest <folder>]
# Run from source instead (no staging):  cd local-viewer\desktop ; npm install ; npm start   (needs the app\ folder copied in, see README)
param(
  [string]$Dest = (Join-Path $env:LOCALAPPDATA 'Redstone Local\app'),
  [switch]$Desktop
)
$ErrorActionPreference = 'Stop'
$here = Split-Path -Parent $MyInvocation.MyCommand.Path

if (-not (Get-Command npm -ErrorAction SilentlyContinue)) { throw 'npm not found. Install Node.js 18+ first (https://nodejs.org).' }

# --- stage app code (keeps node_modules from a previous build so rebuilds are quick)
New-Item -ItemType Directory -Force -Path $Dest | Out-Null
foreach ($f in 'main.js', 'preload.js', 'package.json') { Copy-Item (Join-Path $here "desktop\$f") $Dest -Force }
$appDst = Join-Path $Dest 'app'
if (Test-Path $appDst) { Remove-Item $appDst -Recurse -Force }
Copy-Item (Join-Path $here 'app') $appDst -Recurse -Force

# --- Electron runtime (local to the staged folder)
if (-not (Test-Path (Join-Path $Dest 'node_modules\electron\dist\electron.exe'))) {
  Push-Location $Dest
  try {
    npm install --no-audit --no-fund --save-dev electron; if ($LASTEXITCODE) { throw 'npm install electron failed' }
    # Some npm setups skip install scripts, which is what downloads the Electron binary: run it explicitly.
    if (-not (Test-Path 'node_modules\electron\dist\electron.exe')) { node 'node_modules\electron\install.js'; if ($LASTEXITCODE) { throw 'electron binary download failed' } }
  } finally { Pop-Location }
}
$electron = Join-Path $Dest 'node_modules\electron\dist\electron.exe'
if (-not (Test-Path $electron)) { throw "electron.exe not found at $electron" }

# --- icon: wrap launcher\icon.png in a PNG-in-ICO container (supported by Windows Vista+)
$ico = Join-Path $Dest 'icon.ico'
$png = Join-Path $here 'launcher\icon.png'
if (Test-Path $png) {
  Add-Type -AssemblyName System.Drawing
  $img = [System.Drawing.Image]::FromFile($png)
  $bmp = New-Object System.Drawing.Bitmap 256, 256
  $g = [System.Drawing.Graphics]::FromImage($bmp); $g.InterpolationMode = 'HighQualityBicubic'; $g.DrawImage($img, 0, 0, 256, 256); $g.Dispose(); $img.Dispose()
  $ms = New-Object System.IO.MemoryStream; $bmp.Save($ms, [System.Drawing.Imaging.ImageFormat]::Png); $bmp.Dispose()
  $data = $ms.ToArray(); $ms.Dispose()
  $out = New-Object System.IO.MemoryStream; $w = New-Object System.IO.BinaryWriter $out
  $w.Write([uint16]0); $w.Write([uint16]1); $w.Write([uint16]1)                       # ICONDIR: reserved, type=icon, count=1
  $w.Write([byte]0); $w.Write([byte]0); $w.Write([byte]0); $w.Write([byte]0)          # 256x256 (0), no palette, reserved
  $w.Write([uint16]1); $w.Write([uint16]32); $w.Write([uint32]$data.Length); $w.Write([uint32]22)
  $w.Write($data); $w.Flush()
  [System.IO.File]::WriteAllBytes($ico, $out.ToArray()); $w.Dispose(); $out.Dispose()
}

# --- shortcuts
$shell = New-Object -ComObject WScript.Shell
function New-AppShortcut($path) {
  $s = $shell.CreateShortcut($path)
  $s.TargetPath = $electron; $s.Arguments = '"' + $Dest + '"'; $s.WorkingDirectory = $Dest
  $s.Description = 'Redstone Local'
  if (Test-Path $ico) { $s.IconLocation = $ico }
  $s.Save()
}
$start = Join-Path ([Environment]::GetFolderPath('Programs')) 'Redstone Local.lnk'
New-AppShortcut $start
Write-Host "Built: $Dest"
Write-Host "Start Menu shortcut: $start"
if ($Desktop) { $d = Join-Path ([Environment]::GetFolderPath('Desktop')) 'Redstone Local.lnk'; New-AppShortcut $d; Write-Host "Desktop shortcut: $d" }
Write-Host "Data folder: $(Join-Path $env:APPDATA 'Redstone Local')  (ledger, prefs, model, bank cookies; log: RedstoneLocal.log)"
