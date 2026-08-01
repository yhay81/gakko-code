[CmdletBinding()]
param()

$ErrorActionPreference = "Stop"
$RepoRoot = (Resolve-Path (Join-Path $PSScriptRoot "..")).Path
$WorkerPath = Join-Path $RepoRoot "src\worker.tsx"
$MigrationPath = Join-Path $RepoRoot "migrations\0001_telemetry.sql"
$AppPath = Join-Path $RepoRoot "public\app.js"
$StylesPath = Join-Path $RepoRoot "public\styles.css"
$SourcePath = Join-Path $RepoRoot "SOURCE.md"
$WranglerPath = Join-Path $RepoRoot "wrangler.jsonc"
$PublicDirectory = Join-Path $RepoRoot "public"
$DataDirectory = Join-Path $PublicDirectory "data"

$RequiredFiles = @(
    "DECISIONS.md", "EXPERIMENT.md", "LICENSE", "METRICS.md", "PRIVACY.md", "README.md", "SECURITY.md", "SOURCE.md", "STACK.md",
    ".github\workflows\ci.yml", "migrations\0001_telemetry.sql", "ops\product-metrics.ps1", "ops\product-metrics.sql",
    "ops\submit-indexnow.ps1", "public\app.js", "public\data\index.json", "public\favicon.svg", "public\manifest.webmanifest", "public\og.svg", "public\robots.txt",
    "scripts\build-data.mjs", "src\worker.tsx", "test\school-data.test.ts", "test\surface.test.ts"
)
foreach ($RelativePath in $RequiredFiles) {
    if (-not (Test-Path -LiteralPath (Join-Path $RepoRoot $RelativePath))) { throw "Missing required release file: $RelativePath" }
}

$Worker = Get-Content -Raw -LiteralPath $WorkerPath
$Migration = Get-Content -Raw -LiteralPath $MigrationPath
$App = Get-Content -Raw -LiteralPath $AppPath
$Styles = Get-Content -Raw -LiteralPath $StylesPath
$Source = Get-Content -Raw -LiteralPath $SourcePath
$Wrangler = Get-Content -Raw -LiteralPath $WranglerPath
$DataIndex = Get-Content -Raw -LiteralPath (Join-Path $DataDirectory "index.json") | ConvertFrom-Json
$ProductSurface = @($Worker, $App) -join "`n"

if (-not $Worker.Contains('class="campus-cabinet"') -or -not $Worker.Contains('class="school-row"') -or -not $Worker.Contains('class="code-drawer"') -or -not $Worker.Contains('class="code-tray"') -or -not $App.Contains('element("article", `school-card') -or -not $App.Contains('element("code", "school-code"')) { throw "Expected the school cabinet, buildings, code drawer, result cards, and carry-out tray" }
if ($ProductSurface -match '(?i)public validation|success criteria|experiment|仮説|成功条件|市場スコア|移行候補|収益性') { throw "Research copy must not appear on the product surface" }
if ($Styles -match '(?i)gradient') { throw "Product CSS must not use gradients" }
if ($Styles -match '(?s)h1\s*\{[^}]*font-size:\s*(?:[4-9]\d|[1-9]\d{2})px') { throw "Primary heading is too large" }
if ($ProductSurface -match '(?i)innerHTML|eval\(|new Function|dangerouslySetInnerHTML') { throw "Official school data must not be interpreted as markup or code" }
if (-not $Worker.Contains('app.post("/api/telemetry"') -or $Worker.Contains('app.post("/api/search"') -or -not $App.Contains('fetch("/data/index.json"') -or -not $App.Contains('fetch(`/data/${code}.json`')) { throw "School search must stay in the browser and load one prefecture shard" }
if ($App -match 'history\.(pushState|replaceState)|location\.search\s*=') { throw "Search and school details must not enter product URLs" }
if ($Migration -match '(?i)prefecture_id|school_code|school_name|query|search_term|address|postal|email|phone_number|telephone|advertising_id|password') { throw "School, search, contact, advertising, and authentication data do not belong in telemetry storage" }
if (-not $Migration.Contains("CHECK(event_name IN") -or -not $Worker.Contains("35 * 86400")) { throw "Expected allowlisted telemetry and 35-day retention" }
if (-not $Source.Contains("令和8年5月1日時点（暫定版）") -or -not $Source.Contains("60,285件") -or -not $Source.Contains("文部科学省ウェブサイト利用規約") -or -not $Source.Contains("加工して作成") -or -not $Source.Contains("変更や誤り等がある可能性")) { throw "Source version, dimensions, terms, transformation, and limitations are incomplete" }
if (-not $App.Contains('saved.length >= 8') -or -not $App.Contains('saved.slice(0, 8)')) { throw "Expected an eight-school local carry-out limit" }
if (-not $App.Contains('code.slice(2, 4)') -or -not $App.Contains('Array.isArray(school.m)') -or -not $App.Contains('school.m.forEach')) { throw "Expected direct-code routing and multiple migration targets" }
if ($ProductSurface -match '(?i)better-auth|betterAuth') { throw "Account authentication is not needed for local public records" }
if ($Wrangler.Contains("00000000-0000-0000-0000-000000000000")) { throw "The production D1 database ID has not been configured" }

