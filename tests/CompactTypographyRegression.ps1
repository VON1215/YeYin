param([string]$Device='127.0.0.1:5555',[string]$ReportDirectory=(Join-Path (Split-Path -Parent $PSScriptRoot) 'test-results'))
if ($env:YUETING_DISPOSABLE_EMULATOR -ne '1' -or $Device -notmatch '^(127\.0\.0\.1|localhost):\d+$') { throw 'Explicit disposable localhost emulator required; set YUETING_DISPOSABLE_EMULATOR=1.' }
New-Item -ItemType Directory -Path $ReportDirectory -Force | Out-Null

. (Join-Path $PSScriptRoot 'DeviceUi.ps1')
function Value([int]$Kind){[double](Get-UiNodes $Device|Where-Object id -eq "readingValue_$Kind"|Select-Object -First 1).text}
function Change-And-Restore([int]$Kind){
    $before=Value $Kind
    & devecocli ui click --device $Device --id "readingPlus_$Kind"|Out-Null
    if((Value $Kind) -le $before){throw "Typography control $Kind did not increase"}
    & devecocli ui click --device $Device --id "readingMinus_$Kind"|Out-Null
    if((Value $Kind) -ne $before){throw "Typography control $Kind did not restore"}
}
$nodes=Get-UiNodes $Device
$panel=$nodes|Where-Object id -eq readingStylePanel|Select-Object -First 1
if(-not ($nodes|Where-Object id -eq readerTapSurface|Select-Object -First 1)){
    # This legacy check starts from any state; establish its own clean reader page.
    & hdc -t $Device shell aa force-stop com.yueting.reader|Out-Null
    & hdc -t $Device shell aa start -a EntryAbility -b com.yueting.reader|Out-Null
    $deadline=[DateTime]::UtcNow.AddSeconds(20)
    do { Start-Sleep -Milliseconds 500; $nodes=Get-UiNodes $Device; $recent=$nodes|Where-Object {$_.id -like 'recentBook_*'}|Select-Object -First 1 } while(-not $recent -and [DateTime]::UtcNow -lt $deadline)
    if(-not $recent){throw 'Compact typography needs a recent book'}
    Click-UiNode $Device $recent|Out-Null
    Wait-UiNode $Device 'readerTapSurface' 20|Out-Null
    Start-Sleep -Milliseconds 900
    $nodes=Get-UiNodes $Device
    $panel=$nodes|Where-Object id -eq readingStylePanel|Select-Object -First 1
}
if($panel -and ($panel.bounds[3]-$panel.bounds[1]) -gt 1200){
    & devecocli ui click --device $Device --id readingStyleClose|Out-Null
    Start-Sleep -Milliseconds 800
    $panel=$null
}
if(-not $panel){
    Show-ReaderChrome $Device
    Wait-UiNode $Device 'readerStyle' 10|Out-Null
    & devecocli ui click --device $Device --id readerStyle|Out-Null
    Wait-UiNode $Device 'readingStylePanel' 10|Out-Null
    Start-Sleep -Milliseconds 600
    $nodes=Get-UiNodes $Device
    $panel=$nodes|Where-Object id -eq readingStylePanel|Select-Object -First 1
}
if(-not $panel -or ($panel.bounds[3]-$panel.bounds[1]) -gt 1200){throw 'Open the compact base font panel first'}
if([double](Get-RawUiAttributes $Device readerTopToolbar).opacity -gt 0){throw 'Reader toolbar should remain hidden'}
$theme=($nodes|Where-Object {$_.id -like 'readingTheme_*' -and $_.text -eq '✓'}|Select-Object -First 1).id
Change-And-Restore 0
& devecocli ui click --device $Device --id readingCustomLayout|Out-Null
foreach($kind in 1..5){Change-And-Restore $kind}
& hdc -t $Device shell snapshot_display -f /data/local/tmp/custom-typography.jpeg|Out-Null
& hdc -t $Device file recv /data/local/tmp/custom-typography.jpeg (Join-Path $ReportDirectory 'custom-typography.jpeg')|Out-Null
& devecocli ui click --device $Device --id readingStyleBack|Out-Null
& devecocli ui click --device $Device --id readingMoreBackgrounds|Out-Null
$nodes=Get-UiNodes $Device
if(@($nodes|Where-Object id -like 'readingTheme_*').Count -ne 18){throw 'More backgrounds did not expose all 18 choices (11 pure colors, 6 textures and custom)'}
& devecocli ui click --device $Device --id readingTheme_blue|Out-Null
if((Get-RawUiAttributes $Device readerContent).backgroundColor -notmatch '(?i)dae5ec$'){throw 'Background selection did not apply to live text'}
& hdc -t $Device shell snapshot_display -f /data/local/tmp/more-backgrounds.jpeg|Out-Null
& hdc -t $Device file recv /data/local/tmp/more-backgrounds.jpeg (Join-Path $ReportDirectory 'more-backgrounds.jpeg')|Out-Null
if($theme){& devecocli ui click --device $Device --id $theme|Out-Null}
& devecocli ui click --device $Device --id readingStyleBack|Out-Null
Start-Sleep -Milliseconds 350
& devecocli ui click --device $Device --id readingStyleClose|Out-Null
Write-Output 'PASS: compact base panel, hidden toolbar, six adjustable values, independent custom and more panels, eighteen live backgrounds.'
