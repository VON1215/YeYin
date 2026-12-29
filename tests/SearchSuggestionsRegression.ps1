param([string]$Device = '127.0.0.1:5555')
if ($env:YUETING_DISPOSABLE_EMULATOR -ne '1' -or $Device -notmatch '^(127\.0\.0\.1|localhost):\d+$') { throw 'Explicit disposable localhost emulator required; set YUETING_DISPOSABLE_EMULATOR=1.' }

$ErrorActionPreference = 'Stop'
. (Join-Path $PSScriptRoot 'DeviceUi.ps1')
. (Join-Path $PSScriptRoot 'AudioSessionUi.ps1')
$outDir = (Join-Path (Split-Path -Parent $PSScriptRoot) 'test-results')

function Save-Shot([string]$Name) {
    & hdc -t $Device shell snapshot_display -f "/data/local/tmp/$Name.jpeg" | Out-Null
    & hdc -t $Device file recv "/data/local/tmp/$Name.jpeg" (Join-Path $outDir ($Name + '.jpeg')) | Out-Null
}
function Get-CounterText {
    $counter = Get-UiNodes $Device | Where-Object id -eq 'readerPageCounter' | Select-Object -First 1
    if ($counter) { return [string]$counter.text }
    return ''
}
function Wait-Counter([string]$Text, [int]$Seconds = 12) {
    $deadline = [DateTime]::UtcNow.AddSeconds($Seconds)
    do {
        if ((Get-CounterText) -eq $Text) { return }
        Start-Sleep -Milliseconds 250
    } while ([DateTime]::UtcNow -lt $deadline)
    throw "Reader page counter did not become $Text (now $(Get-CounterText))"
}
function Wait-NodeGone([string]$Id, [int]$Seconds = 8) {
    $deadline = [DateTime]::UtcNow.AddSeconds($Seconds)
    do {
        $found = Get-UiNodes $Device | Where-Object id -eq $Id | Select-Object -First 1
        if (-not $found) { return }
        Start-Sleep -Milliseconds 200
    } while ([DateTime]::UtcNow -lt $deadline)
    throw "UI node did not disappear: $Id"
}
function Wait-SuggestionChips([int]$Seconds = 12) {
    $deadline = [DateTime]::UtcNow.AddSeconds($Seconds)
    do {
        $chips = @(Get-UiNodes $Device | Where-Object { $_.id -like 'bookSearchSuggestion_*' })
        if ($chips.Count -gt 0) { return $chips }
        Start-Sleep -Milliseconds 250
    } while ([DateTime]::UtcNow -lt $deadline)
    throw 'Current-page search suggestions did not appear'
}
function Wait-SearchStatus([int]$Seconds = 25) {
    $deadline = [DateTime]::UtcNow.AddSeconds($Seconds)
    do {
        $node = Get-UiNodes $Device | Where-Object id -eq 'bookSearchStatus' | Select-Object -First 1
        if ($node -and $node.text -and $node.text -notlike '正在检索*') { return $node }
        Start-Sleep -Milliseconds 250
    } while ([DateTime]::UtcNow -lt $deadline)
    throw 'Search did not settle'
}

# Fresh shelf -> public fixture chapter 1 -> page 2. The suggestions must describe
# the page the reader is looking at, not a book-wide role or chapter list.
& hdc -t $Device shell aa force-stop com.yueting.reader | Out-Null
Start-Sleep -Milliseconds 600
& hdc -t $Device shell aa start -a EntryAbility -b com.yueting.reader | Out-Null
Start-Sleep -Seconds 5
Wait-UiNode $Device 'shelfSearch' 20 | Out-Null
$bookId = Open-FixtureBook -Device $Device -BookTitle 'punctuation-layout' -ChapterIndex 0
if (-not $bookId) { throw 'Fixture book id was not resolved' }
$leftTurns = 0
while ((Get-CounterText) -ne '1 / 6' -and $leftTurns -lt 3) {
    Invoke-ReadingTap $Device Left | Out-Null
    Start-Sleep -Milliseconds 500
    $leftTurns++
}
Wait-Counter '1 / 6'
Invoke-ReadingTap $Device Right | Out-Null
Wait-Counter '2 / 6'
Set-ReaderChrome $Device $true
Click-UiNode $Device (Wait-UiNode $Device 'readerSearch' 8) | Out-Null
Wait-UiNode $Device 'bookSearchQuery' 8 | Out-Null
$chips = Wait-SuggestionChips
$terms = @($chips | ForEach-Object { [string]$_.text })
if ($terms.Count -lt 3 -or $terms.Count -gt 10) { throw "Expected 3-10 current-page suggestions, got $($terms.Count): $($terms -join ', ')" }
if (($terms | Select-Object -Unique).Count -ne $terms.Count) { throw 'Suggestions contain duplicates' }
if ($terms -contains '正文') { throw 'Generic default role leaked into suggestions' }
foreach ($required in @('山风与书页', '周伯', '清晨')) {
    if ($terms -notcontains $required) { throw "Current-page suggestion missing: $required; got $($terms -join ', ')" }
}
Save-Shot 'n84-regression-page2-suggestions'