if ($DataIndex.source.totalRows -ne 60285 -or $DataIndex.source.active -ne 55593 -or $DataIndex.source.closed -ne 4692 -or $DataIndex.source.invalidPostal -ne 3 -or $DataIndex.source.migrationRecords -ne 2059 -or $DataIndex.source.migrationTargets -ne 2067 -or $DataIndex.prefectures.Count -ne 47 -or @($DataIndex.schoolTypes.psobject.Properties).Count -ne 13) { throw "Official school-code dataset dimensions are incorrect" }
if ($DataIndex.source.asOf -ne "2026-05-01" -or $DataIndex.source.published -ne "2026-05-29" -or $DataIndex.source.sources.east.sha256 -ne "afd8a123bcf53703a6239cf76420e090af28fa954d0f93ac90d2d2c17d9b091b" -or $DataIndex.source.sources.west.sha256 -ne "867dfe2f14644033d5b8c85081f8cf653ee0edfdd4d0245aba17a8beec3dc36f" -or $DataIndex.source.sources.university.sha256 -ne "12fec888e7eb37f4caee64f7428e7dce1f8efb1f1f3cc73ebf31818a37b29ebd") { throw "Official school-code source version or hashes are incorrect" }

$ShardFiles = @(Get-ChildItem -LiteralPath $DataDirectory -File | Where-Object { $_.Name -match '^\d{2}\.json$' } | Sort-Object Name)
if ($ShardFiles.Count -ne 47) { throw "Expected 47 prefecture shards, found $($ShardFiles.Count)" }
$ExpectedIds = 1..47 | ForEach-Object { $_.ToString("00") }
$ActualIds = $ShardFiles | ForEach-Object { $_.BaseName }
if (($ExpectedIds -join ",") -ne ($ActualIds -join ",")) { throw "Prefecture shard IDs are incomplete" }
$ActiveCount = [int](($DataIndex.prefectures | Measure-Object -Property active -Sum).Sum)
$ClosedCount = [int](($DataIndex.prefectures | Measure-Object -Property closed -Sum).Sum)
if ($ActiveCount -ne 55593 -or $ClosedCount -ne 4692) { throw "Prefecture index lifecycle totals are incorrect" }
$TotalBytes = (Get-Item -LiteralPath (Join-Path $DataDirectory "index.json")).Length
foreach ($ShardFile in $ShardFiles) {
    if ($ShardFile.Length -gt 900000) { throw "Prefecture shard $($ShardFile.Name) exceeds 900 KB" }
    $TotalBytes += $ShardFile.Length
}
if ($TotalBytes -gt 12000000) { throw "Static school-code data exceeds 12 MB" }
if ((Get-Item -LiteralPath (Join-Path $PublicDirectory "og.svg")).Length -lt 1500) { throw "Expected a product-specific OG SVG larger than 1.5 KB" }
if ((Get-Item -LiteralPath $AppPath).Length -lt 18000) { throw "Expected a substantial school-code client" }

$KeyFiles = @(Get-ChildItem -LiteralPath $PublicDirectory -File | Where-Object { $_.Name -match "^[a-zA-Z0-9-]{8,128}\.txt$" })
if ($KeyFiles.Count -ne 1) { throw "Expected exactly one generated IndexNow key file, found $($KeyFiles.Count)" }
$Key = (Get-Content -Raw -LiteralPath $KeyFiles[0].FullName).Trim()
if ($Key -ne $KeyFiles[0].BaseName) { throw "IndexNow key file name and content do not match" }

Write-Output "Product release contract is satisfied"
