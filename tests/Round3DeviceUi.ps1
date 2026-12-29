$ErrorActionPreference='Stop'
[Console]::OutputEncoding=[Text.UTF8Encoding]::new($false)
# DevEco CLI and HDC must be available through PATH.
function R3-Field([string]$Block,[string]$Key) {
    # Some emulator builds fail to JSON-escape quotation marks in originalText.
    # Parse only the known accessibility attributes and never log the full tree.
    $pat='(?s)"'+[regex]::Escape($Key)+'"\s*:\s*"(.*?)"\s*(?=,\s*"[A-Za-z][A-Za-z0-9_]*"\s*:|$)'
    $m=[regex]::Match($Block,$pat); if($m.Success){return $m.Groups[1].Value}
    return ''
}
function Get-UiNodes([string]$Device) {
    if($Device -notmatch '^(127\.0\.0\.1|localhost):\d+$'){throw 'Round3 only permits the local emulator.'}
    $p='/data/local/tmp/r3dot_layout.json'
    & hdc -t $Device shell uitest dumpLayout -p $p | Out-Null
    $raw=(& hdc -t $Device shell cat $p | Out-String)
    try {
      $nodes=[regex]::Matches($raw,'(?s)"attributes"\s*:\s*\{(.*?)\}\s*,\s*"children"')
      foreach($m in $nodes) {
        $a=$m.Groups[1].Value
        $b=[regex]::Match($a,'"bounds"\s*:\s*"\[(-?\d+),(-?\d+)\]\[(-?\d+),(-?\d+)\]"')
        if(-not $b.Success){continue}
        $id=R3-Field $a 'id'; $text=R3-Field $a 'text'
        [pscustomobject]@{id=$id;text=$text;bounds=@([int]$b.Groups[1].Value,[int]$b.Groups[2].Value,[int]$b.Groups[3].Value,[int]$b.Groups[4].Value);opacity=(R3-Field $a 'opacity');backgroundColor=(R3-Field $a 'backgroundColor');textColor=(R3-Field $a 'textColor');enabled=(R3-Field $a 'enabled');selected=(R3-Field $a 'selected');checked=(R3-Field $a 'checked');type=(R3-Field $a 'type')}
      }
    } finally { & hdc -t $Device shell rm $p | Out-Null }
}
function Click-UiNode([string]$Device,$Node) {
    if(-not $Node){throw 'UI target is missing.'}
    & hdc -t $Device shell uitest uiInput click ([int](($Node.bounds[0]+$Node.bounds[2])/2)) ([int](($Node.bounds[1]+$Node.bounds[3])/2))
}
function Wait-UiNode([string]$Device,[string]$Id,[int]$Seconds=15){
    $deadline=[DateTime]::UtcNow.AddSeconds($Seconds)
    do { $node=Get-UiNodes $Device|Where-Object id -eq $Id|Select-Object -First 1;if($node){return $node};Start-Sleep -Milliseconds 100 }while([DateTime]::UtcNow -lt $deadline)
    throw "UI target did not become ready: $Id"
}
function Invoke-ReadingTap([string]$Device,[string]$Region){
    $node=Wait-UiNode $Device readerTapSurface
    $fraction=switch($Region){'Left'{1.0/6}'Right'{5.0/6}default{0.5}}
    & hdc -t $Device shell uitest uiInput click ([int]($node.bounds[0]+($node.bounds[2]-$node.bounds[0])*$fraction)) ([int](($node.bounds[1]+$node.bounds[3])/2))
}
function Get-RawUiAttributes([string]$Device,[string]$Id) { Get-UiNodes $Device|Where-Object id -eq $Id|Select-Object -First 1 }
function Set-ReaderChrome([string]$Device,[bool]$Visible) {
    $deadline=[DateTime]::UtcNow.AddSeconds(12)
    do {
        $raw=Get-RawUiAttributes $Device readerTopToolbar
        if($raw -and $raw.opacity){$shown=[double]$raw.opacity -ge .5;if($shown -eq $Visible){return}}
        Invoke-ReadingTap $Device Center | Out-Null
        Start-Sleep -Milliseconds 520
    }while([DateTime]::UtcNow -lt $deadline)
    throw "Reader controls did not reach visible=$Visible"
}
function Show-ReaderChrome([string]$Device){ Set-ReaderChrome $Device $true }
function Tap-UiNode([string]$Device,$Node,[double]$VerticalFraction=.3) {
    if(-not $Node){throw 'UI target is missing.'}
    & hdc -t $Device shell uitest uiInput click ([int](($Node.bounds[0]+$Node.bounds[2])/2)) ([int]($Node.bounds[1]+($Node.bounds[3]-$Node.bounds[1])*$VerticalFraction))
}

function Set-ReaderControls([string]$Device,[bool]$Visible){ Set-ReaderChrome $Device $Visible }
