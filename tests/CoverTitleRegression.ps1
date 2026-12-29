param([string]$Device=$env:YUETING_TEST_DEVICE, [string]$ReportDirectory=(Join-Path (Split-Path -Parent $PSScriptRoot) 'test-results'))
if ($env:YUETING_DISPOSABLE_EMULATOR -ne '1' -or $Device -notmatch '^(127\.0\.0\.1|localhost):\d+$') { throw 'Explicit disposable localhost emulator required; set YUETING_DISPOSABLE_EMULATOR=1.' }
New-Item -ItemType Directory -Path $ReportDirectory -Force | Out-Null

. (Join-Path $PSScriptRoot 'DeviceUi.ps1')
$fixture=Join-Path $PSScriptRoot 'fixtures\封面长书名.txt'
$title='在山风和星光之间慢慢读完这本名字很长的书并且确认完整书名能够显示而不会被省略号截断的公开测试故事'
$bookId=(Get-FileHash -LiteralPath $fixture -Algorithm SHA256).Hash.ToLowerInvariant()
$remote='/data/storage/el2/base/files/'+$title+'.txt'
& hdc -t $Device file send -b com.yueting.reader $fixture $remote
& hdc -t $Device shell aa force-stop com.yueting.reader
& hdc -t $Device shell aa start -a EntryAbility -b com.yueting.reader -U $remote
$deadline=[DateTime]::UtcNow.AddSeconds(20)
do {$nodes=Get-UiNodes $Device;$cell=$nodes|Where-Object id -eq ('book_'+$bookId)|Select-Object -First 1}while(-not $cell -and [DateTime]::UtcNow -lt $deadline)
if(-not $cell){throw 'Long-title fixture was not imported'}
$children=@(Expand-UiNodes $cell.children)
$cover=$children|Where-Object id -eq ('bookCover_'+$bookId)|Select-Object -First 1
$coverTexts=@(Expand-UiNodes $cover.children|Where-Object {$_.type -eq 'Text' -and $_.text})
if($coverTexts.Count -ne 1 -or $coverTexts[0].text -ne $title){throw 'TXT cover must contain only its complete title'}
$label=$children|Where-Object id -eq ('bookTitle_'+$bookId)|Select-Object -First 1
if(-not $label -or $label.text -ne $title -or $label.bounds[3]-$label.bounds[1] -gt 150){throw 'Below-cover label must stay within two lines'}
if($label.bounds[0] -lt $cell.bounds[0] -or $label.bounds[2] -gt $cell.bounds[2]){throw 'Long title overflows its grid column'}
$frames=@($nodes|Where-Object id -like 'bookTitleFrame_*')
if($frames.Count -lt 2){throw 'Need another shelf cell to verify consistent title frames'}
$height=$frames[0].bounds[3]-$frames[0].bounds[1]
if($frames|Where-Object {[Math]::Abs(($_.bounds[3]-$_.bounds[1])-$height) -gt 2}){throw 'Book title frame heights are inconsistent'}
& hdc -t $Device shell snapshot_display -f /data/local/tmp/cover-title-fixed.jpeg
& hdc -t $Device file recv /data/local/tmp/cover-title-fixed.jpeg (Join-Path $ReportDirectory 'cover-title-fixed.jpeg')
Write-Output "PASS: title-only TXT cover contains complete $($title.Length)-character name; labels stay within two lines and use equal-height frames."
