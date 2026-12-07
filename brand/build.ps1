$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Drawing
$drawing = [System.Drawing.Bitmap].Assembly.Location
$src = [System.IO.File]::ReadAllText((Join-Path $PSScriptRoot 'render.cs'), [System.Text.Encoding]::UTF8)
Add-Type -TypeDefinition $src -ReferencedAssemblies $drawing
$root = (Resolve-Path (Join-Path $PSScriptRoot '..')).Path
$log = [LogoBuild]::Run($root)
Write-Host $log
Write-Host "brand/logo و brand/concepts.png ساخته شد."
