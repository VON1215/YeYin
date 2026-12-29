param(
    [string]$Device = '127.0.0.1:5555',
    [string]$ReportDirectory = (Join-Path (Split-Path -Parent $PSScriptRoot) 'test-results')
)
if ($env:YUETING_DISPOSABLE_EMULATOR -ne '1' -or $Device -notmatch '^(127\.0\.0\.1|localhost):\d+$') { throw 'Explicit disposable localhost emulator required; set YUETING_DISPOSABLE_EMULATOR=1.' }
New-Item -ItemType Directory -Path $ReportDirectory -Force | Out-Null

$ErrorActionPreference = 'Stop'
. (Join-Path $PSScriptRoot 'AudioSessionUi.ps1')
New-Item -ItemType Directory -Force -Path $ReportDirectory | Out-Null

# N115 EPUB rich-text regression (public synthetic fixture only).
#
# Requires a build that contains the N115 rich path installed on the simulator.
# The fixture is rebuilt with `python tests/fixtures/build_epub_rich_fixture.py`
# and is already checked in as tests/fixtures/epub-rich-test.epub.
#
# What this script proves from the UI tree:
#   * the landing page of chapter 0 is styled and reachable: heading text,
#     inline-accent paragraph, full-width illustration and <hr> rule;
#   * chapter 1 is split into two title paragraphs (num + subtitle) and has a
#     small centered logo before them, two full-width illustrations and a
#     half-width decorative divider, all with the right aspect ratio / size;
#   * chapter 2 keeps every paragraph and its exact plain text while also
#     showing its inline-styled paragraph, blockquote, note box, h4 heading,
#     illustration and rule;
#   * every paragraph id of every chapter is reached (no text dropped by the
#     rich paginator) and images/rules stay inside readerContent;
#   * screenshots are written for the parts only pixels can prove: accent /
#     inline colours, bold/italic/underline/strike, alignment, tinted
#     backgrounds, badge, quote, logo and rule.  Run this script, then inspect
#     the n115-rich-*.jpeg shots listed in the final output (manual checklist).
#
# No private book text or screenshot is used here.

$fixture = Join-Path $PSScriptRoot 'fixtures\epub-rich-test.epub'
if (-not (Test-Path -LiteralPath $fixture)) {
    throw "Missing synthetic fixture $fixture. Run tests/fixtures/build_epub_rich_fixture.py first."
}
$remote = '/data/storage/el2/base/files/n115-epub-rich-test.epub'
$title = '山风与书页 · 富文本回归测试书'

