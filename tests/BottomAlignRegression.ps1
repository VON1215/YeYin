param([string]$Device='127.0.0.1:5555',[string]$ReportDirectory=(Join-Path (Split-Path -Parent $PSScriptRoot) 'test-results'))
if ($env:YUETING_DISPOSABLE_EMULATOR -ne '1' -or $Device -notmatch '^(127\.0\.0\.1|localhost):\d+$') { throw 'Explicit disposable localhost emulator required; set YUETING_DISPOSABLE_EMULATOR=1.' }
New-Item -ItemType Directory -Path $ReportDirectory -Force | Out-Null

. (Join-Path $PSScriptRoot 'AudioSessionUi.ps1')
function Nodes { Get-UiNodes $Device }
function HasStylePanel { @(Nodes|Where-Object id -eq readingStyleClose).Count -gt 0 }
function Read-Toggle { [string](Get-RawUiAttributes $Device readingBottomAlign).checked -eq 'true' }
function Open-Style {
    if(HasStylePanel){return}
    $nodes=Nodes
    $style=$nodes|Where-Object id -eq readerStyle|Select-Object -First 1
    if(-not $style){Invoke-ReadingTap $Device Center; Start-Sleep -Milliseconds 500; $nodes=Nodes; $style=$nodes|Where-Object id -eq readerStyle|Select-Object -First 1}
    if(-not $style){throw 'Reader style button is not visible'}
    Click-UiNode $Device $style
    Start-Sleep -Milliseconds 950
    if(-not (HasStylePanel)){Click-UiNode $Device $style; Start-Sleep -Milliseconds 1100}
    if(-not (HasStylePanel)){throw 'Reader style panel did not open'}
}
function Close-Style {
    if(HasStylePanel){& devecocli ui click --device $Device --id readingStyleClose|Out-Null; Start-Sleep -Milliseconds 800}
}
function Set-Align([bool]$Enabled) {
    Open-Style
    if((Read-Toggle) -ne $Enabled){& devecocli ui click --device $Device --id readingBottomAlign|Out-Null; Start-Sleep -Milliseconds 800}
    if((Read-Toggle) -ne $Enabled){throw "Bottom-align toggle did not become $Enabled"}
    Close-Style
}
function Snapshot {
    $nodes=Nodes
    $surface=$nodes|Where-Object id -eq readerTapSurface|Select-Object -First 1
    $counter=$nodes|Where-Object id -eq readerPageCounter|Select-Object -First 1
    if(-not $surface -or -not $counter){throw 'Reader surface or page counter missing'}
    $paragraphs=@($nodes|Where-Object {$_.id -match '^paragraph_[0-9]+_0$'}|Sort-Object {[int](($_.id -split '_')[1])}|ForEach-Object {
        [pscustomobject]@{Id=$_.id;Top=[int]$_.bounds[1];Bottom=[int]$_.bounds[3];Text=[string]$_.text}
    })
    if($paragraphs.Count -lt 2){throw 'Expected a paginated chapter page'}
    [pscustomobject]@{Counter=[string]$counter.text;SurfaceTop=[int]$surface.bounds[1];SurfaceBottom=[int]$surface.bounds[3];Paragraphs=$paragraphs}
}
function Assert-Same($Actual,$Expected,[string]$Label) {
    Assert-Content $Actual $Expected $Label
    for($i=0;$i -lt $Expected.Paragraphs.Count;$i++){
        if($Actual.Paragraphs[$i].Top -ne $Expected.Paragraphs[$i].Top -or $Actual.Paragraphs[$i].Bottom -ne $Expected.Paragraphs[$i].Bottom){throw "$Label paragraph $i geometry changed"}
    }
}
function Assert-Content($Actual,$Expected,[string]$Label) {
    if($Actual.Counter -ne $Expected.Counter){throw "$Label page counter changed: $($Expected.Counter) -> $($Actual.Counter)"}
    if($Actual.Paragraphs.Count -ne $Expected.Paragraphs.Count){throw "$Label paragraph count changed"}
    for($i=0;$i -lt $Expected.Paragraphs.Count;$i++){
        if($Actual.Paragraphs[$i].Text -cne $Expected.Paragraphs[$i].Text){throw "$Label paragraph $i text changed"}
    }
}
function Restart-Reader {
    & hdc -t $Device shell aa force-stop com.yueting.reader|Out-Null
    Start-Sleep -Milliseconds 400
    & hdc -t $Device shell aa start -a EntryAbility -b com.yueting.reader|Out-Null
    Start-Sleep -Seconds 3
    $nodes=Nodes
    if(-not ($nodes|Where-Object id -eq readerTapSurface)){
        $book=$nodes|Where-Object id -like 'recentBook_*'|Select-Object -First 1
        if(-not $book){throw 'No recent book after restart'}
        Click-UiNode $Device $book
        Start-Sleep -Seconds 3
    }
}
function Save-Screenshot([string]$Name) {
    & hdc -t $Device shell snapshot_display -f "/data/local/tmp/$Name.jpeg"|Out-Null
    & hdc -t $Device file recv "/data/local/tmp/$Name.jpeg" (Join-Path $ReportDirectory "$Name.jpeg")|Out-Null
}

