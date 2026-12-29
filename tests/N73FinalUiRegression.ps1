param(
    [string]$Device = '127.0.0.1:5555',
    [string]$ReportDirectory = (Join-Path (Split-Path -Parent $PSScriptRoot) 'test-results'),
    [string]$FixtureBook = 'punctuation-layout',
    [switch]$AllowMissingProfile
)
if ($env:YUETING_DISPOSABLE_EMULATOR -ne '1' -or $Device -notmatch '^(127\.0\.0\.1|localhost):\d+$') { throw 'Explicit disposable localhost emulator required; set YUETING_DISPOSABLE_EMULATOR=1.' }
New-Item -ItemType Directory -Path $ReportDirectory -Force | Out-Null


# N73 final UI device regression for the compact CastLibrary, AnalysisSettings
# and Player pages. It verifies measured geometry from the UI tree, not only
# source strings, exercises the analysis save wiring, and walks back through
# every page in the navigation stack. N123 requires saved analysis profiles to
# stay collapsed until the add key or an edit key opens exactly one editor.
#
# The save-wiring check temporarily rotates the active analysis profile name to
# a unique N73R- value, saves, verifies it after reopening, then saves the
# original name again. It never opens the API key visibility control and never
# prints the key field. If there is no saved profile, the script fails by
# default; pass -AllowMissingProfile for a layout-only run.
#
# N130 restores a text-free 50vp floating listen circle when no session is
# active and a live card (with the opposite-corner stop X) when it is. This
# script starts narration from either state, opens Player from the live card,
# and after returning accepts only two meaningful Reader states: still active
# (then presses the X and waits for idle) or naturally finished idle.
#
# Do not run this against a user's daily device: it changes app preferences
# temporarily and captures screenshots into ReportDirectory.
$ErrorActionPreference = 'Stop'
. (Join-Path $PSScriptRoot 'AudioSessionUi.ps1')
New-Item -ItemType Directory -Force -Path $ReportDirectory | Out-Null

function Join-CodePoints([int[]]$Codes) {
    return (-join ($Codes | ForEach-Object { [char]$_ }))
}

$PersonalSettings = Join-CodePoints @(0x4E2A, 0x4EBA, 0x8BBE, 0x7F6E)
$ThinkingLabels = @(
    (Join-CodePoints @(0x5173, 0x95ED)),
    (Join-CodePoints @(0x4F4E)),
    (Join-CodePoints @(0x9AD8)),
    (Join-CodePoints @(0x6700, 0x9AD8))
)
$EditingTitle = Join-CodePoints @(0x7F16, 0x8F91, 0x914D, 0x7F6E)

$script:Scale = 0.0
$script:VpLeft = 0.0
$script:VpTop = 0.0
$script:VpWidth = 0.0
$script:VpHeight = 0.0
$script:ScrollContentTop = 0.0
$script:NeedAnalysisRestore = $false
$script:AnalysisOriginalName = ''
$script:ShotIndex = 0

function Say([string]$Text) {
    Write-Host $Text
}

function Shot([string]$Name) {
    $script:ShotIndex++
    $file = ('n73r-{0:D2}-{1}' -f $script:ShotIndex, $Name)
    & hdc -t $Device shell snapshot_display -f "/data/local/tmp/$file.jpeg" | Out-Null
    Start-Sleep -Milliseconds 350
    & hdc -t $Device file recv "/data/local/tmp/$file.jpeg" (Join-Path $ReportDirectory ($file + '.jpeg')) | Out-Null
}

function Get-NodeBounds($Node) {
    if (-not $Node -or -not $Node.bounds -or @($Node.bounds).Count -lt 4) {
        throw 'UI node has no bounds'
    }
    return @(
        [double]$Node.bounds[0],
        [double]$Node.bounds[1],
        [double]$Node.bounds[2],
        [double]$Node.bounds[3]
    )
}

function Get-NodeWidth($Node) {
    $b = Get-NodeBounds $Node
    return $b[2] - $b[0]
}

function Get-NodeHeight($Node) {
    $b = Get-NodeBounds $Node
    return $b[3] - $b[1]
}

function Get-NodeOrNull([string]$Id) {
    $nodes = @(Get-UiNodes $Device)
    return ($nodes | Where-Object { [string]$_.id -eq $Id } | Select-Object -First 1)
}

function Test-NodeClickable($Node) {
    if (-not $Node -or -not $Node.bounds -or @($Node.bounds).Count -lt 4) { return $false }
    # Before Initialize-Metrics the viewport is unknown; navigation clicks from
    # the shelf only need a non-empty visible node. Metrics are initialized
    # once the first page with a pageBack control is open.
    if ($script:VpWidth -le 0 -or $script:VpHeight -le 0) { return $true }
    $b = Get-NodeBounds $Node
    $cx = ($b[0] + $b[2]) / 2.0
    $cy = ($b[1] + $b[3]) / 2.0
    return ($cx -ge $script:VpLeft -and $cx -le ($script:VpLeft + $script:VpWidth) -and
            $cy -ge $script:VpTop -and $cy -le ($script:VpTop + $script:VpHeight))
}

function Test-NodeInScrollableArea($Node) {
    if (-not (Test-NodeClickable $Node)) { return $false }
    # AnalysisSettings uses a PageHeader with a subtitle (88vp high). Its back
    # button ends 22vp above the scroll viewport, so a node whose centre is
    # still under the header is not actually hittable even though it is inside
    # the screen. This check is only for nodes reached by scrolling.
    $b = Get-NodeBounds $Node
    $cy = ($b[1] + $b[3]) / 2.0
    return ($cy -ge $script:ScrollContentTop)
}

