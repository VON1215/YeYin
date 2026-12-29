# Geometry guard for the one original Round3 player fixture screenshot.
# This does not perform a click. Never use this on real books or an unknown layout.
function Get-Round3FixtureDialoguePoint($Paragraph,[string]$ScreenshotPath) {
    if(-not $Paragraph -or $Paragraph.id -ne 'playerParagraph_1' -or $Paragraph.bounds.Count -ne 4) { throw 'Unexpected original paragraph geometry' }
    $b=$Paragraph.bounds
    $w=[int]($b[2]-$b[0]); $h=[int]($b[3]-$b[1])
    Add-Type -AssemblyName System.Drawing
    $bitmap=[System.Drawing.Bitmap]::new($ScreenshotPath)
    try {
        # Restrict fallback to the previously inspected 1280×2832 simulator
        # portrait geometry. No extrapolation to a phone or other font size.
        if($bitmap.Width -ne 1280 -or $bitmap.Height -lt 2800 -or $bitmap.Height -gt 2850 -or
          $b[0] -lt 20 -or $b[0] -gt 160 -or $b[2] -gt $bitmap.Width -or
          $b[1] -lt 850 -or $b[1] -gt 1120 -or $b[3] -gt 2120 -or
          $w -lt 1000 -or $w -gt 1230 -or $h -lt 800 -or $h -gt 1030) {
            throw 'Paragraph differs from the verified original portrait layout; refuse coordinate fallback'
        }
        $x=[int]($b[0]+$w*0.52)
        # Locate the first actual dark text line instead of guessing the
        # vertical centre of this eight-line paragraph. Sample only the
        # known fixture paragraph's first ~1.2 lines in the screenshot.
        $scanLeft=[int]($b[0]+$w*0.12); $scanRight=[int]($b[0]+$w*0.96)
        $scanTop=[int]($b[1]+4); $scanBottom=[int]($b[1]+$h*0.16)
        $first=-1; $last=-1
        for($py=$scanTop;$py -le $scanBottom;$py+=2) {
            $dark=0
            for($px=$scanLeft;$px -le $scanRight;$px+=6) {
                $pixel=$bitmap.GetPixel($px,$py)
                if(($pixel.R+$pixel.G+$pixel.B) -lt 345) { $dark++ }
            }
            if($dark -ge 8) {
                if($first -lt 0) { $first=$py }
                elseif($py-$last -gt 18) { break }
                $last=$py
            }
        }
        if($first -lt 0 -or ($last-$first) -lt 34 -or ($last-$first) -gt 100) {
            throw 'First-line ink could not be verified; refuse coordinate fallback'
        }
        $y=[int](($first+$last)/2)
        if($y -le $b[1] -or $y -ge ($b[1]+$h*0.14)) { throw 'The candidate is not safely within the first line' }
        # Verified fixture: indent and 青禾说： occupy the left part, “今天…”
        # is in the middle. Confirm current ink in that middle glyph region.
        $glyphDark=0
        for($py=$y-22;$py -le $y+22;$py+=4) {
            for($px=$x-25;$px -le $x+25;$px+=4) {
                $pixel=$bitmap.GetPixel($px,$py)
                if(($pixel.R+$pixel.G+$pixel.B) -lt 345) { $glyphDark++ }
            }
        }
        $margin=$bitmap.GetPixel([int]($b[0]+4),$y)
        if($glyphDark -lt 8 -or ($margin.R+$margin.G+$margin.B) -lt 630) {
            throw 'Observed dialogue-region ink/background does not match the known light portrait fixture'
        }
        return [pscustomobject]@{x=$x;y=$y;bounds=@($b);imageWidth=$bitmap.Width;imageHeight=$bitmap.Height;firstLineInkTop=$first;firstLineInkBottom=$last}
    } finally { $bitmap.Dispose() }
}
