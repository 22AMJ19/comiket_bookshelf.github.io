# Static file server for this folder.
# powershell -ExecutionPolicy Bypass -File .\serve.ps1
param([int]$Port = 8080)

$ErrorActionPreference = "Stop"
$root = [IO.Path]::GetFullPath((Split-Path -Parent $MyInvocation.MyCommand.Path))
$prefix = "http://127.0.0.1:$Port/"
$slash = [string][char]47
$sep = [string][IO.Path]::DirectorySeparatorChar
$types = @{
  ".html" = "text/html; charset=utf-8"
  ".js" = "text/javascript; charset=utf-8"
  ".mjs" = "text/javascript; charset=utf-8"
  ".css" = "text/css; charset=utf-8"
  ".svg" = "image/svg+xml"
  ".png" = "image/png"
  ".json" = "application/json; charset=utf-8"
  ".webmanifest" = "application/manifest+json"
}

$listener = New-Object System.Net.HttpListener
$listener.Prefixes.Add($prefix)
$listener.Start()
Write-Host "listening on $prefix"

try {
  while ($listener.IsListening) {
    $context = $listener.GetContext()
    $path = [Uri]::UnescapeDataString($context.Request.Url.AbsolutePath)
    if ($path -eq $slash) { $path = "/index.html" }
    $relative = $path.TrimStart($slash).Replace($slash, $sep)
    $file = [IO.Path]::GetFullPath((Join-Path $root $relative))
    $rootPrefix = $root
    if (-not $rootPrefix.EndsWith($sep)) { $rootPrefix += $sep }
    $inside = $file.StartsWith($rootPrefix, [StringComparison]::OrdinalIgnoreCase)
    if (-not $inside -or -not (Test-Path -LiteralPath $file -PathType Leaf)) {
      $context.Response.StatusCode = 404
      $context.Response.Close()
      continue
    }
    $ext = [IO.Path]::GetExtension($file).ToLowerInvariant()
    if ($types.ContainsKey($ext)) { $context.Response.ContentType = $types[$ext] }
    else { $context.Response.ContentType = "application/octet-stream" }
    $bytes = [IO.File]::ReadAllBytes($file)
    $context.Response.ContentLength64 = $bytes.Length
    $context.Response.OutputStream.Write($bytes, 0, $bytes.Length)
    $context.Response.Close()
  }
} finally {
  $listener.Stop()
}
