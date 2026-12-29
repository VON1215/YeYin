param([string]$Device='127.0.0.1:5555')
if ($env:YUETING_DISPOSABLE_EMULATOR -ne '1' -or $Device -notmatch '^(127\.0\.0\.1|localhost):\d+$') { throw 'Explicit disposable localhost emulator required; set YUETING_DISPOSABLE_EMULATOR=1.' }

. (Join-Path $PSScriptRoot 'DeviceUi.ps1')
& (Join-Path $PSScriptRoot 'ReaderRegression.ps1') -Device $Device
Show-ReaderChrome $Device
function Open-ReadingPreferences {
    Show-ReaderChrome $Device
    & devecocli ui click --device $Device --id readerMore
    $null = Wait-UiNode $Device 'readerBookSettings' 8
    & devecocli ui click --device $Device --id readerBookSettings
    $null = Wait-UiNode $Device 'pageMotionEntry' 10
    Start-Sleep -Milliseconds 300
}
function Wait-Counter([string]$Expected, [int]$Seconds = 5) {
    $deadline = [DateTime]::UtcNow.AddSeconds($Seconds)
    do {
        $node = @(Get-UiNodes $Device) | Where-Object id -eq 'readerPageCounter' | Select-Object -First 1
        if ($node -and [string]$node.text -eq $Expected) { return }
        Start-Sleep -Milliseconds 100
    } while ([DateTime]::UtcNow -lt $deadline)
    throw "Reader page counter was '$($node.text)', expected '$Expected'"
}
Open-ReadingPreferences
# The animation choices now live on a dedicated page, never inside the settings page.
if (@(Get-UiNodes $Device) | Where-Object id -eq 'pageAnimation_cover') {
    throw 'Page animation choices should live on a separate page'
}
foreach ($motion in @('cover','curl','slide','fade','none')) {
    Click-UiNode $Device (Wait-UiNode $Device 'pageMotionEntry' 8) | Out-Null
    $null = Wait-UiNode $Device 'pageMotionPanel' 8
    $null = Wait-UiNode $Device ('pageAnimation_' + $motion) 5
    & devecocli ui click --device $Device --id ('pageAnimation_' + $motion)
    Start-Sleep -Milliseconds 120
    Click-UiNode $Device (Wait-UiNode $Device 'pageMotionConfirm' 5) | Out-Null
    $null = Wait-UiNode $Device 'pageMotionEntry' 8
    & devecocli ui click --device $Device --id pageBack
    $null = Wait-UiNode $Device 'readerTapSurface' 10
    Start-Sleep -Milliseconds 320
    Invoke-ReadingTap $Device Left
    Wait-Counter '1 / 2'
    Invoke-ReadingTap $Device Right
    Wait-Counter '2 / 2'
    Invoke-ReadingTap $Device Center
    Open-ReadingPreferences
}
if ((Get-RawUiAttributes $Device volumePageSwitch).checked -ne 'true') { & devecocli ui click --device $Device --id volumePageSwitch }
& devecocli ui click --device $Device --id pageBack
Start-Sleep -Milliseconds 320
& hdc -t $Device shell uitest uiInput keyEvent 16
Wait-Counter '1 / 2'
& hdc -t $Device shell uitest uiInput keyEvent 17
Wait-Counter '2 / 2'
Invoke-ReadingTap $Device Center
Open-ReadingPreferences
if ((Get-RawUiAttributes $Device volumePageSwitch).checked -eq 'true') { & devecocli ui click --device $Device --id volumePageSwitch }
Write-Output 'PASS: all five non-scroll animation choices save from the dedicated page and preserve both page directions; volume keys turn pages; no animation and volume keys disabled restored.'
