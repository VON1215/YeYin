param([string]$Device='127.0.0.1:5555',[string]$ReportDirectory=(Join-Path (Split-Path -Parent $PSScriptRoot) 'test-results'))
if ($env:YUETING_DISPOSABLE_EMULATOR -ne '1' -or $Device -notmatch '^(127\.0\.0\.1|localhost):\d+$') { throw 'Explicit disposable localhost emulator required; set YUETING_DISPOSABLE_EMULATOR=1.' }
New-Item -ItemType Directory -Path $ReportDirectory -Force | Out-Null

. (Join-Path $PSScriptRoot 'DeviceUi.ps1')
if(-not (Test-Path -LiteralPath $ReportDirectory)){New-Item -ItemType Directory -Force -Path $ReportDirectory|Out-Null}

# R2 shelf polish device regression (N85 / N86 / N102).
# Run after installing the branch build and preparing the N50 fixture:
#   powershell -NoProfile -ExecutionPolicy Bypass -File tests\R2ShelfPolishRegression.ps1
# The script is ASCII-only for Windows PowerShell decoding. Fixture data is created
# and removed by ShelfBatchFixture; a failed run still tries to clean it up.
# Device-manual checks that cannot be asserted from a static UI dump:
#   - the 320ms folder exit/enter fade + slide reads as one motion (no jump/flicker)
#   - pressing a book during the transition does not open the reader
#   - with narration active, tapping the circle pauses and resumes instead of
#     navigating away (the idle tap -> Player path is asserted below)

$FixtureCases=@(
    'ShelfBatchFixture#prepareShelfBatchFixture',
    'ShelfBatchFixture#cleanupShelfBatchFixture'
)
$script:Scale=0.0

