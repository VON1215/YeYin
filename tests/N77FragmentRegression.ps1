param(
    [string]$Device = '127.0.0.1:5555',
    [string]$ReportDirectory = (Join-Path (Split-Path -Parent $PSScriptRoot) 'test-results')
)
if ($env:YUETING_DISPOSABLE_EMULATOR -ne '1' -or $Device -notmatch '^(127\.0\.0\.1|localhost):\d+$') { throw 'Explicit disposable localhost emulator required; set YUETING_DISPOSABLE_EMULATOR=1.' }
New-Item -ItemType Directory -Path $ReportDirectory -Force | Out-Null

$ErrorActionPreference = 'Stop'
. (Join-Path $PSScriptRoot 'AudioSessionUi.ps1')
New-Item -ItemType Directory -Force -Path $ReportDirectory | Out-Null

# Synthetic public fixture (see fixtures/build_n77_fragment_fixture.py).
# It has one XHTML chapter with four anchor targets and omits the middle spine
# chapter from the NCX:
#   start (ch0) -> long (ch1, anchors intro/alpha/beta/gamma)
#   -> middle (ch2, unlisted) -> after (ch3) -> ending (ch4)
$fixture = Join-Path $PSScriptRoot 'fixtures\n77-fragment-test.epub'
$remote = '/data/storage/el2/base/files/n77-fragment-test.epub'
$title = '片段锚点回归测试书'
$full = @('toc_0','toc_4','toc_1','toc_2','toc_3','toc_7','toc_5','toc_6')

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
function Swipe([int]$Y1, [int]$Y2) {
    & devecocli ui swipe --device $Device 600 $Y1 600 $Y2 --speed 1000 | Out-Null
    Start-Sleep -Milliseconds 800
}
function Scroll-TocTop {
    for ($i = 0; $i -lt 6; $i++) {
        $rows = Get-TocRows
        if ((Get-ShortIds $rows) -eq ($full -join ',') -and $rows[0].bounds[1] -ge 390) {
            # Let the pull/bounce animation settle before taking geometry.
            Start-Sleep -Milliseconds 900
            $rows = Get-TocRows
            if ((Get-ShortIds $rows) -eq ($full -join ',') -and $rows[0].bounds[1] -ge 390) { return $rows }
        }
        Swipe 900 2350
    }
    $rows = Get-TocRows
    throw "Could not bring fragment fixture TOC to expanded top: rows=$(Get-ShortIds $rows) firstTop=$($rows[0].bounds[1])"
}
function Wait-TocRows([string[]]$Expected, [string]$Label, [int]$Seconds = 10) {
    $want = ($Expected -join ',')
    $deadline = [DateTime]::UtcNow.AddSeconds($Seconds)
    do {
        $actual = Get-ShortIds (Get-TocRows)
        if ($actual -eq $want) { return }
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
function Assert-TocText([string]$NodeId, [string]$Expected, [string]$Label) {
    $node = Get-UiNodes $Device | Where-Object { $_.id -eq $NodeId } | Select-Object -First 1
    if (-not $node) { throw "${Label}: missing TOC title node $NodeId" }
    if ($node.text -ne $Expected) { throw "${Label}: $NodeId expected '$Expected', saw '$($node.text)'" }
}
function Assert-VisibleText([string]$Needle, [string]$Label) {
    $joined = (@(Get-UiNodes $Device | Where-Object { $_.type -eq 'Text' -and $_.text } | ForEach-Object { $_.text -replace '\s+', '' }) -join '|')
    if (-not $joined.Contains(($Needle -replace '\s+', ''))) { throw "${Label}: visible text is missing '$Needle'" }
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
        $nodes = @(Get-UiNodes $Device)
        if (-not ($nodes | Where-Object { $_.id -eq 'directoryDrawer' })) { return $nodes }
        Start-Sleep -Milliseconds 250
    } while ([DateTime]::UtcNow -lt $deadline)
    throw 'Directory drawer did not close after choosing an entry'
}
function Get-PageInfo([object[]]$Nodes, [string]$Label) {
    $counter = $Nodes | Where-Object { $_.id -eq 'readerPageCounter' } | Select-Object -First 1
    if (-not $counter -or $counter.text -notmatch '^(\d+) / (\d+)$') {
        throw "${Label}: page counter is not settled: $(if ($counter) { $counter.text } else { '<missing>' })"
    }
    return [pscustomobject]@{ Page = [int]$Matches[1]; Total = [int]$Matches[2]; Text = $counter.text }
}
function Wait-ChapterHeading([string]$Heading, [string]$Label, [int]$Seconds = 15) {
    $deadline = [DateTime]::UtcNow.AddSeconds($Seconds)
    do {
        $nodes = @(Wait-DrawerClosed)
        $headingNode = $nodes | Where-Object { $_.id -eq 'paragraph_0_0' } | Select-Object -First 1
        $counterNode = $nodes | Where-Object { $_.id -eq 'readerPageCounter' } | Select-Object -First 1
        if ($headingNode -and $counterNode -and $headingNode.text -eq $Heading -and $counterNode.text -match '^\d+ / \d+$') {
            Start-Sleep -Milliseconds 350
            return @(Get-UiNodes $Device)
        }
        Start-Sleep -Milliseconds 250
    } while ([DateTime]::UtcNow -lt $deadline)
    throw "${Label}: expected chapter heading '$Heading' at paragraph_0_0"
}
function Wait-ReaderMarker([string]$Needle, [string]$Label, [int]$Seconds = 15) {
    $deadline = [DateTime]::UtcNow.AddSeconds($Seconds)
    do {
        $nodes = @(Wait-DrawerClosed)
        $hit = $nodes | Where-Object { $_.id -like 'paragraph_*' -and $_.text -and $_.text.Contains($Needle) } | Select-Object -First 1
        $counter = $nodes | Where-Object { $_.id -eq 'readerPageCounter' } | Select-Object -First 1
        if ($hit -and $counter -and $counter.text -match '^\d+ / \d+$') {
            Start-Sleep -Milliseconds 350
            return @(Get-UiNodes $Device)
        }
        Start-Sleep -Milliseconds 250
    } while ([DateTime]::UtcNow -lt $deadline)
    throw "${Label}: did not land on the page containing '$Needle'"
}

# Install the synthetic fixture and restart on the existing simulator shelf.
& hdc -t $Device shell aa force-stop com.yueting.reader | Out-Null
& hdc -t $Device file send -b com.yueting.reader $fixture $remote | Out-Null
& hdc -t $Device shell aa start -a EntryAbility -b com.yueting.reader -U $remote | Out-Null
Start-Sleep -Seconds 3
& hdc -t $Device shell aa force-stop com.yueting.reader | Out-Null
Start-Sleep -Milliseconds 700
& hdc -t $Device shell aa start -a EntryAbility -b com.yueting.reader | Out-Null
Start-Sleep -Milliseconds 1200
$bookId = Open-FixtureBook $Device $title
if (-not $bookId) { throw "Failed to open fragment fixture: $title" }
Start-Sleep -Milliseconds 1100

Set-ReaderControls $Device $true
Open-Directory
$rows = Scroll-TocTop
Assert-RowShape $rows 1 7 'fragment fixture TOC'
Assert-TocText 'tocGroupTitle_toc_4' '第二章 · 长卷' 'fragment fixture TOC'
Assert-TocText 'tocLeafTitle_toc_1' '锚点甲 · 溪桥' 'fragment fixture TOC'
Assert-TocText 'tocLeafTitle_toc_2' '锚点乙 · 旧钟' 'fragment fixture TOC'
Assert-TocText 'tocLeafTitle_toc_3' '锚点丙 · 晚灯' 'fragment fixture TOC'
Assert-TocText 'tocLeafTitle_toc_7' '第三章 漏列中章' 'fragment fixture TOC'
Assert-VisibleText '1 章 · 2' 'fragment fixture TOC'
Shot 'n77-frag-01-expanded'
Write-Output 'PASS directory: one group with three same-XHTML anchors; omitted middle chapter sits between toc_3 and toc_5.'

# Existing group fold behavior must still hide/reveal only its children.
Click-Id 'tocToggle_toc_4'
Wait-TocRows @('toc_0','toc_4','toc_7','toc_5','toc_6') 'collapse long-chapter group'
$collapsed = Get-TocRows
Assert-RowShape $collapsed 1 4 'collapse long-chapter group'
if (Get-UiNodes $Device | Where-Object { $_.id -eq 'tocChapter_toc_1' }) { throw 'Collapsed group still renders an anchor row' }
Click-Id 'tocToggle_toc_4'
Wait-TocRows $full 'expand long-chapter group'
Write-Output 'PASS folding: the anchor group hides and restores its children without disturbing the inserted chapter.'

# Group row itself (#intro) still opens its own chapter at the first page.
Click-Id 'tocGroup_toc_4'
$nodes = Wait-ChapterHeading '第二章 长卷' 'group landing'
$groupPage = Get-PageInfo $nodes 'group landing'
$total = $groupPage.Total
$lastPage = $groupPage.Page
Shot 'n77-frag-02-group-intro'
Write-Output "PASS group landing: 第二章 长卷 opens at $($groupPage.Text)."

# Three fragments in the SAME XHTML must land on three distinct, later pages.
$anchors = @(
    @{ Id = 'tocChapter_toc_1'; Marker = '【锚点甲】'; Label = 'alpha' },
    @{ Id = 'tocChapter_toc_2'; Marker = '【锚点乙】'; Label = 'beta' },
    @{ Id = 'tocChapter_toc_3'; Marker = '【锚点丙】'; Label = 'gamma' }
)
foreach ($anchor in $anchors) {
    Open-Directory
    $null = Scroll-TocTop
    Click-Id $anchor.Id
    $nodes = Wait-ReaderMarker $anchor.Marker $anchor.Label
    $page = Get-PageInfo $nodes $anchor.Label
    if ($page.Total -ne $total) { throw "$($anchor.Label): total pages changed from $total to $($page.Total)" }
    if ($page.Page -le $lastPage) { throw "$($anchor.Label): expected a later page than $lastPage, saw $($page.Text)" }
    $lastPage = $page.Page
    Shot ("n77-frag-03-" + $anchor.Label)
    Write-Output "PASS anchor $($anchor.Label): reached $($anchor.Marker) at $($page.Text), later than the previous landing."
}

# The omitted middle chapter is inserted in reading order, not at book end.
Open-Directory
$null = Scroll-TocTop
Click-Id 'tocChapter_toc_7'
$nodes = Wait-ChapterHeading '第三章 漏列中章' 'omitted middle chapter'
$page = Get-PageInfo $nodes 'omitted middle chapter'
if ($page.Total -ne $total -or $page.Page -le $lastPage) { throw "Omitted middle chapter landed at $($page.Text), expected later than $lastPage and total $total" }
$lastPage = $page.Page
Shot 'n77-frag-04-middle'
Write-Output "PASS omitted middle: 第三章 漏列中章 lands at $($page.Text), after all long-chapter anchors and before 第四章."

# Original following chapters remain readable and in order.
$following = @(
    @{ Id = 'tocChapter_toc_5'; Heading = '第四章 续章'; Label = 'after' },
    @{ Id = 'tocChapter_toc_6'; Heading = '第五章 收束'; Label = 'ending' }
)
foreach ($item in $following) {
    Open-Directory
    $null = Scroll-TocTop
    Click-Id $item.Id
    $nodes = Wait-ChapterHeading $item.Heading $item.Label
    $page = Get-PageInfo $nodes $item.Label
    if ($page.Total -ne $total -or $page.Page -le $lastPage) { throw "$($item.Label): landed at $($page.Text), expected later than $lastPage with total $total" }
    $lastPage = $page.Page
    Shot ("n77-frag-05-" + $item.Label)
    Write-Output "PASS original chapter $($item.Label): $($item.Heading) lands at $($page.Text)."
}

# The original first chapter is still reachable and precedes the anchored chapter.
Open-Directory
$null = Scroll-TocTop
Click-Id 'tocChapter_toc_0'
$nodes = Wait-ChapterHeading '第一章 起点' 'original start chapter'
$firstPage = Get-PageInfo $nodes 'original start chapter'
if ($firstPage.Total -ne $total -or $firstPage.Page -ge $groupPage.Page) { throw "Original start chapter landed at $($firstPage.Text), expected before $($groupPage.Text)" }
Shot 'n77-frag-06-start'

Write-Output "PASS: synthetic N77 fragment regression covered TOC order, folding, group intro, three same-XHTML anchors, omitted middle chapter, original chapter order and stable page total ($total pages)."
