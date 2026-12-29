param([string]$Device='127.0.0.1:5555',[string]$ReportDirectory=(Join-Path (Split-Path -Parent $PSScriptRoot) 'test-results'))
if ($env:YUETING_DISPOSABLE_EMULATOR -ne '1' -or $Device -notmatch '^(127\.0\.0\.1|localhost):\d+$') { throw 'Explicit disposable localhost emulator required; set YUETING_DISPOSABLE_EMULATOR=1.' }
New-Item -ItemType Directory -Path $ReportDirectory -Force | Out-Null

. (Join-Path $PSScriptRoot 'DeviceUi.ps1')
Add-Type -AssemblyName System.Drawing
$fixture=Join-Path $PSScriptRoot 'fixtures\标点排版公开样本.txt'
$remote='/data/storage/el2/base/files/punctuation-layout.txt'
$bookId='book_'+(Get-FileHash -LiteralPath $fixture -Algorithm SHA256).Hash.ToLowerInvariant()

function NodeById($nodes,[string]$id){$nodes|Where-Object id -eq $id|Select-Object -First 1}
function BodyText($nodes){(($nodes|Where-Object id -like 'paragraph_*'|ForEach-Object text)-join "`n")}
function Snap([string]$name){
    & hdc -t $Device shell snapshot_display -f "/data/local/tmp/$name.jpeg" | Out-Null
    & hdc -t $Device file recv "/data/local/tmp/$name.jpeg" (Join-Path $ReportDirectory ($name+'.jpeg')) | Out-Null
}
function Wait-Counter([string]$pattern='^\d+ / \d+$',[int]$seconds=25){
    $deadline=[DateTime]::UtcNow.AddSeconds($seconds)
    do {
        $nodes=Get-UiNodes $Device
        $counter=(NodeById $nodes readerPageCounter).text
        $loading=$nodes|Where-Object text -eq '正在排版'|Select-Object -First 1
        if($counter -and $counter -match $pattern -and -not $loading){return $counter}
    }while([DateTime]::UtcNow -lt $deadline)
    throw "Reader page counter did not become ready: $pattern"
}
function Wait-BodyContains([string]$pattern,[int]$seconds=15){
    $deadline=[DateTime]::UtcNow.AddSeconds($seconds)
    do {$body=BodyText (Get-UiNodes $Device); if($body -match $pattern){return $body}}while([DateTime]::UtcNow -lt $deadline)
    throw "Reader body never matched: $pattern"
}
function Wait-FontLabel([string]$label,[int]$seconds=15){
    $deadline=[DateTime]::UtcNow.AddSeconds($seconds)
    do {
        $nodes=Get-UiNodes $Device
        $picker=NodeById $nodes readingFontPicker
        $text=$nodes|Where-Object text -eq $label|Select-Object -First 1
        if($picker -and $text){return}
    }while([DateTime]::UtcNow -lt $deadline)
    throw "Reader font row did not show: $label"
}
function Open-StylePanel {
    $raw=Get-RawUiAttributes $Device readerTopToolbar
    if([double]$raw.opacity -le 0.5){Invoke-ReadingTap $Device Center | Out-Null; Start-Sleep -Milliseconds 250}
    Wait-UiNode $Device readerStyle | Out-Null
    & devecocli ui click --device $Device --id readerStyle | Out-Null
    Wait-UiNode $Device readingStylePanel | Out-Null
}
function Open-FontList {
    Wait-UiNode $Device readingFontPicker | Out-Null
    & devecocli ui click --device $Device --id readingFontPicker | Out-Null
    Wait-UiNode $Device readerFontOption_system | Out-Null
}
function Choose-Font([string]$id,[string]$label){
    & devecocli ui click --device $Device --id $id | Out-Null
    Wait-FontLabel $label | Out-Null
    Wait-UiNode $Device readingStylePanel | Out-Null
}
function Open-Fixture {
    & hdc -t $Device shell aa force-stop com.yueting.reader | Out-Null
    & hdc -t $Device shell aa start -a EntryAbility -b com.yueting.reader -U $remote | Out-Null
    Start-Sleep -Milliseconds 1000
    $deadline=[DateTime]::UtcNow.AddSeconds(20)
    $recentId='recentBook_'+$bookId.Substring('book_'.Length)
    do {$nodes=Get-UiNodes $Device; $book=$nodes|Where-Object {$_.id -eq $bookId -or $_.id -eq $recentId}|Select-Object -First 1}while(-not $book -and [DateTime]::UtcNow -lt $deadline)
    if(-not $book){throw 'Font fixture book was not imported'}
    Click-UiNode $Device $book | Out-Null
    Wait-Counter | Out-Null
}
function Count-BodyDifference([string]$first,[string]$second){
    $a=New-Object System.Drawing.Bitmap $first
    $b=New-Object System.Drawing.Bitmap $second
    try {
        if($a.Width -ne $b.Width -or $a.Height -ne $b.Height){throw 'Screenshots have different dimensions'}
        $different=0
        for($y=320;$y -lt 2500;$y+=4){
            for($x=0;$x -lt $a.Width;$x+=4){
                $p=$a.GetPixel($x,$y); $q=$b.GetPixel($x,$y)
                $delta=[Math]::Abs([int]$p.R-[int]$q.R)+[Math]::Abs([int]$p.G-[int]$q.G)+[Math]::Abs([int]$p.B-[int]$q.B)
                if($delta -gt 40){$different++}
            }
        }
        return $different
    } finally {$a.Dispose(); $b.Dispose()}
}