function Fixture([string]$Case) {
    $target="ShelfBatchFixture#$Case"
    if($FixtureCases -notcontains $target){throw "Unknown ShelfBatchFixture case: $Case"}
    & hdc -t $Device shell aa force-stop com.yueting.reader|Out-Null
    $result=(& hdc -t $Device shell aa test -b com.yueting.reader -m entry_test -s unittest OpenHarmonyTestRunner -s class $target -s timeout 30000 -w 50|Out-String)
    $result|Set-Content (Join-Path $ReportDirectory "$Case.log")
    if($result -notmatch 'Tests run: 1, Failure: 0, Error: 0, Pass: 1'){throw "Fixture failed: $Case"}
    & hdc -t $Device shell aa force-stop com.yueting.reader|Out-Null
    & hdc -t $Device shell aa start -a EntryAbility -b com.yueting.reader|Out-Null
    Wait-UiNode $Device shelfMenu|Out-Null
}
function Snapshot([string]$Name) {
    & hdc -t $Device shell snapshot_display -f "/data/local/tmp/$Name.jpeg"|Out-Null
    & hdc -t $Device file recv "/data/local/tmp/$Name.jpeg" (Join-Path $ReportDirectory "$Name.jpeg")|Out-Null
}
function Invoke-Back {
    & hdc -t $Device shell uitest uiInput keyEvent Back|Out-Null
    Start-Sleep -Milliseconds 650
}
function Get-PxWidth($Node) { return ([double]$Node.bounds[2] - [double]$Node.bounds[0]) }
function Get-PxHeight($Node) { return ([double]$Node.bounds[3] - [double]$Node.bounds[1]) }
function Get-CenterX($Node) { return (([double]$Node.bounds[0] + [double]$Node.bounds[2]) / 2.0) }
function Get-CenterY($Node) { return (([double]$Node.bounds[1] + [double]$Node.bounds[3]) / 2.0) }
function Initialize-Scale {
    $menu=Wait-UiNode $Device 'shelfMenu' 10
    $width=Get-PxWidth $menu
    if($width -le 0){throw 'shelfMenu has no measurable width'}
    $script:Scale=$width/44.0
    if($script:Scale -lt 1.0 -or $script:Scale -gt 6.0){throw ('Unexpected density scale {0:N3}' -f $script:Scale)}
    Write-Output ('METRICS shelfMenu={0:N0}px scale={1:N3}px/vp' -f $width,$script:Scale)
}
function Assert-CircleVp($Node,[string]$Label,[double]$Expected=52.0) {
    $w=(Get-PxWidth $Node)/$script:Scale
    $h=(Get-PxHeight $Node)/$script:Scale
    if([math]::Abs($w-$Expected) -gt 2.0){throw ('{0}: width {1:N1}vp, expected {2:N1}vp +/-2' -f $Label,$w,$Expected)}
    if([math]::Abs($h-$Expected) -gt 2.0){throw ('{0}: height {1:N1}vp, expected {2:N1}vp +/-2' -f $Label,$h,$Expected)}
    if([math]::Abs($w-$h) -gt 1.5){throw ('{0}: not round, {1:N1}vp x {2:N1}vp' -f $Label,$w,$h)}
    if($w -lt 44.0 -or $h -lt 44.0){throw ('{0}: below the 44vp touch minimum: {1:N1}vp x {2:N1}vp' -f $Label,$w,$h)}
    Write-Output ('PASS  {0}: {1:N1}vp x {2:N1}vp >= 44vp, square/circle' -f $Label,$w,$h)
}
function Test-Inside($Child,$Parent,[double]$SlackPx=3.0) {
    $cb=@([double]$Child.bounds[0],[double]$Child.bounds[1],[double]$Child.bounds[2],[double]$Child.bounds[3])
    $pb=@([double]$Parent.bounds[0],[double]$Parent.bounds[1],[double]$Parent.bounds[2],[double]$Parent.bounds[3])
    return ($cb[0] -ge ($pb[0]-$SlackPx) -and $cb[1] -ge ($pb[1]-$SlackPx) -and $cb[2] -le ($pb[2]+$SlackPx) -and $cb[3] -le ($pb[3]+$SlackPx))
}
function Wait-NodeGone([string]$Id,[int]$Seconds=12) {
    $deadline=[DateTime]::UtcNow.AddSeconds($Seconds)
    do {
        try {$node=Get-UiNodes $Device|Where-Object id -eq $Id|Select-Object -First 1;if(-not $node){return}}catch{}
        Start-Sleep -Milliseconds 200
    }while([DateTime]::UtcNow -lt $deadline)
    throw "UI target did not disappear: $Id"
}
function Find-BookCard([string]$Title,[int]$Seconds=15) {
    $deadline=[DateTime]::UtcNow.AddSeconds($Seconds)
    do {
        try {
            $titleNode=Get-UiNodes $Device|Where-Object {$_.id -like 'bookTitle_*' -and [string]$_.text -eq $Title}|Select-Object -First 1
            if($titleNode){
                $cardId='book_'+([string]$titleNode.id).Substring(10)
                $card=Get-UiNodes $Device|Where-Object id -eq $cardId|Select-Object -First 1
                if($card){return $card}
            }
        }catch{}
        Start-Sleep -Milliseconds 200
    }while([DateTime]::UtcNow -lt $deadline)
    throw "Book card not found: $Title"
}
function Get-TxtCoverNodesInside($Container) {
    return @(Get-UiNodes $Device|Where-Object {$_.id -like 'txtCover_*' -and (Test-Inside $_ $Container)})
}
function Assert-FolderPreviewLight($Folder,[string]$Stage) {
    $covers=@(Get-TxtCoverNodesInside $Folder)
    if($covers.Count -ne 2){throw ("{0}: expected 2 light TXT preview covers inside the folder card, found {1}" -f $Stage,$covers.Count)}
    foreach($cover in $covers){
        $w=(Get-PxWidth $cover)/$script:Scale
        if($w -lt 18.0 -or $w -gt 46.0){throw ('{0}: preview cover width {1:N1}vp is outside the 2x2 mini slot range' -f $Stage,$w)}
    }
    $fallback=@(Get-UiNodes $Device|Where-Object {$_.id -like 'folderImage_*' -and (Test-Inside $_ $Folder)})
    if($fallback.Count -gt 0){throw ("{0}: found {1} old blue/real fallback preview images for coverless TXT" -f $Stage,$fallback.Count)}
    Write-Output ("PASS  {0}: 2 light TXT preview covers in the folder card, no blue fallback" -f $Stage)
}