function Shot([string]$Name) {
    & hdc -t $Device shell snapshot_display -f "/data/local/tmp/$Name.jpeg" | Out-Null
    & hdc -t $Device file recv "/data/local/tmp/$Name.jpeg" (Join-Path $ReportDirectory ($Name + '.jpeg')) | Out-Null
}
function Get-CounterText {
    $deadline = [DateTime]::UtcNow.AddSeconds(12)
    do {
        try {
            $nodes = @(Get-UiNodes $Device)
            $counter = $nodes | Where-Object { $_.id -eq 'readerPageCounter' } | Select-Object -First 1
            if ($counter -and $counter.text -match '^\d+ / \d+$') { return [string]$counter.text }
        } catch { }
        Start-Sleep -Milliseconds 200
    } while ([DateTime]::UtcNow -lt $deadline)
    throw 'readerPageCounter is not settled'
}
function Read-Page {
    $nodes = @(Get-UiNodes $Device)
    $paragraphs = @($nodes | Where-Object { $_.id -match '^paragraph_\d+_\d+$' } | Sort-Object { [double]$_.bounds[1] })
    $extras = @($nodes | Where-Object { $_.id -match '^epub(Image|Rule)_\d+_\d+$' } | Sort-Object { [double]$_.bounds[1] })
    $content = $nodes | Where-Object { $_.id -eq 'readerContent' } | Select-Object -First 1
    return [pscustomobject]@{ All = $nodes; Paragraphs = $paragraphs; Extras = $extras; Content = $content }
}
function Turn-Right {
    $before = Get-CounterText
    Invoke-ReadingTap $Device Right | Out-Null
    $deadline = [DateTime]::UtcNow.AddSeconds(9)
    do {
        Start-Sleep -Milliseconds 220
        $after = Get-CounterText
        if ($after -ne $before) { Start-Sleep -Milliseconds 380; return $after }
    } while ([DateTime]::UtcNow -lt $deadline)
    throw "Page counter did not change after a right tap (still $before)"
}
function Assert-Aspect($Extra, [double]$Expected, [string]$Label) {
    $w = [double]$Extra.bounds[2] - [double]$Extra.bounds[0]
    $h = [double]$Extra.bounds[3] - [double]$Extra.bounds[1]
    if ($w -le 0 -or $h -le 0) { throw "${Label}: $($Extra.id) has zero size (${w}x${h})" }
    $ratio = $w / $h
    if ([math]::Abs($ratio - $Expected) -gt ($Expected * 0.14)) {
        throw "${Label}: $($Extra.id) aspect ratio ${ratio} does not match expected ${Expected}"
    }
}
function Assert-InsideContent($Page, $Extra, [string]$Label) {
    if (-not $Page.Content) { return }
    if ([double]$Extra.bounds[0] -lt ([double]$Page.Content.bounds[0] - 8) -or
        [double]$Extra.bounds[2] -gt ([double]$Page.Content.bounds[2] + 8) -or
        [double]$Extra.bounds[1] -lt ([double]$Page.Content.bounds[1] - 8) -or
        [double]$Extra.bounds[3] -gt ([double]$Page.Content.bounds[3] + 8)) {
        throw "${Label}: $($Extra.id) leaves readerContent"
    }
}
function Add-ParagraphText($TextByParagraph, $Page) {
    foreach ($node in $Page.Paragraphs) {
        if (-not $node.text) { continue }
        $idx = [regex]::Match($node.id, '^paragraph_(\d+)_\d+$').Groups[1].Value
        if (-not $TextByParagraph.ContainsKey($idx)) { $TextByParagraph[$idx] = '' }
        $TextByParagraph[$idx] = [string]$TextByParagraph[$idx] + [string]$node.text
    }
}
function Assert-ParagraphSet($TextByParagraph, [int]$Count, [string]$Label) {
    for ($i = 0; $i -lt $Count; $i++) {
        if (-not $TextByParagraph.ContainsKey([string]$i)) { throw "${Label}: paragraph index $i was never rendered" }
    }
    if ($TextByParagraph.Keys.Count -ne $Count) { throw "${Label}: expected $Count paragraph indices, saw $($TextByParagraph.Keys.Count)" }
}
function Assert-Contains($TextByParagraph, [string]$Needle, [string]$Label) {
    $joined = (@($TextByParagraph.Keys | ForEach-Object { $TextByParagraph[$_] }) -join '')
    if (-not $joined.Contains($Needle)) { throw "${Label}: text '$Needle' was not rendered" }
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
if (-not $bookId) { throw "Failed to open the N115 rich fixture: $title" }
Start-Sleep -Milliseconds 900

# Always begin at 卷首, even when a previous run already left the book at a
# later chapter: open the table of contents and pick its 卷首 entry.
Set-ReaderControls $Device $true
& devecocli ui click --device $Device --id readerCatalog | Out-Null
Wait-UiNode $Device 'directoryDrawer' 8 | Out-Null
Start-Sleep -Milliseconds 900
$tocNodes = @(Get-UiNodes $Device)
$tocEntry = $tocNodes | Where-Object { $_.id -like 'toc*' -and $_.text -and $_.text.Contains('卷首') } | Sort-Object { [double]$_.bounds[1] } | Select-Object -First 1
if (-not $tocEntry) { $tocEntry = $tocNodes | Where-Object { $_.text -and $_.text.Contains('卷首') } | Select-Object -First 1 }
if (-not $tocEntry) { throw '目录中找不到 卷首 · 山风与书页 条目' }
Click-UiNode $Device $tocEntry | Out-Null
$deadline = [DateTime]::UtcNow.AddSeconds(12)
do {
    Start-Sleep -Milliseconds 250
    $probe = @(Get-UiNodes $Device)
    $onIntro = ($probe | Where-Object { $_.id -eq 'paragraph_0_0' -and $_.text -eq '山风与书页' }) -and -not ($probe | Where-Object { $_.id -eq 'directoryDrawer' })
} while (-not $onIntro -and [DateTime]::UtcNow -lt $deadline)
if (-not $onIntro) { throw 'Selecting 卷首 from the TOC did not land on 山风与书页' }
Start-Sleep -Milliseconds 600
if ([double](Get-RawUiAttributes $Device readerTopToolbar).opacity -gt 0.5) { Invoke-ReadingTap $Device Center }
Start-Sleep -Milliseconds 500

# ---------------------------------------------------------------- chapter 0
# 卷首: h2 山风与书页, intro paragraph with inline accent, illustration, hr,
# small note with <strong>.
$introText = @{}
$introImageSeen = $false
$introRuleSeen = $false
$introShotTaken = $false
$ch1Reached = $false
for ($step = 0; $step -lt 12; $step++) {
    $page = Read-Page
    if ($introText.Keys.Count -gt 0 -and ($page.Paragraphs | Where-Object { $_.text -and $_.text.StartsWith('第一章') })) { $ch1Reached = $true; break }
    Add-ParagraphText $introText $page
    if ($step -eq 0) {
        if (-not ($page.Paragraphs | Where-Object { $_.text -eq '山风与书页' })) {
            throw "卷首 landing: expected heading '山风与书页', saw: $((@($page.Paragraphs | ForEach-Object { $_.text })) -join '|')"
        }
        Shot 'n115-rich-01-intro'
        Write-Output "PASS 卷首 landing: heading + intro text at $(Get-CounterText)."
    }
    foreach ($extra in $page.Extras) {
        if ($extra.id -like 'epubImage_2_*') {
            Assert-Aspect $extra (480.0 / 280.0) '卷首 illustration'
            Assert-InsideContent $page $extra '卷首 illustration'
            $introImageSeen = $true
        } elseif ($extra.id -like 'epubRule_2_*') {
            if ([double]$extra.bounds[2] -le [double]$extra.bounds[0]) { throw '卷首 rule has zero width' }
            Assert-InsideContent $page $extra '卷首 rule'
            $introRuleSeen = $true
        }
    }
    if (-not $introShotTaken -and $introImageSeen -and $introRuleSeen) {
        Shot 'n115-rich-02-intro-art'
        $introShotTaken = $true
    }
    if ($page.Paragraphs | Where-Object { $_.text -and $_.text.StartsWith('第一章') }) { $ch1Reached = $true; break }
    Turn-Right | Out-Null
}
if (-not $ch1Reached) { throw '卷首: never reached 第一章 清晨的书店' }
if (-not $introImageSeen) { throw '卷首: illustration block (epubImage_2_*) was not rendered' }
if (-not $introRuleSeen) { throw '卷首: horizontal rule block (epubRule_2_*) was not rendered' }
Assert-ParagraphSet $introText 3 '卷首'
Assert-Contains $introText '山风与书页' '卷首'
Assert-Contains $introText '阅读让平静的日子有了新的方向' '卷首'
Assert-Contains $introText '简页原创样张' '卷首'
Assert-Contains $introText '这一页的图片、分隔线和说明文字都用于公开回归' '卷首'
Write-Output 'PASS 卷首: 3 paragraphs kept; illustration aspect 480:280 and dashed-rule block present; screenshot n115-rich-02-intro-art.'

# ---------------------------------------------------------------- chapter 1
# 第一章 清晨的书店: logo (paragraph 0, small centred), h2 num + subtitle
# (two paragraphs), 20 body paragraphs, illustration at p8, 50%-wide divider
# at p13, illustration at p18.
$ch1Text = @{}
$ch1Seen = @{}
$logoW = 0.0
$illW = 0.0
$fengeW = 0.0
$ch1FirstShot = $false
$ch2Reached = $false
for ($step = 0; $step -lt 60; $step++) {
    $page = Read-Page
    if ($ch1Text.Keys.Count -gt 0 -and ($page.Paragraphs | Where-Object { $_.text -and $_.text.StartsWith('第二章') })) { $ch2Reached = $true; break }
    Add-ParagraphText $ch1Text $page
    if (-not $ch1FirstShot) { Shot 'n115-rich-03-title-logo'; $ch1FirstShot = $true }
    foreach ($extra in $page.Extras) {
        $w = [double]$extra.bounds[2] - [double]$extra.bounds[0]
        switch ($extra.id) {
            'epubImage_0_0' {
                Assert-Aspect $extra (160.0 / 120.0) '第一章 logo'
                Assert-InsideContent $page $extra '第一章 logo'
                $logoW = $w
                $ch1Seen['logo'] = $true
            }
            'epubImage_8_0' {
                Assert-Aspect $extra (480.0 / 280.0) '第一章 illustration 1'
                Assert-InsideContent $page $extra '第一章 illustration 1'
                $illW = $w
                $ch1Seen['illustration1'] = $true
                if (-not $ch1Seen.ContainsKey('shotIllustration')) { Shot 'n115-rich-05-illustration'; $ch1Seen['shotIllustration'] = $true }
            }
            'epubImage_13_0' {
                Assert-Aspect $extra (240.0 / 24.0) '第一章 fenge divider'
                Assert-InsideContent $page $extra '第一章 fenge divider'
                $fengeW = $w
                $ch1Seen['fenge'] = $true
                if (-not $ch1Seen.ContainsKey('shotFenge')) { Shot 'n115-rich-06-fenge'; $ch1Seen['shotFenge'] = $true }
            }
            'epubImage_18_0' {
                Assert-Aspect $extra (480.0 / 280.0) '第一章 illustration 2'
                Assert-InsideContent $page $extra '第一章 illustration 2'
                $ch1Seen['illustration2'] = $true
                if (-not $ch1Seen.ContainsKey('shotIllustration2')) { Shot 'n115-rich-07-illustration-after'; $ch1Seen['shotIllustration2'] = $true }
            }
        }
    }
    if ($page.Paragraphs | Where-Object { $_.text -and $_.text.StartsWith('第二章') }) { $ch2Reached = $true; break }
    Turn-Right | Out-Null
}
if (-not $ch2Reached) { throw '第一章: never reached 第二章 文字的衣裳' }
foreach ($key in @('logo', 'illustration1', 'fenge', 'illustration2')) {
    if (-not $ch1Seen.ContainsKey($key)) { throw "第一章: extra '$key' was not rendered" }
}
Assert-ParagraphSet $ch1Text 22 '第一章'
Assert-Contains $ch1Text '第一章' '第一章'
Assert-Contains $ch1Text '清晨的书店' '第一章'
Assert-Contains $ch1Text '风铃在门边轻轻响了一声' '第一章'
Assert-Contains $ch1Text '像一枚不用夹的书签' '第一章'
Assert-Contains $ch1Text '像一面沉默的墙' '第一章'
if ($logoW -ge $illW * 0.6) { throw "第一章: logo ($logoW px) should be visibly smaller than the full-width illustration ($illW px)" }
if ([math]::Abs(($fengeW / $illW) - 0.5) -gt 0.1) { throw "第一章: divider width ($fengeW px) should be half of the illustration width ($illW px)" }
Write-Output "PASS 第一章: 22 paragraphs kept; logo ${logoW}px (small), illustration ${illW}px, half-width divider ${fengeW}px; screenshots n115-rich-03/05/06/07."

# ---------------------------------------------------------------- chapter 2
# 第二章 文字的衣裳: h3 heading, inline bold/italic/underline/strike, coloured
# and tinted spans, badge, note box, centred/right paragraphs, lede, blockquote,
# h4 heading, illustration at p10, hr at p11.
$ch2Text = @{}
$ch2Seen = @{}
$shotInline = $false
$shotIllustration = $false
$shotRule = $false
for ($step = 0; $step -lt 24; $step++) {
    $page = Read-Page
    Add-ParagraphText $ch2Text $page
    if (-not $shotInline) { Shot 'n115-rich-08-ch2-inline'; $shotInline = $true }
    foreach ($extra in $page.Extras) {
        switch ($extra.id) {
            'epubImage_10_0' {
                Assert-Aspect $extra (480.0 / 280.0) '第二章 illustration'
                Assert-InsideContent $page $extra '第二章 illustration'
                $ch2Seen['illustration'] = $true
                if (-not $shotIllustration) { Shot 'n115-rich-09-ch2-illustration'; $shotIllustration = $true }
            }
            'epubRule_11_0' {
                if ([double]$extra.bounds[2] -le [double]$extra.bounds[0]) { throw '第二章 rule has zero width' }
                Assert-InsideContent $page $extra '第二章 rule'
                $ch2Seen['rule'] = $true
                if (-not $shotRule) { Shot 'n115-rich-10-ch2-rule'; $shotRule = $true }
            }
        }
    }
    if ($ch2Seen.ContainsKey('illustration') -and $ch2Seen.ContainsKey('rule')) {
        $hasAllText = $true
        foreach ($needle in @('第二章 文字的衣裳', '加粗的强调', '斜体的旁白', '带下划线的注记', '划去的旧价签', '赭色的批注', '浅蓝色底纹的提示', '圆角小标签', '较小的附记', '居中的短句像一枚书签', '靠右的落款：山间书店', '这一段字号稍大', '引用的一段话', '带浅色底纹的整段说明', '小节标题：灯下的注记', '夜里整理书单时', '插图之后还有一段正文', '分隔线之后是收尾的一句')) {
            $joined = (@($ch2Text.Keys | ForEach-Object { $ch2Text[$_] }) -join '')
            if (-not $joined.Contains($needle)) { $hasAllText = $false }
        }
        if ($hasAllText -and $ch2Text.Keys.Count -ge 12) { break }
    }
    Turn-Right | Out-Null
}
if (-not $ch2Seen.ContainsKey('illustration')) { throw '第二章: illustration block (epubImage_10_*) was not rendered' }
if (-not $ch2Seen.ContainsKey('rule')) { throw '第二章: rule block (epubRule_11_*) was not rendered' }
if ($ch2Text.Keys.Count -lt 12) { throw "第二章: only $($ch2Text.Keys.Count) paragraph indices reached" }
if ($ch2Text.Keys.Count -gt 12) { throw "第二章: unexpected paragraph indices: $((@($ch2Text.Keys | Sort-Object { [int]$_ })) -join ',')" }
if (@($ch2Text.Keys | ForEach-Object { [int]$_ } | Where-Object { $_ -gt 11 }).Count -gt 0) { throw '第二章: paragraph index beyond 11' }
foreach ($needle in @('第二章 文字的衣裳', '加粗的强调', '斜体的旁白', '带下划线的注记', '划去的旧价签', '赭色的批注', '浅蓝色底纹的提示', '圆角小标签', '较小的附记', '居中的短句像一枚书签', '靠右的落款：山间书店', '这一段字号稍大', '引用的一段话', '带浅色底纹的整段说明', '小节标题：灯下的注记', '夜里整理书单时', '插图之后还有一段正文', '分隔线之后是收尾的一句')) {
    Assert-Contains $ch2Text $needle '第二章'
}
Write-Output 'PASS 第二章: 12 paragraphs kept with all inline/typographic text; illustration and rule present; screenshots n115-rich-08/09/10.'

$counter = Get-CounterText
Write-Output "PASS N115 EPUB rich-text regression: fixture '$title' ($bookId); page counter $counter; extras and paragraph integrity verified across 卷首 → 第一章 → 第二章."
Write-Output 'MANUAL visual checklist (inspect n115-rich-*.jpeg in the report folder):'
Write-Output '  01/02: intro heading centred warm-brown; intro paragraph centred; accent phrase blue; illustration visible; rule visible; note smaller with bold red-brown sample label.'
Write-Output '  03: logo small and centred above title; 第一章 white on red badge; subtitle red; both centred; body dark grey left aligned (no indent).'
Write-Output '  05/06/07: full-width illustration; half-width dashed-look divider centred; second illustration after paragraph 18.'
Write-Output '  08/09: 加粗的强调 dark red bold; 斜体的旁白 italic; 带下划线的注记 underlined; 划去的旧价签 struck; ochre, light-blue tint, red badge, small grey spans; centred/right lines; larger lede; brown quote; tinted note box; h4 heading; illustration after 夜里整理书单时.'
Write-Output '  10: final rule before 分隔线之后是收尾的一句.'
Write-Output '  Also tap through the whole book once and confirm no blank page, no missing text and no stale picture from another page.'
