param([string]$Device=$env:YUETING_TEST_DEVICE, [string]$ReportDirectory=(Join-Path (Split-Path -Parent $PSScriptRoot) 'test-results'))
if ($env:YUETING_DISPOSABLE_EMULATOR -ne '1' -or $Device -notmatch '^(127\.0\.0\.1|localhost):\d+$') { throw 'Explicit disposable localhost emulator required; set YUETING_DISPOSABLE_EMULATOR=1.' }
New-Item -ItemType Directory -Path $ReportDirectory -Force | Out-Null

. (Join-Path $PSScriptRoot 'DeviceUi.ps1')
$fixture=Join-Path $PSScriptRoot 'fixtures\封面测试.epub'
$id='epubCover_'+(Get-FileHash -LiteralPath $fixture -Algorithm SHA256).Hash.ToLowerInvariant()
function Run-CoverFixture([string]$Case) {
    & hdc -t $Device shell aa force-stop com.yueting.reader | Out-Null
    $result=(& hdc -t $Device shell aa test -b com.yueting.reader -m entry_test -s unittest OpenHarmonyTestRunner -s class "FolderUiFixture#$Case" -s timeout 30000 -w 50|Out-String)
    if($result -notmatch 'Tests run: 1, Failure: 0, Error: 0, Pass: 1'){throw "EPUB fixture failed: $Case"}
    & hdc -t $Device shell aa force-stop com.yueting.reader | Out-Null
    & hdc -t $Device shell aa start -a EntryAbility -b com.yueting.reader | Out-Null
}
try {
    & hdc -t $Device file send -b com.yueting.reader $fixture /data/storage/el2/base/files/thumbnail-fixture.epub | Out-Null
    Run-CoverFixture 'prepareEpubCoverFolder'
    foreach($cycle in 1..5) {
        $folder=Get-UiNodes $Device|Where-Object id -like 'book_folder:*epub-cover-ui-regression'|Select-Object -First 1
        Click-UiNode $Device $folder
        $deadline=[DateTime]::UtcNow.AddSeconds(10)
        do {$cover=Get-RawUiAttributes $Device $id}while(-not $cover -and [DateTime]::UtcNow -lt $deadline)
        if(-not $cover -or $cover.visible -ne 'true' -or [double]$cover.opacity -ne 1){throw "EPUB image is missing or transparent on cycle $cycle"}
        foreach($sample in 1..3) {
            $observed=Get-RawUiAttributes $Device $id
            if($observed.hashcode -ne $cover.hashcode){throw "Background synchronization rebuilt the EPUB image on cycle $cycle"}
        }
        & hdc -t $Device shell snapshot_display -f /data/local/tmp/epub-cover-fixed.jpeg | Out-Null
        & hdc -t $Device file recv /data/local/tmp/epub-cover-fixed.jpeg (Join-Path $ReportDirectory "epub-cover-cycle-$cycle.jpeg") | Out-Null
        & hdc -t $Device shell uitest uiInput keyEvent Back | Out-Null
        Write-Output "PASS: cycle $cycle image visible, opaque, and unchanged during background synchronization."
    }
} finally { Run-CoverFixture 'cleanupEpubCoverFolder' }
