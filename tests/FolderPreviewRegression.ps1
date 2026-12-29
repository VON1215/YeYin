param([string]$Device='127.0.0.1:5555', [string]$ReportDirectory=(Join-Path (Split-Path -Parent $PSScriptRoot) 'test-results'))
if ($env:YUETING_DISPOSABLE_EMULATOR -ne '1' -or $Device -notmatch '^(127\.0\.0\.1|localhost):\d+$') { throw 'Explicit disposable localhost emulator required; set YUETING_DISPOSABLE_EMULATOR=1.' }
New-Item -ItemType Directory -Path $ReportDirectory -Force | Out-Null

. (Join-Path $PSScriptRoot 'DeviceUi.ps1')
function Run-PreviewFixture([string]$Case) {
    & hdc -t $Device shell aa force-stop com.yueting.reader | Out-Null
    $result=(& hdc -t $Device shell aa test -b com.yueting.reader -m entry_test -s unittest OpenHarmonyTestRunner -s class "FolderUiFixture#$Case" -s timeout 30000 -w 50|Out-String)
    $result|Set-Content (Join-Path $ReportDirectory "$Case.log")
    if($result -notmatch 'Tests run: 1, Failure: 0, Error: 0, Pass: 1'){throw "Four-cover fixture failed: $Case"}
    & hdc -t $Device shell aa force-stop com.yueting.reader | Out-Null
    & hdc -t $Device shell aa start -a EntryAbility -b com.yueting.reader | Out-Null
}
try {
    & hdc -t $Device file send -b com.yueting.reader (Join-Path $PSScriptRoot 'fixtures\封面测试.epub') /data/storage/el2/base/files/thumbnail-fixture.epub | Out-Null
    Run-PreviewFixture 'prepareFourCoverFolder'
    $nodes=Get-UiNodes $Device
    $folder=$nodes|Where-Object id -like 'book_folder:*四书封面回归'|Select-Object -First 1
    if(-not $folder){throw 'Folder preview fixture missing'}
    $tiles=@(Expand-UiNodes $folder.children|Where-Object id -like 'folderPreview_*')
    if($tiles.Count -ne 4){throw 'Folder must show exactly four preview tiles'}
    foreach($tile in $tiles){if(-not (Expand-UiNodes $tile.children|Where-Object type -eq Image)){throw 'Preview is missing its actual cover image'}}
    if($tiles[0].bounds[1] -ne $tiles[1].bounds[1] -or $tiles[2].bounds[1] -ne $tiles[3].bounds[1] -or $tiles[0].bounds[1] -ge $tiles[2].bounds[1]){throw 'Previews are not in a two-by-two grid'}
    & hdc -t $Device shell snapshot_display -f /data/local/tmp/folder-four-fixed.jpeg | Out-Null
    & hdc -t $Device file recv /data/local/tmp/folder-four-fixed.jpeg (Join-Path $ReportDirectory 'folder-four-fixed.jpeg') | Out-Null
    Click-UiNode $Device $folder
    $nodes=Get-UiNodes $Device
    if(@($nodes|Where-Object id -like 'bookTitleFrame_*').Count -ne 5){throw 'Opening the preview folder did not show all five books'}
    Write-Output 'PASS: four actual cover previews in two rows, five books inside; EPUB and long-title TXT are present.'
} finally {Run-PreviewFixture 'cleanupFourCoverFolder'}
