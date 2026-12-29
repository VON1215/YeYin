param(
    [string]$Device = '127.0.0.1:5555',
    [string]$ReportDirectory = (Join-Path (Split-Path -Parent $PSScriptRoot) 'test-results'),
    [switch]$FreshInstall
)
if ($env:YUETING_DISPOSABLE_EMULATOR -ne '1' -or $Device -notmatch '^(127\.0\.0\.1|localhost):\d+$') { throw 'Explicit disposable localhost emulator required; set YUETING_DISPOSABLE_EMULATOR=1.' }
New-Item -ItemType Directory -Path $ReportDirectory -Force | Out-Null


# N40 live UI regression. Run on a test build that includes the N40 Settings page.
# The script records the current app-language preference, exercises Traditional
# Chinese and English (including a cold start), returns to Follow system, and
# restores the original explicit preference if there was one. It does not clear
# app data, open books, or touch system language settings.
$ErrorActionPreference = 'Stop'
. (Join-Path $PSScriptRoot 'AudioSessionUi.ps1')
New-Item -ItemType Directory -Force -Path $ReportDirectory | Out-Null

function Shot([string]$Name) {
    & hdc -t $Device shell rm -f "/data/local/tmp/$Name.jpeg" | Out-Null
    & hdc -t $Device shell snapshot_display -f "/data/local/tmp/$Name.jpeg" | Out-Null
    Start-Sleep -Milliseconds 350
    & hdc -t $Device file recv "/data/local/tmp/$Name.jpeg" (Join-Path $ReportDirectory ($Name + '.jpeg')) | Out-Null
}

function Find-NodeById($Node, [string]$Id) {
    if ($null -eq $Node) { return $null }
    if ([string]$Node.id -eq $Id) { return $Node }
    foreach ($child in @($Node.children)) {
        if ($null -ne $child) {
            $hit = Find-NodeById $child $Id
            if ($null -ne $hit) { return $hit }
        }
    }
    return $null
}

function Add-NodeTexts($Node, $List) {
    if ($Node.type -eq 'Text' -and $Node.text) { [void]$List.Add([string]$Node.text) }
    foreach ($child in @($Node.children)) {
        if ($null -ne $child) { Add-NodeTexts $child $List }
    }
}

function Get-TextsById([string]$Id) {
    $json = (& devecocli ui layout --device $Device --format json | Out-String)
    if (-not $json.Trim()) { return @() }
    $roots = @($json | ConvertFrom-Json)
    foreach ($root in $roots) {
        $node = Find-NodeById $root $Id
        if ($null -ne $node) {
            $texts = New-Object System.Collections.Generic.List[string]
            Add-NodeTexts $node $texts
            return @($texts)
        }
    }
    return @()
}

function Wait-UiGone([string]$Id, [int]$Seconds = 10) {
    $deadline = [DateTime]::UtcNow.AddSeconds($Seconds)
    do {
        try { $node = @(Get-UiNodes $Device) | Where-Object id -eq $Id | Select-Object -First 1 } catch { $node = $null }
        if (-not $node) { return }
        Start-Sleep -Milliseconds 250
    } while ([DateTime]::UtcNow -lt $deadline)
    throw "UI target did not disappear: $Id"
}

function Assert-TextPresent($Nodes, [string]$Expected, [string]$Context) {
    $hit = @($Nodes) | Where-Object { $_.text -eq $Expected } | Select-Object -First 1
    if (-not $hit) { throw "$Context is missing expected text: $Expected" }
}

function Assert-TextAbsent($Nodes, [string]$Unexpected, [string]$Context) {
    $hit = @($Nodes) | Where-Object { $_.text -eq $Unexpected } | Select-Object -First 1
    if ($hit) { throw "$Context still contains text: $Unexpected" }
}

function Get-AppLanguageEntryTexts {
    $texts = @(Get-TextsById 'appLanguageEntry')
    if ($texts.Count -lt 2) { throw "appLanguageEntry is missing or has no title/summary (count=$($texts.Count))" }
    return $texts
}

function Wait-AppLanguageEntry([string]$Title, [string]$Summary, [int]$Seconds = 12) {
    $deadline = [DateTime]::UtcNow.AddSeconds($Seconds)
    do {
        try {
            $texts = @(Get-AppLanguageEntryTexts)
            if (($texts -contains $Title) -and ($texts -contains $Summary)) { return $texts }
        } catch {}
        Start-Sleep -Milliseconds 250
    } while ([DateTime]::UtcNow -lt $deadline)
    throw "appLanguageEntry did not become '$Title' / '$Summary'"
}