function Initialize-Metrics {
    $nodes = @(Get-UiNodes $Device)
    $root = $null
    foreach ($node in $nodes) {
        if ($node.bounds -and @($node.bounds).Count -ge 4) {
            $b = Get-NodeBounds $node
            $w = $b[2] - $b[0]
            $h = $b[3] - $b[1]
            if ($w -ge 300 -and $h -ge 500) { $root = $node; break }
        }
    }
    if (-not $root) { throw 'Could not find the full-screen root node in ui layout' }
    $rb = Get-NodeBounds $root
    $script:VpLeft = $rb[0]
    $script:VpTop = $rb[1]
    $script:VpWidth = $rb[2] - $rb[0]
    $script:VpHeight = $rb[3] - $rb[1]

    $back = Wait-UiNode $Device 'pageBack' 10
    $backWidth = Get-NodeWidth $back
    if ($backWidth -le 0) { throw 'pageBack has no measurable width' }
    $script:Scale = $backWidth / 44.0
    if ($script:Scale -lt 1.0 -or $script:Scale -gt 6.0) {
        throw ('Unexpected density scale {0:N3} from pageBack width {1}px' -f $script:Scale, $backWidth)
    }
    $script:ScrollContentTop = (Get-NodeBounds $back)[3] + (22.0 * $script:Scale)
    $vpWidth = $script:VpWidth / $script:Scale
    if ($vpWidth -lt 280 -or $vpWidth -gt 900) {
        throw ('Unexpected viewport width {0:N1}vp (root {1}px, scale {2:N3})' -f $vpWidth, $script:VpWidth, $script:Scale)
    }
    Say ('LAYOUT root={0:N0}px x {1:N0}px; scale={2:N3}px/vp; viewport={3:N1}vp x {4:N1}vp' -f $script:VpWidth, $script:VpHeight, $script:Scale, $vpWidth, ($script:VpHeight / $script:Scale))
}

function Assert-NearVp([double]$ActualPx, [double]$ExpectedVp, [string]$Label, [double]$ToleranceVp = 1.5) {
    $actualVp = $ActualPx / $script:Scale
    if ([math]::Abs($actualVp - $ExpectedVp) -gt $ToleranceVp) {
        throw ('{0}: measured {1:N1}vp ({2:N1}px), expected {3:N1}vp +/- {4:N1}vp' -f $Label, $actualVp, $ActualPx, $ExpectedVp, $ToleranceVp)
    }
}

function Assert-MinVp([double]$ActualPx, [double]$MinimumVp, [string]$Label) {
    $actualVp = $ActualPx / $script:Scale
    if ($actualVp -lt ($MinimumVp - 0.5)) {
        throw ('{0}: measured {1:N1}vp ({2:N1}px), expected >= {3:N1}vp' -f $Label, $actualVp, $ActualPx, $MinimumVp)
    }
    Say ('PASS  {0}: {1:N1}vp >= {2:N1}vp' -f $Label, $actualVp, $MinimumVp)
}

function Wait-ClickableNode([string]$Id, [int]$Seconds = 12) {
    $deadline = [DateTime]::UtcNow.AddSeconds($Seconds)
    do {
        try {
            $node = Get-NodeOrNull $Id
            if ($node -and (Test-NodeClickable $node)) { return $node }
        } catch {}
        Start-Sleep -Milliseconds 250
    } while ([DateTime]::UtcNow -lt $deadline)
    throw "UI node did not become clickable: $Id"
}

function Swipe-Scroll([string]$Direction = 'Up') {
    $cx = [int]($script:VpLeft + ($script:VpWidth / 2.0))
    $lower = [int]($script:VpTop + ($script:VpHeight * 0.70))
    $upper = [int]($script:VpTop + ($script:VpHeight * 0.35))
    if ($Direction -eq 'Up') {
        & devecocli ui swipe --device $Device $cx $lower $cx $upper --speed 1000 | Out-Null
    } else {
        & devecocli ui swipe --device $Device $cx $upper $cx $lower --speed 1000 | Out-Null
    }
    Start-Sleep -Milliseconds 550
}

function Wait-ScrollableNode([string]$Id, [int]$MaxSwipes = 5, [int]$Seconds = 12) {
    $deadline = [DateTime]::UtcNow.AddSeconds($Seconds)
    $swipes = 0
    do {
        try {
            $node = Get-NodeOrNull $Id
            if ($node -and (Test-NodeInScrollableArea $node)) { return $node }
        } catch {}
        if ($swipes -lt $MaxSwipes -and [DateTime]::UtcNow -lt $deadline) {
            Swipe-Scroll 'Up'
            $swipes++
        } else {
            Start-Sleep -Milliseconds 250
        }
    } while ([DateTime]::UtcNow -lt $deadline)
    throw "UI node did not become visible after scrolling: $Id"
}

function Wait-InputValue([string]$Id, [string]$Expected, [int]$Seconds = 10) {
    $deadline = [DateTime]::UtcNow.AddSeconds($Seconds)
    $last = ''
    do {
        try {
            $node = Get-NodeOrNull $Id
            if ($node) {
                $last = [string]$node.text
                if ($last -eq $Expected) { return }
            }
        } catch {}
        Start-Sleep -Milliseconds 200
    } while ([DateTime]::UtcNow -lt $deadline)
    throw "Input '$Id' reads '$last'; expected '$Expected'"
}

function Set-InputText([string]$Id, [string]$Value) {
    $node = Wait-ClickableNode $Id 8
    Click-UiNode $Device $node | Out-Null
    Start-Sleep -Milliseconds 350
    & hdc -t $Device shell uitest uiInput keyEvent 2072 2017 | Out-Null
    Start-Sleep -Milliseconds 200
    & devecocli ui text --device $Device $Value | Out-Null
    Start-Sleep -Milliseconds 350
    & hdc -t $Device shell uitest uiInput keyEvent Back | Out-Null
    Start-Sleep -Milliseconds 600
    Wait-InputValue $Id $Value 10
}

