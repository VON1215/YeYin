param(
    [string]$Device = '127.0.0.1:5555',
    [string]$ReportDirectory = (Join-Path (Split-Path -Parent $PSScriptRoot) 'test-results')
)
if ($env:YUETING_DISPOSABLE_EMULATOR -ne '1' -or $Device -notmatch '^(127\.0\.0\.1|localhost):\d+$') { throw 'Explicit disposable localhost emulator required; set YUETING_DISPOSABLE_EMULATOR=1.' }
New-Item -ItemType Directory -Path $ReportDirectory -Force | Out-Null


# N118 device regression: every expandable personal-settings entry and the
# Reader "书籍设置" entry must perform a real full-page push/back transition,
# matching 替换规则 (PageHeader + router.pushUrl), never an in-page overlay.
# The script only navigates and cancels; it does not change saved preferences.
# Do not run it against a user's daily device: it cold-starts the app and
# captures screenshots into ReportDirectory.
$ErrorActionPreference = 'Stop'
. (Join-Path $PSScriptRoot 'AudioSessionUi.ps1')
New-Item -ItemType Directory -Force -Path $ReportDirectory | Out-Null

$script:ShotIndex = 0

function Save-Shot([string]$Name) {
    $script:ShotIndex++
    $file = ('n118-{0:D2}-{1}' -f $script:ShotIndex, $Name)
    & hdc -t $Device shell rm -f "/data/local/tmp/$file.jpeg" | Out-Null
    & hdc -t $Device shell snapshot_display -f "/data/local/tmp/$file.jpeg" | Out-Null
    Start-Sleep -Milliseconds 350
    & hdc -t $Device file recv "/data/local/tmp/$file.jpeg" (Join-Path $ReportDirectory ($file + '.jpeg')) | Out-Null
}

function Wait-UiGone([string]$Id, [int]$Seconds = 8) {
    $deadline = [DateTime]::UtcNow.AddSeconds($Seconds)
    do {
        try { $hit = Get-UiNodes $Device | Where-Object { [string]$_.id -eq $Id } | Select-Object -First 1 } catch { $hit = $null }
        if (-not $hit) { return }
        Start-Sleep -Milliseconds 200
    } while ([DateTime]::UtcNow -lt $deadline)
    throw "UI target did not leave: $Id"
}

function Assert-UiAbsent([string]$Id, [string]$Where) {
    $hit = Get-UiNodes $Device | Where-Object { [string]$_.id -eq $Id } | Select-Object -First 1
    if ($hit) { throw "$Where should not contain $Id (the previous page/overlay is still present)" }
}

function Assert-SettingsPushPage([string]$TargetId, [string]$Label) {
    $null = Wait-UiNode $Device $TargetId 10
    Wait-UiGone 'shelfStyleEntry' 8
    Assert-UiAbsent 'multiRoleExpand' $Label
    Assert-UiAbsent 'appLanguageEntry' $Label
    Assert-UiAbsent 'settingsAbout' $Label
    $null = Wait-UiNode $Device 'pageBack' 8
}

function Open-PersonalSettings() {
    $nodes = @(Get-UiNodes $Device)
    if (-not ($nodes | Where-Object { [string]$_.id -eq 'shelfMenu' } | Select-Object -First 1)) {
        & hdc -t $Device shell aa force-stop com.yueting.reader | Out-Null
        Start-Sleep -Milliseconds 700
        Start-ReaderApp $Device
        $null = Wait-UiNode $Device 'shelfMenu' 20
        Start-Sleep -Milliseconds 500
    }
    Click-UiNode $Device (Wait-UiNode $Device 'shelfMenu' 8) | Out-Null
    $personal = Wait-UiText $Device '个人设置' 8
    Click-UiNode $Device $personal | Out-Null
    $null = Wait-UiNode $Device 'shelfStyleEntry' 10
    Start-Sleep -Milliseconds 400
}

# Cold start on the shelf, then open personal settings.
& hdc -t $Device shell aa force-stop com.yueting.reader | Out-Null
Start-Sleep -Milliseconds 700
Start-ReaderApp $Device
$null = Wait-UiNode $Device 'shelfMenu' 20
Start-Sleep -Milliseconds 500
Open-PersonalSettings

# 1) 书架类型: full-page picker, PageHeader back returns to personal settings.
Click-UiNode $Device (Wait-UiNode $Device 'shelfStyleEntry' 8) | Out-Null
Assert-SettingsPushPage 'shelfStyleConfirm' '书架类型 page'
$null = Wait-UiNode $Device 'shelfModeCard_classic' 8
Save-Shot 'shelf-style-page'
Click-UiNode $Device (Wait-UiNode $Device 'pageBack' 8) | Out-Null
$null = Wait-UiNode $Device 'shelfStyleEntry' 10
Wait-UiGone 'shelfStyleConfirm' 8
Write-Output 'PASS: 书架类型 opens a pushed full page; back returns to personal settings.'

# 2) 多角色朗读设置: full-page panel, no personal-settings overlay residue.
Click-UiNode $Device (Wait-UiNode $Device 'multiRoleExpand' 8) | Out-Null
Assert-SettingsPushPage 'multiRolePanel' '多角色朗读设置 page'
$null = Wait-UiNode $Device 'multiRoleVoiceManager' 8
Save-Shot 'multi-role-page'
Click-UiNode $Device (Wait-UiNode $Device 'pageBack' 8) | Out-Null
$null = Wait-UiNode $Device 'shelfStyleEntry' 10
Wait-UiGone 'multiRolePanel' 8
Write-Output 'PASS: 多角色朗读设置 opens a pushed full page; back returns to personal settings.'

