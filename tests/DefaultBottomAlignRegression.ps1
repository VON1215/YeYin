param(
    [string]$Device='127.0.0.1:5555',
    [string]$ReportDirectory=(Join-Path (Split-Path -Parent $PSScriptRoot) 'test-results')
)
if ($env:YUETING_DISPOSABLE_EMULATOR -ne '1' -or $Device -notmatch '^(127\.0\.0\.1|localhost):\d+$') { throw 'Explicit disposable localhost emulator required; set YUETING_DISPOSABLE_EMULATOR=1.' }
New-Item -ItemType Directory -Path $ReportDirectory -Force | Out-Null


# N76: bottom alignment is on by default, legacy off preferences migrate once,
# and an explicit opt-out after the migration is retained across restarts.
# Prerequisite: the ohosTest HAP with ReaderBottomAlignFixture is installed.
$ErrorActionPreference='Stop'
. (Join-Path $PSScriptRoot 'DeviceUi.ps1')
. (Join-Path $PSScriptRoot 'AudioSessionUi.ps1')
$ErrorActionPreference='Continue'
$prefDevice='/data/app/el2/100/base/com.yueting.reader/haps/entry/preferences/reading'

function Save-ReaderShot([string]$Name) {
    & hdc -t $Device shell snapshot_display -f "/data/local/tmp/$Name.jpeg" | Out-Null
    & hdc -t $Device file recv "/data/local/tmp/$Name.jpeg" (Join-Path $ReportDirectory "$Name.jpeg") | Out-Null
}

function Start-ReaderApp() {
    & hdc -t $Device shell aa force-stop com.yueting.reader | Out-Null
    Start-Sleep -Milliseconds 700
    & hdc -t $Device shell aa start -a EntryAbility -b com.yueting.reader | Out-Null
    $null=Wait-UiNode $Device 'shelfSearch' 15
}

function Read-ReaderPreference() {
    $temp=Join-Path $env:TEMP ("n76-pref-"+[guid]::NewGuid().ToString('N')+'.xml')
    & hdc -t $Device file recv $prefDevice $temp | Out-Null
    $text=[IO.File]::ReadAllText($temp)
    Remove-Item $temp -Force -ErrorAction SilentlyContinue
    $align=[regex]::Match($text,'<bool key="bottomAlign" value="(true|false)"/>')
    $revision=[regex]::Match($text,'<double key="readerBottomAlignRevision" value="([0-9.]+)"/>')
    return [pscustomobject]@{
        BottomAlign=($align.Success -and $align.Groups[1].Value -eq 'true')
        HasAlign=$align.Success
        Revision=($(if ($revision.Success) { $revision.Groups[1].Value } else { '' }))
    }
}

function Assert-Preference($Actual,[bool]$ExpectedAlign,[string]$ExpectedRevision,[string]$Label) {
    if (-not $Actual.HasAlign -or $Actual.BottomAlign -ne $ExpectedAlign -or $Actual.Revision -ne $ExpectedRevision) {
        throw "$Label preference was not as expected (align=$($Actual.BottomAlign), hasAlign=$($Actual.HasAlign), revision=$($Actual.Revision))"
    }
}

function Read-AlignSwitch([string]$Expected) {
    $raw=Get-RawUiAttributes $Device 'readingBottomAlign'
    $value=("$($raw.checked)").ToLowerInvariant()
    if ($value -ne $Expected) {
        throw "Bottom alignment switch was '$value', expected '$Expected'"
    }
}

function Get-LayoutGap() {
    $nodes=Get-UiNodes $Device
    $surface=$nodes|Where-Object id -eq 'readerTapSurface'|Select-Object -First 1
    $blocks=@($nodes|Where-Object {$_.id -match '^paragraph_[0-9]+_0$'}|Sort-Object {[int](($_.id -split '_')[1])})
    $counter=($nodes|Where-Object id -eq 'readerPageCounter'|Select-Object -First 1).text
    if (-not $surface -or $blocks.Count -eq 0) { throw 'Reader layout nodes are missing' }
    return [pscustomobject]@{
        Gap=([int]$surface.bounds[3]-[int]$blocks[-1].bounds[3])
        Counter=$counter
        Last=$blocks[-1].id
        SurfaceBottom=[int]$surface.bounds[3]
        LastBottom=[int]$blocks[-1].bounds[3]
    }
}

function Open-AlignPanel() {
    Show-ReaderChrome $Device
    Start-Sleep -Seconds 3
    $nodes=Get-UiNodes $Device
    $style=$nodes|Where-Object id -eq 'readerStyle'|Select-Object -First 1
    if (-not $style) { throw 'Reader style button is missing' }
    Click-UiNode $Device $style|Out-Null
    Start-Sleep -Milliseconds 1100
    $null=Wait-UiNode $Device 'readingBottomAlign' 8
}