try {
    Fixture 'prepareShelfBatchFixture'
    Wait-UiNode $Device 'shelfMenu' 12|Out-Null
    Initialize-Scale

    # N116: the shelf keeps only the recent-reading circle; the Reader listening
    # card is the single entry to current-book listening controls and Player.
    $dock=Wait-UiNode $Device 'shelfReadingDock' 12
    $recent=Wait-UiNode $Device 'shelfRecentReading' 8
    $menu=Wait-UiNode $Device 'shelfMenu' 8
    $all=Get-UiNodes $Device
    foreach($old in @('shelfPlayerCard','shelfPlayerToggle','shelfPlayerTitle','shelfPlayerStatus')){
        if($all|Where-Object id -eq $old){throw "N102: old text node still exists: $old"}
    }
    Assert-CircleVp $recent 'shelfRecentReading'
    if([math]::Abs([double]$recent.bounds[2]-[double]$menu.bounds[2]) -gt (3.0*$script:Scale)){throw 'dock circles are not aligned to the right page gutter'}
    if((Get-PxHeight $dock) -gt (70.0*$script:Scale)){throw 'N116 dock still reserves a second listening circle row'}
    Write-Output 'PASS  N116 dock: one 52vp recent-reading circle at the right gutter, no shelf listening nodes'
    Snapshot 'r2shelf-dock-circular'

    # N134: Recent reading -> Reader idle listen circle -> Player.
    & devecocli ui click --device $Device --id shelfRecentReading|Out-Null
    Wait-UiNode $Device 'readerFloatingListen' 12|Out-Null
    Show-ReaderChrome $Device
    # Idle Reader shows only the floating listen circle and no stop X.
    $idleReader=Get-UiNodes $Device
    if($idleReader|Where-Object id -eq 'readerFloatingStop'){throw 'N134 idle Reader unexpectedly shows the stop X'}
    foreach($old in @('readerFloatingToggle','readerFloatingOpenPlayer','readerFloatingMeta')){
        if($idleReader|Where-Object id -eq $old){throw "Retired Reader listening-card node is still visible: $old"}
    }
    Snapshot 'r2shelf-reader-listen-circle'
    Click-UiNode $Device (Wait-UiNode $Device 'readerFloatingListen' 8)
    Wait-UiNode $Device 'playerPage' 12|Out-Null
    Wait-UiNode $Device 'playerSentenceList' 15|Out-Null
    Snapshot 'r2shelf-player-tap'
    Write-Output 'PASS  N134: recent reading opens Reader with the floating listen circle; tapping it starts narration and opens Player'
    Invoke-Back
    Wait-UiNode $Device 'readerTapSurface' 12|Out-Null
    Show-ReaderChrome $Device
    Wait-UiNode $Device 'readerFloatingListen' 12|Out-Null
    $stopAfterPlayer=Get-UiNodes $Device|Where-Object id -eq readerFloatingStop|Select-Object -First 1
    if($stopAfterPlayer){ Click-UiNode $Device $stopAfterPlayer; Start-Sleep -Milliseconds 600 }
    Invoke-Back
    Wait-UiNode $Device 'shelfReadingDock' 12|Out-Null

    # N86: collapsed folder previews use the same light TxtCover as opened books.
    # The shelf now holds more books than one viewport; search brings the fixture
    # folder into view without changing its card or preview rendering.
    & devecocli ui click --device $Device --id shelfSearch|Out-Null
    Wait-UiNode $Device 'shelfQuery' 8|Out-Null
    & devecocli ui click --device $Device --id shelfQuery|Out-Null
    & devecocli ui text --device $Device 'N50-Folder'|Out-Null
    Start-Sleep -Milliseconds 1200
    & hdc -t $Device shell uitest uiInput keyEvent Back|Out-Null
    Start-Sleep -Milliseconds 500
    $folder=Find-BookCard 'N50-Folder' 15
    Snapshot 'r2shelf-folder-collapsed'
    Assert-FolderPreviewLight $folder 'collapsed'
    Write-Output 'PASS  N86 collapsed snapshot captured (r2shelf-folder-collapsed.jpeg)'

    # N85: opening a folder fades/slides out then in, landing on the real books.
    Click-UiNode $Device $folder|Out-Null
    Wait-UiNode $Device 'shelfBack' 12|Out-Null
    $openDeadline=[DateTime]::UtcNow.AddSeconds(12)
    do {
        $opened=@(Get-UiNodes $Device|Where-Object {$_.id -like 'txtCover_*'})
        $light=@($opened|Where-Object {((Get-PxWidth $_)/$script:Scale) -ge 60.0})
        if($light.Count -ge 2){break}
        Start-Sleep -Milliseconds 150
    }while([DateTime]::UtcNow -lt $openDeadline)
    if($light.Count -lt 2){throw ('N86 opened folder: expected 2 large light TXT covers, found {0} (all txtCover nodes {1})' -f $light.Count,$opened.Count)}
    Snapshot 'r2shelf-folder-open'
    Write-Output 'PASS  N86 open folder: 2 large light TXT covers match the preview treatment'

    # Return: the folder page leaves, root shelf re-enters and the preview still matches.
    $back=Wait-UiNode $Device 'shelfBack' 8
    Click-UiNode $Device $back|Out-Null
    Wait-NodeGone 'shelfBack' 12
    $folder=Find-BookCard 'N50-Folder' 15
    Snapshot 'r2shelf-folder-returned'
    Assert-FolderPreviewLight $folder 'returned'
    # The folder was located through the search view; dismiss it to confirm the
    # root shelf and its recent-reading dock are restored underneath.
    & devecocli ui click --device $Device --id shelfSearch|Out-Null
    Wait-UiNode $Device 'shelfReadingDock' 10|Out-Null
    Write-Output 'PASS  N85: folder return lands on the root shelf and restores the preview'
    Write-Output 'R2_SHELF_POLISH_PASS dock=N102 previews=N86 transition=N85'
}
finally {
    try {
        Fixture 'cleanupShelfBatchFixture'
        Write-Output 'PASS  fixture cleaned up'
    } catch {
        Write-Warning ("Fixture cleanup failed: {0}" -f $_.Exception.Message)
    }
}