function Click-Id([string]$Id) {
    & devecocli ui click --device $Device --id $Id | Out-Null
    Start-Sleep -Milliseconds 450
}

function Start-AtShelf {
    & hdc -t $Device shell aa force-stop com.yueting.reader | Out-Null
    Start-Sleep -Milliseconds 700
    Start-ReaderApp $Device | Out-Null
    $null = Wait-UiNode $Device 'shelfMenu' 20
    $null = Wait-UiNode $Device 'shelfSearch' 10
    Start-Sleep -Milliseconds 450
}

function Open-PersonalSettings {
    $menu = Wait-ClickableNode 'shelfMenu' 12
    Click-UiNode $Device $menu | Out-Null
    $personal = Wait-UiText $Device $PersonalSettings 12
    Click-UiNode $Device $personal | Out-Null
    $null = Wait-UiNode $Device 'multiRoleExpand' 20
    Start-Sleep -Milliseconds 450
}

function Enter-MultiRolePanel {
    $expand = Wait-ClickableNode 'multiRoleExpand' 10
    Click-UiNode $Device $expand | Out-Null
    $null = Wait-UiNode $Device 'multiRolePanel' 10
    Start-Sleep -Milliseconds 350
}

function Open-CastFromPanel {
    $entry = Wait-ClickableNode 'multiRoleCastLibrary' 10
    Click-UiNode $Device $entry | Out-Null
    $null = Wait-UiNode $Device 'castModelRow' 12
    Start-Sleep -Milliseconds 550
}

function Open-CastLibraryFromShelf {
    Start-AtShelf
    Open-PersonalSettings
    Enter-MultiRolePanel
    Open-CastFromPanel
}

function Back-CastToPanel {
    Click-Id 'pageBack'
    $null = Wait-UiNode $Device 'multiRolePanel' 10
    Start-Sleep -Milliseconds 400
}

function Open-AnalysisFromCast {
    $entry = Wait-ClickableNode 'castModelRow' 8
    Click-UiNode $Device $entry | Out-Null
    $null = Wait-UiNode $Device 'analysisNew' 12
    # Wait until async profiles()/active()/select() has settled. N123 stores
    # only compact strips until the add key or an edit key is pressed.
    $deadline = [DateTime]::UtcNow.AddSeconds(8)
    $ready = $false
    $nodes = @()
    do {
        $nodes = @(Get-UiNodes $Device)
        $loading = @($nodes | Where-Object { [string]$_.id -eq 'analysisLoading' }).Count -gt 0
        $profiles = @($nodes | Where-Object { [string]$_.id -like 'analysisProfile_*' })
        $empty = @($nodes | Where-Object { [string]$_.id -eq 'analysisEmptyHint' }).Count -gt 0
        if (-not $loading -and ($profiles.Count -gt 0 -or $empty)) { $ready = $true; break }
        Start-Sleep -Milliseconds 200
    } while ([DateTime]::UtcNow -lt $deadline)
    if (-not $ready) { throw 'AnalysisSettings did not finish loading its saved profile strips.' }
    $collapsed = @($nodes | Where-Object { [string]$_.id -eq 'analysisProviderSelect' -or [string]$_.id -eq 'analysisName' })
    if ($collapsed.Count -gt 0) { throw 'N123 default page still renders the old always-visible form.' }
    $profiles = @($nodes | Where-Object { [string]$_.id -like 'analysisProfile_*' })
    if ($profiles.Count -gt 0) {
        $active = @($nodes | Where-Object { [string]$_.id -like 'analysisCurrent_*' } | Select-Object -First 1)
        if ($active.Count -gt 0) {
            $targetId = [string]$active[0].id
            $targetId = $targetId.Substring('analysisCurrent_'.Length)
        } else {
            $targetId = [string]$profiles[0].id
            $targetId = $targetId.Substring('analysisProfile_'.Length)
        }
        $edit = Wait-UiNode $Device ('analysisEdit_' + $targetId) 8
        Click-UiNode $Device $edit | Out-Null
        $null = Wait-UiNode $Device 'analysisName' 8
        Say 'PASS  N123 saved strips stay collapsed until the edit key expands the active profile.'
    } else {
        $add = Wait-ClickableNode 'analysisNew' 8
        Click-UiNode $Device $add | Out-Null
        $null = Wait-UiNode $Device 'analysisName' 8
        Say 'PASS  N123 empty state stays collapsed until the add key opens a new editor.'
    }
    # Wait until the async secure-store credential read started by select() or
    # reset() has settled. Saving writes that loaded credential back to storage.
    $deadline = [DateTime]::UtcNow.AddSeconds(8)
    $loaded = $false
    do {
        $nameNode = Get-NodeOrNull 'analysisName'
        if ($nameNode -and -not [string]::IsNullOrWhiteSpace([string]$nameNode.text)) { $loaded = $true; break }
        Start-Sleep -Milliseconds 200
    } while ([DateTime]::UtcNow -lt $deadline)
    if (-not $loaded) { throw 'AnalysisSettings editor did not finish loading.' }
    # Leave time for the asynchronous secure-store credential read started by
    # select(); saving writes that loaded credential back to secure storage.
    Start-Sleep -Milliseconds 900
}

function Return-AnalysisToCast {
    Click-Id 'pageBack'
    $null = Wait-UiNode $Device 'castModelRow' 12
    Start-Sleep -Milliseconds 600
}

