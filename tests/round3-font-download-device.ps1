param(
    [Parameter(Mandatory=$true)][ValidatePattern('^[a-f0-9]{64}$')][string]$OriginalTxtFixtureId,
    [ValidatePattern('^(127\.0\.0\.1|localhost):[0-9]{1,5}$')][string]$Device='127.0.0.1:5555',
    [ValidateRange(30,360)][int]$DownloadTimeoutSeconds=300,
    [switch]$ExpectOfflineFailure,
    [switch]$VerifyRestart
)
if ($env:YUETING_DISPOSABLE_EMULATOR -ne '1' -or $Device -notmatch '^(127\.0\.0\.1|localhost):\d+$') { throw 'Explicit disposable localhost emulator required; set YUETING_DISPOSABLE_EMULATOR=1.' }

# R3-19 only. Run on a dedicated local emulator with the original Round3 TXT
# fixture already imported/visible on the root shelf. No font is selected,
# no preference is edited, no network mode is changed, no book is deleted.
# This script only removes the known public model acquired by this invocation.
$ErrorActionPreference='Stop'
. (Join-Path $PSScriptRoot 'Round3DeviceUi.ps1')
$targetList=@(& hdc list targets | ForEach-Object { $_.Trim() })
if($targetList -notcontains $Device){throw 'Specified local emulator is not connected.'}
$fontKey='neo-xihei'
$fontLabel='霞鹜新晰黑'
$fontAlias='JYReadNeoXiHei'
$downloadId='readerFontDownload_'+$fontKey
$removeId='readerFontRemove_'+$fontKey
$rowId='readerFontOption_'+$fontKey
$script:downloadAttempted=$false
$script:ownedDownload=$false
$script:originalFontLabel=''
function Node([string]$Id) {
    Get-UiNodes $Device | Where-Object id -eq $Id | Select-Object -First 1
}
function Click([string]$Id) {
    Click-UiNode $Device (Wait-UiNode $Device $Id) | Out-Null
}
function Back {
    & hdc -t $Device shell uitest uiInput keyEvent Back | Out-Null
}
function Wait-Gone([string]$Id,[int]$Seconds=15) {
    $deadline=[DateTime]::UtcNow.AddSeconds($Seconds)
    do {
        try { if(-not (Node $Id)){return} } catch {}
        Start-Sleep -Milliseconds 150
    } while([DateTime]::UtcNow -lt $deadline)
    throw "UI target stayed visible: $Id"
}
function Wait-Text([string]$Value,[int]$Seconds=10) {
    $deadline=[DateTime]::UtcNow.AddSeconds($Seconds)
    do {
        try {
            $node=Get-UiNodes $Device | Where-Object text -eq $Value | Select-Object -First 1
            if($node){return $node}
        } catch {}
        Start-Sleep -Milliseconds 150
    } while([DateTime]::UtcNow -lt $deadline)
    throw "Expected control text not visible: $Value"
}
function Node-Text($Node,$Nodes) {
    if(-not $Node){return ''}
    if(-not $Nodes){$Nodes=Get-UiNodes $Device}
    # Round3 helper intentionally returns flattened nodes. Treat only controls
    # wholly within this target's bounds as its text (no unrelated shelf data).
    $bounds=$Node.bounds
    $text=@($Nodes | Where-Object {
        $_.bounds -and $_.text -and $_.bounds[0] -ge $bounds[0] -and $_.bounds[1] -ge $bounds[1] -and
        $_.bounds[2] -le $bounds[2] -and $_.bounds[3] -le $bounds[3]
    } | ForEach-Object { [string]$_.text })
    return ((@([string]$Node.text)+$text) -join ' ').Trim()
}
function Open-Fixture {
    Wait-UiNode $Device shelfMenu | Out-Null
    # Match an exact original fixture identity; never open any other shelf row.
    Click ('book_'+$OriginalTxtFixtureId)
    Wait-UiNode $Device readerTapSurface | Out-Null
    Wait-UiNode $Device readerPageCounter 30 | Out-Null
}
function Open-FontList {
    if(-not (Node readingStylePanel)){
        Set-ReaderChrome $Device $true
        Click readerStyle
    }
    Wait-UiNode $Device readingStylePanel | Out-Null
    $name=Wait-UiNode $Device readingFontName
    $current=[string]$name.text
    if([string]::IsNullOrWhiteSpace($current)) {
        # Use only the font row's accessibility metadata, never other prefs.
        $raw=Get-RawUiAttributes $Device readingFontName
        $current=[string]$raw.text
    }
    if([string]::IsNullOrWhiteSpace($current)){throw 'Could not read current font label safely; refusing any download/remove.'}
    if($script:originalFontLabel -and $script:originalFontLabel -ne $current){throw 'Global reading font label changed unexpectedly.'}
    if(-not $script:originalFontLabel){$script:originalFontLabel=$current}
    Click readingFontPicker
    Wait-UiNode $Device $rowId | Out-Null
}
function Leave-Reader {
    # Font list -> style page -> close sheet -> root shelf.
    if(Node $rowId){Click readingStyleBack}
    $font=Wait-UiNode $Device readingFontName
    if([string]$font.text -ne $script:originalFontLabel){throw 'Global font label changed unexpectedly.'}
    Click readingStyleClose
    Wait-Gone readingStylePanel
    Back
    Wait-UiNode $Device shelfMenu | Out-Null
}
function Wait-DownloadResult([int]$Seconds) {
    $deadline=[DateTime]::UtcNow.AddSeconds($Seconds)
    $busySeen=$false
    $failureSeen=$false
    do {
        try{
            $nodes=Get-UiNodes $Device
            $install=$nodes|Where-Object id -eq $removeId|Select-Object -First 1
            $download=$nodes|Where-Object id -eq $downloadId|Select-Object -First 1
            if($install -and -not $download) { return 'Installed' }
            $buttonText=Node-Text $download $nodes
            if($buttonText -match '下载中|正在下载' -or ($download -and [string]$download.enabled -eq 'false')){$busySeen=$true}
            if($nodes|Where-Object { $_.text -match '下载失败|字体校验|镜像|字体无法加载|字体存储空间不足' }|Select-Object -First 1){$failureSeen=$true}
            if($download -and $buttonText -notmatch '下载中|正在下载' -and [string]$download.enabled -ne 'false' -and ($buttonText -match '下载' -or [string]$download.enabled -eq 'true') -and ($busySeen -or $failureSeen)){
                return 'Rejected'
            }
        }catch{}
        Start-Sleep -Milliseconds 250
    }while([DateTime]::UtcNow -lt $deadline)
    return 'Unconfirmed'
}
function Verify-TrailingAction([string]$ButtonId,[bool]$Installed) {
    $nodes=Get-UiNodes $Device
    $row=$nodes|Where-Object id -eq $rowId|Select-Object -First 1
    $action=$nodes|Where-Object id -eq ('readerFontAction_'+$fontKey)|Select-Object -First 1
    $button=$nodes|Where-Object id -eq $ButtonId|Select-Object -First 1
    if(-not($row -and $action -and $button)){throw 'Independent font action geometry unavailable.'}
    if($button.bounds[0] -lt $action.bounds[0] -or $button.bounds[2] -gt $action.bounds[2] -or $action.bounds[2] -gt $row.bounds[2]){throw 'Font action lies outside its trailing slot.'}
    if(($row.bounds[2]-$action.bounds[2]) -gt ($action.bounds[2]-$action.bounds[0])/3){throw 'Font action not at the trailing edge.'}
    if(($button.bounds[3]-$button.bounds[1]) -ge ($action.bounds[3]-$action.bounds[1])){throw 'Visual font action is not compact within touch slot.'}
    if($Installed){
        $preview=$nodes|Where-Object id -eq ('readerFontPreview_'+$fontKey)|Select-Object -First 1
        if(-not $preview -or $preview.text -ne '山河一页' -or $preview.bounds[2] -gt $action.bounds[0]){throw 'Font preview and trailing action overlap or sample missing.'}
        Write-Output ('PASS font preview and trailing action are separate: preview='+($preview.bounds -join ',')+' action='+($action.bounds -join ','))
    }else{Write-Output ('PASS compact download button in trailing action slot: button='+($button.bounds -join ',')+' action='+($action.bounds -join ','))}
}
function Verify-Installed {
    Wait-UiNode $Device $removeId | Out-Null
    Wait-Gone $downloadId
    Verify-TrailingAction $removeId $true
    $row=Wait-UiNode $Device $rowId
    # A ready row exposes a Text preview, populated only after native font
    # registration succeeded. No tap on the row's selection area.
    if((Node-Text $row) -notmatch '山河一页'){throw 'Installed font row has no ready-font preview.'}
}
function Remove-OwnedFont {
    if(-not $script:ownedDownload){return}
    if(-not (Node $removeId)){throw 'Owned font is missing or UI not at expected font list; cleanup cannot be verified.'}
    Click $removeId
    Wait-Text ('移除'+$fontLabel+'？') | Out-Null
    Click-UiNode $Device (Wait-Text '移除') | Out-Null
    Wait-UiNode $Device $downloadId | Out-Null
    Wait-Gone $removeId
    $script:ownedDownload=$false
    Write-Output 'R3FONT removed exact test-owned font; download control restored.'
}

