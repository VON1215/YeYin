param(
    [string]$Device = '127.0.0.1:5555',
    [string]$BookTitle = 'punctuation-layout'
)
if ($env:YUETING_DISPOSABLE_EMULATOR -ne '1' -or $Device -notmatch '^(127\.0\.0\.1|localhost):\d+$') { throw 'Explicit disposable localhost emulator required; set YUETING_DISPOSABLE_EMULATOR=1.' }

$ErrorActionPreference = 'Stop'
. (Join-Path $PSScriptRoot 'AudioSessionUi.ps1')

function Has-Node([string]$Id) {
    return [bool](Get-UiNodes $Device | Where-Object id -eq $Id | Select-Object -First 1)
}

try {
    & hdc -t $Device shell aa force-stop com.yueting.reader | Out-Null
    & hdc -t $Device shell hilog -r | Out-Null
    Start-ReaderApp $Device
    Wait-UiNode $Device 'shelfMenu' 15 | Out-Null
    $null = Open-FixtureBook $Device $BookTitle 0

    # The entry must open an in-page sheet, not a separate Listening route.
    Show-ReaderChrome $Device
    Click-UiNode $Device (Wait-UiNode $Device 'readerListen' 8)
    Wait-UiNode $Device 'listeningPanelClose' 12 | Out-Null
    Wait-UiNode $Device 'listeningExplanation' 8 | Out-Null
    if (-not (Has-Node 'readerPageCounter')) { throw 'Opening Listening left the Reader page tree' }
    if (Has-Node 'pageBack') { throw 'Reader Listening still mounted the old full page' }
    $rolePreview = Wait-UiNodeLike $Device 'rolePreview_*' 15
    Write-Output 'In-page Listening panel opened over the still-mounted Reader'

    # The compact role card is one tappable row: three action buttons are gone,
    # inline metadata directly shows voice name, voice feature and speed, and
    # the independent preview button remains.
    $row = Wait-UiNode $Device 'roleRow_0' 8
    $preview = Wait-UiNodeLike $Device 'rolePreview_role:*' 8
    foreach ($oldId in @('roleVoice_0', 'roleSpeed_0', 'roleCustom_0')) {
        if (Has-Node $oldId) { throw "Old role action button is still rendered: $oldId" }
    }
    $voiceName = Wait-UiNode $Device 'roleVoiceName_0' 8
    $voiceFeature = Wait-UiNode $Device 'roleVoiceFeature_0' 8
    $speedText = Wait-UiNode $Device 'roleSpeedMeta_0' 8
    $voicePrefix = [string][char]0x97F3 + [char]0x8272
    $speedPrefix = [string][char]0x8BED + [char]0x901F
    $multiply = [string][char]0x00D7
    if (-not $voiceName.text -or $voiceName.text.Trim().StartsWith($voicePrefix)) { throw 'Role card voice name is empty or still has the voice label prefix' }
    if (-not $voiceFeature.text -or -not $voiceFeature.text.Trim()) { throw 'Role card is missing the inline voice feature' }
    if (-not $speedText.text -or $speedText.text.Trim().StartsWith($speedPrefix) -or $speedText.text.Trim() -notmatch ('^\d+(\.\d+)?' + [regex]::Escape($multiply) + '$')) { throw "Role card speed must directly show a decimal value with the multiply sign, got: $($speedText.text)" }
    $rowHeight = $row.bounds[3] - $row.bounds[1]
    $previewHeight = $preview.bounds[3] - $preview.bounds[1]
    if ($previewHeight -lt 70) { throw "Role preview target is shorter than 44vp: ${previewHeight}px" }
    if ($rowHeight -ge $previewHeight * 2) { throw "Role card is not compact enough: row ${rowHeight}px vs preview ${previewHeight}px" }
    Write-Output 'Compact role card shows inline voice name / feature / speed with independent preview'

    # Tapping anywhere on the card (not just old buttons) opens the full role editor.
    Click-UiNode $Device $row
    Wait-UiNode $Device 'listeningRoleName' 8 | Out-Null
    Wait-UiNode $Device 'listeningRoleGender' 8 | Out-Null
    Wait-UiNode $Device 'listeningRoleAge' 8 | Out-Null
    Wait-UiNode $Device 'listeningRoleSpeed' 8 | Out-Null
    Wait-UiNode $Device 'listeningRoleVoice' 8 | Out-Null
    Wait-UiNode $Device 'listeningRoleSave' 8 | Out-Null
    if (-not (Has-Node 'readerPageCounter')) { throw 'Role editor left the Reader page tree' }
    if (-not (Has-Node 'listeningPanelClose')) { throw 'Role editor did not remain inside the Listening panel' }

    # The existing voice picker is still reachable from the role editor and
    # custom rows render a description when present.
    Click-UiNode $Device (Wait-UiNode $Device 'listeningRoleVoice' 8)
    Wait-UiNode $Device 'listeningVoiceSearch' 8 | Out-Null
    Wait-UiNode $Device 'listeningVoiceSave' 8 | Out-Null
    if (-not (Has-Node 'listeningPanelClose')) { throw 'Voice picker did not remain inside the Listening panel' }
    $descriptions = @(Get-UiNodes $Device | Where-Object { $_.id -like 'voiceDescription_*' })
    if ($descriptions.Count -lt 1) { throw 'Voice picker rows do not expose descriptions' }
    if (@($descriptions | Where-Object { -not $_.text -or $_.text.Trim().Length -eq 0 }).Count -gt 0) { throw 'A voice picker row has an empty description' }
    Click-UiNode $Device (Wait-UiNode $Device 'listeningVoiceBack' 8)
    Wait-UiNode $Device 'listeningRoleName' 8 | Out-Null
    Click-UiNode $Device (Wait-UiNode $Device 'listeningRoleCancel' 8)
    Wait-UiNode $Device 'roleRow_0' 8 | Out-Null
    Write-Output 'Whole-card tap opened the inline role editor; voice picker stayed inside the sheet'

    # Quiet-time preview remains independent: it starts, can be toggled, and
    # neither closes the panel nor bubbles into the whole-card edit handler.
    $preview = Wait-UiNodeLike $Device 'rolePreview_role:*' 8
    Click-UiNode $Device $preview
    $null = Wait-JsPattern $Device 'JYSPEECH preview requested mode=concurrent' 10
    $null = Wait-JsPattern $Device 'JYSPEECH (preview systemStart|audio bytes=\d+ format=)' 25
    # Keep the running-state checks in one layout dump and toggle immediately:
    # the system preview voice lasts under seven seconds on the emulator.
    $duringPreview = @(Get-UiNodes $Device)
    if (-not ($duringPreview | Where-Object id -eq 'listeningPanelClose')) { throw 'Role preview closed the Listening panel' }
    if ($duringPreview | Where-Object id -eq 'listeningRoleName') { throw 'Role preview click bubbled into the role editor' }
    if (@($duringPreview | Where-Object { $_.id -like 'rolePreview_*' }).Count -lt 1) { throw 'Role preview controls disappeared' }
    $previewNow = $duringPreview | Where-Object { $_.id -like 'rolePreview_role:*' } | Select-Object -First 1
    Click-UiNode $Device $previewNow
    # N113 previews run on a dedicated channel; a short preview may also end naturally.
    $null = Wait-JsPattern $Device 'JYSPEECH preview (stop mode=concurrent|finished)' 12
    if (-not (Has-Node 'listeningPanelClose')) { throw 'Stopping role preview closed the Listening panel' }
    Write-Output 'Independent role preview started and toggled without leaving the panel'

    Click-UiNode $Device (Wait-UiNode $Device 'listeningPanelClose' 8)
    Start-Sleep -Milliseconds 600
    if (Has-Node 'listeningPanelClose') { throw 'Listening panel did not close' }
    if (-not (Has-Node 'readerPageCounter')) { throw 'Reader page was lost after closing Listening panel' }
    Write-Output 'PASS: N44 in-page Listening panel, compact tappable role card with inline metadata, voice descriptions, inline role editor and independent preview.'
} finally {
    try { & hdc -t $Device shell aa force-stop com.yueting.reader | Out-Null } catch {}
}