function Return-AnalysisEditorToCast {
    # Save/restore flows re-open the dedicated editor page. Pop it to the
    # profile list first, then pop the list back to CastLibrary.
    Click-Id 'pageBack'
    $null = Wait-UiNode $Device 'analysisNew' 10
    Start-Sleep -Milliseconds 400
    Click-Id 'pageBack'
    $null = Wait-UiNode $Device 'castModelRow' 12
    Start-Sleep -Milliseconds 600
}

function Assert-CastLayout {
    Say 'CHECK CastLibrary compact layout'
    $card = Wait-UiNode $Device 'castSettingsCard' 8
    $cb = Get-NodeBounds $card
    $leftGutter = $cb[0] - $script:VpLeft
    $rightGutter = ($script:VpLeft + $script:VpWidth) - $cb[2]
    Assert-NearVp $leftGutter 20 'Cast page left gutter'
    Assert-NearVp $rightGutter 20 'Cast page right gutter'
    Assert-NearVp ($cb[2] - $cb[0]) ($script:VpWidth / $script:Scale - 40.0) 'Cast settings card width'

    $model = Wait-UiNode $Device 'castModelRow' 5
    $mb = Get-NodeBounds $model
    Assert-NearVp ($mb[0] - $cb[0]) 16 'castModelRow left inset'
    Assert-NearVp ($cb[2] - $mb[2]) 16 'castModelRow right inset'
    Assert-MinVp ($mb[3] - $mb[1]) 44 'castModelRow height'

    $retired = @(Get-UiNodes $Device | Where-Object { [string]$_.id -in @('castEnabledToggle', 'castEnabledRow') })
    if ($retired.Count -gt 0) { throw 'N109 retired multi-role switch is still rendered.' }

    $list = Wait-UiNode $Device 'castBooksList' 5
    $lb = Get-NodeBounds $list
    Assert-NearVp ($lb[0] - $script:VpLeft) 20 'Cast book list left gutter'
    Assert-NearVp (($script:VpLeft + $script:VpWidth) - $lb[2]) 20 'Cast book list right gutter'

    $deletes = @(Get-UiNodes $Device | Where-Object { [string]$_.id -like 'castDelete_*' })
    foreach ($delete in $deletes) {
        Assert-MinVp (Get-NodeWidth $delete) 44 ('Cast delete target width ' + [string]$delete.id)
        Assert-MinVp (Get-NodeHeight $delete) 44 ('Cast delete target height ' + [string]$delete.id)
    }
    if ($deletes.Count -eq 0) { Say 'INFO  CastLibrary has no saved book rows; row-card geometry is source-tested, list/delete geometry is not exercised on this device state.' }
}

function Scroll-AnalysisEditorToTop {
    # N123 inserts the editor below the fixed header; on some runs the scroll
    # stays at the name field, leaving analysisProviderSelect above the
    # viewport. devecocli's layout only contains visible nodes, so move the
    # editor to the top before snapshotting the N110/N123 geometry.
    for ($i = 0; $i -lt 5; $i++) {
        $nodes = @(Get-UiNodes $Device)
        $providerProbe = $nodes | Where-Object { [string]$_.id -eq 'analysisProviderSelect' } | Select-Object -First 1
        if ($providerProbe -and (Test-NodeInScrollableArea $providerProbe)) { return }
        Swipe-Scroll 'Down'
    }
}

