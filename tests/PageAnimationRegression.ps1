param([string]$Device='127.0.0.1:5555')
if ($env:YUETING_DISPOSABLE_EMULATOR -ne '1' -or $Device -notmatch '^(127\.0\.0\.1|localhost):\d+$') { throw 'Explicit disposable localhost emulator required; set YUETING_DISPOSABLE_EMULATOR=1.' }

$ErrorActionPreference = 'Stop'
. (Join-Path $PSScriptRoot 'DeviceUi.ps1')
& (Join-Path $PSScriptRoot 'ReaderRegression.ps1') -Device $Device
Show-ReaderChrome $Device

function Find-ById([string]$Id) {
    return @(Get-UiNodes $Device) | Where-Object id -eq $Id | Select-Object -First 1
}
function Open-ReaderSettings {
    Show-ReaderChrome $Device
    & devecocli ui click --device $Device --id readerMore
    $null = Wait-UiNode $Device 'readerBookSettings' 8
    Click-UiNode $Device (Wait-UiNode $Device 'readerBookSettings' 8) | Out-Null
    $null = Wait-UiNode $Device 'pageMotionEntry' 10
    Start-Sleep -Milliseconds 300
}
function Open-PageMotion {
    Click-UiNode $Device (Wait-UiNode $Device 'pageMotionEntry' 8) | Out-Null
    $null = Wait-UiNode $Device 'pageMotionPanel' 8
    $null = Wait-UiNode $Device 'pageAnimation_cover' 5
}
function Expect-Counter([string]$Expected) {
    $deadline = [DateTime]::UtcNow.AddSeconds(5)
    $node = $null
    do {
        $node = Find-ById 'readerPageCounter'
        if ($node -and $node.text -eq $Expected) { return }
        Start-Sleep -Milliseconds 100
    } while ([DateTime]::UtcNow -lt $deadline)
    throw "Reader page counter was '$($node.text)', expected '$Expected'"
}
function Expect-Current([string]$Expected) {
    $deadline = [DateTime]::UtcNow.AddSeconds(6)
    $wanted = '当前：' + $Expected
    $seen = @()
    do {
        $nodes = @(Get-UiNodes $Device)
        $hit = $nodes | Where-Object { [string]$_.text -eq $wanted } | Select-Object -First 1
        if ($hit) { return }
        $seen = @($nodes | Where-Object { [string]$_.text -like '当前：*' } | ForEach-Object { [string]$_.text })
        Start-Sleep -Milliseconds 120
    } while ([DateTime]::UtcNow -lt $deadline)
    throw "Current page animation was '$($seen -join ' | ')', expected '$wanted'"
}

$motions = @(
    @{ id = 'cover'; label = '覆盖' },
    @{ id = 'curl'; label = '仿真' },
    @{ id = 'slide'; label = '平移' },
    @{ id = 'fade'; label = '淡入' },
    @{ id = 'scroll'; label = '滚动' },
    @{ id = 'none'; label = '无动画' }
)
$before = @(Get-UiNodes $Device)
$beforeCounter = $before | Where-Object id -eq 'readerPageCounter' | Select-Object -First 1
$beforeHeader = $before | Where-Object id -eq 'readerPageHeader' | Select-Object -First 1
$beforeParagraph = $before | Where-Object id -like 'paragraph_*' | Select-Object -First 1
if (-not $beforeCounter -or -not $beforeHeader -or -not $beforeParagraph) { throw 'Reader content is missing before opening 书籍设置' }

Open-ReaderSettings
if (Find-ById 'pageAnimation_cover') { throw 'Page animation choices must not be inline in 书籍设置' }
Open-PageMotion
foreach ($motion in $motions) {
    $option = Wait-UiNode $Device ('pageAnimation_' + $motion.id) 5
    if (-not $option) { throw "Page animation choice missing: $($motion.id)" }
    $label = @(Get-UiNodes $Device) | Where-Object { [string]$_.text -eq $motion.label } | Select-Object -First 1
    if (-not $label) { throw "Page animation $($motion.id) should show its label '$($motion.label)'" }
}
$null = Wait-UiNode $Device 'pageMotionConfirm' 5
if (Find-ById 'pageMotionToggle') { throw 'The old page animation accordion remains in the UI' }

