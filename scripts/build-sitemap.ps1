# 从仓库实际文件生成 sitemap.xml
#
# 用法：
#   pwsh -File .\scripts\build-sitemap.ps1              # 生成并写入 sitemap.xml
#   pwsh -File .\scripts\build-sitemap.ps1 -DryRun      # 只打印将要写入的内容
#   pwsh -File .\scripts\build-sitemap.ps1 -List        # 只列出收录/排除结果
#
# 设计：不再维护手写页面清单。自动扫描仓库里所有 .html，按下面的排除表剔掉不收录的页，
# 优先级与 changefreq 用映射表覆盖，没有映射的走默认值。新增页面无需改本脚本。
#
# 退出码：0 成功 / 2 路径问题

[CmdletBinding()]
param(
    [string]$RepoPath = 'D:\projects\game-portfolio',
    [string]$BaseUrl  = 'https://duyv0826.github.io/game-portfolio/',
    [string]$OutFile  = 'sitemap.xml',
    [switch]$DryRun,
    [switch]$List
)

$ErrorActionPreference = 'Stop'

if (-not (Test-Path -LiteralPath $RepoPath)) { Write-Host "仓库不存在：$RepoPath" -ForegroundColor Red; exit 2 }

# 不收录的页面：404 与法务页（与旧 sitemap 口径一致）
$exclude = @('404.html', 'privacy.html')

# 优先级 override（未列出的用 0.6）
$priority = @{
    'index.html'                  = '1.0'
    '开发过程与设计思路.html'      = '0.9'
    'design-notes-en.html'        = '0.9'
    'voice-brawl.html'            = '0.9'
    'thesis/index.html'           = '0.9'
    'about.html'                  = '0.8'
    'glimmer-field-art.html'      = '0.8'
    'voice-brawl-play.html'       = '0.8'
    'glimmer-metrics.html'        = '0.8'
    'thesis/glimmer-field.html'   = '0.8'
    'thesis/aoli-architecture.html' = '0.7'
    'stardust-iaa.html'           = '0.7'
    'chrono-web.html'             = '0.7'
    'pulse-field.html'            = '0.7'
    '星尘捕手.html'                = '0.7'
    'sales-dashboard.html'        = '0.7'
    'resume-zh.html'              = '0.6'
    'policy-tracker.html'         = '0.5'
    'monogatari-map.html'         = '0.4'
    'commission.html'             = '0.3'
}

# changefreq override（未列出的用 monthly）
$changefreq = @{
    'index.html'          = 'weekly'
    'policy-tracker.html' = 'daily'
}

# ---------- 1. 发现页面 ----------
$skipDir = '(_backup|_shots|_ai_backup|node_modules|\.git|\.claude|\.github)'
$pages = Get-ChildItem -LiteralPath $RepoPath -Filter '*.html' -File -Recurse |
    Where-Object { $_.FullName.Substring($RepoPath.Length) -notmatch "\\$skipDir\\" } |
    ForEach-Object {
        $rel = $_.FullName.Substring($RepoPath.Length).TrimStart('\', '/') -replace '\\', '/'
        [pscustomobject]@{ Rel = $rel; Name = $_.Name; Date = $_.LastWriteTime }
    } |
    Where-Object { $exclude -notcontains $_.Rel } |
    Sort-Object -Property @{ Expression = { if ($_.Rel -eq 'index.html') { 0 } elseif ($priority.ContainsKey($_.Rel)) { 1 } else { 2 } } }, Rel

if ($pages.Count -eq 0) { Write-Host '没有发现可收录页面' -ForegroundColor Red; exit 2 }

# ---------- 2. 生成 XML ----------
# 用 LF 拼接而不是 StringBuilder.AppendLine，避免 Windows 下写出 CRLF 触发 git 换行告警
$lines = [System.Collections.Generic.List[string]]::new()
$lines.Add('<?xml version="1.0" encoding="UTF-8"?>')
$lines.Add('<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">')

$rows = @()
foreach ($p in $pages) {
    $enc = (@($p.Rel -split '/' | ForEach-Object { [uri]::EscapeDataString($_) }) -join '/')
    $pr  = if ($priority.ContainsKey($p.Rel)) { $priority[$p.Rel] } else { '0.6' }
    $cf  = if ($changefreq.ContainsKey($p.Rel)) { $changefreq[$p.Rel] } else { 'monthly' }
    $lm  = $p.Date.ToString('yyyy-MM-dd')
    $lines.Add('  <url>')
    $lines.Add("    <loc>$($BaseUrl.TrimEnd('/'))/$enc</loc>")
    $lines.Add("    <lastmod>$lm</lastmod>")
    $lines.Add("    <changefreq>$cf</changefreq>")
    $lines.Add("    <priority>$pr</priority>")
    $lines.Add('  </url>')
    $rows += [pscustomobject]@{ 页面 = $p.Rel; 优先级 = $pr; 频率 = $cf; 最后修改 = $lm }
}
$lines.Add('</urlset>')

$xml = ($lines -join "`n") + "`n"
$out = if ([System.IO.Path]::IsPathRooted($OutFile)) { $OutFile } else { Join-Path $RepoPath $OutFile }

if ($List) {
    $rows | Format-Table -AutoSize
    Write-Host "共 $($rows.Count) 个页面收录，$($exclude.Count) 类页面排除（$($exclude -join '、')）"
    exit 0
}
if ($DryRun) {
    Write-Host "DryRun：将写入 $out（$([System.Text.Encoding]::UTF8.GetByteCount($xml)) bytes，$($rows.Count) 个页面）`n"
    Write-Host $xml
    exit 0
}

[System.IO.File]::WriteAllText($out, $xml, [System.Text.UTF8Encoding]::new($false))
Write-Host "已写入 $out（$((Get-Item -LiteralPath $out).Length) bytes，$($rows.Count) 个页面）" -ForegroundColor Green

# ---------- 3. 自检：loc 数量与本地文件一一对应 ----------
$check = [xml](Get-Content -LiteralPath $out -Raw)
$locs = @($check.urlset.url | ForEach-Object { $_.loc })
$missing = @()
foreach ($l in $locs) {
    $rel = [uri]::UnescapeDataString($l.Replace($BaseUrl.TrimEnd('/') + '/', ''))
    if (-not (Test-Path -LiteralPath (Join-Path $RepoPath ($rel -replace '/', '\')))) { $missing += $rel }
}
if ($missing.Count) {
    Write-Host "`n警告：$($missing.Count) 条 loc 指向不存在的文件：" -ForegroundColor Yellow
    $missing | ForEach-Object { Write-Host "  - $_" }
    exit 1
}
Write-Host "自检通过：$($locs.Count) 条 loc 全部对应真实文件"