function Check-AnalysisTop {
    Scroll-AnalysisEditorToTop
    $nodes = @(Get-UiNodes $Device)
    $required = @(
        'analysisEditorTitle', 'analysisProviderSelect', 'analysisName', 'analysisBase',
        'analysisKey', 'analysisRefresh', 'analysisModelSelect'
    )
    foreach ($id in $required) {
        if (-not ($nodes | Where-Object { [string]$_.id -eq $id } | Select-Object -First 1)) {
            throw "AnalysisSettings is missing required id: $id"
        }
    }
    Say ('PASS  AnalysisSettings retained ids: ' + ($required -join ', '))

    # N133: the editor is its own pushed page. The list-only add action must
    # be gone while the saved profile is being edited.
    if ($nodes | Where-Object { [string]$_.id -eq 'analysisNew' } | Select-Object -First 1) {
        throw 'N133: analysisNew is still visible on the editor page.'
    }
    $title = $nodes | Where-Object id -eq 'analysisEditorTitle' | Select-Object -First 1
    $isEditing = [string]$title.text -eq $EditingTitle
    if ($isEditing) {
        Say 'PASS  N133: saved-profile editor has no add action in its header.'
    }

    $provider = $nodes | Where-Object id -eq 'analysisProviderSelect' | Select-Object -First 1
    $pb = Get-NodeBounds $provider
    Assert-NearVp ($pb[0] - $script:VpLeft) 36 'analysisProviderSelect left'
    Assert-NearVp (($script:VpLeft + $script:VpWidth) - $pb[2]) 36 'analysisProviderSelect right'
    Assert-NearVp (Get-NodeHeight $provider) 44 'analysisProviderSelect height'

    $name = $nodes | Where-Object id -eq 'analysisName' | Select-Object -First 1
    $nb = Get-NodeBounds $name
    Assert-NearVp ($nb[0] - $script:VpLeft) 36 'analysisName left'
    Assert-NearVp (($script:VpLeft + $script:VpWidth) - $nb[2]) 36 'analysisName right'
    Assert-NearVp (Get-NodeHeight $name) 50 'analysisName height'

    foreach ($id in @('analysisBase', 'analysisKey', 'analysisModelSelect')) {
        $field = $nodes | Where-Object id -eq $id | Select-Object -First 1
        $fb = Get-NodeBounds $field
        Assert-NearVp ($fb[0] - $script:VpLeft) 36 ($id + ' left')
        Assert-NearVp (Get-NodeHeight $field) 50 ($id + ' height')
    }
    $select = $nodes | Where-Object id -eq 'analysisModelSelect' | Select-Object -First 1
    Assert-NearVp (($script:VpLeft + $script:VpWidth) - (Get-NodeBounds $select)[2]) 36 'analysisModelSelect right'
    $key = $nodes | Where-Object id -eq 'analysisKey' | Select-Object -First 1
    $eye = $nodes | Where-Object id -eq 'analysisKeyVisibility' | Select-Object -First 1
    if ($isEditing) {
        # The stored API key is loaded and editable as a masked field, but the
        # reveal control belongs to a brand-new profile only.
        if ($eye) { throw 'N133: edit mode still exposes the API key visibility toggle.' }
        Assert-NearVp (($script:VpLeft + $script:VpWidth) - (Get-NodeBounds $key)[2]) 36 'masked analysisKey right'
        Say 'PASS  N133: saved API key stays masked and edit-only.'
    } else {
        if (-not $eye) { throw 'N133: new-profile editor is missing analysisKeyVisibility.' }
        Assert-MinVp (Get-NodeWidth $eye) 44 'analysisKeyVisibility width'
        Assert-MinVp (Get-NodeHeight $eye) 44 'analysisKeyVisibility height'
        Assert-NearVp ((Get-NodeBounds $eye)[0] - (Get-NodeBounds $key)[2]) 0 'analysisKey to key-eye gap'
        Assert-NearVp (($script:VpLeft + $script:VpWidth) - (Get-NodeBounds $eye)[2]) 36 'analysisKeyVisibility right'
    }

    $refresh = $nodes | Where-Object id -eq 'analysisRefresh' | Select-Object -First 1
    Assert-MinVp (Get-NodeWidth $refresh) 44 'analysisRefresh width'
    Assert-MinVp (Get-NodeHeight $refresh) 44 'analysisRefresh height'
    Assert-NearVp (($script:VpLeft + $script:VpWidth) - (Get-NodeBounds $refresh)[2]) 36 'analysisRefresh right'

    $thinking = @($nodes | Where-Object { [string]$_.text -in $ThinkingLabels -and [string]$_.id -notmatch '^analysis(Profile|Name|Status)' })
    if ($thinking.Count -eq 4) {
        foreach ($item in $thinking) {
            Assert-MinVp (Get-NodeWidth $item) 44 ('thinking option width ' + [string]$item.text)
            Assert-MinVp (Get-NodeHeight $item) 44 ('thinking option height ' + [string]$item.text)
        }
    } elseif ($thinking.Count -eq 0) {
        Say 'SKIP  thinking options are not displayed for the current non-DeepSeek provider.'
    } else {
        throw "Expected four thinking options or none, found $($thinking.Count)."
    }

    Say ("PASS  N133 editor mode verified (editing={0}); input name read (not logged verbatim)." -f $isEditing)

    return [pscustomobject]@{
        HasProfile = $isEditing
        InputName = [string]$name.text
    }
}

function Assert-AnalysisBottom([bool]$HasProfile) {
    # N123 keeps the editor fields and action row inside the 16vp-inset
    # expanded editor, itself inside the 20vp page gutter. The form is taller
    # than one screen, so scroll until both buttons have full height.
    for ($i = 0; $i -lt 4; $i++) {
        $maybeTest = Get-NodeOrNull 'analysisTest'
        $maybeSave = Get-NodeOrNull 'analysisSave'
        if ($maybeTest -and $maybeSave -and
            (Get-NodeHeight $maybeTest) -ge (47.0 * $script:Scale) -and
            (Get-NodeHeight $maybeSave) -ge (47.0 * $script:Scale)) { break }
        Swipe-Scroll 'Up'
    }
    $test = Wait-ScrollableNode 'analysisTest' 6 15
    $save = Wait-ClickableNode 'analysisSave' 8
    Assert-NearVp (Get-NodeHeight $test) 48 'analysisTest height'
    Assert-NearVp (Get-NodeHeight $save) 48 'analysisSave height'
    $viewportVp = $script:VpWidth / $script:Scale
    # The action row is inside the 16vp-inset editor card and the 20vp page
    # gutter, so its available width excludes 40vp, 32vp and the 12vp gap.
    $expectedActionVp = ($viewportVp - 40.0 - 32.0 - 12.0) / 2.0
    Assert-NearVp (Get-NodeWidth $test) $expectedActionVp 'analysisTest width' 2.0
    Assert-NearVp (Get-NodeWidth $save) $expectedActionVp 'analysisSave width' 2.0
    Assert-MinVp (Get-NodeWidth $test) 44 'analysisTest minimum touch width'
    Assert-MinVp (Get-NodeWidth $save) 44 'analysisSave minimum touch width'
    $tb = Get-NodeBounds $test
    $sb = Get-NodeBounds $save
    Assert-NearVp ($tb[0] - $script:VpLeft) 36 'analysisTest left'
    Assert-NearVp (($script:VpLeft + $script:VpWidth) - $sb[2]) 36 'analysisSave right'
    Assert-NearVp ($sb[0] - $tb[2]) 12 'analysisTest to analysisSave gap'
    Say ('PASS  AnalysisSettings actions fit the inset editor with two equal {0:N1}vp targets.' -f $expectedActionVp)

    if ($HasProfile) {
        $delete = Wait-ScrollableNode 'analysisDelete' 4 12
        Assert-MinVp (Get-NodeWidth $delete) 44 'analysisDelete width'
        Assert-MinVp (Get-NodeHeight $delete) 44 'analysisDelete height'
    } else {
        Say 'SKIP  analysisDelete is absent without a saved profile.'
    }
}

