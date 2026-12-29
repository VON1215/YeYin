param([string]$Device='127.0.0.1:5555',[string]$ReportDirectory=(Join-Path (Split-Path -Parent $PSScriptRoot) 'test-results'))
if ($env:YUETING_DISPOSABLE_EMULATOR -ne '1' -or $Device -notmatch '^(127\.0\.0\.1|localhost):\d+$') { throw 'Explicit disposable localhost emulator required; set YUETING_DISPOSABLE_EMULATOR=1.' }
New-Item -ItemType Directory -Path $ReportDirectory -Force | Out-Null

. (Join-Path $PSScriptRoot 'DeviceUi.ps1')
function Nodes { Get-UiNodes $Device }
function Node($Items,[string]$Id) { $Items | Where-Object id -eq $Id | Select-Object -First 1 }
function Value($Items,[int]$Kind) { [double](Node $Items "readingValue_$Kind").text }
function Press([string]$Id) {
    $target = Node (Nodes) $Id
    if (-not $target) { throw "UI target is missing: $Id" }
    Click-UiNode $Device $target | Out-Null
    Start-Sleep -Milliseconds 400
}
function Capture([string]$Name) {
    & hdc -t $Device shell snapshot_display -f "/data/local/tmp/$Name.jpeg" | Out-Null
    & hdc -t $Device file recv "/data/local/tmp/$Name.jpeg" (Join-Path $ReportDirectory "$Name.jpeg") | Out-Null
}
function ReopenReader {
    & hdc -t $Device shell aa force-stop com.yueting.reader | Out-Null
    & hdc -t $Device shell aa start -a EntryAbility -b com.yueting.reader | Out-Null
    Start-Sleep -Seconds 2
    $recent = Nodes | Where-Object id -like 'recentBook_*' | Select-Object -First 1
    if (-not $recent) { throw 'Recent book missing after cold start' }
    Click-UiNode $Device $recent
    Start-Sleep -Milliseconds 800
    Show-ReaderChrome $Device
    Press 'readerStyle'
    Wait-UiNode $Device 'readingCustomLayout' | Out-Null
    Press 'readingCustomLayout'
    Wait-UiNode $Device 'readingPlus_7' | Out-Null
}

$initial = Nodes
if (-not (Node $initial readingPlus_7)) {
    Show-ReaderChrome $Device
    Press 'readerStyle'
    Wait-UiNode $Device 'readingCustomLayout' | Out-Null
    Press 'readingCustomLayout'
    Wait-UiNode $Device 'readingPlus_7' | Out-Null
    $initial = Nodes
}
if ((Value $initial 6) -ne 2 -or (Value $initial 7) -ne 2) { throw 'N28 regression requires the migrated default 2/2 margins' }
$header = Node $initial readerHeaderFrame
$headerText = Node $initial readerPageHeader
$footer = Node $initial readerFooterFrame
$footerBounds = $footer.bounds -join ','
$counterNode = Node $initial readerPageCounter
$surface = Node $initial readerTapSurface
$top = $surface.bounds[1]
$bottom = $surface.bounds[3]
if ($header.bounds[3] -ne $top -or $footer.bounds[1] -ne $bottom) { throw 'Reader text column is not bounded by the two bars' }
$headerOffset = (($headerText.bounds[1] + $headerText.bounds[3]) / 2) - $header.bounds[1]
$footerGap = $footer.bounds[3] - (($counterNode.bounds[1] + $counterNode.bounds[3]) / 2)
if ($headerOffset -gt 50 -or $headerOffset -lt 30) { throw "Header text is not vertically centered in its compact bar: offset $headerOffset px" }
if ($footerGap -gt 45 -or $footerGap -lt 30) { throw "Footer text is not vertically centered in its compact bar: gap $footerGap px" }
$counter = $counterNode.text
if ($counter -notmatch '^\d+ / \d+$') { throw "Default margins did not produce a complete page counter: $counter" }
Capture 'n28-layout-default'

# A migrated value is writable by the reader: header 2 -> 0 moves the text column up.
Press 'readingMinus_6'
$zeroHeader = Nodes
if ((Value $zeroHeader 6) -ne 0 -or (Value $zeroHeader 7) -ne 2) { throw 'Header did not reach a user-selected zero independently' }
if ((Node $zeroHeader readerTapSurface).bounds[1] -ge $top) { throw 'Zero header margin did not move the text column upward' }
if (((Node $zeroHeader readerFooterFrame).bounds -join ',') -ne $footerBounds) { throw 'Header change moved the footer bar' }

# Footer 2 -> 6 moves the text column upward, independently of the zero header margin.
Press 'readingPlus_7'
Press 'readingPlus_7'
$manual = Nodes
if ((Value $manual 6) -ne 0 -or (Value $manual 7) -ne 6) { throw 'Footer did not reach six while header remained at zero' }
if ((Node $manual readerTapSurface).bounds[3] -ge $bottom) { throw 'Six-unit footer margin did not reserve bottom space' }
$manualTop = (Node $manual readerTapSurface).bounds[1]
$manualBottom = (Node $manual readerTapSurface).bounds[3]
Capture 'n28-layout-manual'

# Revision 1 protects both an explicit zero and a non-default value across a cold start.
ReopenReader
$restored = Nodes
if ((Value $restored 6) -ne 0 -or (Value $restored 7) -ne 6) { throw 'Revision 1 did not retain the explicit zero and six after cold start' }
if ((Node $restored readerTapSurface).bounds[1] -ne $manualTop -or (Node $restored readerTapSurface).bounds[3] -ne $manualBottom) { throw 'Restored margins did not restore the same text column' }
$restoredCounter = (Node $restored readerPageCounter).text
if ($restoredCounter -notmatch '^\d+ / \d+$') { throw 'Restored layout lost its whole-book page counter' }
Capture 'n28-layout-restored'

# Return to the product defaults and verify both geometry and saved page.
Press 'readingPlus_6'
Press 'readingMinus_7'
Press 'readingMinus_7'
$final = Nodes
if ((Value $final 6) -ne 2 -or (Value $final 7) -ne 2) { throw 'Default margins were not restored' }
if ((Node $final readerTapSurface).bounds[1] -ne $top -or (Node $final readerTapSurface).bounds[3] -ne $bottom) { throw 'Restored defaults did not restore the original text column' }
if ((Node $final readerPageCounter).text -ne $counter) { throw 'Restoring defaults did not restore the original pagination' }
Press 'readingStyleClose'
Write-Output "PASS: default header/footer centering, migrated margins writable to explicit zero/non-default, cold-start persistence, body geometry, pagination ($counter), defaults restored (header offset $headerOffset px, footer gap $footerGap px)."
