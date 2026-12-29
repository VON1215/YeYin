param(
    [string]$Device = '127.0.0.1:5555',
    [switch]$VerifyExpiry
)
if ($env:YUETING_DISPOSABLE_EMULATOR -ne '1' -or $Device -notmatch '^(127\.0\.0\.1|localhost):\d+$') { throw 'Explicit disposable localhost emulator required; set YUETING_DISPOSABLE_EMULATOR=1.' }

$ErrorActionPreference = 'Stop'
. (Join-Path $PSScriptRoot 'AudioSessionUi.ps1')

# Use only public test-device data. Do not run this against a device that holds
# private books: the script opens the most recent book to reach Reader settings.
function U([int[]]$Codes) { return -join ($Codes | ForEach-Object { [char]$_ }) }
$minute = U @(0x5206, 0x949F)
$labels = @{
    '60' = '1 ' + $minute
    '120' = '2 ' + $minute
    '300' = '5 ' + $minute
    '600' = '10 ' + $minute
    '0' = U @(0x4FDD, 0x6301, 0x5E38, 0x4EAE)
}
$allLabels = @($labels['60'], $labels['120'], $labels['300'], $labels['600'], $labels['0'])

function Find-TextNodes([string]$Text) {
    return @(Get-UiNodes $Device) | Where-Object { $_.text -eq $Text }
}
function Get-TimeoutLabel {
    $nodes = @(Get-UiNodes $Device)
    $select = $nodes | Where-Object { $_.id -eq 'screenTimeoutSelect' } | Select-Object -First 1
    if (-not $select) { throw 'screenTimeoutSelect is missing' }
    $nodeText = [string]($select.text)
    if ($nodeText -and ($allLabels -contains $nodeText)) { return $nodeText }
    $found = @()
    foreach ($label in $allLabels) {
        if (@($nodes | Where-Object { $_.text -eq $label }).Count -gt 0) { $found += $label }
    }
    if ($found.Count -eq 1) { return $found[0] }
    throw "Could not determine the closed screen-timeout value (matches: $($found.Count))"
}
function Test-ClosedTimeout([string]$Label) {
    try {
        $nodes = @(Get-UiNodes $Device)
        $select = $nodes | Where-Object { $_.id -eq 'screenTimeoutSelect' } | Select-Object -First 1
        if (-not $select) { return $false }
        foreach ($candidate in $allLabels) {
            if ($candidate -eq $Label) { continue }
            if (@($nodes | Where-Object { $_.text -eq $candidate }).Count -gt 0) { return $false }
        }
        if ([string]($select.text) -eq $Label) { return $true }
        return (@($nodes | Where-Object { $_.text -eq $Label }).Count -gt 0)
    } catch {
        return $false
    }
}
function Open-ReaderFromShelf {
    & hdc -t $Device shell aa force-stop com.yueting.reader | Out-Null
    Start-ReaderApp $Device | Out-Null
    $recent = Wait-UiNodeLike $Device 'recentBook_*' 15
    Click-UiNode $Device $recent | Out-Null
    $null = Wait-UiNode $Device 'readerTapSurface' 12
    Wait-ReaderSettled $Device 12
    Start-Sleep -Milliseconds 500
}
function Open-BookSettings {
    Show-ReaderChrome $Device
    Start-Sleep -Milliseconds 500
    Click-UiNode $Device (Wait-UiNode $Device 'readerMore' 8) | Out-Null
    Click-UiNode $Device (Wait-UiNode $Device 'readerBookSettings' 8) | Out-Null
    $null = Wait-UiNode $Device 'screenTimeoutSelect' 10
    Start-Sleep -Milliseconds 500
}
function Close-BookSettingsToReader {
    Click-UiNode $Device (Wait-UiNode $Device 'pageBack' 5) | Out-Null
    $null = Wait-UiNode $Device 'readerTapSurface' 10
    Start-Sleep -Milliseconds 500
}
function Select-Timeout([string]$Label) {
    if ((Get-TimeoutLabel) -eq $Label) { return }
    Click-UiNode $Device (Wait-UiNode $Device 'screenTimeoutSelect' 5) | Out-Null
    $deadline = [DateTime]::UtcNow.AddSeconds(5)
    $option = $null
    do {
        $matches = @(Find-TextNodes $Label)
        if ($matches.Count -gt 0) { $option = $matches | Select-Object -Last 1 }
        if (-not $option) { Start-Sleep -Milliseconds 150 }
    } while (-not $option -and [DateTime]::UtcNow -lt $deadline)
    if (-not $option) { throw 'The requested timeout option did not appear in the open Select menu.' }
    Click-UiNode $Device $option | Out-Null
    $deadline = [DateTime]::UtcNow.AddSeconds(6)
    do {
        if (Test-ClosedTimeout $Label) { return }
        Start-Sleep -Milliseconds 150
    } while ([DateTime]::UtcNow -lt $deadline)
    throw 'The screen-timeout Select did not show the value that was chosen.'
}
function Assert-CurrentTimeout {
    $value = Get-TimeoutLabel
    if ($allLabels -notcontains $value) { throw 'Opening Book Settings showed an unexpected timeout label.' }
    return $value
}

