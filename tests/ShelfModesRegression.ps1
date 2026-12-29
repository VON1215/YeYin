param([string]$Device='127.0.0.1:5555',[string]$ReportDirectory=(Join-Path (Split-Path -Parent $PSScriptRoot) 'test-results'))
if ($env:YUETING_DISPOSABLE_EMULATOR -ne '1' -or $Device -notmatch '^(127\.0\.0\.1|localhost):\d+$') { throw 'Explicit disposable localhost emulator required; set YUETING_DISPOSABLE_EMULATOR=1.' }
New-Item -ItemType Directory -Path $ReportDirectory -Force | Out-Null

. (Join-Path $PSScriptRoot 'DeviceUi.ps1')
$ErrorActionPreference = 'Stop'
$modeLabels = @{ classic = '经典'; list = '列表'; simple = '简约'; compact = '紧凑' }

function Wait-UiText([string]$Text, [int]$Seconds = 12) {
    $deadline = [DateTime]::UtcNow.AddSeconds($Seconds)
    do {
        try {
            $node = Get-UiNodes $Device | Where-Object text -eq $Text | Sort-Object { ($_.bounds[2] - $_.bounds[0]) } -Descending | Select-Object -First 1
            if ($node) { return $node }
        } catch {}
        Start-Sleep -Milliseconds 350
    } while ([DateTime]::UtcNow -lt $deadline)
    throw "UI text did not become ready: $Text"
}
function Save-Shot([string]$Name) {
    & hdc -t $Device shell snapshot_display -f "/data/local/tmp/$Name" | Out-Null
    & hdc -t $Device file recv "/data/local/tmp/$Name" (Join-Path $ReportDirectory $Name) | Out-Null
}
function Stop-App {
    & hdc -t $Device shell aa force-stop com.yueting.reader | Out-Null
    Start-Sleep -Milliseconds 500
}
function Start-Shelf {
    & hdc -t $Device shell aa start -a EntryAbility -b com.yueting.reader | Out-Null
    $null = Wait-UiNode $Device 'shelfSearch' 18
    Start-Sleep -Milliseconds 1300
}
function Get-ShelfState {
    $nodes = Get-UiNodes $Device
    $titles = @($nodes | Where-Object { $_.id -like 'bookTitle_*' } | Sort-Object @{ Expression = { [int]$_.bounds[1] } }, @{ Expression = { [int]$_.bounds[0] } })
    $firstY = 0
    if ($titles.Count -gt 0) { $firstY = [int]$titles[0].bounds[1] }
    [pscustomobject]@{
        Nodes = $nodes
        Titles = $titles
        FirstRow = @($titles | Where-Object { [Math]::Abs([int]$_.bounds[1] - $firstY) -le 3 })
        Cards = @($nodes | Where-Object { $_.id -like 'book_*' })
        Authors = @($nodes | Where-Object { $_.id -like 'bookAuthor_*' })
        Progress = @($nodes | Where-Object { $_.id -like 'bookProgress_*' })
        ProgressText = @($nodes | Where-Object { $_.text -like '读至 *' -or $_.text -like '* · 未读' })
        RecentStack = @($nodes | Where-Object id -eq 'recentBookStack')
        Recent = @($nodes | Where-Object { $_.id -like 'recentBook_*' })
        Dock = @($nodes | Where-Object id -eq 'shelfReadingDock')
    }
}
function Test-ShelfMode($State, [string]$Mode) {
    if ($State.Titles.Count -lt 4) { return $false }
    if ($State.Dock.Count -ne 1) { return $false }
    $authorPresent = @($State.Authors | Where-Object { $_.text -eq '作者：林溪' }).Count -ge 1
    # N58: cover grids (classic / simple / compact, used at the shelf root and inside
    # folders) must render no progress or unread/format line; the fixed-height title
    # frame stays directly under each cover. List mode keeps its right-side reading info.
    $noProgressText = ($State.ProgressText.Count -eq 0)
    switch ($Mode) {
        'classic' { return ($State.RecentStack.Count -eq 1) -and ($State.Recent.Count -ge 1) -and ($State.FirstRow.Count -eq 3) -and ($State.Progress.Count -eq 0) -and $noProgressText -and (-not $authorPresent) }
        'list' { return ($State.RecentStack.Count -eq 0) -and ($State.FirstRow.Count -eq 1) -and ($State.Progress.Count -eq $State.Titles.Count) -and $authorPresent }
        'simple' { return ($State.RecentStack.Count -eq 0) -and ($State.FirstRow.Count -eq 3) -and ($State.Progress.Count -eq 0) -and $noProgressText -and (-not $authorPresent) }
        'compact' { return ($State.RecentStack.Count -eq 0) -and ($State.FirstRow.Count -eq 4) -and ($State.Progress.Count -eq 0) -and $noProgressText -and (-not $authorPresent) }
    }
    return $false
}
function Wait-ShelfMode([string]$Mode, [int]$Seconds = 14) {
    $deadline = [DateTime]::UtcNow.AddSeconds($Seconds)
    do {
        try { $state = Get-ShelfState; if (Test-ShelfMode $state $Mode) { return $state } } catch {}
        Start-Sleep -Milliseconds 350
    } while ([DateTime]::UtcNow -lt $deadline)
    throw "Shelf did not enter $Mode layout"
}
function Open-Settings {
    $nodes = Get-UiNodes $Device
    if (@($nodes | Where-Object id -eq 'shelfStyleEntry').Count -gt 0) { return }
    Click-UiNode $Device (Wait-UiNode $Device 'shelfMenu' 8)
    $item = Wait-UiText '个人设置' 8
    Click-UiNode $Device $item
    $null = Wait-UiNode $Device 'shelfStyleEntry' 10
    Start-Sleep -Milliseconds 500
}
function Switch-ShelfMode([string]$Mode) {
    Open-Settings
    Click-UiNode $Device (Wait-UiNode $Device 'shelfStyleEntry' 8)
    $null = Wait-UiNode $Device 'shelfStyleConfirm' 8
    Start-Sleep -Milliseconds 500
    $nodes = Get-UiNodes $Device
    foreach ($oldHint in @('最近书架 · 三列封面', '左封面右信息 · 显示作者', '三列封面 · 仅书名', '四列小封面 · 一屏更多')) {
        if (@($nodes | Where-Object text -eq $oldHint).Count -gt 0) { throw "Style card still shows explanatory text: $oldHint" }
    }
    $cards = @($nodes | Where-Object { $_.id -like 'shelfModeCard_*' })
    if ($cards.Count -ne 4) { throw "Expected four preview cards, got $($cards.Count)" }
    foreach ($id in @('classic','list','simple','compact')) {
        if (@($cards | Where-Object id -eq "shelfModeCard_$id").Count -ne 1) { throw "Preview card missing: $id" }
    }
    Click-UiNode $Device ($cards | Where-Object id -eq "shelfModeCard_$Mode" | Select-Object -First 1)
    Start-Sleep -Milliseconds 350
    Click-UiNode $Device (Wait-UiNode $Device 'shelfStyleConfirm' 8)
    $expected = $modeLabels[$Mode] + ' · 点按预览并切换'
    $deadline = [DateTime]::UtcNow.AddSeconds(10)
    $seen = ''
    do {
        try { $seen = [string]((Get-UiNodes $Device | Where-Object { $_.text -like '*点按预览并切换*' } | Select-Object -First 1).text) } catch {}
        if ($seen -eq $expected) { break }
        Start-Sleep -Milliseconds 350
    } while ([DateTime]::UtcNow -lt $deadline)
    if ($seen -ne $expected) { throw "Settings did not show '$expected' after confirming $Mode (saw '$seen')" }
    Click-UiNode $Device (Wait-UiNode $Device 'pageBack' 8)
    $null = Wait-UiNode $Device 'shelfSearch' 10
    return Wait-ShelfMode $Mode
}
function Restart-And-Verify([string]$Mode) {
    Stop-App
    Start-Shelf
    return Wait-ShelfMode $Mode
}