function Scroll-AnalysisToTop {
    for ($i = 0; $i -lt 5; $i++) {
        $node = Get-NodeOrNull 'analysisName'
        if ($node -and (Test-NodeInScrollableArea $node)) { return $node }
        Swipe-Scroll 'Down'
    }
    $node = Wait-UiNode $Device 'analysisName' 6
    if (-not (Test-NodeInScrollableArea $node)) { throw 'analysisName is still behind the PageHeader after scrolling to the top.' }
    return $node
}

function Assert-PlayerLayout {
    Say 'CHECK Player compact layout'
    $nodes = @(Get-UiNodes $Device)
    foreach ($id in @('playerPage', 'playerBookTitle', 'playerProgress', 'playerStatus', 'playerSentenceList', 'playerControls', 'playerPreviousChapter', 'playerPrevious', 'playerToggle', 'playerNext', 'playerNextChapter', 'playerVoiceRoles')) {
        if (-not ($nodes | Where-Object { [string]$_.id -eq $id } | Select-Object -First 1)) {
            throw "Player is missing required id or did not finish loading: $id"
        }
    }
    Say 'PASS  Player retained ids plus the N102 chapter and voice-role controls are present.'

    $controls = $nodes | Where-Object id -eq 'playerControls' | Select-Object -First 1
    $cb = Get-NodeBounds $controls
    Assert-NearVp ($cb[0] - $script:VpLeft) 20 'playerControls left'
    Assert-NearVp (($script:VpLeft + $script:VpWidth) - $cb[2]) 20 'playerControls right'
    $previousChapter = $nodes | Where-Object id -eq 'playerPreviousChapter' | Select-Object -First 1
    $previous = $nodes | Where-Object id -eq 'playerPrevious' | Select-Object -First 1
    $toggle = $nodes | Where-Object id -eq 'playerToggle' | Select-Object -First 1
    $next = $nodes | Where-Object id -eq 'playerNext' | Select-Object -First 1
    $nextChapter = $nodes | Where-Object id -eq 'playerNextChapter' | Select-Object -First 1
    foreach ($item in @($previousChapter, $previous, $toggle, $next, $nextChapter)) {
        Assert-MinVp (Get-NodeHeight $item) 44 ('Player control height ' + [string]$item.id)
        Assert-MinVp (Get-NodeWidth $item) 44 ('Player control width ' + [string]$item.id)
    }
    Assert-NearVp (Get-NodeWidth $previousChapter) 44 'playerPreviousChapter width'
    Assert-NearVp (Get-NodeWidth $previous) 44 'playerPrevious width'
    Assert-NearVp (Get-NodeWidth $toggle) 72 'playerToggle width'
    Assert-NearVp (Get-NodeWidth $next) 44 'playerNext width'
    Assert-NearVp (Get-NodeWidth $nextChapter) 44 'playerNextChapter width'
    Assert-NearVp ((Get-NodeBounds $previousChapter)[0] - $script:VpLeft) 20 'playerPreviousChapter left inset'
    Assert-NearVp (($script:VpLeft + $script:VpWidth) - (Get-NodeBounds $nextChapter)[2]) 20 'playerNextChapter right inset'
    if ((Get-NodeBounds $previous)[0] -lt (Get-NodeBounds $previousChapter)[2]) { throw 'Player chapter and sentence buttons overlap on the left.' }
    if ((Get-NodeBounds $next)[2] -gt (Get-NodeBounds $nextChapter)[0]) { throw 'Player chapter and sentence buttons overlap on the right.' }
    $roles = $nodes | Where-Object id -eq 'playerVoiceRoles' | Select-Object -First 1
    Assert-MinVp (Get-NodeWidth $roles) 44 'playerVoiceRoles width'
    Assert-MinVp (Get-NodeHeight $roles) 44 'playerVoiceRoles height'

    $list = $nodes | Where-Object id -eq 'playerSentenceList' | Select-Object -First 1
    $lb = Get-NodeBounds $list
    # The List itself spans the viewport; its 20vp gutter is internal padding,
    # so each sentence (the visible card surface) is inset by 20vp.
    Assert-NearVp ($lb[0] - $script:VpLeft) 0 'playerSentenceList frame left'
    Assert-NearVp (($script:VpLeft + $script:VpWidth) - $lb[2]) 0 'playerSentenceList frame right'
    if ((Get-NodeHeight $list) -gt (600.0 * $script:Scale + 2.5)) { throw 'N139 Player overview exceeded the 600vp cap.' }
    $sentences = @($nodes | Where-Object { [string]$_.id -like 'playerSentence_*' })
    if ($sentences.Count -eq 0) { throw 'Player has no sentence nodes after playerSentenceList became ready.' }
    $first = $sentences | Sort-Object { (Get-NodeBounds $_)[1] } | Select-Object -First 1
    $fb = Get-NodeBounds $first
    Assert-NearVp ($fb[0] - $script:VpLeft) 20 'first Player sentence left'
    Assert-NearVp (($script:VpLeft + $script:VpWidth) - $fb[2]) 20 'first Player sentence right'
    Assert-NearVp (Get-NodeWidth $first) ($script:VpWidth / $script:Scale - 40.0) 'Player sentence width'
    Say ("PASS  Player sentence rows observed: {0}; first sentence spans the 20vp list gutter." -f $sentences.Count)
    Say 'INFO  Player is checked read-only: no play, pause, previous or next control is pressed.'
}

