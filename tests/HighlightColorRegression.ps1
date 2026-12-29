param(
    [string]$Device = '127.0.0.1:5555',
    [string]$BookTitle = 'punctuation-layout'
)
if ($env:YUETING_DISPOSABLE_EMULATOR -ne '1' -or $Device -notmatch '^(127\.0\.0\.1|localhost):\d+$') { throw 'Explicit disposable localhost emulator required; set YUETING_DISPOSABLE_EMULATOR=1.' }

. (Join-Path $PSScriptRoot 'AudioSessionUi.ps1')
# R2-04 (N101): the old circular wheel and horizontal brightness slider were
# replaced by the shared HSV rectangle + vertical brightness bar. The editable
# HEX field is the canonical draft value now (the preview text is deliberately
# the real sentence "正在朗读这段文字", not a hex chip).
function Read-Draft { ([string](Get-UiNodes $Device|Where-Object id -eq speechHighlightHex|Select-Object -First 1).text).Trim().ToUpperInvariant() }
function Wait-Draft {
    $deadline = [DateTime]::UtcNow.AddSeconds(8)
    do {
        $node = Get-UiNodes $Device | Where-Object id -eq speechHighlightHex | Select-Object -First 1
        if ($node -and $node.text) { return ([string]$node.text).Trim().ToUpperInvariant() }
        Start-Sleep -Milliseconds 200
    } while ([DateTime]::UtcNow -lt $deadline)
    throw 'Open the custom highlight color editor first'
}
function Pick-Rect([double]$X,[double]$Y) {
    $rect=Get-UiNodes $Device|Where-Object id -eq highlightColorWheel|Select-Object -First 1
    if(-not $rect){throw 'Open the custom highlight color editor first'}
    & devecocli ui click --device $Device ([int]($rect.bounds[0]+$X*($rect.bounds[2]-$rect.bounds[0]))) ([int]($rect.bounds[1]+$Y*($rect.bounds[3]-$rect.bounds[1])))|Out-Null
}
function Pick-Brightness([double]$Y) {
    $bar=Get-UiNodes $Device|Where-Object id -eq highlightBrightness|Select-Object -First 1
    if(-not $bar){throw 'Open the custom highlight color editor first'}
    & devecocli ui click --device $Device ([int](($bar.bounds[0]+$bar.bounds[2])/2)) ([int]($bar.bounds[1]+$Y*($bar.bounds[3]-$bar.bounds[1])))|Out-Null
}
function Open-ListeningPanel {
    Show-ReaderChrome $Device
    $listen = Wait-UiNode $Device 'readerListen' 10
    Click-UiNode $Device $listen
    Wait-UiNode $Device 'speechHighlightColor' 10 | Out-Null
    Click-UiNode $Device (Wait-UiNode $Device 'speechHighlightColor' 8)
    Wait-Draft | Out-Null
    Start-Sleep -Milliseconds 350
}
& hdc -t $Device shell aa force-stop com.yueting.reader | Out-Null
Start-Sleep -Milliseconds 500
Start-ReaderApp $Device
Wait-UiNode $Device 'shelfMenu' 15 | Out-Null
$null = Open-FixtureBook $Device $BookTitle 0
Open-ListeningPanel
# Brightness bar runs bright (top) to dark (bottom); rect X=hue, Y=saturation.
Pick-Brightness 0.15
Pick-Rect 0.02 0.10
$red=Read-Draft
if($red -notmatch '^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$'){throw "HSV rectangle did not return a hex color (got '$red')"}
$rr=[Convert]::ToInt32($Matches[1],16); $rg=[Convert]::ToInt32($Matches[2],16); $rb=[Convert]::ToInt32($Matches[3],16)
if($rr -lt ($rg + 40) -or $rr -lt ($rb + 40)){throw "HSV hue edge did not select red (got $red)"}
Pick-Brightness 0.55
Start-Sleep -Milliseconds 350
$saved=Read-Draft
if($saved -eq $red){throw 'Vertical brightness bar did not change preview color'}
& devecocli ui click --device $Device --id highlightColorSave|Out-Null
Wait-UiNode $Device 'speechHighlightColor' 8 | Out-Null
& devecocli ui click --device $Device --id speechHighlightColor|Out-Null
Wait-Draft | Out-Null
if((Read-Draft) -ne $saved){throw 'Saved color did not reopen unchanged'}
Pick-Rect 0.60 0.15
if((Read-Draft) -eq $saved){throw 'Second HSV rectangle selection did not change draft'}
& devecocli ui click --device $Device --id highlightColorCancel|Out-Null
Wait-UiNode $Device 'speechHighlightColor' 8 | Out-Null
& devecocli ui click --device $Device --id speechHighlightColor|Out-Null
Wait-Draft | Out-Null
if((Read-Draft) -ne $saved){throw 'Top-left back button changed the saved color'}
& hdc -t $Device shell aa force-stop com.yueting.reader | Out-Null
Start-ReaderApp $Device
Wait-UiNode $Device 'shelfMenu' 15 | Out-Null
$null = Open-FixtureBook $Device $BookTitle 0
Open-ListeningPanel
if((Read-Draft) -ne $saved){throw 'Saved custom color was lost across restart'}
& devecocli ui click --device $Device --id highlightColorCancel|Out-Null
Write-Output "PASS: HSV rectangle hue, vertical brightness, preview, top-right save, top-left back, restart persistence ($saved)."