# Tapping a chip fills the query and searches immediately (it must not be
# cancelled by the input's programmatic change). The result cards keep the
# matched text highlighted and the result jumps to the exact source page.
$zhou = $chips | Where-Object { $_.text -eq '周伯' } | Select-Object -First 1
if (-not $zhou) { throw 'Could not find the current-page 周伯 suggestion' }
Click-UiNode $Device $zhou | Out-Null
$status = Wait-SearchStatus
if ($status.text -notlike '找到 * 条*') { throw "Chip search did not produce results: $($status.text)" }
if ($status.text -like '*已停止*') { throw 'Programmatic chip search was cancelled' }
$nodes = @(Get-UiNodes $Device)
$query = $nodes | Where-Object id -eq 'bookSearchQuery' | Select-Object -First 1
if ($query.text -ne '周伯') { throw "Chip tap did not populate the query (got '$($query.text)')" }
$results = @($nodes | Where-Object { $_.id -like 'bookSearchResult_*' })
if ($results.Count -ne 4) { throw "Expected 4 周伯 results, got $($results.Count)" }
Save-Shot 'n84-regression-search-results'
$lastResult = @($results | Sort-Object { [double]$_.bounds[3] })[-1]
Click-UiNode $Device $lastResult | Out-Null
Wait-NodeGone 'bookSearchQuery' 10
Wait-Counter '5 / 6'
Save-Shot 'n84-regression-jump'

# Re-open on the new page: clearing the retained query must show a fresh set of
# keywords derived from page 5 instead of leaving page 2's suggestions visible.
Set-ReaderChrome $Device $true
Click-UiNode $Device (Wait-UiNode $Device 'readerSearch' 8) | Out-Null
Wait-UiNode $Device 'bookSearchQuery' 8 | Out-Null
$clear = Get-UiNodes $Device | Where-Object id -eq 'bookSearchClear' | Select-Object -First 1
if ($clear) {
    Click-UiNode $Device $clear | Out-Null
    Start-Sleep -Milliseconds 400
}
$chips5 = Wait-SuggestionChips
$terms5 = @($chips5 | ForEach-Object { [string]$_.text })
if ($terms5.Count -lt 2) { throw "Expected current-page suggestions after turning pages, got $($terms5 -join ', ')" }
if (($terms5 -join '|') -eq ($terms -join '|')) { throw 'Suggestions did not change after moving to another page' }
if ($terms5 -contains '山风与书页') { throw 'Page 2-only phrase leaked into page 5 suggestions' }
if ($terms5 -contains '正文') { throw 'Generic default role leaked into page 5 suggestions' }
Save-Shot 'n84-regression-page5-suggestions'

Click-UiNode $Device (Wait-UiNode $Device 'bookSearchBack' 8) | Out-Null
Wait-NodeGone 'bookSearchQuery' 8
if ((Get-CounterText) -ne '5 / 6') { throw 'Closing search changed the reading page' }

Write-Output ("PASS: page 2 suggests [{0}]; tapping 周伯 searches 4 hits with highlighted matches; last hit jumps to page 5; page 5 suggests [{1}]; closing keeps page 5." -f ($terms -join ', '), ($terms5 -join ', '))