function Close-AlignPanel() {
    $nodes=Get-UiNodes $Device
    $close=$nodes|Where-Object id -eq 'readingStyleClose'|Select-Object -First 1
    if (-not $close) { throw 'Reader style close button is missing' }
    Click-UiNode $Device $close|Out-Null
    Start-Sleep -Seconds 2
}

function Open-PublicFixture() {
    $null=Open-FixtureBook $Device 'punctuation-layout' 0
    Start-Sleep -Seconds 2
}

# Seed the exact preference shape written by older builds: bottomAlign=false
# and no readerBottomAlignRevision key.
$reset=(& hdc -t $Device shell aa test -b com.yueting.reader -m entry_test -s unittest OpenHarmonyTestRunner -s class 'ReaderBottomAlignFixture#prepareLegacyOff' -s timeout 30000 -w 50 2>&1|Out-String)
if ($reset -notmatch 'Tests run:\s*1,\s*Failure:\s*0,\s*Error:\s*0,\s*Pass:\s*1') {
    throw "Legacy preference fixture did not pass: $reset"
}
& hdc -t $Device shell aa force-stop com.yueting.reader | Out-Null
Start-Sleep -Milliseconds 800
$legacy=Read-ReaderPreference
Assert-Preference $legacy $false '' 'Legacy seed'

# First launch of the new build must migrate the legacy off state to on and
# persist the revision marker used to recognise future explicit opt-outs.
Start-ReaderApp
Start-Sleep -Seconds 2
$migrated=Read-ReaderPreference
Assert-Preference $migrated $true '1.000000' 'Legacy migration'
Open-PublicFixture
Open-AlignPanel
Read-AlignSwitch 'true'
Save-ReaderShot 'n76-auto-migrated-on'
Close-AlignPanel
$on=Get-LayoutGap
if ($on.Gap -lt 0 -or $on.Gap -gt 120) { throw "Default-on text is not bottom aligned: gap=$($on.Gap)px, counter=$($on.Counter)" }
Save-ReaderShot 'n76-auto-bottom-aligned'

# Turning the setting off must store both false and revision 1, and the page
# itself must repaginate back to top alignment.
Open-AlignPanel
$nodes=Get-UiNodes $Device
Click-UiNode $Device ($nodes|Where-Object id -eq 'readingBottomAlign'|Select-Object -First 1)|Out-Null
Start-Sleep -Milliseconds 1200
Read-AlignSwitch 'false'
$manualOff=Read-ReaderPreference
Assert-Preference $manualOff $false '1.000000' 'Manual opt-out'
Save-ReaderShot 'n76-auto-manual-off'
Close-AlignPanel
$off=Get-LayoutGap
if ($off.Gap -le $on.Gap + 80) { throw "Opt-out did not return to top alignment: on gap=$($on.Gap)px, off gap=$($off.Gap)px, counter=$($off.Counter)" }
Save-ReaderShot 'n76-auto-top-aligned'

# The explicit opt-out is not legacy state and must survive a cold start.
Start-ReaderApp
Start-Sleep -Seconds 2
Assert-Preference (Read-ReaderPreference) $false '1.000000' 'Opt-out after restart'
Open-PublicFixture
Open-AlignPanel
Read-AlignSwitch 'false'
Save-ReaderShot 'n76-auto-off-restart'

# Put the user-requested default back on and confirm the live layout recovers.
$nodes=Get-UiNodes $Device
Click-UiNode $Device ($nodes|Where-Object id -eq 'readingBottomAlign'|Select-Object -First 1)|Out-Null
Start-Sleep -Milliseconds 1200
Read-AlignSwitch 'true'
Assert-Preference (Read-ReaderPreference) $true '1.000000' 'Restored default'
Save-ReaderShot 'n76-auto-restored-on'
Close-AlignPanel
$restored=Get-LayoutGap
if ($restored.Gap -lt 0 -or $restored.Gap -gt 120 -or ($restored.Gap -ge $off.Gap)) {
    throw "Restored default is not bottom aligned: on=$($on.Gap)px, off=$($off.Gap)px, restored=$($restored.Gap)px"
}
Save-ReaderShot 'n76-auto-restored-bottom'

Write-Output "PASS: N76 legacy bottomAlign=false (no revision) migrated to on; bottom gaps on=$($on.Gap)px, off=$($off.Gap)px, restored=$($restored.Gap)px; manual opt-out stayed off after cold restart; revision 1 retained; restored on."