function Open-PersonalSettings {
    & hdc -t $Device shell aa force-stop com.yueting.reader | Out-Null
    Start-ReaderApp $Device | Out-Null
    $null = Wait-UiNode $Device 'shelfMenu' 20
    Click-UiNode $Device (Wait-UiNode $Device 'shelfMenu' 8) | Out-Null
    $personal = $null
    $deadline = [DateTime]::UtcNow.AddSeconds(12)
    do {
        # Shelf copy is outside N40's localized surface and stays Chinese in every app language.
        $personal = @(Get-UiNodes $Device) | Where-Object { $_.text -eq '个人设置' } | Select-Object -First 1
        if (-not $personal) { Start-Sleep -Milliseconds 300 }
    } while (-not $personal -and [DateTime]::UtcNow -lt $deadline)
    if (-not $personal) { throw 'Shelf menu is missing 个人设置' }
    Click-UiNode $Device $personal | Out-Null
    $null = Wait-UiNode $Device 'appLanguageEntry' 20
    Start-Sleep -Milliseconds 500
}

function Open-AppLanguagePicker {
    Click-UiNode $Device (Wait-UiNode $Device 'appLanguageEntry' 8) | Out-Null
    $null = Wait-UiNode $Device 'languagePanel' 10
    Start-Sleep -Milliseconds 350
}

function Apply-AppLanguage([string]$OptionKey, [string]$Title, [string]$Summary) {
    Open-AppLanguagePicker
    Click-UiNode $Device (Wait-UiNode $Device ("languageOption_$OptionKey") 8) | Out-Null
    Start-Sleep -Milliseconds 250
    Click-UiNode $Device (Wait-UiNode $Device 'languageConfirm' 8) | Out-Null
    Wait-UiGone 'languagePanel' 12
    return @(Wait-AppLanguageEntry $Title $Summary 12)
}

function Get-AppLanguagePreference([string]$Summary) {
    if ($Summary -match '跟随系统|跟隨系統|Follow system') { return 'system' }
    if ($Summary -eq '简体中文' -or $Summary -eq '簡體中文' -or $Summary -eq 'Simplified Chinese') { return 'zh-Hans' }
    if ($Summary -eq '繁體中文' -or $Summary -eq 'Traditional Chinese') { return 'zh-Hant' }
    if ($Summary -eq '英文' -or $Summary -eq 'English') { return 'en' }
    throw "Unrecognized appLanguageEntry summary: $Summary"
}

function Get-OptionState([string]$Summary) {
    switch ($Summary) {
        '简体中文' { return @('zhHans', '应用语言', '简体中文') }
        '繁體中文' { return @('zhHant', '應用程式語言', '繁體中文') }
        'Simplified Chinese' { return @('zhHans', '应用语言', '简体中文') }
        'Traditional Chinese' { return @('zhHant', '應用程式語言', '繁體中文') }
        'English' { return @('en', 'App language', 'English') }
        '英文' { return @('en', 'App language', 'English') }
    }
    throw "Unrecognized app language summary while restoring: $Summary"
}

Open-PersonalSettings
$entryTexts = @(Get-AppLanguageEntryTexts)
$initialSummary = $entryTexts[$entryTexts.Count - 1]
$initialPreference = Get-AppLanguagePreference $initialSummary
Write-Output "Initial app language: $initialPreference ($($entryTexts -join ' | '))"
if ($FreshInstall -and $initialPreference -ne 'system') {
    throw "Fresh-install check expected Follow system, got $initialPreference ($initialSummary)"
}

# 1. Start from a known Simplified Chinese baseline and verify the entry's position.
$null = Apply-AppLanguage 'zhHans' '应用语言' '简体中文'
$null = Wait-UiText $Device '应用语言' 8
$baseNodes = @(Get-UiNodes $Device)
Assert-TextPresent $baseNodes '个人设置' 'Simplified baseline'
Assert-TextPresent $baseNodes '书架类型' 'Simplified baseline'
$multi = $baseNodes | Where-Object id -eq 'multiRoleExpand' | Select-Object -First 1
$lang = $baseNodes | Where-Object id -eq 'appLanguageEntry' | Select-Object -First 1
$about = $baseNodes | Where-Object id -eq 'settingsAbout' | Select-Object -First 1
if (-not $multi -or -not $lang -or -not $about) { throw 'Settings rows around 应用语言 are incomplete' }
if (-not ([double]$multi.bounds[1] -lt [double]$lang.bounds[1] -and [double]$lang.bounds[1] -lt [double]$about.bounds[1])) {
    throw '应用语言 is not laid out between 多角色朗读设置 and 关于简页阅读'
}

