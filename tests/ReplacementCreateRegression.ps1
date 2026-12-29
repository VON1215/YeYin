param([string]$Device = '127.0.0.1:5555')
if ($env:YUETING_DISPOSABLE_EMULATOR -ne '1' -or $Device -notmatch '^(127\.0\.0\.1|localhost):\d+$') { throw 'Explicit disposable localhost emulator required; set YUETING_DISPOSABLE_EMULATOR=1.' }

$ErrorActionPreference = 'Stop'
. (Join-Path $PSScriptRoot 'DeviceUi.ps1')

function Save-Shot([string]$Name) {
    $remote = '/data/local/tmp/' + $Name
    $local = Join-Path $PSScriptRoot ('..\..\Reports\0.2.4-phone\' + $Name)
    & hdc -t $Device shell snapshot_display -f $remote | Out-Null
    & hdc -t $Device file recv $remote $local | Out-Null
}
function Open-ReplacePanel {
    Show-ReaderChrome $Device
    Start-Sleep -Milliseconds 500
    Click-UiNode $Device (Wait-UiNode $Device 'readerMore' 8) | Out-Null
    Start-Sleep -Milliseconds 600
    $entry = Get-UiNodes $Device | Where-Object { $_.text -eq '本书替换规则' } | Select-Object -Last 1
    if (-not $entry) { throw 'Book replacement entry is missing in More.' }
    Click-UiNode $Device $entry | Out-Null
    $null = Wait-UiNode $Device 'useGlobalReplacements' 8
    Start-Sleep -Milliseconds 500
}

& (Join-Path $PSScriptRoot 'ReaderRegression.ps1') -Device $Device
Start-Sleep -Milliseconds 700
Open-ReplacePanel
$newButton = Wait-UiNode $Device 'replacementNew' 8
Click-UiNode $Device $newButton | Out-Null
$null = Wait-UiNode $Device 'replacementSourceInput' 8
Start-Sleep -Milliseconds 500

& devecocli ui click --device $Device --id replacementSourceInput | Out-Null
Start-Sleep -Milliseconds 350
& devecocli ui text --device $Device --id replacementSourceInput '完整正文' | Out-Null
Start-Sleep -Milliseconds 1000
$nodes = Get-UiNodes $Device
$source = $nodes | Where-Object { $_.id -eq 'replacementSourceInput' } | Select-Object -First 1
$target = $nodes | Where-Object { $_.id -eq 'replacementInput' } | Select-Object -First 1
if (-not $source -or -not $target) { throw 'The keyboard hid the target field (or the source field) in the new replacement editor.' }
if ($source.bounds[3] -ge $target.bounds[1]) { throw 'New replacement editor fields overlap.' }
Save-Shot 'n81-regression-keyboard.png'

& devecocli ui click --device $Device --id replacementInput | Out-Null
Start-Sleep -Milliseconds 350
& devecocli ui text --device $Device --id replacementInput '完整新文字' | Out-Null
Start-Sleep -Milliseconds 800
$nodes = Get-UiNodes $Device
if (-not ($nodes | Where-Object { $_.id -eq 'replacementInput' -and $_.text -eq '完整新文字' })) { throw 'Replacement text was not entered in the second field.' }
Save-Shot 'n81-regression-filled.png'

Click-UiNode $Device (Wait-UiNode $Device 'replacementApply' 6) | Out-Null
$null = Wait-UiNode $Device 'replacementNew' 10
Start-Sleep -Milliseconds 700
$nodes = Get-UiNodes $Device
if (-not ($nodes | Where-Object { $_.id -like 'paragraph_*' -and $_.text -like '*完整新文字*' })) { throw 'The new rule did not update the displayed paragraph.' }
if (-not ($nodes | Where-Object { $_.text -like '*完整正文 → 完整新文字*' })) { throw 'The created rule is missing from the list.' }
Save-Shot 'n81-regression-list.png'

Click-UiNode $Device (Wait-UiNode $Device 'replacementClose' 6) | Out-Null
Start-Sleep -Milliseconds 900
$nodes = Get-UiNodes $Device
if ($nodes | Where-Object { $_.id -eq 'useGlobalReplacements' }) { throw 'The replacement sheet did not close.' }
if (-not ($nodes | Where-Object { $_.id -like 'paragraph_*' -and $_.text -like '*完整新文字*' })) { throw 'The new replacement disappeared after closing the sheet.' }

# Cold restart: the manually created rule must be saved with the book, and the
# reader must show the replaced text without reopening the rules panel first.
& hdc -t $Device shell aa force-stop com.yueting.reader | Out-Null
& hdc -t $Device shell aa start -a EntryAbility -b com.yueting.reader | Out-Null
$null = Wait-UiNode $Device 'shelfSearch' 15
Start-Sleep -Milliseconds 700
$nodes = Get-UiNodes $Device
$fixture = Join-Path $PSScriptRoot 'fixtures\空白开头.txt'
$fixtureId = (Get-FileHash -LiteralPath $fixture -Algorithm SHA256).Hash.ToLowerInvariant()
$book = $nodes | Where-Object { $_.id -eq ('book_' + $fixtureId) } | Select-Object -First 1
if (-not $book) { throw 'The test shelf did not restore after restart.' }
Click-UiNode $Device $book | Out-Null
$null = Wait-UiNode $Device 'readerTapSurface' 15
Start-Sleep -Seconds 2
$nodes = Get-UiNodes $Device
$saved = $nodes | Where-Object { $_.id -like 'paragraph_*' -and $_.text -like '*完整新文字*' } | Select-Object -First 1
if (-not $saved) { throw 'After cold restart the manually created replacement was not applied.' }

Open-ReplacePanel
$nodes = Get-UiNodes $Device
if (-not ($nodes | Where-Object { $_.text -like '*完整正文 → 完整新文字*' })) { throw 'The created rule was not persisted after cold restart.' }
$delete = $nodes | Where-Object { $_.id -like 'replacementDelete_*' } | Select-Object -First 1
if (-not $delete) { throw 'Delete button is missing for the persisted rule.' }
Click-UiNode $Device $delete | Out-Null
Start-Sleep -Milliseconds 1000
$nodes = Get-UiNodes $Device
if (-not ($nodes | Where-Object { $_.id -like 'paragraph_*' -and $_.text -like '*完整正文*' })) { throw 'Deleting the rule did not restore the original paragraph.' }
Click-UiNode $Device (Wait-UiNode $Device 'replacementClose' 6) | Out-Null
Start-Sleep -Milliseconds 800
$nodes = Get-UiNodes $Device
if ($nodes | Where-Object { $_.id -eq 'useGlobalReplacements' }) { throw 'The replacement sheet did not close after cleanup.' }
if (-not ($nodes | Where-Object { $_.id -like 'paragraph_*' -and $_.text -like '*完整正文*' })) { throw 'The original text was not visible after cleanup.' }
Write-Output 'PASS: New manually creates a two-field rule above the keyboard, applies and persists it, and delete restores the original text.'