if(-not (Test-Path -LiteralPath $ReportDirectory)){New-Item -ItemType Directory -Path $ReportDirectory | Out-Null}
& hdc -t $Device file send -b com.yueting.reader $fixture $remote | Out-Null
Open-Fixture

# Start from the system face so the run is repeatable even after a previous selection.
Open-StylePanel
$nodes=Get-UiNodes $Device
$originalTheme=($nodes|Where-Object {$_.id -like 'readingTheme_*' -and $_.text -eq '✓'}|Select-Object -First 1).id
Open-FontList
Choose-Font 'readerFontOption_system' '系统字体'
& devecocli ui click --device $Device --id readingStyleClose | Out-Null
Wait-Counter | Out-Null
for($step=0;$step -lt 10;$step++){
    $counter=Wait-Counter
    if($counter -match '^1 / '){break}
    Invoke-ReadingTap $Device Left | Out-Null
    Start-Sleep -Milliseconds 200
}
if((Wait-Counter) -notmatch '^1 / '){throw 'Could not navigate to the fixture first page'}
Invoke-ReadingTap $Device Right | Out-Null
Wait-Counter '^2 / 6$' | Out-Null
$baselineBody=Wait-BodyContains '山风与书页'
Snap 'n27-font-system-page'

Open-StylePanel
$nodes=Get-UiNodes $Device
$panel=NodeById $nodes readingStylePanel
$button=NodeById $nodes readingTraditional
$picker=NodeById $nodes readingFontPicker
if(-not $panel -or -not $picker -or -not $button){throw 'Reader font row or its picker button is missing'}
if((($button.bounds[0]+$button.bounds[2])/2) -ge (($picker.bounds[0]+$picker.bounds[2])/2)){throw 'Font picker is not on the right side of the font row'}
if(-not ($nodes|Where-Object text -eq '系统字体')){throw 'Default font label system font is missing'}
Snap 'n27-font-row-light'
Open-FontList
$nodes=Get-UiNodes $Device
$expectedOptions=@('system','harmony-sc','harmony-tc','noto-jp','noto-kr')
foreach($key in $expectedOptions){if(-not (NodeById $nodes ('readerFontOption_'+$key))){throw "Installed font option missing: $key"}}
$optionNodes=@($nodes|Where-Object {$_.id -like 'readerFontOption_*'})
if($optionNodes.Count -ne $expectedOptions.Count){throw "Expected $($expectedOptions.Count) available font options, got $($optionNodes.Count)"}
$lastBottom=-1
foreach($optionNode in $optionNodes){if($optionNode.bounds[1] -lt $lastBottom){throw 'Font options overlap'}; $lastBottom=$optionNode.bounds[3]}
$systemBg=(Get-RawUiAttributes $Device readerFontOption_system).backgroundColor
$scBg=(Get-RawUiAttributes $Device readerFontOption_harmony-sc).backgroundColor
if($systemBg -eq $scBg){throw 'Selected system font has no distinct selected state'}
Snap 'n27-font-list-light'

# Exercise every installed Chinese reading face and verify rendered pages stay valid.
$choices=@(
    @{id='readerFontOption_noto-jp';label='思源黑体·日'},
    @{id='readerFontOption_noto-kr';label='思源黑体·韩'},
    @{id='readerFontOption_harmony-tc';label='鸿蒙黑体·繁'},
    @{id='readerFontOption_harmony-sc';label='鸿蒙黑体'}
)
$isFirstChoice=$true
foreach($choice in $choices){
    if(-not $isFirstChoice){Open-FontList}
    $isFirstChoice=$false
    Choose-Font $choice.id $choice.label
    if((Wait-Counter) -ne '2 / 6'){throw "Font $($choice.label) changed the fixture page unexpectedly"}
    $body=Wait-BodyContains '山风与书页'
    if($body -ne $baselineBody){throw "Font $($choice.label) changed the visible source text"}
    if($choice.id -eq 'readerFontOption_noto-jp'){
        & devecocli ui click --device $Device --id readingStyleClose | Out-Null
        Wait-Counter '^2 / 6$' | Out-Null
        Wait-BodyContains '山风与书页' | Out-Null
        Snap 'n27-font-noto-jp-page'
        $pixelDifference=Count-BodyDifference (Join-Path $ReportDirectory 'n27-font-system-page.jpeg') (Join-Path $ReportDirectory 'n27-font-noto-jp-page.jpeg')
        if($pixelDifference -lt 500){throw "Selected Noto JP did not visibly change reader body pixels: $pixelDifference"}
        Write-Output "N27 body rendering pixel samples differing: $pixelDifference"
        Open-StylePanel
    }
}
Wait-FontLabel '鸿蒙黑体' | Out-Null

