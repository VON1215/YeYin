param([string]$Device=$env:YUETING_TEST_DEVICE)
if ($env:YUETING_DISPOSABLE_EMULATOR -ne '1' -or $Device -notmatch '^(127\.0\.0\.1|localhost):\d+$') { throw 'Explicit disposable localhost emulator required; set YUETING_DISPOSABLE_EMULATOR=1.' }

. (Join-Path $PSScriptRoot 'DeviceUi.ps1')
function Run-Fixture([string]$Case) {
    & hdc -t $Device shell aa force-stop com.yueting.reader | Out-Null
    $result=(& hdc -t $Device shell aa test -b com.yueting.reader -m entry_test -s unittest OpenHarmonyTestRunner -s class "FolderUiFixture#$Case" -s timeout 30000 -w 50|Out-String)
    if($result -notmatch 'Tests run: 1, Failure: 0, Error: 0, Pass: 1'){throw "Folder fixture failed: $Case"}
    & hdc -t $Device shell aa force-stop com.yueting.reader | Out-Null
    & hdc -t $Device shell aa start -a EntryAbility -b com.yueting.reader | Out-Null
}
function Check-Silent {
    $nodes=Get-UiNodes $Device
    if($nodes|Where-Object {$_.text -like '正在分析*' -or $_.text -like '已处理 * 本*'}){throw 'Automatic folder sync displayed an import progress/completion message'}
    return $nodes
}
$added=Join-Path $PSScriptRoot 'fixtures\同步新增.txt'
$id='book_'+(Get-FileHash -LiteralPath $added -Algorithm SHA256).Hash.ToLowerInvariant()
try {
    Run-Fixture 'prepareSandboxFolder'
    $folder=Get-UiNodes $Device|Where-Object {$_.id -like 'book_folder:*folder-sync-regression'}|Select-Object -First 1
    $root=$folder.id.Substring('book_folder:'.Length)
    foreach($attempt in 1..3) {
        $nodes=Get-UiNodes $Device
        Click-UiNode $Device ($nodes|Where-Object {$_.id -like 'book_folder:*folder-sync-regression'}|Select-Object -First 1)
        foreach($poll in 1..3){$null=Check-Silent}
        & hdc -t $Device shell uitest uiInput keyEvent Back | Out-Null
    }
    $transfer=(& hdc -t $Device file send -b com.yueting.reader $added ($root+'/同步新增.txt')|Out-String)
    if($transfer -notmatch 'FileTransfer finish'){throw 'Failed to create the new file in the actual sandbox folder'}
    Click-UiNode $Device (Get-UiNodes $Device|Where-Object {$_.id -like 'book_folder:*folder-sync-regression'}|Select-Object -First 1)
    $deadline=[DateTime]::UtcNow.AddSeconds(20)
    do {$nodes=Check-Silent;$book=$nodes|Where-Object id -eq $id|Select-Object -First 1}while(-not $book -and [DateTime]::UtcNow -lt $deadline)
    if(-not $book){throw 'Silent synchronization did not discover the new book'}
    Write-Output 'PASS: three folder reopen cycles show no loading/completion prompt; a newly added file appears automatically.'
} finally { Run-Fixture 'cleanupSandboxFolder' }
