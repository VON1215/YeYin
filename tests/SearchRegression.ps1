param([string]$Device='127.0.0.1:5555')
if ($env:YUETING_DISPOSABLE_EMULATOR -ne '1' -or $Device -notmatch '^(127\.0\.0\.1|localhost):\d+$') { throw 'Explicit disposable localhost emulator required; set YUETING_DISPOSABLE_EMULATOR=1.' }

. (Join-Path $PSScriptRoot 'DeviceUi.ps1')
& (Join-Path $PSScriptRoot 'ReaderRegression.ps1') -Device $Device
function Open-BookSearch {
    # Reader opens with its controls hidden. Reveal them and wait for the
    # toolbar to become interactive before clicking search.
    Set-ReaderChrome $Device $true
    & devecocli ui click --device $Device --id readerSearch
    $deadline=[DateTime]::UtcNow.AddSeconds(8)
    do {$nodes=Get-UiNodes $Device}while(-not($nodes|Where-Object id -eq bookSearchQuery) -and [DateTime]::UtcNow -lt $deadline)
    if(-not($nodes|Where-Object id -eq bookSearchQuery)){throw 'Book search did not open'}
}
function Search-Text([string]$Text) {
    $nodes=Get-UiNodes $Device
    if($nodes|Where-Object id -eq bookSearchClear){ & devecocli ui click --device $Device --id bookSearchClear }
    & devecocli ui click --device $Device --id bookSearchQuery
    & devecocli ui text --device $Device --id bookSearchQuery $Text
    & devecocli ui click --device $Device --id bookSearchSubmit
    $deadline=[DateTime]::UtcNow.AddSeconds(20)
    do {
        Start-Sleep -Milliseconds 150
        $nodes=Get-UiNodes $Device
        $statusNode=$nodes|Where-Object id -eq bookSearchStatus|Select-Object -First 1
        $status=if($statusNode){$statusNode.text}else{''}
    }while(((-not $statusNode) -or $status -like '正在检索*') -and [DateTime]::UtcNow -lt $deadline)
    return $nodes
}
Open-BookSearch
$nodes=Search-Text '开头只有'
$result=$nodes|Where-Object id -like 'bookSearchResult_0_*'|Select-Object -First 1
if(-not $result){throw 'Full-book search did not find the previous chapter'}
Click-UiNode $Device $result
$nodes=Get-UiNodes $Device
if(($nodes|Where-Object id -eq readerPageCounter).text -ne '1 / 2'){throw 'Search result did not jump to its source page'}
if(-not($nodes|Where-Object text -like '这本书开头只有 BOM*')){throw 'Search destination text is wrong'}
Open-BookSearch
$nodes=Search-Text '完整正文'
if(-not($nodes|Where-Object id -like 'bookSearchResult_1_*')){throw 'Search did not find the next chapter'}
$nodes=Search-Text '不存在的检索词987'
if(($nodes|Where-Object id -eq bookSearchStatus).text -ne '没有找到相关文字'){throw 'Missing no-results state'}
if($nodes|Where-Object id -like 'bookSearchResult_*'){throw 'Previous search results were not cleared'}
& hdc -t $Device shell uitest uiInput keyEvent Back
$nodes=Get-UiNodes $Device
if(($nodes|Where-Object id -eq readerPageCounter).text -ne '1 / 2'){throw 'Closing search changed the reading page'}
Write-Output 'PASS: full-book search finds earlier/later chapters; result jumps to exact source page; no-results clears stale hits; closing preserves page.'
