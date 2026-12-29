$ErrorActionPreference = 'Stop'
# DevEco CLI and HDC must be available through PATH.
function Expand-UiNodes($items) {
    foreach ($item in $items) { $item; if ($item.children) { Expand-UiNodes $item.children } }
}
function Get-UiNodes([string]$Device) {
    $json = (& devecocli ui layout --device $Device --format json | Out-String)
    return @(Expand-UiNodes ($json | ConvertFrom-Json))
}
function Click-UiNode([string]$Device, $Node) {
    if (-not $Node) { throw 'UI target is missing.' }
    & devecocli ui click --device $Device ([int](($Node.bounds[0] + $Node.bounds[2])/2)) ([int](($Node.bounds[1] + $Node.bounds[3])/2))
}
function Wait-UiNode([string]$Device,[string]$Id,[int]$Seconds=15) {
    $deadline=[DateTime]::UtcNow.AddSeconds($Seconds)
    do {
        try {$node=Get-UiNodes $Device|Where-Object id -eq $Id|Select-Object -First 1;if($node){return $node}}catch{}
    }while([DateTime]::UtcNow -lt $deadline)
    throw "UI target did not become ready: $Id"
}
function Invoke-ReadingTap([string]$Device, [string]$Region) {
    $node = Get-UiNodes $Device | Where-Object id -eq readerTapSurface | Select-Object -First 1
    if (-not $node) { throw 'Reader touch surface is missing.' }
    $fraction = switch ($Region) { 'Left' { 1.0/6 } 'Right' { 5.0/6 } default { 0.5 } }
    & devecocli ui click --device $Device ([int]($node.bounds[0] + ($node.bounds[2] - $node.bounds[0])*$fraction)) ([int](($node.bounds[1]+$node.bounds[3])/2))
}
function Get-RawUiAttributes([string]$Device, [string]$Id) {
    & hdc -t $Device shell uitest dumpLayout -p /data/local/tmp/jianye_test_layout.json | Out-Null
    $tree=(& hdc -t $Device shell cat /data/local/tmp/jianye_test_layout.json | Out-String)|ConvertFrom-Json
    function Find-Attributes($node, $target) {
        if($node.attributes.id -eq $target){$node.attributes}
        foreach($child in $node.children){Find-Attributes $child $target}
    }
    return Find-Attributes $tree $Id | Select-Object -First 1
}
function Tap-UiNode([string]$Device, $Node, [double]$VerticalFraction=0.3) {
    if (-not $Node) { throw 'UI target is missing.' }
    $x=[int](($Node.bounds[0]+$Node.bounds[2])/2)
    $y=[int]($Node.bounds[1]+($Node.bounds[3]-$Node.bounds[1])*$VerticalFraction)
    Write-Output ("Tap-UiNode at {0},{1}" -f $x, $y)
    & hdc -t $Device shell uinput -T -m $x $y $x $y 90 | Out-Null
}
function Set-ReaderChrome([string]$Device, [bool]$Visible) {
    # Reader opens clean with controls hidden. Legacy interaction scripts that
    # need the toolbar or the bottom card explicitly reveal it through the same
    # center tap a reader uses; assertions about geometry still measure the
    # requested state rather than assuming it was open.
    $deadline = [DateTime]::UtcNow.AddSeconds(10)
    do {
        $raw = Get-RawUiAttributes $Device 'readerTopToolbar'
        if ($raw) {
            $shown = [double]$raw.opacity -ge 0.5
            if ($shown -eq $Visible) { return }
        }
        Invoke-ReadingTap $Device Center
        Start-Sleep -Milliseconds 750
    } while ([DateTime]::UtcNow -lt $deadline)
    throw "Reader controls did not reach visible=$Visible"
}
function Show-ReaderChrome([string]$Device) { Set-ReaderChrome $Device $true }
