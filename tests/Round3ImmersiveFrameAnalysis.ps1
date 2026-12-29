param(
  [Parameter(Mandatory=$true)][string]$FrameDirectory,
  [Parameter(Mandatory=$true)][int[]]$SampleY,
  [int[]]$SampleX=@(5,12,20),
  [string]$OutputCsv=''
)
$ErrorActionPreference='Stop'
Add-Type -AssemblyName System.Drawing
# Offline, synthetic emulator frame analysis. No real user's data or device.
# The reference is each location's first frame, not the neighboring pixel's
# absolute color (a gradient may have an intended small baseline difference).
$items=Get-ChildItem -LiteralPath $FrameDirectory -File | Where-Object {$_.Name -match '^f\d+\.jpe?g$'} | Sort-Object {[int]($_.BaseName.Substring(1))}
if(-not $items){throw 'No fN.jpeg frames found.'}
$rows=@(); $base=@{}
foreach($item in $items){
  $bmp=[System.Drawing.Bitmap]::new($item.FullName)
  try {
    $frame=[int]$item.BaseName.Substring(1)
    foreach($y in $SampleY){
      if($y -lt 0 -or $y -ge $bmp.Height){throw "Invalid y=$y for $($bmp.Height)px frame"}
      $r=0; $g=0; $b=0; $n=0
      foreach($x in $SampleX){
        if($x -lt 0 -or $x -ge $bmp.Width){throw "Invalid x=$x for $($bmp.Width)px frame"}
        $c=$bmp.GetPixel($x,$y); $r+=$c.R; $g+=$c.G; $b+=$c.B; $n++
      }
      $r=[math]::Round($r/$n,2); $g=[math]::Round($g/$n,2); $b=[math]::Round($b/$n,2)
      $l=[math]::Round((0.2126*$r+0.7152*$g+0.0722*$b),2)
      if(-not $base.ContainsKey($y)){$base[$y]=$l}
      $rows += [pscustomobject]@{Frame=$frame;Y=$y;R=$r;G=$g;B=$b;Luma=$l;Delta=[math]::Round($l-$base[$y],2);Ratio=[math]::Round($l/[math]::Max($base[$y],1),4)}
    }
  }finally{$bmp.Dispose()}
}
if($OutputCsv){$rows|Export-Csv -LiteralPath $OutputCsv -NoTypeInformation -Encoding utf8}
$rows|Group-Object Frame|ForEach-Object{
  $g=$_.Group; [pscustomobject]@{Frame=[int]$_.Name;Samples=(($g|ForEach-Object{"$($_.Y):$($_.R),$($_.G),$($_.B) ($($_.Delta))"})-join ' | ')}
}
