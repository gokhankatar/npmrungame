Add-Type -AssemblyName System.Drawing
$root = Split-Path $PSScriptRoot -Parent
$src = [System.Drawing.Image]::FromFile("$root\scripts\assets\new-logo.png")

function New-Bmp($w, $h) {
  $b = New-Object System.Drawing.Bitmap($w, $h, [System.Drawing.Imaging.PixelFormat]::Format32bppArgb)
  $g = [System.Drawing.Graphics]::FromImage($b)
  $g.SmoothingMode = 'HighQuality'; $g.InterpolationMode = 'HighQualityBicubic'
  $g.PixelOffsetMode = 'HighQuality'; $g.CompositingQuality = 'HighQuality'
  return @($b, $g)
}

function Save-Logo($size, $path, $format) {
  $r = New-Bmp $size $size
  $r[1].DrawImage($src, 0, 0, $size, $size)
  $r[0].Save($path, $format); $r[1].Dispose(); $r[0].Dispose()
}

$png = [System.Drawing.Imaging.ImageFormat]::Png

# Site logo (small ve orta)
New-Item -ItemType Directory -Force "$root\apps\web\public\media\brand" | Out-Null
Save-Logo 360 "$root\apps\web\public\media\brand\oyuntakip-logo.png" $png
Save-Logo 192 "$root\app\assets\img\oyuntakip-logo.png" $png

# PWA icon (any)
Save-Logo 192 "$root\apps\web\public\pwa\icon-192.png" $png
Save-Logo 512 "$root\apps\web\public\pwa\icon-512.png" $png

# Apple touch icon: opak koyu zemin, kose yuvarlama iOS yapar
function Save-Padded($size, $path, $scale) {
  $r = New-Bmp $size $size
  $r[1].Clear([System.Drawing.ColorTranslator]::FromHtml('#0b0f14'))
  $d = [int]($size * $scale); $o = [int](($size - $d) / 2)
  $r[1].DrawImage($src, $o, $o, $d, $d)
  $r[0].Save($path, $png); $r[1].Dispose(); $r[0].Dispose()
}
Save-Padded 180 "$root\apps\web\public\pwa\apple-touch-icon.png" 0.88
Save-Padded 192 "$root\apps\web\public\pwa\maskable-192.png" 0.72
Save-Padded 512 "$root\apps\web\public\pwa\maskable-512.png" 0.72

# favicon.ico (PNG gomulu, 16/32/48/64)
$sizes = 16, 32, 48, 64
$imgs = @()
foreach ($s in $sizes) {
  $r = New-Bmp $s $s; $r[1].DrawImage($src, 0, 0, $s, $s)
  $ms = New-Object System.IO.MemoryStream; $r[0].Save($ms, $png)
  $imgs += , $ms.ToArray(); $r[1].Dispose(); $r[0].Dispose()
}
$fs = [System.IO.File]::Create("$root\apps\web\public\favicon.ico")
$bw = New-Object System.IO.BinaryWriter($fs)
$bw.Write([uint16]0); $bw.Write([uint16]1); $bw.Write([uint16]$sizes.Count)
$offset = 6 + 16 * $sizes.Count
for ($i = 0; $i -lt $sizes.Count; $i++) {
  $s = $sizes[$i]
  $bw.Write([byte]$s); $bw.Write([byte]$s); $bw.Write([byte]0); $bw.Write([byte]0)
  $bw.Write([uint16]1); $bw.Write([uint16]32)
  $bw.Write([uint32]$imgs[$i].Length); $bw.Write([uint32]$offset)
  $offset += $imgs[$i].Length
}
foreach ($b in $imgs) { $bw.Write($b) }
$bw.Close(); $fs.Close()
Save-Logo 48 "$root\apps\web\public\favicon-48.png" $png
Save-Logo 32 "$root\apps\web\public\favicon-32.png" $png

# OG gorseli
function New-Og($w, $h, $path, $fmt) {
  $r = New-Bmp $w $h; $g = $r[1]
  $rect = New-Object System.Drawing.Rectangle(0, 0, $w, $h)
  $br = New-Object System.Drawing.Drawing2D.LinearGradientBrush($rect, [System.Drawing.ColorTranslator]::FromHtml('#06120f'), [System.Drawing.ColorTranslator]::FromHtml('#0b1b2b'), 35)
  $g.FillRectangle($br, $rect)
  $glow = New-Object System.Drawing.Drawing2D.GraphicsPath
  $glow.AddEllipse([int]($w * 0.02), [int]($h * -0.1), [int]($w * 0.5), [int]($h * 1.2))
  $pg = New-Object System.Drawing.Drawing2D.PathGradientBrush($glow)
  $pg.CenterColor = [System.Drawing.Color]::FromArgb(70, 40, 230, 160)
  $pg.SurroundColors = @([System.Drawing.Color]::FromArgb(0, 40, 230, 160))
  $g.FillPath($pg, $glow)
  $ls = [int]($h * 0.82); $ly = [int](($h - $ls) / 2); $lx = [int]($w * 0.05)
  $g.DrawImage($src, $lx, $ly, $ls, $ls)
  $g.TextRenderingHint = 'AntiAliasGridFit'
  $tx = $lx + $ls + [int]($w * 0.04)
  $fs1 = [int]($h * 0.15); $fs2 = [int]($h * 0.055); $fs3 = [int]($h * 0.045)
  $f1 = New-Object System.Drawing.Font('Segoe UI', $fs1, [System.Drawing.FontStyle]::Bold, [System.Drawing.GraphicsUnit]::Pixel)
  $f2 = New-Object System.Drawing.Font('Segoe UI', $fs2, [System.Drawing.FontStyle]::Regular, [System.Drawing.GraphicsUnit]::Pixel)
  $f3 = New-Object System.Drawing.Font('Segoe UI', $fs3, [System.Drawing.FontStyle]::Bold, [System.Drawing.GraphicsUnit]::Pixel)
  $white = [System.Drawing.Brushes]::White
  $green = New-Object System.Drawing.SolidBrush([System.Drawing.ColorTranslator]::FromHtml('#34e8a4'))
  $gray = New-Object System.Drawing.SolidBrush([System.Drawing.ColorTranslator]::FromHtml('#aebfc9'))
  $y = [int]($h * 0.27)
  $g.DrawString('Oyun Takip', $f1, $white, $tx, $y)
  $g.DrawString('Uygulaması', $f1, $green, $tx, $y + [int]($fs1 * 1.15))
  $y2 = $y + [int]($fs1 * 2.5)
  $g.DrawString('Oyunlar · Başarımlar · Oynama süreleri', $f2, $gray, $tx, $y2)
  $g.DrawString('npmrungame.com', $f3, $green, $tx, $y2 + [int]($fs2 * 2.0))
  if ($fmt -eq 'jpg') {
    $enc = [System.Drawing.Imaging.ImageCodecInfo]::GetImageEncoders() | Where-Object { $_.MimeType -eq 'image/jpeg' }
    $ep = New-Object System.Drawing.Imaging.EncoderParameters(1)
    $ep.Param[0] = New-Object System.Drawing.Imaging.EncoderParameter([System.Drawing.Imaging.Encoder]::Quality, [long]90)
    $r[0].Save($path, $enc, $ep)
  } else { $r[0].Save($path, $png) }
  $g.Dispose(); $r[0].Dispose()
}
New-Og 1200 630 "$root\apps\web\public\og-image-v3.jpg" 'jpg'
New-Og 1200 630 "$root\apps\web\public\og-image.png" 'png'
$src.Dispose()
Write-Host 'done'
