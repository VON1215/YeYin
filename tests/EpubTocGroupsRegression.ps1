param(
    [string]$Device = '127.0.0.1:5555',
    [string]$ReportDirectory = (Join-Path (Split-Path -Parent $PSScriptRoot) 'test-results')
)
if ($env:YUETING_DISPOSABLE_EMULATOR -ne '1' -or $Device -notmatch '^(127\.0\.0\.1|localhost):\d+$') { throw 'Explicit disposable localhost emulator required; set YUETING_DISPOSABLE_EMULATOR=1.' }
New-Item -ItemType Directory -Path $ReportDirectory -Force | Out-Null

$ErrorActionPreference = 'Stop'
. (Join-Path $PSScriptRoot 'AudioSessionUi.ps1')
New-Item -ItemType Directory -Force -Path $ReportDirectory | Out-Null

$fixture = Join-Path $PSScriptRoot 'fixtures\toc-groups-test.epub'
$remote = '/data/storage/el2/base/files/toc-groups-test.epub'
$title = '目录分层测试书'
$full = @('toc_5','toc_0','toc_1','toc_3','toc_2','toc_4','toc_6','toc_10','toc_7','toc_9','toc_8','toc_11')

function Shot([string]$Name) {
    & hdc -t $Device shell snapshot_display -f "/data/local/tmp/$Name.jpeg" | Out-Null
    & hdc -t $Device file recv "/data/local/tmp/$Name.jpeg" (Join-Path $ReportDirectory ($Name + '.jpeg')) | Out-Null
}
function Get-TocRows {
    return @(Get-UiNodes $Device | Where-Object { $_.id -match '^toc(Group|Chapter)_' } | Sort-Object { [int]$_.bounds[1] })
}
function Get-ShortIds([object[]]$Rows) {
    return (@($Rows | ForEach-Object { $_.id -replace '^toc(Group|Chapter)_', '' }) -join ',')
}
function Wait-TocRows([string[]]$Expected, [string]$Label, [int]$Seconds = 10) {
    $want = ($Expected -join ',')
    $deadline = [DateTime]::UtcNow.AddSeconds($Seconds)
    do {
        $rows = Get-TocRows
        $actual = Get-ShortIds $rows
        if ($actual -eq $want) { return $rows }
        Start-Sleep -Milliseconds 250
    } while ([DateTime]::UtcNow -lt $deadline)
    throw "${Label}: expected rows $want but saw $actual"
}
function Assert-RowShape([object[]]$Rows, [int]$Groups, [int]$Leaves, [string]$Label) {
    $groupCount = @($Rows | Where-Object { $_.id -like 'tocGroup_*' }).Count
    $leafCount = @($Rows | Where-Object { $_.id -like 'tocChapter_*' }).Count
    if ($groupCount -ne $Groups -or $leafCount -ne $Leaves) {
        throw "${Label}: expected $Groups groups and $Leaves chapter rows, saw $groupCount groups and $leafCount leaves"
    }
    for ($i = 1; $i -lt $Rows.Count; $i++) {
        if ([int]$Rows[$i].bounds[1] -le [int]$Rows[$i - 1].bounds[1]) { throw "${Label}: rows are not vertically ordered at index $i" }
    }
}
function Assert-Texts([string[]]$Needles, [string]$Label) {
    $joined = (@(Get-UiNodes $Device | Where-Object { $_.type -eq 'Text' -and $_.text } | ForEach-Object { $_.text -replace '\s+', '' }) -join '|')
    foreach ($needle in $Needles) {
        $compact = $needle -replace '\s+', ''
        if (-not $joined.Contains($compact)) { throw "${Label}: visible text is missing '$needle'" }
    }
}
function Assert-TocIndent([string]$Label) {
    $nodes = Get-UiNodes $Device
    $topGroup = $nodes | Where-Object { $_.id -eq 'tocGroupTitle_toc_5' } | Select-Object -First 1
    $topLeaf = $nodes | Where-Object { $_.id -eq 'tocLeafTitle_toc_0' } | Select-Object -First 1
    $subGroup = $nodes | Where-Object { $_.id -eq 'tocGroupTitle_toc_3' } | Select-Object -First 1
    $subLeaf = $nodes | Where-Object { $_.id -eq 'tocLeafTitle_toc_2' } | Select-Object -First 1
    if (-not $topGroup -or -not $topLeaf -or -not $subGroup -or -not $subLeaf) { throw "${Label}: missing TOC title nodes for indentation measurement" }
    if ([int]$topGroup.bounds[0] -ge [int]$topLeaf.bounds[0]) { throw "${Label}: top group title x=$($topGroup.bounds[0]) must be left of child leaf x=$($topLeaf.bounds[0])" }
    if ([int]$subGroup.bounds[0] -ge [int]$subLeaf.bounds[0]) { throw "${Label}: nested group title x=$($subGroup.bounds[0]) must be left of its child leaf x=$($subLeaf.bounds[0])" }
    Write-Output "PASS indent: top group title x=$($topGroup.bounds[0]) < first leaf x=$($topLeaf.bounds[0]); nested group x=$($subGroup.bounds[0]) < its leaf x=$($subLeaf.bounds[0])."
}
function Click-Id([string]$Id) {
    $node = Wait-UiNode $Device $Id 8
    Click-UiNode $Device $node | Out-Null
}
function Open-Directory {
    Set-ReaderControls $Device $true
    Click-Id 'readerCatalog'
    Wait-UiNode $Device 'directoryDrawer' 8 | Out-Null
    Start-Sleep -Milliseconds 900
}
function Wait-DrawerClosed {
    $deadline = [DateTime]::UtcNow.AddSeconds(8)
    do {
        $nodes = Get-UiNodes $Device
        if (-not ($nodes | Where-Object { $_.id -eq 'directoryDrawer' })) { return $nodes }
        Start-Sleep -Milliseconds 250
    } while ([DateTime]::UtcNow -lt $deadline)
    throw 'Directory drawer did not close after choosing an entry'
}
function Wait-ReaderLanding([string]$Heading, [string]$Counter) {
    $deadline = [DateTime]::UtcNow.AddSeconds(10)
    do {
        $nodes = Wait-DrawerClosed
        $headingNode = $nodes | Where-Object { $_.id -eq 'paragraph_0_0' } | Select-Object -First 1
        $counterNode = $nodes | Where-Object { $_.id -eq 'readerPageCounter' } | Select-Object -First 1
        if ($headingNode -and $counterNode -and $headingNode.text -eq $Heading -and $counterNode.text -eq $Counter) {
            return
        }
        Start-Sleep -Milliseconds 250
    } while ([DateTime]::UtcNow -lt $deadline)
    $gotHeading = if ($headingNode) { $headingNode.text } else { '<missing>' }
    $gotCounter = if ($counterNode) { $counterNode.text } else { '<missing>' }
    throw "Expected landing '$Heading' $Counter, saw '$gotHeading' $gotCounter"
}
function Swipe([int]$Y1, [int]$Y2) {
    & devecocli ui swipe --device $Device 600 $Y1 600 $Y2 --speed 1000 | Out-Null
    Start-Sleep -Milliseconds 800
}
function Scroll-TocTop {
    for ($i = 0; $i -lt 5; $i++) {
        $rows = Get-TocRows
        if ((Get-ShortIds $rows) -eq ($full -join ',')) {
            # Let the pull/bounce animation settle before taking geometry or screenshots.
            Start-Sleep -Milliseconds 900
            $rows = Get-TocRows
            # A clipped first row reports y=402 (initialIndex may open part-way down);
            # fully settled top reports y=419. Never accept the clipped position.
            if ((Get-ShortIds $rows) -eq ($full -join ',') -and $rows[0].bounds[1] -ge 415 -and $rows[0].bounds[1] -le 435) { return $rows }
        }
        Swipe 900 2350
    }
    $rows = Get-TocRows
    throw "Could not return TOC to expanded top: rows=$(Get-ShortIds $rows) firstTop=$($rows[0].bounds[1])"
}

