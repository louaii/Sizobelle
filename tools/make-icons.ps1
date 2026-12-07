# Generates the Sizobelle app icons (PNG) into ../icons using System.Drawing.
# Run from Windows PowerShell:  powershell -File tools\make-icons.ps1
Add-Type -AssemblyName System.Drawing

$outDir = Join-Path $PSScriptRoot '..\icons'
New-Item -ItemType Directory -Force $outDir | Out-Null

function New-Icon([int]$size, [string]$path) {
    $bmp = New-Object System.Drawing.Bitmap $size, $size
    $g = [System.Drawing.Graphics]::FromImage($bmp)
    $g.SmoothingMode = 'AntiAlias'
    $g.TextRenderingHint = 'AntiAliasGridFit'

    # Felt-green background with a soft radial glow (full bleed; iOS rounds corners itself)
    $rect = New-Object System.Drawing.Rectangle 0, 0, $size, $size
    $bg = New-Object System.Drawing.Drawing2D.LinearGradientBrush $rect, ([System.Drawing.Color]::FromArgb(255, 22, 92, 68)), ([System.Drawing.Color]::FromArgb(255, 7, 32, 25)), 90
    $g.FillRectangle($bg, $rect)

    # Playing card
    $cw = [int]($size * 0.50); $ch = [int]($size * 0.66)
    $cx = [int](($size - $cw) / 2); $cy = [int](($size - $ch) / 2)
    $r = [int]($size * 0.07)
    $card = New-Object System.Drawing.Drawing2D.GraphicsPath
    $card.AddArc($cx, $cy, $r * 2, $r * 2, 180, 90)
    $card.AddArc($cx + $cw - $r * 2, $cy, $r * 2, $r * 2, 270, 90)
    $card.AddArc($cx + $cw - $r * 2, $cy + $ch - $r * 2, $r * 2, $r * 2, 0, 90)
    $card.AddArc($cx, $cy + $ch - $r * 2, $r * 2, $r * 2, 90, 90)
    $card.CloseFigure()

    $shadow = New-Object System.Drawing.Drawing2D.Matrix
    $shadow.Translate(0, $size * 0.02)
    $sp = $card.Clone(); $sp.Transform($shadow)
    $g.FillPath((New-Object System.Drawing.SolidBrush ([System.Drawing.Color]::FromArgb(90, 0, 0, 0))), $sp)
    $g.FillPath((New-Object System.Drawing.SolidBrush ([System.Drawing.Color]::FromArgb(255, 250, 246, 236))), $card)
    $g.DrawPath((New-Object System.Drawing.Pen ([System.Drawing.Color]::FromArgb(255, 232, 194, 106)), ($size * 0.012)), $card)

    $fmt = New-Object System.Drawing.StringFormat
    $fmt.Alignment = 'Center'; $fmt.LineAlignment = 'Center'

    # Big red heart in the middle
    $heartFont = New-Object System.Drawing.Font 'Segoe UI Symbol', ($size * 0.30), ([System.Drawing.FontStyle]::Regular), ([System.Drawing.GraphicsUnit]::Pixel)
    $red = New-Object System.Drawing.SolidBrush ([System.Drawing.Color]::FromArgb(255, 214, 48, 54))
    $g.DrawString([string][char]0x2665, $heartFont, $red, (New-Object System.Drawing.RectangleF $cx, ($cy + $ch * 0.04), $cw, $ch), $fmt)

    # "S" corner letters
    $letterFont = New-Object System.Drawing.Font 'Georgia', ($size * 0.11), ([System.Drawing.FontStyle]::Bold), ([System.Drawing.GraphicsUnit]::Pixel)
    $dark = New-Object System.Drawing.SolidBrush ([System.Drawing.Color]::FromArgb(255, 20, 40, 32))
    $g.DrawString('S', $letterFont, $dark, (New-Object System.Drawing.RectangleF ($cx + $size * 0.015), ($cy + $size * 0.01), ($size * 0.12), ($size * 0.13)), $fmt)
    $g.TranslateTransform($cx + $cw - $size * 0.075, $cy + $ch - $size * 0.065)
    $g.RotateTransform(180)
    $g.DrawString('S', $letterFont, $dark, (New-Object System.Drawing.RectangleF (-$size * 0.06), (-$size * 0.065), ($size * 0.12), ($size * 0.13)), $fmt)
    $g.ResetTransform()

    $bmp.Save($path, [System.Drawing.Imaging.ImageFormat]::Png)
    $g.Dispose(); $bmp.Dispose()
    Write-Output "wrote $path"
}

New-Icon 180 (Join-Path $outDir 'icon-180.png')
New-Icon 192 (Join-Path $outDir 'icon-192.png')
New-Icon 512 (Join-Path $outDir 'icon-512.png')