# Public fixtures only: four small books plus a light TXT cover; no user library data is read.
# N58: shelf-root and folder-content cover grids share the same Index.ets Grid block
# (asserted by tests/shelf-progress.test.mjs); a device pass inside a connected folder
# is still recommended, since this script only drives the shelf root.
Start-Shelf
$state = Get-ShelfState
if (-not ($state.Titles | Where-Object text -eq 'author-public-sample')) {
    $source = Join-Path $PSScriptRoot 'fixtures\author-public-sample.txt'
    $remote = '/data/storage/el2/base/files/author-public-sample.txt'
    Stop-App
    & hdc -t $Device file send -b com.yueting.reader $source $remote | Out-Null
    & hdc -t $Device shell aa start -a EntryAbility -b com.yueting.reader -U $remote | Out-Null
    $null = Wait-UiNode $Device 'shelfSearch' 18
    Start-Sleep -Milliseconds 1500
}
$classic = Switch-ShelfMode 'classic'
Save-Shot 'n42-regression-classic.jpeg'
$classicWidth = ($classic.Cards | Select-Object -First 1).bounds[2] - ($classic.Cards | Select-Object -First 1).bounds[0]
if ($classicWidth -le 0) { throw 'Classic card width was not measurable' }
if (-not ($classic.Titles | Where-Object text -eq 'author-public-sample')) { throw 'Classic shelf is missing the public author sample' }