# Install the public synthetic fixture, then restart on a clean shelf.
& hdc -t $Device shell aa force-stop com.yueting.reader | Out-Null
& hdc -t $Device file send -b com.yueting.reader $fixture $remote | Out-Null
& hdc -t $Device shell aa start -a EntryAbility -b com.yueting.reader -U $remote | Out-Null
Start-Sleep -Seconds 3
& hdc -t $Device shell aa force-stop com.yueting.reader | Out-Null
Start-Sleep -Milliseconds 700
& hdc -t $Device shell aa start -a EntryAbility -b com.yueting.reader | Out-Null
Start-Sleep -Milliseconds 1200
$bookId = Open-FixtureBook $Device $title
if ($bookId -ne 'e45240c9842f02a20cc14ba75ce54950b9633791b5db88ec136ccb1fe3e4b714') { throw "Unexpected fixture book id: $bookId" }
Start-Sleep -Milliseconds 1100

# Normalize saved reading position: group rows are themselves readable chapters too.
Set-ReaderControls $Device $true
Open-Directory
$null = Scroll-TocTop
Click-Id 'tocGroup_toc_5'
Wait-ReaderLanding '上卷 书页之间' '1 / 12'
Open-Directory

$rows = Wait-TocRows $full 'initial expanded TOC'
Assert-RowShape $rows 4 8 'initial expanded TOC'
Assert-Texts @(
    '上卷 · 书页之间','5 章 · 1','第一章 · 清晨开门','第二章 · 雨后读书',
    '小辑 · 灯下拾页','1 章 · 4','第三章 · 灯下拾页','第四章 · 风过书架',
    '尾声 · 归途','附录卷 · 纸页背后','3 章 · 8',
    '附录一 · 索引与说明','札记小辑','1 章 · 10','附录二 · 札记','番外 遗落的章节'
) 'initial expanded TOC'
Assert-TocIndent 'initial expanded TOC'
Shot 'n77-regression-expanded-top'
Write-Output "PASS initial TOC: 4 groups and 12 chapter rows; nested groups, group counts and unlisted final chapter are present."