function Restore-AnalysisProfile([string]$OriginalName) {
    Say 'RESTORE active analysis profile name after an interrupted save-wiring check'
    Start-AtShelf
    Open-PersonalSettings
    Enter-MultiRolePanel
    Open-CastFromPanel
    Open-AnalysisFromCast
    $nameNode = Wait-ScrollableNode 'analysisName' 6 8
    if ([string]$nameNode.text -eq $OriginalName) {
        Say 'PASS  RESTORE analysis profile already has its original name.'
        return
    }
    Set-InputText 'analysisName' $OriginalName
    $save = Wait-ScrollableNode 'analysisSave' 6 15
    Click-UiNode $Device $save | Out-Null
    Start-Sleep -Milliseconds 1500
    Return-AnalysisToCast
    Open-AnalysisFromCast
    Wait-InputValue 'analysisName' $OriginalName 12
    Say 'PASS  RESTORE analysis profile name persisted after save and reopen.'
}

try {
    Say 'N73 final UI regression: CastLibrary, AnalysisSettings, Player'
    Open-CastLibraryFromShelf
    Initialize-Metrics
    $null = Wait-UiNode $Device 'pageBack' 8
    Shot 'cast-top'
    Assert-CastLayout

    # N109: the multi-role switch is retired; Assert-CastLayout already verified the forced-on UI.

    # Enter AnalysisSettings through the cast model row.
    Open-AnalysisFromCast
    Shot 'analysis-top'
    $analysisTop = Check-AnalysisTop
    $script:AnalysisOriginalName = [string]$analysisTop.InputName
    $script:NeedAnalysisRestore = $false
    try {
        Assert-AnalysisBottom $analysisTop.HasProfile
        Shot 'analysis-actions'
        if ($analysisTop.HasProfile) {
            if ([string]::IsNullOrWhiteSpace($script:AnalysisOriginalName)) {
                throw 'A saved profile exists but analysisName is empty; refusing to touch it.'
            }
            $existingStatus = Get-NodeOrNull 'analysisStatus'
            if ($existingStatus -and -not [string]::IsNullOrWhiteSpace([string]$existingStatus.text)) {
                throw 'AnalysisSettings already shows an error/status; refusing to re-save the profile.'
            }
            $null = Scroll-AnalysisToTop
            $tempName = 'N73R-' + (Get-Date -Format 'HHmmss')
            Say 'WRITE temporarily rotate the active profile name, save, reopen, then restore it.'
            # Arm the restore guard before the first edit, not only before save:
            # even an edit that never reaches analysisSave must be undone.
            $script:NeedAnalysisRestore = $true
            Set-InputText 'analysisName' $tempName
            $save = Wait-ScrollableNode 'analysisSave' 6 15
            Click-UiNode $Device $save | Out-Null
            Start-Sleep -Milliseconds 1500
            Return-AnalysisToCast
            Open-AnalysisFromCast
            Wait-InputValue 'analysisName' $tempName 12
            Say 'PASS  analysisSave persisted the changed name and analysisActive after reopen.'

            Set-InputText 'analysisName' $script:AnalysisOriginalName
            $save = Wait-ScrollableNode 'analysisSave' 6 15
            Click-UiNode $Device $save | Out-Null
            Start-Sleep -Milliseconds 1500
            Return-AnalysisToCast
            Open-AnalysisFromCast
            Wait-InputValue 'analysisName' $script:AnalysisOriginalName 12
            $script:NeedAnalysisRestore = $false
            Say 'PASS  analysisSave restored and persisted the original profile name.'
        } elseif ($AllowMissingProfile) {
            Say 'SKIP  save wiring: no saved analysis profile and -AllowMissingProfile was passed; layout-only run.'
        } else {
            throw 'Save wiring cannot be verified: no saved analysis profile. Provision a disposable profile or pass -AllowMissingProfile for a layout-only run.'
        }
    } catch {
        $failure = $_
        if ($script:NeedAnalysisRestore -and $script:AnalysisOriginalName) {
            try {
                Restore-AnalysisProfile $script:AnalysisOriginalName
                $script:NeedAnalysisRestore = $false
            } catch {
                Say ("RESTORE FAILED: analysis profile name may still be changed: {0}" -f $_.Exception.Message)
            }
        }
        throw $failure
    }

    # The save-wiring checks leave us on a reopened dedicated editor page.
    # N133: back once lands on the refreshed profile list, back again on CastLibrary.
    Return-AnalysisEditorToCast
    Say 'PASS  N133 editor -> saved-profile list -> N109 CastLibrary back stack is intact.'
    Shot 'cast-returned'

    Back-CastToPanel
    $null = Wait-UiNode $Device 'multiRolePanel' 8
    Click-Id 'pageBack'
    $null = Wait-UiNode $Device 'appLanguageEntry' 10
    Say 'PASS  CastLibrary -> multiRolePanel -> Settings back stack is intact.'
    Click-Id 'pageBack'
    $null = Wait-UiNode $Device 'shelfMenu' 15
    Say 'PASS  Settings -> shelf back stack is intact.'

    # Open the public fixture, return to the shelf, then enter Player from the
    # mini-player card. This also checks the Reader back path.
    $null = Open-FixtureBook $Device $FixtureBook -1
    $null = Wait-UiNode $Device 'readerTapSurface' 12
    # Open-FixtureBook opens at the current page (-1) and therefore does not
    # reveal the Reader controls. Reveal them before trying to click the back
    # button inside the hidden top toolbar.
    $null = Set-ReaderControls $Device $true
    Start-Sleep -Milliseconds 500
    $readerBack = Wait-ClickableNode 'readerBack' 10
    Click-UiNode $Device $readerBack | Out-Null
    $null = Wait-UiNode $Device 'shelfMenu' 15
    # Returning from Reader keeps the shelf's search state. Exit search so the
    # root shelf player/recent dock is visible before looking for it.
    if (@(Get-UiNodes $Device | Where-Object { [string]$_.id -eq 'shelfQuery' }).Count -gt 0) {
        Click-Id 'shelfSearch'
        Start-Sleep -Milliseconds 700
    }
    # N134: recent reading opens Reader with the idle listen circle. Clear any
    # leftover live session with X first, then tap the idle circle to start
    # narration and open Player directly (there is no Reader listening card).
    $playerEntry = Wait-ClickableNode 'shelfRecentReading' 12
    Click-UiNode $Device $playerEntry | Out-Null
    $null = Wait-UiNode $Device 'readerFloatingListen' 12
    $null = Set-ReaderControls $Device $true
    Start-Sleep -Milliseconds 350
    foreach ($old in @('readerFloatingToggle','readerFloatingOpenPlayer','readerFloatingMeta')) {
        if (@(Get-UiNodes $Device | Where-Object { [string]$_.id -eq $old }).Count -gt 0) {
            throw "Retired Reader listening-card node is still visible: $old"
        }
    }
    $entryStop = Get-NodeOrNull 'readerFloatingStop'
    if ($entryStop) {
        Click-UiNode $Device $entryStop | Out-Null
        $deadline = [DateTime]::UtcNow.AddSeconds(10)
        do {
            Start-Sleep -Milliseconds 250
            $entryStop = Get-NodeOrNull 'readerFloatingStop'
        } while ($entryStop -and [DateTime]::UtcNow -lt $deadline)
        if ($entryStop) { throw 'Existing listening session did not stop before the N134 Player entry check.' }
    }
    $listenCircle = Wait-ClickableNode 'readerFloatingListen' 10
    Click-UiNode $Device $listenCircle | Out-Null
    $null = Wait-UiNode $Device 'playerPage' 20
    $null = Wait-UiNode $Device 'playerSentenceList' 20
    Start-Sleep -Milliseconds 800
    Say 'PASS  N134 idle Reader listen circle started narration and opened Player.'
    Shot 'player'
    Assert-PlayerLayout
    Click-Id 'pageBack'
    $null = Wait-UiNode $Device 'readerTapSurface' 12
    $null = Set-ReaderControls $Device $true
    # N134: the fixture is short, so the voice may finish during the Player
    # layout checks. Returning Reader is valid either as the active state
    # (stop X plus the right-hand circle) or as the natural idle circle (no X).
    $deadline = [DateTime]::UtcNow.AddSeconds(12)
    $endState = ''
    do {
        $entryNodes = @(Get-UiNodes $Device)
        $stopNode = $entryNodes | Where-Object { [string]$_.id -eq 'readerFloatingStop' } | Select-Object -First 1
        $circleNode = $entryNodes | Where-Object { [string]$_.id -eq 'readerFloatingListen' } | Select-Object -First 1
        $playerNode = $entryNodes | Where-Object { [string]$_.id -eq 'playerPage' } | Select-Object -First 1
        if (-not $playerNode -and $stopNode -and $circleNode) { $endState = 'active'; break }
        if (-not $playerNode -and -not $stopNode -and $circleNode) { $endState = 'idle'; break }
        Start-Sleep -Milliseconds 250
    } while ([DateTime]::UtcNow -lt $deadline)
    if (-not $endState) { throw 'Reader did not settle into the N134 active circles or natural-idle listen circle after returning from Player.' }
    $retiredCard = @(Get-UiNodes $Device | Where-Object { @('readerFloatingToggle','readerFloatingOpenPlayer','readerFloatingMeta') -contains [string]$_.id })
    if ($retiredCard.Count -gt 0) { throw 'Reader return showed a retired listening-card node.' }
    if ($endState -eq 'active') {
        $stopNode = $null
        $clickedStop = $false
        $deadline = [DateTime]::UtcNow.AddSeconds(6)
        do {
            $stopProbe = Get-NodeOrNull 'readerFloatingStop'
            if ($stopProbe -and (Test-NodeClickable $stopProbe)) {
                Click-UiNode $Device $stopProbe | Out-Null
                $clickedStop = $true
                break
            }
            $probeNodes = @(Get-UiNodes $Device)
            $probeCircle = $probeNodes | Where-Object { [string]$_.id -eq 'readerFloatingListen' } | Select-Object -First 1
            if (-not $stopProbe -and $probeCircle) { $endState = 'idle'; break }
            Start-Sleep -Milliseconds 150
        } while ([DateTime]::UtcNow -lt $deadline)
        if ($endState -eq 'active') {
            if (-not $clickedStop) { throw 'N134 stop X existed but never became clickable.' }
            $deadline = [DateTime]::UtcNow.AddSeconds(10)
            $stopped = $false
            do {
                Start-Sleep -Milliseconds 250
                $afterStop = @(Get-UiNodes $Device)
                $stopLeft = $afterStop | Where-Object { [string]$_.id -eq 'readerFloatingStop' } | Select-Object -First 1
                $circleNow = $afterStop | Where-Object { [string]$_.id -eq 'readerFloatingListen' } | Select-Object -First 1
                if (-not $stopLeft -and $circleNow) { $stopped = $true; break }
            } while ([DateTime]::UtcNow -lt $deadline)
            if (-not $stopped) { throw 'N134 opposite-corner stop X did not restore the idle listen circle.' }
            Say 'PASS  N134 short fixture was still reading after Player; the opposite-corner stop X ended it and restored the idle listen circle.'
        }
    }
    if ($endState -eq 'idle') {
        Say 'PASS  N134 short fixture finished naturally during the Player layout checks; returning Reader showed only the idle listen circle with no stop X and no live card.'
    }
    & hdc -t $Device shell uitest uiInput keyEvent Back | Out-Null
    $null = Wait-UiNode $Device 'shelfMenu' 12
    Say 'PASS  Player -> shelf back stack is intact; Player transports stayed read-only and the N134 active/idle Reader return was verified.'
    Say 'N73 FINAL UI DEVICE REGRESSION: PASS (device layout and reversible state checks).'
} catch {
    throw
}
