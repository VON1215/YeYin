param([string]$Device='127.0.0.1:5555',[string]$ReportDirectory=(Join-Path (Split-Path -Parent $PSScriptRoot) 'test-results'))
if ($env:YUETING_DISPOSABLE_EMULATOR -ne '1' -or $Device -notmatch '^(127\.0\.0\.1|localhost):\d+$') { throw 'Explicit disposable localhost emulator required; set YUETING_DISPOSABLE_EMULATOR=1.' }
New-Item -ItemType Directory -Path $ReportDirectory -Force | Out-Null

. (Join-Path $PSScriptRoot 'DeviceUi.ps1')
function Open-Book([string]$Name) {
    & hdc -t $Device shell aa force-stop com.yueting.reader|Out-Null
    & hdc -t $Device shell aa start -a EntryAbility -b com.yueting.reader|Out-Null
    Wait-UiNode $Device shelfMenu|Out-Null
    & devecocli ui click --device $Device --id shelfSearch|Out-Null
    Start-Sleep -Milliseconds 300
    & devecocli ui click --device $Device --id shelfQuery|Out-Null
    & devecocli ui text --device $Device $Name|Out-Null
    Start-Sleep -Milliseconds 500
    & hdc -t $Device shell uitest uiInput keyEvent Back|Out-Null
    Start-Sleep -Milliseconds 400
    $deadline=[DateTime]::UtcNow.AddSeconds(10)
    do {$book=Get-UiNodes $Device|Where-Object id -like 'book_*'|Select-Object -First 1;if($book){break}}while([DateTime]::UtcNow -lt $deadline)
    Click-UiNode $Device $book
    Wait-UiNode $Device readerTapSurface|Out-Null
    Show-ReaderChrome $Device
    Wait-UiNode $Device readerMore|Out-Null
}
function Open-Rules {
    if([double](Get-RawUiAttributes $Device readerTopToolbar).opacity -lt 0.5){Invoke-ReadingTap $Device Center}
    & devecocli ui click --device $Device --id readerMore|Out-Null
    Click-UiNode $Device (Get-UiNodes $Device|Where-Object text -eq '本书替换规则'|Select-Object -Last 1)
    Wait-UiNode $Device useGlobalReplacements|Out-Null
}
function Assert-Checked([bool]$Value) {
    if((Get-RawUiAttributes $Device useGlobalReplacements).checked -ne $Value.ToString().ToLowerInvariant()){throw 'Per-book global replacement checkbox has the wrong state'}
}
function Assert-Body([string]$Expected) {
    $deadline=[DateTime]::UtcNow.AddSeconds(8)
    do {$text=(Get-UiNodes $Device|Where-Object id -like 'paragraph_*'|ForEach-Object text)-join '';if($text.Contains($Expected)){return}}while([DateTime]::UtcNow -lt $deadline)
    throw "Rendered body missing expected text: $Expected"
}
Open-Book '全局规则测试甲'
Assert-Body '小舟带着旧书来到阅览室。'
Open-Rules
Assert-Checked $false
& devecocli ui click --device $Device --id useGlobalReplacements|Out-Null
Assert-Checked $true
Assert-Body '小舟带着新书来到阅览室。'
& hdc -t $Device shell snapshot_display -f /data/local/tmp/global-rules-book.jpeg|Out-Null
& hdc -t $Device file recv /data/local/tmp/global-rules-book.jpeg (Join-Path $ReportDirectory 'global-rules-book.jpeg')|Out-Null
Open-Book '全局规则测试甲'
Assert-Body '小舟带着新书来到阅览室。'
Open-Rules
Assert-Checked $true
Open-Book '全局规则测试乙'
Assert-Body '小舟带着旧书来到阅览室。'
Open-Rules
Assert-Checked $false
Open-Book '全局规则测试甲'
Open-Rules
& devecocli ui click --device $Device --id useGlobalReplacements|Out-Null
Assert-Checked $false
Assert-Body '小舟带着旧书来到阅览室。'
Write-Output 'PASS: global rules default off; book rules still apply; enable updates body; restart retains state; a second book stays off; disable restores original global matches.'
