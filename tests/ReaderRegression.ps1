param([string]$Device = '127.0.0.1:5555')
if ($env:YUETING_DISPOSABLE_EMULATOR -ne '1' -or $Device -notmatch '^(127\.0\.0\.1|localhost):\d+$') { throw 'Explicit disposable localhost emulator required; set YUETING_DISPOSABLE_EMULATOR=1.' }

$ErrorActionPreference = 'Stop'
# DevEco CLI and HDC must be available through PATH.
. (Join-Path $PSScriptRoot 'DeviceUi.ps1')
function Get-Nodes($items) { foreach($item in $items) { $item; if($item.children){ Get-Nodes $item.children } } }
function Get-Layout {
    $json = (& devecocli ui layout --device $Device --format json | Out-String)
    return @(Get-Nodes ($json | ConvertFrom-Json))
}
$fixture = Join-Path $PSScriptRoot 'fixtures\空白开头.txt'
$id = (Get-FileHash -LiteralPath $fixture -Algorithm SHA256).Hash.ToLowerInvariant()
& hdc -t $Device file send -b com.yueting.reader $fixture /data/storage/el2/base/files/blank-prefix.txt
& hdc -t $Device shell aa force-stop com.yueting.reader
& hdc -t $Device shell aa start -a EntryAbility -b com.yueting.reader -U /data/storage/el2/base/files/blank-prefix.txt
$deadline = [DateTime]::UtcNow.AddSeconds(15)
do { $nodes = Get-Layout; if($nodes | Where-Object { $_.text -eq '已处理 1 本' }) { break } } while([DateTime]::UtcNow -lt $deadline)
if(-not ($nodes | Where-Object { $_.text -eq '已处理 1 本' })) { throw 'Import did not finish successfully.' }
& hdc -t $Device shell aa force-stop com.yueting.reader
& hdc -t $Device shell aa start -a EntryAbility -b com.yueting.reader
$deadline = [DateTime]::UtcNow.AddSeconds(12)
do { $nodes = Get-Layout; if($nodes | Where-Object { $_.id -eq ('book_' + $id) }) { break } } while([DateTime]::UtcNow -lt $deadline)
& devecocli ui click --device $Device --id ('book_' + $id)
Start-Sleep -Milliseconds 800
Show-ReaderChrome $Device
& devecocli ui click --device $Device --id readerCatalog
$nodes = Get-Layout
$first = $nodes | Where-Object { $_.text -eq '正文' } | Select-Object -Last 1
if(-not $first) { $first = $nodes | Where-Object { $_.text -eq '第一章 开始' } | Select-Object -Last 1 }
if(-not $first) { throw 'Fixture chapter not found in catalog.' }
& devecocli ui click --device $Device ([int](($first.bounds[0]+$first.bounds[2])/2)) ([int](($first.bounds[1]+$first.bounds[3])/2))
$nodes = Get-Layout
if($nodes | Where-Object { $_.text -eq '本节没有文字内容。' }) { throw 'REGRESSION: blank preface is exposed as first chapter.' }
if(-not ($nodes | Where-Object { $_.text -like '这本书开头只有 BOM*' })) { throw 'First chapter body is missing.' }
& devecocli ui click --device $Device --id readerNext
$nodes = Get-Layout
if(-not ($nodes | Where-Object { $_.text -eq '跳到下一节应能继续看到完整正文。' })) { throw 'Second chapter body is missing.' }
Write-Output 'PASS: BOM/blank prefix does not create an empty first chapter; both chapter bodies are readable.'