# The last row initially peeks at the bottom edge; scrolling must reveal it completely.
Swipe 2350 1000
$last = Wait-UiNode $Device 'tocChapter_toc_11' 6
if (($last.bounds[3] - $last.bounds[1]) -lt 150) {
    Swipe 2350 1000
    $last = Wait-UiNode $Device 'tocChapter_toc_11' 6
}
if (($last.bounds[3] - $last.bounds[1]) -lt 150) { throw "Final unlisted chapter row stays clipped after scrolling: height=$($last.bounds[3] - $last.bounds[1])" }
Shot 'n77-regression-scrolled-bottom'
$rows = Scroll-TocTop
Write-Output "PASS scroll: final row becomes fully visible (height=$($last.bounds[3] - $last.bounds[1]))."

# Collapsing and expanding use stable row keys even though row indexes change.
Click-Id 'tocToggle_toc_5'
$topCollapsed = @('toc_5','toc_6','toc_10','toc_7','toc_9','toc_8','toc_11')
$rows = Wait-TocRows $topCollapsed 'collapse top group'
Assert-RowShape $rows 3 4 'collapse top group'
Shot 'n77-regression-collapsed-top'
# Closing and reopening the directory must keep the user's fold state.  N147:
# the directory is now a floating rounded card inset from the screen edge; click
# the narrow outside margin next to its left edge, then reopen from the controls.
Start-Sleep -Milliseconds 600
$drawerNode = Get-UiNodes $Device | Where-Object { $_.id -eq 'directoryDrawer' } | Select-Object -First 1
if (-not $drawerNode) { throw 'The floating directory card is missing' }
$marginX = [Math]::Max(4, [int]$drawerNode.bounds[0] - 13)
& devecocli ui click --device $Device $marginX 1400 | Out-Null
$null = Wait-DrawerClosed
Open-Directory
$rows = Wait-TocRows $topCollapsed 'reopen top group stays collapsed'
Assert-RowShape $rows 3 4 'reopen top group stays collapsed'
Shot 'n77-regression-collapsed-reopened'
Write-Output 'PASS reopen: a collapsed group stays collapsed after closing and reopening the directory.'
Click-Id 'tocToggle_toc_5'
$null = Wait-TocRows $full 'expand top group'
Click-Id 'tocToggle_toc_3'
$rows = Wait-TocRows @('toc_5','toc_0','toc_1','toc_3','toc_4','toc_6','toc_10','toc_7','toc_9','toc_8','toc_11') 'collapse nested group'
Assert-RowShape $rows 4 7 'collapse nested group'
Click-Id 'tocToggle_toc_3'
$null = Wait-TocRows $full 'expand nested group'
Click-Id 'tocToggle_toc_10'
$rows = Wait-TocRows @('toc_5','toc_0','toc_1','toc_3','toc_2','toc_4','toc_6','toc_10','toc_11') 'collapse appendix group'
Assert-RowShape $rows 3 6 'collapse appendix group'
Shot 'n77-regression-collapsed-appendix'
Click-Id 'tocToggle_toc_10'
$null = Wait-TocRows $full 'expand appendix group'
Write-Output 'PASS folding: top-level group, nested subgroup and appendix group each hide only their descendants; expansion restores all rows.'