# 2. Inspect all choices and the scoped copy while still in Simplified Chinese.
Open-AppLanguagePicker
$pickerNodes = @(Get-UiNodes $Device)
foreach ($id in @('languageOption_system', 'languageOption_zhHans', 'languageOption_zhHant', 'languageOption_en', 'languageConfirm')) {
    if (-not ($pickerNodes | Where-Object id -eq $id | Select-Object -First 1)) { throw "Language picker is missing $id" }
}
foreach ($text in @(
    '应用语言',
    '仅个人设置及内嵌面板支持切换',
    '目前仅个人设置与内嵌面板已本地化；书架、阅读器与系统控件保持原语言。',
    '跟随系统', '简体中文', '繁體中文', 'English',
    '使用系统语言 · 当前：简体中文',
    '始终使用简体中文', '始终使用繁体中文', '始终使用英文',
    '应用并保存'
)) { Assert-TextPresent $pickerNodes $text 'Simplified language picker' }
Shot 'n40-language-picker-zh-hans'

# Selecting a draft must not switch copy before confirmation.
Click-UiNode $Device (Wait-UiNode $Device 'languageOption_zhHant' 8) | Out-Null
Start-Sleep -Milliseconds 300
$draftNodes = @(Get-UiNodes $Device)
Assert-TextPresent $draftNodes '应用并保存' 'Draft selection before confirmation'
Assert-TextAbsent $draftNodes '套用並儲存' 'Draft selection before confirmation'

# System Back closes only the picker and discards the draft, leaving Settings open.
& hdc -t $Device shell uitest uiInput keyEvent Back | Out-Null
Wait-UiGone 'languagePanel' 10
$null = Wait-AppLanguageEntry '应用语言' '简体中文' 10
if (-not (@(Get-UiNodes $Device) | Where-Object id -eq 'shelfStyleEntry' | Select-Object -First 1)) {
    throw 'Back from the language picker left the Settings page instead of only closing the picker'
}
Write-Output 'PASS: language picker lists four choices, keeps draft-only state, and Back closes only the picker.'

# 3. Apply Traditional Chinese and check several affected Settings rows.
Open-AppLanguagePicker
Click-UiNode $Device (Wait-UiNode $Device 'languageOption_zhHant' 8) | Out-Null
Start-Sleep -Milliseconds 250
Click-UiNode $Device (Wait-UiNode $Device 'languageConfirm' 8) | Out-Null
Wait-UiGone 'languagePanel' 12
$null = Wait-AppLanguageEntry '應用程式語言' '繁體中文' 12
$null = Wait-UiText $Device '個人設定' 10
$traditionalNodes = @(Get-UiNodes $Device)
foreach ($text in @('應用程式語言', '書架類型', '多角色朗讀設定', '關於簡頁閱讀', '繁體中文')) {
    Assert-TextPresent $traditionalNodes $text 'Traditional Settings'
}
Shot 'n40-language-traditional-settings'

Open-PersonalSettings
$null = Wait-AppLanguageEntry '應用程式語言' '繁體中文' 12
$restartedTraditional = @(Get-UiNodes $Device)
Assert-TextPresent $restartedTraditional '個人設定' 'Traditional Settings after cold start'
Assert-TextPresent $restartedTraditional '書架類型' 'Traditional Settings after cold start'
Shot 'n40-language-traditional-restart'
Write-Output 'PASS: Traditional Chinese applies immediately, translates Settings and its embedded entries, and persists across a cold start.'

