param([Parameter(Mandatory=$true)][string]$OutputDirectory)
$ErrorActionPreference='Stop'
Add-Type -AssemblyName System.IO.Compression.FileSystem
New-Item -ItemType Directory -Force -Path $OutputDirectory | Out-Null
$txt=Join-Path $OutputDirectory 'r3-dot-original-txt.txt'
$epub=Join-Path $OutputDirectory 'r3-dot-original.epub'
$utf8=[Text.UTF8Encoding]::new($false)
$tag='R3DOT-20261226-UI-FIXTURE-V1'
[IO.File]::WriteAllText($txt,"第一章 晨光`n$tag`n小青：`"今天去集市吧。`"`n第二章 竹桥`n老周说：`"渡口有一本书。`"`n第三章 夜归`n晚风吹过竹林。",$utf8)
if(Test-Path -LiteralPath $epub){throw 'Refusing to overwrite a fixture; use a new directory.'}
$z=[IO.Compression.ZipFile]::Open($epub,[IO.Compression.ZipArchiveMode]::Create)
function Write-Zip([string]$Name,[string]$Value,[IO.Compression.CompressionLevel]$Level=[IO.Compression.CompressionLevel]::Optimal){
 $entry=$z.CreateEntry($Name,$Level);$stream=$entry.Open()
 try{$bytes=$utf8.GetBytes($Value);$stream.Write($bytes,0,$bytes.Length)}finally{$stream.Dispose()}
}
try{
 Write-Zip 'mimetype' 'application/epub+zip' ([IO.Compression.CompressionLevel]::NoCompression)
 Write-Zip 'META-INF/container.xml' '<?xml version="1.0"?><container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container"><rootfiles><rootfile full-path="OEBPS/book.opf" media-type="application/oebps-package+xml"/></rootfiles></container>'
 Write-Zip 'OEBPS/book.opf' '<?xml version="1.0"?><package xmlns="http://www.idpf.org/2007/opf" unique-identifier="bookid" version="3.0"><metadata xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:identifier id="bookid">R3DOT20261226UIV1</dc:identifier><dc:title>Round 3 原创目录与封面</dc:title><dc:creator>原创测试</dc:creator><dc:language>zh-CN</dc:language><meta property="dcterms:modified">2026-12-26T00:00:00Z</meta></metadata><manifest><item id="nav" href="nav.xhtml" media-type="application/xhtml+xml" properties="nav"/><item id="c1" href="c1.xhtml" media-type="application/xhtml+xml"/><item id="c2" href="c2.xhtml" media-type="application/xhtml+xml"/><item id="c3" href="c3.xhtml" media-type="application/xhtml+xml"/><item id="cover" href="cover.png" media-type="image/png" properties="cover-image"/></manifest><spine><itemref idref="c1"/><itemref idref="c2"/><itemref idref="c3"/></spine></package>'
 Write-Zip 'OEBPS/nav.xhtml' '<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops"><head><title>目录</title></head><body><nav epub:type="toc"><ol><li><a href="c1.xhtml">第一章 晨光</a></li><li><a href="c2.xhtml">第二章 竹桥</a></li><li><a href="c3.xhtml">第三章 夜归</a></li></ol></nav></body></html>'
 Write-Zip 'OEBPS/c1.xhtml' '<html xmlns="http://www.w3.org/1999/xhtml"><head><title>第一章 晨光</title><style>p{ text-indent:0em; }</style></head><body><h2>第一章 晨光</h2><p>R3DOT-20261226-UI-FIXTURE-V1。晨光落在书架上，这是一段专门为排版验证写的原创文本。</p><p><a href="c2.xhtml">跳到第二章</a></p></body></html>'
 Write-Zip 'OEBPS/c2.xhtml' '<html xmlns="http://www.w3.org/1999/xhtml"><head><title>第二章 竹桥</title></head><body><h2>第二章 竹桥</h2><p id="target">竹桥下的水慢慢流过，小青打开了她的书。</p><p>她说：“今天阳光正好。”</p></body></html>'
 Write-Zip 'OEBPS/c3.xhtml' '<html xmlns="http://www.w3.org/1999/xhtml"><head><title>第三章 夜归</title></head><body><h2>第三章 夜归</h2><p>夜色渐深，我们终于回到小屋。</p></body></html>'
 $cover=Join-Path $PSScriptRoot '../entry/src/main/resources/base/media/reader_texture_fiber.png'
 [IO.Compression.ZipFileExtensions]::CreateEntryFromFile($z,(Resolve-Path -LiteralPath $cover),'OEBPS/cover.png') | Out-Null
}finally{$z.Dispose()}
Get-Item -LiteralPath $txt,$epub | Select-Object FullName,Length