# A group whose own NCX content exists opens its landing chapter.
Click-Id 'tocGroup_toc_10'
Wait-ReaderLanding '附录卷 纸页背后' '8 / 12'
Write-Output 'PASS group landing: 附录卷 · 纸页背后 opens its own chapter at 8 / 12.'

# A nested child opens its chapter.
Open-Directory
$null = Wait-TocRows $full 'TOC after group landing'
Click-Id 'tocChapter_toc_7'
Wait-ReaderLanding '附录一 索引与说明' '9 / 12'
Write-Output 'PASS child chapter: 附录一 · 索引与说明 opens at 9 / 12.'

# A spine chapter absent from NCX is appended as a flat row and remains readable.
Open-Directory
$extra = $null
for ($i = 0; $i -lt 4; $i++) {
    $nodes = Get-UiNodes $Device
    $extra = $nodes | Where-Object { $_.id -eq 'tocChapter_toc_11' } | Select-Object -First 1
    if ($extra -and (($extra.bounds[3] - $extra.bounds[1]) -ge 150)) { break }
    Swipe 2350 1000
}
if (-not $extra -or (($extra.bounds[3] - $extra.bounds[1]) -lt 150)) { throw 'Unlisted chapter could not be brought fully into view' }
Click-Id 'tocChapter_toc_11'
Wait-ReaderLanding '番外 遗落的章节' '12 / 12'
Write-Output 'PASS unlisted chapter: 番外 遗落的章节 was appended after NCX rows and opens at 12 / 12.'

# Leave a group collapsed before a cold restart; the same fold state should
# return with the saved reading position.
Open-Directory
$null = Wait-TocRows $full 'expanded before leaving a collapsed group for restart'
Click-Id 'tocToggle_toc_5'
$null = Wait-TocRows $topCollapsed 'collapse top group before restart'
Start-Sleep -Milliseconds 1000
& hdc -t $Device shell aa force-stop com.yueting.reader | Out-Null
Start-Sleep -Milliseconds 700
& hdc -t $Device shell aa start -a EntryAbility -b com.yueting.reader | Out-Null
Start-Sleep -Milliseconds 1200
$null = Open-FixtureBook $Device $title
Start-Sleep -Milliseconds 1100
$nodes = Get-UiNodes $Device
$heading = $nodes | Where-Object { $_.id -eq 'paragraph_0_0' } | Select-Object -First 1
$counter = $nodes | Where-Object { $_.id -eq 'readerPageCounter' } | Select-Object -First 1
if (-not $heading -or $heading.text -ne '番外 遗落的章节' -or -not $counter -or $counter.text -ne '12 / 12') {
    throw "Restart did not restore saved right side: heading=$($heading.text) counter=$($counter.text)"
}
Open-Directory
$rows = Wait-TocRows $topCollapsed 'restart kept collapsed top group'
Assert-RowShape $rows 3 4 'restart kept collapsed top group'
Assert-Texts @('上卷 · 书页之间','5 章 · 1','附录卷 · 纸页背后','3 章 · 8','番外 遗落的章节') 'restart kept collapsed top group'
Shot 'n77-regression-restart'
Click-Id 'tocToggle_toc_5'
$null = Wait-TocRows $full 'expand after restart'
$rows = Scroll-TocTop
Assert-RowShape $rows 4 8 'restart expanded TOC'
Shot 'n77-regression-restart-expanded'

Write-Output 'PASS: EPUB TOC grouping survives collapse/expand, reopen/cold-restart state, indentation, group and child navigation, unlisted chapter fallback, and scrolling.'
