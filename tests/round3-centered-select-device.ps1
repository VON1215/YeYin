# Read-only geometry check. Open one of the two Settings dropdowns first.
# Only synthetic geometry is printed. Does not choose an option.
param(
  [Parameter(Mandatory=$true)][string]$Device,
  [ValidateSet(5,6)][int]$ExpectedCount=6
)
if ($env:YUETING_DISPOSABLE_EMULATOR -ne '1' -or $Device -notmatch '^(127\.0\.0\.1|localhost):\d+$') { throw 'Explicit disposable localhost emulator required; set YUETING_DISPOSABLE_EMULATOR=1.' }

. (Join-Path $PSScriptRoot 'Round3DeviceUi.ps1')
$nodes=@(Get-UiNodes $Device)
$rows=@($nodes | Where-Object id -Match '^centeredSelectOption_\d+$')
$labels=@($nodes | Where-Object id -Match '^centeredSelectLabel_\d+$')
if($rows.Count -ne $ExpectedCount){throw "Expected $ExpectedCount visible settings option nodes (found $($rows.Count)); menu must be open and unobscured."}
function MidX($n){return ($n.bounds[0]+$n.bounds[2])/2.0}
function Width($n){return $n.bounds[2]-$n.bounds[0]}
$left=($rows|ForEach-Object {$_.bounds[0]}|Measure-Object -Minimum).Minimum
$top=($rows|ForEach-Object {$_.bounds[1]}|Measure-Object -Minimum).Minimum
$right=($rows|ForEach-Object {$_.bounds[2]}|Measure-Object -Maximum).Maximum
$bottom=($rows|ForEach-Object {$_.bounds[3]}|Measure-Object -Maximum).Maximum
$menu=$nodes|Where-Object {$_.type -match '^(Menu|menu)$' -and $_.bounds[0] -le $left -and $_.bounds[1] -le $top -and $_.bounds[2] -ge $right -and $_.bounds[3] -ge $bottom}|Sort-Object {Width $_}|Select-Object -First 1
if(!$menu){throw 'Native menu bounds unavailable: compare the anonymous geometry against a manually cropped screenshot; no automatic centering claim.'}
$center=MidX $menu
$tolerance=[Math]::Max(2,(Width $menu)*0.015)
"menu width=$([int](Width $menu)) center=$center tolerance=$tolerance"
foreach($row in ($rows|Sort-Object id)){
  $i=$row.id.Substring('centeredSelectOption_'.Length)
  $label=$labels|Where-Object id -eq ('centeredSelectLabel_'+$i)|Select-Object -First 1
  $rowError=[Math]::Abs((MidX $row)-$center)
  if($rowError -gt $tolerance){throw "Option $i center offset $rowError px exceeds tolerance."}
  if(!$label){throw "Option $i label bounds hidden by accessibility grouping: verify glyph ink in screenshot; no automatic centering claim."}
  $labelError=[Math]::Abs((MidX $label)-$center)
  $rowLabelError=[Math]::Abs((MidX $label)-(MidX $row))
  "option=$i rowOffset=$rowError labelOffset=$labelError rowLabelOffset=$rowLabelError"
  if($labelError -gt $tolerance -or $rowLabelError -gt $tolerance){throw "Option $i label not centered."}
}
'PASS: every visible option row and label frame aligns with native menu center; glyph ink requires visual review.'
