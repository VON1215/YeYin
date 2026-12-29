param(
    [Parameter(Mandatory=$true)]
    [ValidateSet('e9e320b0aaf5dbaa730d85891141e2764ebeec85a22191df97748c6003886e50')]
    [string]$OriginalEpubFixtureId,
    [Parameter(Mandatory=$true)][switch]$IsolatedTestProfile,
    [string]$Device='127.0.0.1:5555'
)
if ($env:YUETING_DISPOSABLE_EMULATOR -ne '1' -or $Device -notmatch '^(127\.0\.0\.1|localhost):\d+$') { throw 'Explicit disposable localhost emulator required; set YUETING_DISPOSABLE_EMULATOR=1.' }

$ErrorActionPreference='Stop'
# Only the coordinator's already-imported original fixture. Never run against
# a physical phone or a daily profile. No import, account, settings or delete.
if(-not $IsolatedTestProfile -or $Device -notmatch '^(127\.0\.0\.1|localhost):\d+$'){
    throw 'Use the isolated local Round3 simulator.'
}
. (Join-Path $PSScriptRoot 'Round3DeviceUi.ps1')
function Click([string]$Id){Click-UiNode $Device (Wait-UiNode $Device $Id) | Out-Null}
function Find-Paragraph([string]$Prefix){
    Get-UiNodes $Device | Where-Object { $_.id -like 'paragraph_*' -and $_.text.StartsWith($Prefix) } | Select-Object -First 1
}
function Wait-Paragraph([string]$Prefix,[int]$Seconds=10){
    $limit=[DateTime]::UtcNow.AddSeconds($Seconds)
    do {
        $p=Find-Paragraph $Prefix
        if($p){return $p}
        Start-Sleep -Milliseconds 140
    }while([DateTime]::UtcNow -lt $limit)
    throw 'Expected original fixture paragraph not visible.'
}
function Wait-Controls([bool]$Visible){
    $limit=[DateTime]::UtcNow.AddSeconds(5)
    do{
        $bar=Get-RawUiAttributes $Device readerTopToolbar
        if($bar -and $bar.opacity -ne '' -and (([double]$bar.opacity -ge .5) -eq $Visible)){return}
        Start-Sleep -Milliseconds 100
    }while([DateTime]::UtcNow -lt $limit)
    throw "Reader controls did not change to visible=$Visible after the test tap."
}
function Tap-GlyphLine($Node,[bool]$Link){
    if(-not $Node){throw 'Missing original fixture text target.'}
    $w=$Node.bounds[2]-$Node.bounds[0];$h=$Node.bounds[3]-$Node.bounds[1]
    if($w -lt 10 -or $h -lt 10){throw 'Original fixture text target is not laid out.'}
    # Both text rows fill the reading width, but the link itself is just
    # five left-aligned glyphs. Never click the middle of its empty row:
    # that would test the parent reader tap handler rather than this link.
    $x=if($Link){[int]($Node.bounds[0]+[Math]::Min(20,[Math]::Max(5,$w*.045)))}else{[int](($Node.bounds[0]+$Node.bounds[2])/2)}
    $y=if($Link){[int]($Node.bounds[1]+$h*.35)}else{[int]($Node.bounds[1]+[Math]::Min(24,[Math]::Max(5,$h*.25)))}
    & hdc -t $Device shell uitest uiInput click $x $y | Out-Null
}

# The app must start at the disposable emulator's shelf.
Wait-UiNode $Device shelfMenu | Out-Null
Click ('book_'+$OriginalEpubFixtureId)
Wait-UiNode $Device readerTapSurface | Out-Null
Set-ReaderChrome $Device $true
Click readerCatalog
Wait-UiNode $Device directoryDrawer | Out-Null
Click tocChapter_toc_0
Wait-Paragraph 'R3DOT-20261226-UI-FIXTURE-V1' | Out-Null

# Check normal EPUB text still drives the reader's central tap control.
Set-ReaderChrome $Device $false
$ordinary=Wait-Paragraph 'R3DOT-20261226-UI-FIXTURE-V1'
Tap-GlyphLine $ordinary $false
Wait-Controls $true
Set-ReaderChrome $Device $false
Write-Output 'PASS: ordinary EPUB text center tap opens reader controls exactly as normal.'

# At unusual font sizes the link can be on the next page of chapter one.
# Search up to a small bound by normal page-turn gestures; never select another book.
$link=Find-Paragraph '跳到第二章'
for($i=0; -not $link -and $i -lt 4; $i++){
    if(Find-Paragraph '第二章 竹桥'){throw 'First chapter link was skipped by normal page turning.'}
    Invoke-ReadingTap $Device Right | Out-Null
    Start-Sleep -Milliseconds 450
    $link=Find-Paragraph '跳到第二章'
}
if(-not $link){throw 'Original fixture chapter-one link was not visible.'}
if($link.text -ne '跳到第二章'){throw 'Link target does not match the five known original glyphs.'}
# Reader exposes an ID only for actionable link spans. Use that ID when
# the device accessibility tree exposes useful glyph bounds. Some ArkUI
# versions give Span no size, so the exact known five-glyph paragraph is
# a safe fallback, not a click on the center of its empty full-width row.
$spanId='epubLink_'+$link.id.Substring('paragraph_'.Length)+'_0'
$span=Get-RawUiAttributes $Device $spanId
if($span -and ($span.bounds[2]-$span.bounds[0]) -ge 10 -and ($span.bounds[3]-$span.bounds[1]) -ge 10 -and
    ($span.bounds[2]-$span.bounds[0]) -lt (($link.bounds[2]-$link.bounds[0])*.7)){
    Click-UiNode $Device $span | Out-Null
    Write-Output 'Clicked the identified actionable inline Span.'
}else{
    Tap-GlyphLine $link $true
    Write-Output 'Span glyph bounds were unavailable; clicked the known left-aligned link text inside its paragraph.'
}
Wait-Paragraph '第二章 竹桥' | Out-Null
Wait-Paragraph '竹桥下的水' | Out-Null
Wait-Controls $false
if(Find-Paragraph '第三章 夜归'){throw 'Link tap also advanced the parent reader.'}
Write-Output 'PASS: original chapter-one inline link reaches chapter two, its opening text is visible, and the toolbar does not open.'

& hdc -t $Device shell uitest uiInput keyEvent Back | Out-Null
Wait-UiNode $Device shelfMenu | Out-Null
Write-Output 'Returned to shelf. Only disposable original fixture reading position changed.'