Open-Fixture
Open-FontList
if(Node $removeId){
    Write-Output 'R3FONT SKIP: requested face already installed. No download or removal attempted.'
    Leave-Reader
    return
}
if($script:originalFontLabel -like "*$fontLabel*" -or $script:originalFontLabel -like "*$fontAlias*"){
    Write-Output 'R3FONT SKIP: requested face is the saved reading preference; removal could change preference.'
    Leave-Reader
    return
}
Wait-UiNode $Device $downloadId | Out-Null
Verify-TrailingAction $downloadId $false

$failure=$null
try {
    $script:downloadAttempted=$true
    $watch=[Diagnostics.Stopwatch]::StartNew()
    Click $downloadId
    $state=Wait-DownloadResult $DownloadTimeoutSeconds
    $watch.Stop()
    if($state -eq 'Installed') {
        $script:ownedDownload=$true
        if($ExpectOfflineFailure){throw 'Offline/failure case unexpectedly installed a font; removing only this test-owned file.'}
        Verify-Installed
        Write-Output ("R3FONT native download/register and preview ready in {0} ms (includes UI polling)" -f $watch.ElapsedMilliseconds)
        Leave-Reader
        if($VerifyRestart){
            # Optional: on isolated emulator only. Restart clears the process's
            # font registration cache, requiring the installed file to restore.
            & hdc -t $Device shell aa force-stop com.yueting.reader | Out-Null
            & hdc -t $Device shell aa start -a EntryAbility -b com.yueting.reader | Out-Null
        }
        Open-Fixture
        Open-FontList
        Verify-Installed
        Write-Output ('R3FONT restored previously downloaded font after reader reopen' + $(if($VerifyRestart){' and process restart'}else{''}))
        Remove-OwnedFont
        Leave-Reader
        Open-Fixture
        Open-FontList
        Wait-UiNode $Device $downloadId | Out-Null
        Wait-Gone $removeId
        Leave-Reader
        Write-Output 'R3FONT PASS: real licensed font download/register, ready preview, reopen/restore, exact owned removal, not selected on global preferences, download button restored after reopen.'
    } elseif($state -eq 'Rejected'){
        Wait-UiNode $Device $downloadId | Out-Null
        Wait-Gone $removeId
        Leave-Reader
        if($ExpectOfflineFailure){
            Write-Output 'R3FONT PASS: attempted download rejected and never appeared installed; no preference changed, no removal attempted.'
        }else{
            throw 'R3FONT NETWORK_OR_INTEGRITY_REJECTED: download failed safely, no installed font. Not a successful online device verification.'
        }
    } else {
        throw 'R3FONT UNCONFIRMED: neither native registration nor explicit failure was observed. Do not count this as a pass.'
    }
} catch {
    $failure=$_
} finally {
    # Cleanup is strictly scoped to a font absent before this run. On timeout
    # or failure, never delete a pre-existing face or invoke raw filesystem deletion.
    if($script:downloadAttempted -and $script:ownedDownload){
        try {
            if(-not (Node $rowId)){
                if(Node shelfMenu){Open-Fixture}
                if(Node readerTapSurface){Open-FontList}
            }
            Remove-OwnedFont
            if(Node $rowId){Leave-Reader}
        }catch{
            Write-Output 'R3FONT CLEANUP_PENDING: could not verify UI removal of test-acquired face; inspect only this face on isolated emulator.'
            if(-not $failure){$failure=$_}
        }
    } elseif($script:downloadAttempted -and (Node $rowId) -and (Node $removeId)) {
        # Late completion after an uncertain timeout; original face was absent.
        $script:ownedDownload=$true
        try { Remove-OwnedFont; Leave-Reader }
        catch { Write-Output 'R3FONT CLEANUP_PENDING: late completed test download requires inspected cleanup.'; if(-not $failure){$failure=$_} }
    }
}
if($failure){throw $failure}