# Verify active selection and readable controls in the night palette.
if($originalTheme -ne 'readingTheme_night'){
    & devecocli ui click --device $Device --id readingTheme_night | Out-Null
    $deadline=[DateTime]::UtcNow.AddSeconds(8)
    do {$background=(Get-RawUiAttributes $Device readerContent).backgroundColor}while($background -notmatch '(?i)222823' -and [DateTime]::UtcNow -lt $deadline)
    if($background -notmatch '(?i)222823'){throw 'Night palette did not apply with a custom font'}
}
Wait-FontLabel '鸿蒙黑体' | Out-Null
Snap 'n27-font-panel-night'
Open-FontList
$nightSystemBg=(Get-RawUiAttributes $Device readerFontOption_system).backgroundColor
$nightScBg=(Get-RawUiAttributes $Device readerFontOption_harmony-sc).backgroundColor
if($nightSystemBg -eq $nightScBg){throw 'Night palette does not distinguish selected custom font'}
if($nightScBg -eq $systemBg){throw 'Night palette did not update selected font surface'}
Snap 'n27-font-list-night'
& devecocli ui click --device $Device --id readingStyleBack | Out-Null
Wait-UiNode $Device readingFontPicker | Out-Null
if($originalTheme -and $originalTheme -ne 'readingTheme_night'){
    & devecocli ui click --device $Device --id $originalTheme | Out-Null
    $deadline=[DateTime]::UtcNow.AddSeconds(8)
    do {$background=(Get-RawUiAttributes $Device readerContent).backgroundColor; $isNight=$background -match '(?i)222823'}while($isNight -and [DateTime]::UtcNow -lt $deadline)
    if($isNight){throw 'Original light palette did not restore'}
}
Wait-FontLabel '鸿蒙黑体' | Out-Null
Open-FontList
Choose-Font 'readerFontOption_system' '系统字体'
Open-FontList
Choose-Font 'readerFontOption_harmony-sc' '鸿蒙黑体'
Snap 'n27-font-panel-sc-light'
& devecocli ui click --device $Device --id readingStyleClose | Out-Null
Wait-Counter '^2 / 6$' | Out-Null
if((Wait-BodyContains '山风与书页') -ne $baselineBody){throw 'HarmonyOS Sans SC did not preserve source page text'}

# Restart must preserve both the face and its chosen state; system must also persist.
Open-Fixture
Wait-Counter | Out-Null
Wait-BodyContains '山风与书页' | Out-Null
Open-StylePanel
Wait-FontLabel '鸿蒙黑体' | Out-Null
Open-FontList
if((Get-RawUiAttributes $Device readerFontOption_system).backgroundColor -eq (Get-RawUiAttributes $Device readerFontOption_harmony-sc).backgroundColor){throw 'Custom font selection did not persist after restart'}
Snap 'n27-font-list-restored'
Choose-Font 'readerFontOption_system' '系统字体'
& devecocli ui click --device $Device --id readingStyleClose | Out-Null
Wait-Counter | Out-Null
Open-Fixture
Wait-Counter | Out-Null
Open-StylePanel
Wait-FontLabel '系统字体' | Out-Null
Open-FontList
if((Get-RawUiAttributes $Device readerFontOption_system).backgroundColor -eq (Get-RawUiAttributes $Device readerFontOption_harmony-sc).backgroundColor){throw 'System font did not restore as active after restart'}
if((Get-RawUiAttributes $Device readerFontOption_system).backgroundColor -ne $systemBg){throw 'Restored default surface differs from initial state'}
& devecocli ui click --device $Device --id readingStyleClose | Out-Null
& hdc -t $Device shell aa force-stop com.yueting.reader | Out-Null
Write-Output "PASS: N27 lists five installed fonts, selects every face with preserved text/page, visibly renders Noto JP body (${pixelDifference} sampled pixels changed), distinguishes light/night selection, restores system font, and persists both choices across restart."
