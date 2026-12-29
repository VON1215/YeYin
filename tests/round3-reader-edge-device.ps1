param(
    [Parameter(Mandatory=$true)][ValidatePattern('^[a-f0-9]{64}$')][string]$OriginalFixtureId,
    [ValidatePattern('^(127\.0\.0\.1|localhost):[0-9]{1,5}$')][string]$Device='127.0.0.1:5555',
    [string]$ReportDirectory=''
)
if ($env:YUETING_DISPOSABLE_EMULATOR -ne '1' -or $Device -notmatch '^(127\.0\.0\.1|localhost):\d+$') { throw 'Explicit disposable localhost emulator required; set YUETING_DISPOSABLE_EMULATOR=1.' }
New-Item -ItemType Directory -Path $ReportDirectory -Force | Out-Null

# Optional isolated emulator R3 edge smoke: only an original fixture; never
# alter reading preferences or any native system bar setting. Captures only
# the original reader page. Numeric bounds and opacity are checked separately
# from visual screenshot confirmation.
$ErrorActionPreference='Stop'
. (Join-Path $PSScriptRoot 'Round3DeviceUi.ps1')
function Node($nodes,[string]$id){$nodes|Where-Object id -eq $id|Select-Object -First 1}
function Bounds($node){return ($node.bounds -join ',')}
function Take-Shot([string]$label) {
    if(-not $ReportDirectory){return}
    New-Item -ItemType Directory -Force -Path $ReportDirectory | Out-Null
    $remote='/data/local/tmp/r3-reader-edge-'+[Guid]::NewGuid().ToString('N')+'.jpeg'
    $local=Join-Path $ReportDirectory ('r3-reader-edge-'+$label+'.jpeg')
    if(Test-Path -LiteralPath $local){throw 'Refusing overwrite of existing screenshot; choose fresh report folder.'}
    try {
        & hdc -t $Device shell snapshot_display -f $remote | Out-Null
        Start-Sleep -Milliseconds 300
        & hdc -t $Device file recv $remote $local | Out-Null
        if(-not (Test-Path -LiteralPath $local)){throw 'Screenshot capture unconfirmed'}
    } finally { & hdc -t $Device shell rm $remote | Out-Null }
}
function Current-State {
    $nodes=@(Get-UiNodes $Device)
    $header=Node $nodes readerPageHeader
    $headerFrame=Node $nodes readerHeaderFrame
    $footer=Node $nodes readerFooterFrame
    $counter=Node $nodes readerPageCounter
    $surface=Node $nodes readerTapSurface
    $toolbar=Node $nodes readerTopToolbar
    $title=Node $nodes readerToolbarTitle
    $back=Node $nodes readerBack
    $search=Node $nodes readerSearch
    foreach($item in @($header,$headerFrame,$footer,$counter,$surface)){if(-not $item){throw 'Missing expected reader UI node.'}}
    if([string]::IsNullOrWhiteSpace($header.text)){throw 'Header text not visible in UI tree.'}
    if($counter.text -notmatch '^\d+ / \d+$'){throw 'Numeric page count not yet ready.'}
    if($headerFrame.bounds[3] -ne $surface.bounds[1] -or $footer.bounds[1] -ne $surface.bounds[3]){throw 'Header/footer and reader viewport boundaries do not join.'}
    if($header.bounds[1] -lt $headerFrame.bounds[1] -or $header.bounds[3] -gt $headerFrame.bounds[3]){throw 'Page header clipped out of its edge frame.'}
    if($counter.bounds[1] -lt $footer.bounds[1] -or $counter.bounds[3] -gt $footer.bounds[3]){throw 'Page counter clipped out of footer.'}
    $outerHeaderGap=$header.bounds[1]-$headerFrame.bounds[1]
    $innerHeaderGap=$headerFrame.bounds[3]-$header.bounds[3]
    $outerFooterGap=$footer.bounds[3]-$counter.bounds[3]
    $innerFooterGap=$counter.bounds[1]-$footer.bounds[1]
    if($outerHeaderGap -gt $innerHeaderGap -or $outerFooterGap -gt $innerFooterGap){throw 'Edge text is not placed towards its safe outer edge.'}
    $paras=@($nodes|Where-Object id -match '^paragraph_[0-9]+_[0-9]+$'|Sort-Object id|ForEach-Object {"$($_.id):$(Bounds $_)"})
    return [pscustomobject]@{Header=$header;HeaderFrame=$headerFrame;Footer=$footer;Counter=$counter;Surface=$surface;Toolbar=$toolbar;Title=$title;Back=$back;Search=$search;Paragraphs=$paras;HeaderGap=$outerHeaderGap;FooterGap=$outerFooterGap;HeaderInner=$innerHeaderGap;FooterInner=$innerFooterGap}
}
function Chrome-Visible($toolbar,$back,$search) {
    if($toolbar -and [string]$toolbar.opacity){return ([double]$toolbar.opacity -ge 0.5)}
    return [bool]($back -and $search)
}
function Set-Chrome([bool]$visible) {
    $deadline=[DateTime]::UtcNow.AddSeconds(12)
    do {
        $nodes=@(Get-UiNodes $Device)
        if((Chrome-Visible (Node $nodes readerTopToolbar) (Node $nodes readerBack) (Node $nodes readerSearch)) -eq $visible){return}
        Invoke-ReadingTap $Device Center | Out-Null
        Start-Sleep -Milliseconds 520
    }while([DateTime]::UtcNow -lt $deadline)
    throw "Cannot set reader toolbar visibility=$visible"
}
function Wait-State([bool]$visible) {
    $deadline=[DateTime]::UtcNow.AddSeconds(20)
    do{
        try {
            $state=Current-State
            if((Chrome-Visible $state.Toolbar $state.Back $state.Search) -eq $visible) { if(-not $visible -or ($state.Back -and $state.Search -and $state.Title)){return $state} }
        } catch {}
        Start-Sleep -Milliseconds 200
    }while([DateTime]::UtcNow -lt $deadline)
    throw "Reader state did not stabilize: controls visible=$visible"
}
function Assert-SameGeometry($clean,$shown) {
    foreach($id in @('Header','HeaderFrame','Footer','Counter','Surface')){
        if((Bounds $clean.$id) -ne (Bounds $shown.$id)){throw "Unexpected $id geometry change when controls toggled."}
    }
    if($clean.Header.text -cne $shown.Header.text -or $clean.Counter.text -ne $shown.Counter.text){throw 'Header/title or numeric page count changed.'}
    if(($clean.Paragraphs -join '|') -ne ($shown.Paragraphs -join '|')){throw 'Body paragraph geometry changed when controls toggled.'}
    if([string]$shown.HeaderFrame.opacity -and [double]$shown.HeaderFrame.opacity -lt 0.5){throw 'Entire page header frame was hidden below the toolbar.'}
    if([string]$shown.Header.opacity -and [double]$shown.Header.opacity -lt 0.49){throw 'Header text opacity vanished while controls were displayed.'}
    foreach($id in @('Header','HeaderFrame')){
        if([string]$clean.$id.opacity -and [string]$shown.$id.opacity -and [Math]::Abs([double]$clean.$id.opacity-[double]$shown.$id.opacity) -gt 0.01){throw "$id opacity changed while toolbar toggled."}
    }
    if(-not [string]$shown.HeaderFrame.opacity){Write-Output 'R3EDGE opacity not reported by emulator accessibility dump; retain screenshots for visual inspection.'}
}
Wait-UiNode $Device shelfMenu | Out-Null
Click-UiNode $Device (Wait-UiNode $Device ('book_'+$OriginalFixtureId)) | Out-Null
Wait-UiNode $Device readerTapSurface | Out-Null
try {
    Set-Chrome $false
    $clean=Wait-State $false
    Take-Shot 'hidden'
    Set-Chrome $true
    $shown=Wait-State $true
    Assert-SameGeometry $clean $shown
    Take-Shot 'shown'
    Set-Chrome $false
    $restored=Wait-State $false
    Assert-SameGeometry $clean $restored
    Take-Shot 'restored'
    Write-Output ("R3EDGE geometry PASS: header outer gap={0}, body gap={1}; footer outer gap={2}, body gap={3} (physical px). Both edge frames, body, counter and paragraph bounds unchanged during chrome toggle." -f $clean.HeaderGap,$clean.HeaderInner,$clean.FooterGap,$clean.FooterInner)
    Write-Output 'R3EDGE visual boundary: inspect hidden/shown screenshot to confirm unoccluded header ink remains outside opaque floating controls; geometry alone is not a pixel or true-phone acceptance.'
}finally{
    try{Set-Chrome $false;& hdc -t $Device shell uitest uiInput keyEvent Back | Out-Null}catch{}
}