# 4. Apply English from a cold-started Traditional session.
Apply-AppLanguage 'en' 'App language' 'English' | Out-Null
$null = Wait-UiText $Device 'Settings' 10
$englishNodes = @(Get-UiNodes $Device)
foreach ($text in @(
    'Settings', 'Read your way', 'App language', 'English',
    'Shelf layout', 'Multi-voice reading', 'About Jianye Reader'
)) { Assert-TextPresent $englishNodes $text 'English Settings' }
Open-AppLanguagePicker
$englishPicker = @(Get-UiNodes $Device)
foreach ($text in @(
    'App language',
    'Applies to Personal settings and its panels',
    'Only Personal settings and its embedded panels are localized for now. Shelf, Reader, and system controls keep their original language.',
    'Follow system', '简体中文', '繁體中文', 'English',
    'Use system language · Now: ', 'Always use Simplified Chinese',
    'Always use Traditional Chinese', 'Always use English', 'Apply and save'
)) {
    if ($text -eq 'Use system language · Now: ') {
        if (-not ($englishPicker | Where-Object { $_.text -like 'Use system language · Now: *' } | Select-Object -First 1)) {
            throw 'English language picker is missing the system-language description'
        }
    } else {
        Assert-TextPresent $englishPicker $text 'English language picker'
    }
}
Shot 'n40-language-picker-en'
& hdc -t $Device shell uitest uiInput keyEvent Back | Out-Null
Wait-UiGone 'languagePanel' 10
$null = Wait-AppLanguageEntry 'App language' 'English' 10

Open-PersonalSettings
$null = Wait-AppLanguageEntry 'App language' 'English' 12
$restartedEnglish = @(Get-UiNodes $Device)
Assert-TextPresent $restartedEnglish 'Settings' 'English Settings after cold start'
Assert-TextPresent $restartedEnglish 'App language' 'English Settings after cold start'
Assert-TextPresent $restartedEnglish 'Shelf layout' 'English Settings after cold start'
Shot 'n40-language-english-restart'
Write-Output 'PASS: English applies immediately, translates Settings and its embedded entries, and persists across a cold start.'

# 5. Return to Follow system from the English picker and confirm the copy resolves
# to the current system language. Capture that language for portable assertions.
Open-AppLanguagePicker
$systemDescription = @(Get-UiNodes $Device) | Where-Object { $_.text -like 'Use system language · Now: *' } | Select-Object -First 1
if (-not $systemDescription) { throw 'System-language option description is missing' }
$systemNow = ([string]$systemDescription.text).Substring('Use system language · Now: '.Length)
switch ($systemNow) {
    'Simplified Chinese' { $expectedSystemTitle = '应用语言'; $expectedSystemSummary = '跟随系统 · 简体中文'; $expectedSystemPage = '个人设置' }
    'Traditional Chinese' { $expectedSystemTitle = '應用程式語言'; $expectedSystemSummary = '跟隨系統 · 繁體中文'; $expectedSystemPage = '個人設定' }
    'English' { $expectedSystemTitle = 'App language'; $expectedSystemSummary = 'Follow system · English'; $expectedSystemPage = 'Settings' }
    default { throw "Unsupported system language reported by the picker: $systemNow" }
}
Click-UiNode $Device (Wait-UiNode $Device 'languageOption_system' 8) | Out-Null
Start-Sleep -Milliseconds 250
Click-UiNode $Device (Wait-UiNode $Device 'languageConfirm' 8) | Out-Null
Wait-UiGone 'languagePanel' 12
$null = Wait-AppLanguageEntry $expectedSystemTitle $expectedSystemSummary 12
$null = Wait-UiText $Device $expectedSystemPage 10
Shot 'n40-language-follow-system'

Open-PersonalSettings
$null = Wait-AppLanguageEntry $expectedSystemTitle $expectedSystemSummary 12
$systemRestarted = @(Get-UiNodes $Device)
Assert-TextPresent $systemRestarted $expectedSystemTitle 'Follow system after cold start'
Write-Output "PASS: Follow system persists across a cold start and resolves to the device language: $systemNow."

# 6. Leave the device the way the run started: restore an explicit initial choice,
# or keep Follow system when that was already the initial state.
if ($initialPreference -ne 'system') {
    $restore = Get-OptionState $initialSummary
    Apply-AppLanguage $restore[0] $restore[1] $restore[2] | Out-Null
$null = Wait-UiText $Device $restore[1] 10
    Write-Output "Restored initial app language: $initialPreference ($($restore[1]) / $($restore[2]))"
} else {
    Write-Output 'Initial preference was Follow system; left it at the default.'
}

Write-Output 'PASS: N40 app language defaults/persists, four options work, Settings copy switches immediately, draft requires confirmation, Back is handled, and Follow system resolves to the current system language.'
