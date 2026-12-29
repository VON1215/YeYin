param([string]$Device='127.0.0.1:5555',[string]$ReportDirectory=(Join-Path (Split-Path -Parent $PSScriptRoot) 'test-results'))
if ($env:YUETING_DISPOSABLE_EMULATOR -ne '1' -or $Device -notmatch '^(127\.0\.0\.1|localhost):\d+$') { throw 'Explicit disposable localhost emulator required; set YUETING_DISPOSABLE_EMULATOR=1.' }
New-Item -ItemType Directory -Path $ReportDirectory -Force | Out-Null

. (Join-Path $PSScriptRoot 'DeviceUi.ps1')
function Open-Settings {
    & hdc -t $Device shell aa force-stop com.yueting.reader|Out-Null
    & hdc -t $Device shell aa start -a EntryAbility -b com.yueting.reader|Out-Null
    Wait-UiNode $Device shelfMenu|Out-Null
    & devecocli ui click --device $Device --id shelfMenu|Out-Null
    Click-UiNode $Device (Get-UiNodes $Device|Where-Object text -eq '个人设置'|Select-Object -First 1)
    Wait-UiNode $Device globalRulesExpand|Out-Null
    if(Get-UiNodes $Device|Where-Object id -eq globalRulesImport){throw 'Global rules should initially be collapsed'}
    & devecocli ui click --device $Device --id globalRulesExpand|Out-Null
    Wait-UiNode $Device globalRulesPage|Out-Null
    Wait-UiNode $Device globalRule_0|Out-Null
}
function Save-Rule {
    $save=Get-UiNodes $Device|Where-Object id -eq globalRuleSave|Select-Object -First 1
    if(-not $save -or ($save.bounds[3]-$save.bounds[1]) -lt 100){throw 'Keyboard obscures the save button'}
    Click-UiNode $Device $save
    $deadline=[DateTime]::UtcNow.AddSeconds(8)
    do {$status=(Get-UiNodes $Device|Where-Object id -eq globalRulesStatus|Select-Object -First 1).text;if($status -eq '已保存'){return}}while([DateTime]::UtcNow -lt $deadline)
    throw "Rule save did not complete: $status"
}
Open-Settings
& devecocli ui click --device $Device --id globalRuleEdit_0|Out-Null
& devecocli ui text --device $Device --id globalRuleTo '图书'|Out-Null
$edited=(Get-UiNodes $Device|Where-Object id -eq globalRuleTo|Select-Object -First 1).text
Save-Rule
if((Get-UiNodes $Device|Where-Object id -eq globalRule_0|Select-Object -First 1).text -ne ('旧书 → '+$edited)){throw 'Edited rule did not update'}
& devecocli ui click --device $Device --id globalRuleAdd|Out-Null
& devecocli ui text --device $Device --id globalRuleFrom '规则界面测试'|Out-Null
if(-not(Get-UiNodes $Device|Where-Object id -eq globalRuleTo)){throw 'Replacement field is hidden when editing original text'}
& devecocli ui text --device $Device --id globalRuleTo '回归成功'|Out-Null
Save-Rule
Open-Settings
if((Wait-UiNode $Device globalRule_1).text -ne '规则界面测试 → 回归成功'){throw 'Added rule was lost after restart'}
& devecocli ui click --device $Device --id globalRuleDelete_1|Out-Null
if(Get-UiNodes $Device|Where-Object id -eq globalRule_1){throw 'Deleted global rule remains'}
& devecocli ui click --device $Device --id globalRulesImport|Out-Null
Wait-UiNode $Device SegmentButton|Out-Null
& hdc -t $Device shell uitest uiInput keyEvent Back|Out-Null
Wait-UiNode $Device globalRulesImport|Out-Null
if((Get-UiNodes $Device|Where-Object id -eq globalRule_0|Select-Object -First 1).text -ne ('旧书 → '+$edited)){throw 'Cancelling import changed the rules'}
& hdc -t $Device shell snapshot_display -f /data/local/tmp/global-rules-settings.jpeg|Out-Null
& hdc -t $Device file recv /data/local/tmp/global-rules-settings.jpeg (Join-Path $ReportDirectory 'global-rules-settings.jpeg')|Out-Null
& devecocli ui click --device $Device --id pageBack|Out-Null
Wait-UiNode $Device globalRulesExpand|Out-Null
if(Get-UiNodes $Device|Where-Object id -eq globalRulesImport){throw 'Import button leaked into personal settings'}
Write-Output 'PASS: arrow entry opens dedicated full rule list; edit and add sheets save above keyboard; restart persistence, delete, picker/cancel and returning to settings pass; import stays on the rules page.'