# Choosing an option is only a draft until 应用并保存 is tapped.
& devecocli ui click --device $Device --id pageAnimation_curl
Start-Sleep -Milliseconds 180
if (-not (Find-ById 'pageMotionPanel')) { throw 'Selecting a page animation should not leave the dedicated page before saving' }
Click-UiNode $Device (Wait-UiNode $Device 'pageMotionConfirm' 5) | Out-Null
$null = Wait-UiNode $Device 'pageMotionEntry' 8
$deadline = [DateTime]::UtcNow.AddSeconds(8)
do { Start-Sleep -Milliseconds 150; $remaining = @(Get-UiNodes $Device) } while (($remaining | Where-Object id -eq 'pageMotionPanel') -and [DateTime]::UtcNow -lt $deadline)
if ($remaining | Where-Object id -eq 'pageMotionPanel') { throw '应用并保存 did not return to 书籍设置' }
Expect-Current '仿真'

# Re-open, choose another draft, and back out: saved 仿真 must remain unchanged.
Open-PageMotion
& devecocli ui click --device $Device --id pageAnimation_slide
Start-Sleep -Milliseconds 180
& devecocli ui click --device $Device --id pageBack
$null = Wait-UiNode $Device 'pageMotionEntry' 8
$deadline = [DateTime]::UtcNow.AddSeconds(8)
do { Start-Sleep -Milliseconds 150; $remaining = @(Get-UiNodes $Device) } while (($remaining | Where-Object id -eq 'pageMotionPanel') -and [DateTime]::UtcNow -lt $deadline)
if ($remaining | Where-Object id -eq 'pageMotionPanel') { throw 'Back did not leave the page animation page' }
Expect-Current '仿真'

Click-UiNode $Device (Wait-UiNode $Device 'pageBack' 5) | Out-Null
$null = Wait-UiNode $Device 'readerTapSurface' 10
Start-Sleep -Milliseconds 700
$after = @(Get-UiNodes $Device)
$afterCounter = $after | Where-Object id -eq 'readerPageCounter' | Select-Object -First 1
$afterHeader = $after | Where-Object id -eq 'readerPageHeader' | Select-Object -First 1
$afterParagraph = $after | Where-Object id -like 'paragraph_*' | Select-Object -First 1
if ($afterCounter.text -ne $beforeCounter.text) { throw 'Saving 仿真 and returning changed the page counter' }
if ($afterHeader.text -ne $beforeHeader.text) { throw 'Saving 仿真 and returning changed the page header' }
if (-not $afterParagraph -or $afterParagraph.text -ne $beforeParagraph.text) { throw 'Saving 仿真 and returning changed the visible paragraph' }
if (($afterParagraph.bounds -join ',') -ne ($beforeParagraph.bounds -join ',')) { throw 'Saving 仿真 and returning moved the visible paragraph' }
if ($afterCounter.text -notmatch '^(\d+) / (\d+)$') { throw "Reader counter is not numeric: '$($afterCounter.text)'" }
$startPage = [int]$Matches[1]
$total = [int]$Matches[2]
if ($startPage -lt 2) { throw 'The fixture must leave the reader on page 2 or later for the backward-turn check' }

Invoke-ReadingTap $Device Left
Expect-Counter "$($startPage - 1) / $total"
Start-Sleep -Milliseconds 380
Invoke-ReadingTap $Device Right
Expect-Counter "$startPage / $total"
Start-Sleep -Milliseconds 380
Invoke-ReadingTap $Device Left
Expect-Counter "$($startPage - 1) / $total"
Start-Sleep -Milliseconds 380
Invoke-ReadingTap $Device Right
Expect-Counter "$startPage / $total"
Start-Sleep -Milliseconds 380

# Restore the no-animation baseline through the same dedicated page.
Open-ReaderSettings
Open-PageMotion
& devecocli ui click --device $Device --id pageAnimation_none
Start-Sleep -Milliseconds 180
Click-UiNode $Device (Wait-UiNode $Device 'pageMotionConfirm' 5) | Out-Null
$null = Wait-UiNode $Device 'pageMotionEntry' 8
$deadline = [DateTime]::UtcNow.AddSeconds(8)
do { Start-Sleep -Milliseconds 150; $remaining = @(Get-UiNodes $Device) } while (($remaining | Where-Object id -eq 'pageMotionPanel') -and [DateTime]::UtcNow -lt $deadline)
if ($remaining | Where-Object id -eq 'pageMotionPanel') { throw '应用并保存 did not return after restoring 无动画' }
Expect-Current '无动画'
Click-UiNode $Device (Wait-UiNode $Device 'pageBack' 5) | Out-Null
$null = Wait-UiNode $Device 'readerTapSurface' 10
Start-Sleep -Milliseconds 500
Expect-Counter "$startPage / $total"
Write-Output 'PASS: page animation opens as a dedicated page with six choices; selection is draft-only until 应用并保存; back cancels; saved 仿真 keeps text geometry and turns both ways; 无动画 is restored.'
