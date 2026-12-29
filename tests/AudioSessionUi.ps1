$ErrorActionPreference = 'Stop'
. (Join-Path $PSScriptRoot 'DeviceUi.ps1')

function Get-JsLog([string]$Device) {
    return (& hdc -t $Device shell hilog -x -T JSAPP | Out-String)
}
function Get-JsCount([string]$Log, [string]$Pattern) {
    return ([regex]::Matches($Log, $Pattern)).Count
}
function Get-LastJsNumber([string]$Log, [string]$Pattern) {
    $matches = [regex]::Matches($Log, $Pattern)
    if (-not $matches.Count) { return '' }
    return $matches[$matches.Count - 1].Groups[1].Value
}
function Get-SessionToken([string]$Log) {
    return Get-LastJsNumber $Log 'JYBUFFER ready token=(\d+)'
}
function Wait-JsPattern([string]$Device, [string]$Pattern, [int]$Seconds = 15, [int]$PollMilliseconds = 250) {
    $deadline = [DateTime]::UtcNow.AddSeconds($Seconds)
    do {
        $log = Get-JsLog $Device
        if ($log -match $Pattern) { return $log }
        Start-Sleep -Milliseconds $PollMilliseconds
    } while ([DateTime]::UtcNow -lt $deadline)
    throw "Timed out waiting for JSAPP log: $Pattern"
}
function Wait-JsCount([string]$Device, [string]$Pattern, [int]$Minimum, [int]$Seconds = 20, [int]$PollMilliseconds = 250) {
    $deadline = [DateTime]::UtcNow.AddSeconds($Seconds)
    do {
        $log = Get-JsLog $Device
        if ((Get-JsCount $log $Pattern) -ge $Minimum) { return $log }
        Start-Sleep -Milliseconds $PollMilliseconds
    } while ([DateTime]::UtcNow -lt $deadline)
    throw "Timed out waiting for $Minimum JSAPP log matches: $Pattern"
}
function Wait-JsAfter([string]$Device, [string]$Marker, [string]$Pattern, [int]$Seconds = 60, [int]$PollMilliseconds = 300) {
    $deadline = [DateTime]::UtcNow.AddSeconds($Seconds)
    do {
        $log = Get-JsLog $Device
        $index = $log.LastIndexOf($Marker)
        if ($index -ge 0 -and $log.Substring($index) -match $Pattern) { return $log }
        Start-Sleep -Milliseconds $PollMilliseconds
    } while ([DateTime]::UtcNow -lt $deadline)
    throw "Timed out waiting for JSAPP log after '$Marker': $Pattern"
}
function Wait-UiNodeLike([string]$Device, [string]$Pattern, [int]$Seconds = 20) {
    $deadline = [DateTime]::UtcNow.AddSeconds($Seconds)
    do {
        try {
            $node = Get-UiNodes $Device | Where-Object { $_.id -like $Pattern } | Sort-Object { [double]$_.bounds[1] } | Select-Object -First 1
        } catch { $node = $null }
        if ($node) { return $node }
        Start-Sleep -Milliseconds 300
    } while ([DateTime]::UtcNow -lt $deadline)
    throw "UI target did not become ready: $Pattern"
}
function Wait-UiText([string]$Device, [string]$Text, [int]$Seconds = 8) {
    $deadline = [DateTime]::UtcNow.AddSeconds($Seconds)
    do {
        try {
            $node = Get-UiNodes $Device | Where-Object { $_.text -eq $Text } | Select-Object -First 1
        } catch { $node = $null }
        if ($node) { return $node }
        Start-Sleep -Milliseconds 300
    } while ([DateTime]::UtcNow -lt $deadline)
    throw "UI text did not become ready: $Text"
}
function Set-ReaderControls([string]$Device, [bool]$Visible) {
    for ($attempt = 1; $attempt -le 4; $attempt++) {
        $toolbar = Get-RawUiAttributes $Device 'readerTopToolbar'
        $opacity = 0
        if ($toolbar) { $opacity = [double]$toolbar.opacity }
        if (($opacity -ge 0.5) -eq $Visible) { return }
        Invoke-ReadingTap $Device Center
        Start-Sleep -Milliseconds 450
    }
    throw "Reader controls did not become visible=$Visible"
}
function Start-ReaderApp([string]$Device) {
    & hdc -t $Device shell aa start -a EntryAbility -b com.yueting.reader | Out-Null
    Start-Sleep -Milliseconds 1200
}
function Find-LayoutNode($Roots, [string]$Id) {
    foreach ($root in @($Roots)) {
        $stack = New-Object System.Collections.Stack
        $stack.Push($root)
        while ($stack.Count) {
            $node = $stack.Pop()
            if (-not $node) { continue }
            if ($node.id -eq $Id) { return $node }
            foreach ($child in @($node.children)) { if ($child) { $stack.Push($child) } }
        }
    }
    return $null
}
function Collect-TextNodes($Node, $List) {
    if (-not $Node) { return }
    if ($Node.type -eq 'Text' -and $Node.text) { [void]$List.Add($Node) }
    foreach ($child in @($Node.children)) { if ($child) { Collect-TextNodes $child $List } }
}
function Wait-ReaderSettled([string]$Device, [int]$Seconds = 12) {
    # Opening a chapter can finish before its page layout/counter is ready.
    # Tapping the centre while the touch surface is still short can land on a
    # paragraph and hide the controls instead of revealing them.
    $deadline = [DateTime]::UtcNow.AddSeconds($Seconds)
    do {
        $nodes = @(Get-UiNodes $Device)
        $surface = $nodes | Where-Object id -eq 'readerTapSurface' | Select-Object -First 1
        $counter = $nodes | Where-Object id -eq 'readerPageCounter' | Select-Object -First 1
        $surfaceReady = $surface -and (($surface.bounds[3] - $surface.bounds[1]) -gt 1800)
        $counterReady = $counter -and $counter.text -match '^\d+ / \d+$'
        if ($surfaceReady -and $counterReady) { return }
        Start-Sleep -Milliseconds 250
    } while ([DateTime]::UtcNow -lt $deadline)
}
function Open-FixtureBook([string]$Device, [string]$BookTitle, [int]$ChapterIndex = -1) {
    $search = $null
    $deadline = [DateTime]::UtcNow.AddSeconds(10)
    do {
        $nodes = Get-UiNodes $Device
        $search = $nodes | Where-Object id -eq 'shelfSearch' | Select-Object -First 1
        if (-not $search) { Start-Sleep -Milliseconds 300 }
    } while (-not $search -and [DateTime]::UtcNow -lt $deadline)
    if ($search) {
        Click-UiNode $Device $search
        Start-Sleep -Milliseconds 300
        $nodes = Get-UiNodes $Device
        Click-UiNode $Device ($nodes | Where-Object id -eq 'shelfQuery' | Select-Object -First 1)
        & devecocli ui text --device $Device $BookTitle | Out-Null
        Start-Sleep -Milliseconds 500
        & hdc -t $Device shell uitest uiInput keyEvent Back | Out-Null
        Start-Sleep -Milliseconds 500
    }
    $deadline = [DateTime]::UtcNow.AddSeconds(10)
    $titleNode = $null
    $nodes = @()
    do {
        $nodes = Get-UiNodes $Device
        $titleNode = $nodes | Where-Object { $_.id -like 'bookTitle_*' -and $_.text -eq $BookTitle } | Select-Object -First 1
        if (-not $titleNode) { Start-Sleep -Milliseconds 300 }
    } while (-not $titleNode -and [DateTime]::UtcNow -lt $deadline)
    if (-not $titleNode) { throw "Public narration fixture is not on the shelf: $BookTitle" }
    # The title node exposes the raw persisted book id (Speech logs use book.id);
    # shelf cards prefix that raw id with "book_" for their own element ids.
    $bookId = $titleNode.id.Substring('bookTitle_'.Length)
    $book = $nodes | Where-Object id -eq ('book_' + $bookId) | Select-Object -First 1
    if (-not $book) { $book = $titleNode }
    Click-UiNode $Device $book
    Wait-UiNode $Device 'readerFloatingListen' 10 | Out-Null
    Wait-ReaderSettled $Device 12
    Start-Sleep -Milliseconds 500
    if ($ChapterIndex -ge 0) {
        $chapterPattern = '^' + [char]0x7B2C + '.+' + [char]0x7AE0
        Set-ReaderControls $Device $true
        $nodes = Get-UiNodes $Device
        $catalog = $nodes | Where-Object id -eq 'readerCatalog' | Select-Object -First 1
        if (-not $catalog) { throw 'Reader catalog control is missing' }
        Click-UiNode $Device $catalog
        $deadline = [DateTime]::UtcNow.AddSeconds(8)
        $chapters = @()
        do {
            try {
                $roots = (& devecocli ui layout --device $Device --format json | Out-String) | ConvertFrom-Json
                $drawer = Find-LayoutNode $roots 'directoryDrawer'
            } catch { $drawer = $null }
            $chapters = @()
            if ($drawer) {
                $texts = New-Object System.Collections.ArrayList
                Collect-TextNodes $drawer $texts
                $chapters = @($texts | Where-Object { $_.text -match $chapterPattern } | Sort-Object { [double]$_.bounds[1] })
            }
            if ($chapters.Count -le $ChapterIndex) { Start-Sleep -Milliseconds 200 }
        } while ($chapters.Count -le $ChapterIndex -and [DateTime]::UtcNow -lt $deadline)
        if ($chapters.Count -le $ChapterIndex) { throw "Could not find chapter index $ChapterIndex in the public fixture" }
        Click-UiNode $Device $chapters[$ChapterIndex]
        Start-Sleep -Milliseconds 900
        Wait-ReaderSettled $Device 12
        Start-Sleep -Milliseconds 500
        Wait-UiNode $Device 'readerFloatingListen' 8 | Out-Null
        Set-ReaderControls $Device $true
    }
    return $bookId
}
function Start-Narration([string]$Device) {
    Set-ReaderControls $Device $true
    # N134: the Reader has only one circular listening entry. Pressing it while
    # idle starts narration and opens the player page; every playback control
    # (pause/resume/stop/roles) now lives in that player.
    $nodes = Get-UiNodes $Device
    if (-not ($nodes | Where-Object id -eq 'playerPage')) {
        $circle = Wait-UiNode $Device 'readerFloatingListen' 8
        Click-UiNode $Device $circle
        $null = Wait-UiNode $Device 'playerPage' 12
    }
    # Cloud TTS emits JYBUFFER/audio-bytes, while installed system voices play
    # directly. Both paths log the common "play session=... chapter=..." line,
    # which is the stable readiness signal for narration regressions.
    $log = Wait-JsPattern $Device 'JYSPEECH play session=\d+ chapter=' 20
    $token = Get-LastJsNumber $log 'JYSPEECH play session=(\d+) chapter='
    if (-not $token) { throw 'Could not read the active Speech session id from logs' }
    # N134: Start-Narration is used by Reader-level UI regressions. Confirm that
    # the idle circle opened Player, then return to the Reader so the caller can
    # exercise page overlays, panels or the play/pause and stop circles.
    Click-UiNode $Device (Wait-UiNode $Device 'pageBack' 8)
    $null = Wait-UiNode $Device 'readerTapSurface' 12
    Start-Sleep -Milliseconds 800
    Set-ReaderControls $Device $true
    return [pscustomobject]@{ Token = $token; Log = $log }
}