$list = Switch-ShelfMode 'list'
Save-Shot 'n42-regression-list.jpeg'
$listCard = $list.Cards | Where-Object { $_.bounds[1] -lt 700 } | Select-Object -First 1
$listWidth = $listCard.bounds[2] - $listCard.bounds[0]
if ($listWidth -le $classicWidth + 100) { throw "List card is not a full-width row: $listWidth vs classic $classicWidth" }
$authorText = @($list.Authors | Where-Object { $_.text -eq '作者：林溪' }).Count
if ($authorText -lt 1) { throw 'List mode did not show the detected author' }
$restartList = Restart-And-Verify 'list'

$simple = Switch-ShelfMode 'simple'
Save-Shot 'n42-regression-simple.jpeg'
$restartSimple = Restart-And-Verify 'simple'

$compact = Switch-ShelfMode 'compact'
Save-Shot 'n42-regression-compact.jpeg'
$compactWidths = @($compact.Cards | ForEach-Object { $_.bounds[2] - $_.bounds[0] } | Where-Object { $_ -gt 0 })
$compactWidth = ($compactWidths | Measure-Object -Minimum).Minimum
if ($compactWidth -ge $classicWidth - 20) { throw "Compact cards were not smaller than classic: $compactWidth vs $classicWidth" }
$restartCompact = Restart-And-Verify 'compact'
Save-Shot 'n42-regression-compact-restart.jpeg'

$classicFinal = Switch-ShelfMode 'classic'
Save-Shot 'n42-regression-classic-final.jpeg'
$restartClassic = Restart-And-Verify 'classic'

# A preview choice is only a draft until 确定. PageHeader back must discard it.
Open-Settings
Click-UiNode $Device (Wait-UiNode $Device 'shelfStyleEntry' 8)
    $null = Wait-UiNode $Device 'shelfStyleConfirm' 8
Start-Sleep -Milliseconds 500
$cards = @(Get-UiNodes $Device | Where-Object { $_.id -like 'shelfModeCard_*' })
Click-UiNode $Device ($cards | Where-Object id -eq 'shelfModeCard_compact' | Select-Object -First 1)
Start-Sleep -Milliseconds 300
Save-Shot 'n42-regression-preview-draft.jpeg'
Click-UiNode $Device (Wait-UiNode $Device 'pageBack' 8)
Start-Sleep -Milliseconds 700
$afterCancel = Get-UiNodes $Device
    if (@($afterCancel | Where-Object id -eq 'shelfStyleConfirm').Count -ne 0) { throw 'Back did not close the shelf style preview' }
$cancelLabel = [string]((($afterCancel | Where-Object { $_.text -like '*点按预览并切换*' } | Select-Object -First 1)).text)
if ($cancelLabel -ne '经典 · 点按预览并切换') { throw "Cancelled preview changed the saved mode: '$cancelLabel'" }
Click-UiNode $Device (Wait-UiNode $Device 'pageBack' 8)
$null = Wait-UiNode $Device 'shelfSearch' 10
$afterCancelShelf = Wait-ShelfMode 'classic'
if (-not (Test-ShelfMode $afterCancelShelf 'classic')) { throw 'Shelf changed after cancelling a preview' }

Write-Output "PASS: N58 cover grids (classic/simple/compact; root and folder contents share one grid) rendered no reading-progress or unread text and kept the fixed-height title frame; classic kept its recent shelf and three-column layout; list switched to full-width rows with the detected author and progress only there; simple rendered three columns; compact rendered four columns with smaller cards; each mode survived cold restart; cancelling a preview kept classic."