# Use a long public fixture with a full chapter page; short fixture pages may
# be intentionally kept top-aligned when they are the final page of a chapter.
& hdc -t $Device shell aa force-stop com.yueting.reader | Out-Null
Start-Sleep -Milliseconds 700
& hdc -t $Device shell aa start -a EntryAbility -b com.yueting.reader | Out-Null
$null=Wait-UiNode $Device 'shelfSearch' 15
$null=Open-FixtureBook $Device 'punctuation-layout' 0
Start-Sleep -Seconds 2
Open-Style
$initialOn=Read-Toggle
Set-Align $false
$baseline=Snapshot
if($baseline.Counter -notmatch '^\d+ / \d+$'){throw 'Page count is not a whole-book numeric counter'}
Set-Align $true
$aligned=Snapshot
Assert-Content $aligned $baseline 'After enabling'
$headingBefore=$baseline.Paragraphs[0];$headingAfter=$aligned.Paragraphs[0]
if($headingBefore.Top -ne $headingAfter.Top -or $headingBefore.Bottom -ne $headingAfter.Bottom){throw 'First row moved while bottom-aligning'}
$oldLast=$baseline.Paragraphs[-1];$newLast=$aligned.Paragraphs[-1]
if($newLast.Top -le $oldLast.Top -or $newLast.Bottom -le $oldLast.Bottom){throw 'Following rows did not spread downward'}
if($newLast.Bottom -gt $aligned.SurfaceBottom){throw 'Bottom-aligned text overflows into footer'}
$gapPixels=$aligned.SurfaceBottom-$newLast.Bottom
if($gapPixels -lt 1 -or $gapPixels -gt 100){throw "Last measured row is not at the bottom safe edge (gap $gapPixels px)"}
for($i=1;$i -lt $aligned.Paragraphs.Count;$i++){
    if($aligned.Paragraphs[$i].Top -le $aligned.Paragraphs[$i-1].Top -or $aligned.Paragraphs[$i].Top -lt $aligned.Paragraphs[$i-1].Bottom){throw "Paragraph $i overlaps the preceding paragraph"}
}
$firstTextTopShift=$aligned.Paragraphs[1].Top-$baseline.Paragraphs[1].Top
if($firstTextTopShift -le 0 -or $firstTextTopShift -ge 40){throw "Unexpected first paragraph shift: $firstTextTopShift px"}
if(@(Nodes|Where-Object id -eq readerStyle).Count -gt 0){Invoke-ReadingTap $Device Center; Start-Sleep -Milliseconds 450}
Save-Screenshot 'n37-aligned-light'

Restart-Reader
$afterRestart=Snapshot
Assert-Same $afterRestart $aligned 'Cold restart with bottom alignment'
Set-Align $false
$restored=Snapshot
Assert-Same $restored $baseline 'After disabling'
Restart-Reader
$offRestart=Snapshot
Assert-Same $offRestart $baseline 'Cold restart with top alignment'
if($initialOn){Set-Align $true}
Write-Output "PASS: $($baseline.Paragraphs.Count) paragraphs unchanged; first row fixed; last row reaches bottom safe edge (gap $gapPixels px); page counter $($baseline.Counter); top/bottom settings survive cold restart; initial state restored ($initialOn)."
