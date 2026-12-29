param([switch]$Force)
# Reproduce the tiny pre-download glyph samples from the exact publicly
# licensed font binaries previously shipped by the project, not newer local
# user fonts or a network source. No TTF is copied into the current app tree.
$ErrorActionPreference='Stop'
Add-Type -AssemblyName System.Drawing
$root=(Resolve-Path (Join-Path $PSScriptRoot '..')).Path
$commit='5df1f8806464101cab1dd776b9890cf926471209'
$fontRel='entry/src/main/resources/rawfile/fonts'
$output=(Resolve-Path (Join-Path $root 'entry/src/main/resources/base/media')).Path
$fonts=@(
    @{key='neo_zhisong';file='LXGWNeoZhiSong.ttf';sha='639595C65001872D0DA16DACAEB7DE3BA396C64C37B70A16FEB1536091BB6C1F'},
    @{key='neo_xihei';file='LXGWNeoXiHei.ttf';sha='893CFBEC604768F03785AB4F369508DE68C274273359A5CADEE17E2852975D5C'},
    @{key='wenkai';file='LXGWWenKaiGBLite-Regular.ttf';sha='8A07213B51A7C5A61D7CE192728F21483CDBBCB9C74CEDF461C57AB35A762D45'},
    @{key='zhuque_fangsong';file='LXGWZhuqueFangsong-Regular.ttf';sha='558C62730844FE54BA220146ED62F859D4E2880188D92D985F8921C6E3743BC4'},
    @{key='zhenkai';file='LXGWZhenKaiSlabGB-Regular.ttf';sha='BF4EA8C39B51784469020120125715D3075137233FE337B5D0A7327F9DFC03BD'}
)
$palette=@(@{suffix='';color='#435142'},@{suffix='_light';color='#e8ede2'})
$sample='山河一页'
$width=320
$height=96
$em=72.0
$tempParent=(Resolve-Path -LiteralPath $env:TEMP).Path
$temp=Join-Path $tempParent ('JY-R3-font-preview-'+[Guid]::NewGuid().ToString('N'))
New-Item -ItemType Directory -Path $temp | Out-Null
try{
    Push-Location -LiteralPath $root
    try {
        $archive=Join-Path $temp 'original-fonts.zip'
        & git archive --format=zip "--output=$archive" $commit -- $fontRel
        if($LASTEXITCODE -ne 0){throw 'Unable to recover exact licensed project revision'}
    }finally{Pop-Location}
    Expand-Archive -LiteralPath $archive -DestinationPath (Join-Path $temp 'source')
    foreach($item in $fonts){
        $source=Join-Path (Join-Path $temp ('source/'+$fontRel)) $item.file
        $actual=(Get-FileHash -LiteralPath $source -Algorithm SHA256).Hash
        if($actual -ne $item.sha){throw "Original font integrity mismatch: $($item.file)"}
        $collection=[System.Drawing.Text.PrivateFontCollection]::new()
        $path=[System.Drawing.Drawing2D.GraphicsPath]::new()
        $format=[System.Drawing.StringFormat]::GenericTypographic.Clone()
        $matrix=[System.Drawing.Drawing2D.Matrix]::new()
        try{
            $collection.AddFontFile($source)
            if($collection.Families.Length -ne 1){throw "Could not load singular original font family $($item.file)"}
            $family=$collection.Families[0]
            $path.AddString($sample,$family,[int][System.Drawing.FontStyle]::Regular,[single]$em,[System.Drawing.PointF]::new(0,0),$format)
            $bounds=$path.GetBounds()
            if($bounds.Width -le 0 -or $bounds.Height -le 0 -or $bounds.Width -gt ($width-12) -or $bounds.Height -gt ($height-8)){throw "Glyph sample bounds invalid: $($item.file)"}
            $matrix.Translate([single](($width-$bounds.Width)/2-$bounds.X),[single](($height-$bounds.Height)/2-$bounds.Y))
            $path.Transform($matrix)
            foreach($color in $palette){
                $name='reader_font_preview_'+$item.key+$color.suffix+'.png'
                $target=Join-Path $output $name
                if((Test-Path -LiteralPath $target) -and -not $Force){throw "Generated file already exists, use -Force: $name"}
                $image=[System.Drawing.Bitmap]::new($width,$height,[System.Drawing.Imaging.PixelFormat]::Format32bppArgb)
                $graphics=[System.Drawing.Graphics]::FromImage($image)
                $brush=[System.Drawing.SolidBrush]::new([System.Drawing.ColorTranslator]::FromHtml($color.color))
                try{
                    $graphics.Clear([System.Drawing.Color]::Transparent)
                    $graphics.SmoothingMode=[System.Drawing.Drawing2D.SmoothingMode]::AntiAlias
                    $graphics.PixelOffsetMode=[System.Drawing.Drawing2D.PixelOffsetMode]::HighQuality
                    $graphics.FillPath($brush,$path)
                    $image.Save($target,[System.Drawing.Imaging.ImageFormat]::Png)
                    if($image.GetPixel(0,0).A -ne 0){throw 'Preview background must be transparent'}
                    $size=(Get-Item -LiteralPath $target).Length
                    if($size -lt 300 -or $size -gt 20000){throw "Sample file size outside expected bounds: $name"}
                    Write-Output ("R3FONT PREVIEW {0} {1}x{2} bytes={3} family={4}" -f $name,$width,$height,$size,$family.Name)
                }finally{$brush.Dispose();$graphics.Dispose();$image.Dispose()}
            }
        }finally{$matrix.Dispose();$format.Dispose();$path.Dispose();$collection.Dispose()}
    }
}finally{
    if(Test-Path -LiteralPath $temp){
        $resolved=(Resolve-Path -LiteralPath $temp).Path
        if($resolved -eq $temp -and $resolved.StartsWith($tempParent+[IO.Path]::DirectorySeparatorChar+'JY-R3-font-preview-')){
            Remove-Item -LiteralPath $resolved -Recurse -Force
        }else{throw 'Refusing cleanup outside the test-owned temporary directory'}
    }
}
