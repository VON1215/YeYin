param(
    [string]$Device = '127.0.0.1:5555',
    [string]$ReportDirectory = (Join-Path (Split-Path -Parent $PSScriptRoot) 'test-results')
)
if ($env:YUETING_DISPOSABLE_EMULATOR -ne '1' -or $Device -notmatch '^(127\.0\.0\.1|localhost):\d+$') { throw 'Explicit disposable localhost emulator required; set YUETING_DISPOSABLE_EMULATOR=1.' }
New-Item -ItemType Directory -Path $ReportDirectory -Force | Out-Null

$ErrorActionPreference = 'Stop'
. (Join-Path $PSScriptRoot 'AudioSessionUi.ps1')
New-Item -ItemType Directory -Force -Path $ReportDirectory | Out-Null

function Shot([string]$Name) {
    & hdc -t $Device shell rm -f "/data/local/tmp/$Name.jpeg" | Out-Null
    & hdc -t $Device shell snapshot_display -f "/data/local/tmp/$Name.jpeg" | Out-Null
    Start-Sleep -Milliseconds 400
    & hdc -t $Device file recv "/data/local/tmp/$Name.jpeg" (Join-Path $ReportDirectory ($Name + '.jpeg')) | Out-Null
}
function Find-Text([string]$Text) {
    return @(Get-UiNodes $Device) | Where-Object { $_.text -eq $Text } | Select-Object -First 1
}

& hdc -t $Device shell aa force-stop com.yueting.reader | Out-Null
Start-ReaderApp $Device | Out-Null
Start-Sleep -Milliseconds 1200
$recent = $null
$deadline = [DateTime]::UtcNow.AddSeconds(12)
do {
    $recent = @(Get-UiNodes $Device) | Where-Object { $_.id -like 'recentBook_*' } | Select-Object -First 1
    if (-not $recent) { Start-Sleep -Milliseconds 300 }
} while (-not $recent -and [DateTime]::UtcNow -lt $deadline)
if (-not $recent) { throw 'Recent reading card is missing' }
Click-UiNode $Device $recent | Out-Null
$null = Wait-UiNode $Device 'readerTapSurface' 12
Start-Sleep -Milliseconds 1000
$before = @(Get-UiNodes $Device)
$beforeCounter = ($before | Where-Object id -eq 'readerPageCounter' | Select-Object -First 1).text
$beforeHeader = ($before | Where-Object id -eq 'readerPageHeader' | Select-Object -First 1).text
Set-ReaderChrome $Device $true
Start-Sleep -Milliseconds 500
Click-UiNode $Device (Wait-UiNode $Device 'readerMore' 8) | Out-Null
$bookSettings = Wait-UiNode $Device 'readerBookSettings' 8
if ($bookSettings.text -ne '书籍设置') { throw "Reader more button should be 书籍设置, got '$($bookSettings.text)'" }
if (Find-Text '个人设置') { throw 'Reader more menu still contains 个人设置' }
Shot 'n53-more-menu'
Click-UiNode $Device $bookSettings | Out-Null
$null = Wait-UiNode $Device 'pageBack' 10
Start-Sleep -Milliseconds 900
$settings = @(Get-UiNodes $Device)
if (-not (Find-Text '书籍设置')) { throw 'Settings reader page title is not 书籍设置' }
if (Find-Text '阅读设置') { throw 'Old Settings title 阅读设置 is still visible' }
if ($settings | Where-Object id -eq 'shelfStyleEntry') { throw 'Reader settings unexpectedly shows the shelf style entry' }
$motionEntry = $settings | Where-Object id -eq 'pageMotionEntry' | Select-Object -First 1
if (-not $motionEntry) { throw 'Reader settings content did not open' }
if ($settings | Where-Object id -eq 'pageAnimation_cover') { throw 'Page animation choices should live on a separate page' }
Click-UiNode $Device $motionEntry | Out-Null
$null = Wait-UiNode $Device 'pageMotionPanel' 8
$null = Wait-UiNode $Device 'pageAnimation_cover' 5
$motionPage = @(Get-UiNodes $Device)
foreach ($motion in @('cover','curl','slide','fade','scroll','none')) {
    if (-not ($motionPage | Where-Object id -eq "pageAnimation_$motion")) { throw "Page animation choice missing: $motion" }
}
if (-not ($motionPage | Where-Object id -eq 'pageMotionConfirm')) { throw 'Page animation save action is missing' }
Shot 'n53-book-settings'
& devecocli ui click --device $Device --id pageBack
$null = Wait-UiNode $Device 'pageMotionEntry' 8
$deadline = [DateTime]::UtcNow.AddSeconds(8)
do { Start-Sleep -Milliseconds 150; $stillSettings = @(Get-UiNodes $Device) } while (($stillSettings | Where-Object id -eq 'pageMotionPanel') -and [DateTime]::UtcNow -lt $deadline)
if ($stillSettings | Where-Object id -eq 'pageMotionPanel') { throw 'Back did not return from the page animation page' }
if (-not ($stillSettings | Where-Object id -eq 'pageMotionEntry')) { throw 'Back closed 书籍设置 instead of returning from the page animation page' }
Click-UiNode $Device (Wait-UiNode $Device 'pageBack' 5) | Out-Null
$null = Wait-UiNode $Device 'readerTapSurface' 10
Start-Sleep -Milliseconds 900
$after = @(Get-UiNodes $Device)
if (($after | Where-Object id -eq 'readerPageCounter' | Select-Object -First 1).text -ne $beforeCounter) { throw 'Returning from 书籍设置 changed the page counter' }
if (($after | Where-Object id -eq 'readerPageHeader' | Select-Object -First 1).text -ne $beforeHeader) { throw 'Returning from 书籍设置 changed the page header' }
if (-not ($after | Where-Object id -eq 'readerTapSurface')) { throw 'Books settings back button did not return to Reader' }
Write-Output "PASS: Reader 更多 -> 书籍设置 opens the reader section headed 书籍设置 (not 阅读设置); back returns to the same page."

Click-UiNode $Device (Wait-UiNode $Device 'readerBack' 5) | Out-Null
$null = Wait-UiNode $Device 'shelfMenu' 10
Start-Sleep -Milliseconds 500
Click-UiNode $Device (Wait-UiNode $Device 'shelfMenu' 5) | Out-Null
$personal = $null
$deadline = [DateTime]::UtcNow.AddSeconds(8)
do {
    $personal = Find-Text '个人设置'
    if (-not $personal) { Start-Sleep -Milliseconds 250 }
} while (-not $personal -and [DateTime]::UtcNow -lt $deadline)
if (-not $personal) { throw 'Shelf menu is missing 个人设置' }
Click-UiNode $Device $personal | Out-Null
$null = Wait-UiNode $Device 'shelfStyleEntry' 10
Start-Sleep -Milliseconds 700
$personalPage = @(Get-UiNodes $Device)
if (-not (Find-Text '个人设置')) { throw 'Default settings page title is not 个人设置' }
if (Find-Text '书籍设置') { throw 'Book-settings title leaked into the default personal settings page' }
if (-not ($personalPage | Where-Object id -eq 'multiRoleExpand')) { throw 'Personal settings lost 多角色朗读设置' }
Shot 'n53-default-personal-settings'
Write-Output "PASS: Shelf 个人设置 still opens 个人设置 with shelf style and multi-role settings, without the 书籍设置 title."
