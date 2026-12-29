param(
    [Parameter(Mandatory=$true)][string]$OriginalEpubFixtureId,
    [Parameter(Mandatory=$true)][string]$OriginalTxtFixtureId,
    [string]$Device='127.0.0.1:5555'
)
if ($env:YUETING_DISPOSABLE_EMULATOR -ne '1' -or $Device -notmatch '^(127\.0\.0\.1|localhost):\d+$') { throw 'Explicit disposable localhost emulator required; set YUETING_DISPOSABLE_EMULATOR=1.' }

# Run only against original Round3 test books already visible on the shelf.
# This script neither imports books nor persists any folder or preference.
. (Join-Path $PSScriptRoot 'Round3DeviceUi.ps1')
function Node([string]$Id) { return Get-UiNodes $Device | Where-Object id -eq $Id | Select-Object -First 1 }
function Back { & hdc -t $Device shell uitest uiInput keyEvent Back | Out-Null }
function Wait-Gone([string]$Id) {
    $deadline=[DateTime]::UtcNow.AddSeconds(15)
    do { if(-not (Node $Id)){return}; Start-Sleep -Milliseconds 100 } while([DateTime]::UtcNow -lt $deadline)
    throw "UI target stayed visible: $Id"
}
function Press-Cover([string]$Id,[double]$X,[double]$Y) {
    $cover=Wait-UiNode $Device ('bookCover_'+$Id)
    $left=[double]$cover.bounds[0]; $top=[double]$cover.bounds[1]
    $xPos=[int]($left+([double]$cover.bounds[2]-$left)*$X)
    $yPos=[int]($top+([double]$cover.bounds[3]-$top)*$Y)
    & devecocli ui longclick --device $Device $xPos $yPos | Out-Null
    Wait-UiNode $Device shelfBatchCancel | Out-Null
    Wait-UiNode $Device shelfBatchCount | Out-Null
}
foreach($id in @($OriginalEpubFixtureId,$OriginalTxtFixtureId)) {
    foreach($point in @(@(0.15,0.15),@(0.85,0.15),@(0.5,0.5),@(0.15,0.85),@(0.85,0.85))) {
        Press-Cover $id $point[0] $point[1]
        Click-UiNode $Device (Node shelfBatchCancel)
        Wait-Gone shelfBatchCancel
    }
}
Press-Cover $OriginalEpubFixtureId 0.5 0.5
Click-UiNode $Device (Wait-UiNode $Device shelfBatchGroup)
Click-UiNode $Device (Wait-UiNode $Device groupCreateCard)
Wait-UiNode $Device groupCreateConfirm | Out-Null
foreach($removed in @('groupClose','groupBack','groupCreate','groupCreateCancel')) {
    if(Node $removed){throw "Retired create-folder action remains: $removed"}
}
# Name edits are drafts: cancelling through system back must discard them.
Click-UiNode $Device (Wait-UiNode $Device groupNameInput)
& devecocli ui text --device $Device 'Round3-discarded-draft' | Out-Null
Back
if(Node groupCreateConfirm){Back}
Wait-UiNode $Device groupCreateCard | Out-Null
Click-UiNode $Device (Node groupCreateCard)
$input=Wait-UiNode $Device groupNameInput
if([string]$input.text -eq 'Round3-discarded-draft'){throw 'Cancelled folder draft survived'}
Back
if(Node groupCreateConfirm){Back}
Wait-UiNode $Device groupCancel | Out-Null
Click-UiNode $Device (Node groupCancel)
if(Node shelfBatchCancel){Click-UiNode $Device (Node shelfBatchCancel)}
Write-Output 'PASS: EPUB/TXT cover corners and centre select the whole card; create-folder exposes only top confirmation; system-back discards the name draft. No folder was saved.'
