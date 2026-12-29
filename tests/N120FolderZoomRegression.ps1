param([string]$Device='127.0.0.1:5555', [string]$ReportDirectory=(Join-Path (Split-Path -Parent $PSScriptRoot) 'test-results'))
if ($env:YUETING_DISPOSABLE_EMULATOR -ne '1' -or $Device -notmatch '^(127\.0\.0\.1|localhost):\d+$') { throw 'Explicit disposable localhost emulator required; set YUETING_DISPOSABLE_EMULATOR=1.' }
New-Item -ItemType Directory -Path $ReportDirectory -Force | Out-Null

. (Join-Path $PSScriptRoot 'DeviceUi.ps1')

# N120: opening a folder must expand from the tapped folder card (no blank fade).
# The layout dump can prove the folder opens/returns and keeps its books; the
# zoom itself needs a visual check (screen recording or screenshots during the
# 260ms transition), because devecocli observes only settled frames.
function Run-ZoomFixture([string]$Case) {
    & hdc -t $Device shell aa force-stop com.yueting.reader | Out-Null
    $result = (& hdc -t $Device shell aa test -b com.yueting.reader -m entry_test -s unittest OpenHarmonyTestRunner -s class "FolderUiFixture#$Case" -s timeout 30000 -w 50 | Out-String)
    $result | Set-Content (Join-Path $ReportDirectory "$Case.log")
    if ($result -notmatch 'Tests run: 1, Failure: 0, Error: 0, Pass: 1') { throw "Four-cover fixture failed: $Case" }
    & hdc -t $Device shell aa force-stop com.yueting.reader | Out-Null
    & hdc -t $Device shell aa start -a EntryAbility -b com.yueting.reader | Out-Null
}

function Wait-FolderEntry([int]$Seconds = 15) {
    $deadline = [DateTime]::UtcNow.AddSeconds($Seconds)
    do {
        try {
            $node = Get-UiNodes $Device | Where-Object id -like 'book_folder:*四书封面回归' | Select-Object -First 1
            if ($node) { return $node }
        } catch {}
        Start-Sleep -Milliseconds 250
    } while ([DateTime]::UtcNow -lt $deadline)
    throw 'The four-cover folder fixture entry did not appear'
}

function Wait-FolderBooks([int]$Seconds = 12) {
    $deadline = [DateTime]::UtcNow.AddSeconds($Seconds)
    do {
        try {
            $count = @(Get-UiNodes $Device | Where-Object id -like 'bookTitleFrame_*').Count
            if ($count -eq 5) { return }
        } catch {}
        Start-Sleep -Milliseconds 150
    } while ([DateTime]::UtcNow -lt $deadline)
    throw 'Folder contents did not settle to five books after the zoom'
}

try {
    & hdc -t $Device file send -b com.yueting.reader (Join-Path $PSScriptRoot 'fixtures\封面测试.epub') /data/storage/el2/base/files/thumbnail-fixture.epub | Out-Null
    Run-ZoomFixture 'prepareFourCoverFolder'
    $folder = Wait-FolderEntry
    Click-UiNode $Device $folder
    Wait-FolderBooks
    & hdc -t $Device shell snapshot_display -f /data/local/tmp/n120-folder-zoom-open.jpeg | Out-Null
    & hdc -t $Device file recv /data/local/tmp/n120-folder-zoom-open.jpeg (Join-Path $ReportDirectory 'n120-folder-zoom-open.jpeg') | Out-Null

    $back = Wait-UiNode $Device 'shelfBack' 10
    Click-UiNode $Device $back
    Wait-FolderEntry | Out-Null
    & hdc -t $Device shell snapshot_display -f /data/local/tmp/n120-folder-zoom-returned.jpeg | Out-Null
    & hdc -t $Device file recv /data/local/tmp/n120-folder-zoom-returned.jpeg (Join-Path $ReportDirectory 'n120-folder-zoom-returned.jpeg') | Out-Null

    Write-Output 'PASS: folder opened with all five books after the zoom, shelfBack returned to the shelf with its folder entry intact. Visually verify the zoom origin and absence of a blank frame on a screen recording.'
} finally {
    Run-ZoomFixture 'cleanupFourCoverFolder'
}