# 3) 应用语言: full-page language list; back cancels the draft and returns.
Click-UiNode $Device (Wait-UiNode $Device 'appLanguageEntry' 8) | Out-Null
Assert-SettingsPushPage 'languagePanel' '应用语言 page'
$null = Wait-UiNode $Device 'languageOption_system' 8
$null = Wait-UiNode $Device 'languageConfirm' 8
Save-Shot 'language-page'
Click-UiNode $Device (Wait-UiNode $Device 'pageBack' 8) | Out-Null
$null = Wait-UiNode $Device 'shelfStyleEntry' 10
Wait-UiGone 'languagePanel' 8
Write-Output 'PASS: 应用语言 opens a pushed full page; back cancels and returns to personal settings.'

# 4) 关于简页阅读: real page with PageHeader + aboutClose, never a dialog/backdrop.
Click-UiNode $Device (Wait-UiNode $Device 'settingsAbout' 8) | Out-Null
Assert-SettingsPushPage 'aboutDialog' '关于简页阅读 page'
$null = Wait-UiNode $Device 'aboutPage' 8
$null = Wait-UiNode $Device 'aboutTitle' 8
$null = Wait-UiNode $Device 'aboutClose' 8
Assert-UiAbsent 'aboutLayer' '关于简页阅读 page'
Assert-UiAbsent 'aboutBackdrop' '关于简页阅读 page'
Save-Shot 'about-page'
Click-UiNode $Device (Wait-UiNode $Device 'pageBack' 8) | Out-Null
$null = Wait-UiNode $Device 'shelfStyleEntry' 10
Wait-UiGone 'aboutDialog' 8
# The page's own 知道了/关闭 button must also pop the page.
Click-UiNode $Device (Wait-UiNode $Device 'settingsAbout' 8) | Out-Null
$null = Wait-UiNode $Device 'aboutClose' 8
Click-UiNode $Device (Wait-UiNode $Device 'aboutClose' 8) | Out-Null
$null = Wait-UiNode $Device 'shelfStyleEntry' 10
Wait-UiGone 'aboutDialog' 8
Write-Output 'PASS: 关于简页阅读 is a pushed full page; PageHeader back and 知道了 both return to personal settings.'

# 5) Reader -> 更多 -> 书籍设置: the sheet closes first, then the same Settings
#    reader section is pushed as a full page; back returns to the same page.
Click-UiNode $Device (Wait-UiNode $Device 'pageBack' 8) | Out-Null
$null = Wait-UiNode $Device 'shelfMenu' 10
$recent = $null
$deadline = [DateTime]::UtcNow.AddSeconds(12)
do {
    $recent = @(Get-UiNodes $Device) | Where-Object { [string]$_.id -like 'recentBook_*' } | Select-Object -First 1
    if (-not $recent) { Start-Sleep -Milliseconds 300 }
} while (-not $recent -and [DateTime]::UtcNow -lt $deadline)
if (-not $recent) { throw 'Recent reading card is missing; open one fixture book before running this check.' }
Click-UiNode $Device $recent | Out-Null
$null = Wait-UiNode $Device 'readerTapSurface' 12
Start-Sleep -Milliseconds 800
Set-ReaderChrome $Device $true
$beforeCounterNode = Wait-UiNode $Device 'readerPageCounter' 8
$beforeCounter = [string]$beforeCounterNode.text
Click-UiNode $Device (Wait-UiNode $Device 'readerMore' 8) | Out-Null
$bookSettings = Wait-UiNode $Device 'readerBookSettings' 8
if ([string]$bookSettings.text -ne '书籍设置') { throw "Reader more button should be 书籍设置, got '$($bookSettings.text)'" }
Click-UiNode $Device $bookSettings | Out-Null
$null = Wait-UiNode $Device 'pageBack' 12
    $null = Wait-UiNode $Device 'pageMotionEntry' 8
Wait-UiGone 'readerMore' 8
Assert-UiAbsent 'readerBookSettings' '书籍设置 full page'
Assert-UiAbsent 'shelfStyleEntry' '书籍设置 full page'
Save-Shot 'reader-book-settings-page'
Click-UiNode $Device (Wait-UiNode $Device 'pageBack' 8) | Out-Null
$null = Wait-UiNode $Device 'readerTapSurface' 12
Start-Sleep -Milliseconds 800
Set-ReaderChrome $Device $true
$after = @(Get-UiNodes $Device)
$afterCounter = [string](($after | Where-Object { [string]$_.id -eq 'readerPageCounter' } | Select-Object -First 1).text)
if ($afterCounter -ne $beforeCounter) { throw "Returning from 书籍设置 changed the page counter: '$beforeCounter' -> '$afterCounter'" }
    if ($after | Where-Object { [string]$_.id -eq 'pageMotionEntry' } | Select-Object -First 1) { throw 'Returning from 书籍设置 left the Settings page on top' }
Write-Output 'PASS: Reader more -> 书籍设置 closes the sheet, pushes the reader settings page, and back returns to the same page.'

Write-Output 'PASS: N118 settings page motion regression completed (full-page push/back, no overlays).'