& hdc -t $Device shell hilog -r | Out-Null
Open-ReaderFromShelf
Open-BookSettings
$initialLabel = Assert-CurrentTimeout
Write-Output 'PASS: Reader -> Book Settings exposes screenTimeoutSelect and a valid persisted timeout.'

# Selecting Keep Awake must save, survive a page reopen and a cold app restart.
Select-Timeout $labels['0']
if ((Get-TimeoutLabel) -ne $labels['0']) { throw 'Keep Awake was not reflected by the Select' }
& hdc -t $Device shell hilog -r | Out-Null
Close-BookSettingsToReader
$holdLog = Wait-JsAfter $Device 'JYSCREEN hold timeout=0' 'JYSCREEN native keepScreenOn=1' 8
if ($holdLog -notmatch 'JYSCREEN hold timeout=0') { throw 'Reader did not request keep-awake for Keep Awake' }
Write-Output 'PASS: Keep Awake reaches Reader and issues the native keep-screen-on request.'

Open-BookSettings
if ((Get-TimeoutLabel) -ne $labels['0']) { throw 'Keep Awake did not persist after leaving and reopening Book Settings' }
Close-BookSettingsToReader
Open-ReaderFromShelf
Open-BookSettings
if ((Get-TimeoutLabel) -ne $labels['0']) { throw 'Keep Awake did not persist after a cold app restart' }
Write-Output 'PASS: Keep Awake survives leaving settings and a cold app restart.'

# Exercise every other allowlisted choice. The value just read is the initial
# one, so one of these is skipped and then restored at the end.
foreach ($label in $allLabels) {
    if ($label -eq $labels['0'] -or $label -eq $initialLabel) { continue }
    Select-Timeout $label
    if ((Get-TimeoutLabel) -ne $label) { throw 'A timeout choice was not reflected by the Select' }
    Close-BookSettingsToReader
    Open-BookSettings
    if ((Get-TimeoutLabel) -ne $label) { throw 'A timeout choice did not persist after reopening Book Settings' }
}
Write-Output 'PASS: Every alternative timeout choice saves and reopens with the same value.'

if ($VerifyExpiry) {
    Select-Timeout $labels['60']
    & hdc -t $Device shell hilog -r | Out-Null
    Close-BookSettingsToReader
    $log = Wait-JsPattern $Device 'JYSCREEN hold timeout=60' 8
    $log = Wait-JsPattern $Device 'JYSCREEN native keepScreenOn=1' 8
    $log = Wait-JsPattern $Device 'JYSCREEN expired timeout=60' 75
    $log = Wait-JsPattern $Device 'JYSCREEN native keepScreenOn=0' 10
    $holdAt = $log.LastIndexOf('JYSCREEN hold timeout=60')
    $expiredAt = $log.LastIndexOf('JYSCREEN expired timeout=60')
    if ($holdAt -lt 0 -or $expiredAt -lt $holdAt) { throw 'The one-minute expiry log did not follow the hold request' }
    Write-Output 'PASS: Choosing 1 minute holds the window awake and releases it after the one-minute timer.'
    if ($initialLabel -ne $labels['60']) {
        # Releasing keep-awake lets the system screen policy run, so waking the
        # display may be required before the final UI cleanup can continue.
        & hdc -t $Device shell power-shell wakeup | Out-Null
        Start-Sleep -Milliseconds 900
        try {
            Open-BookSettings
            Select-Timeout $initialLabel
            Close-BookSettingsToReader
            Write-Output 'INFO: Restored the initial timeout value after the expiry check.'
        } catch {
            Write-Warning 'Expiry check completed, but the initial timeout could not be restored automatically. Wake/unlock the device and set the original option again.'
        }
    }
} else {
    Select-Timeout $initialLabel
    if ((Get-TimeoutLabel) -ne $initialLabel) { throw 'Could not restore the initial timeout value' }
    Close-BookSettingsToReader
    Write-Output 'PASS: The initial timeout value was restored; pass -VerifyExpiry for the optional one-minute awake/release check.'
}
Write-Output 'PASS: P05 screen-timeout settings, allowlisted choices, stable Select id and persistence regression completed.'
