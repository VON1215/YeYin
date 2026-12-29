"""Build the public synthetic EPUB used by the N115 rich-text regression.

All prose, class names and images are original test material.  The book
exercises the features seen in real EPUB2 books without copying any private
book: linked CSS, an inline colour, a chapter title built from two spans
separated by <br>, inline emphasis/colours, alignment, a blockquote, coloured
paragraph boxes, full-width illustrations, a 50%-wide divider and a small
decorative logo, plus an <hr> rule.

Run with any Python 3:

    python tests/fixtures/build_epub_rich_fixture.py
"""

from __future__ import annotations

import struct
import zlib
from pathlib import Path
from zipfile import ZIP_DEFLATED, ZIP_STORED, ZipFile

ROOT = Path(__file__).resolve().parent
SOURCE = ROOT / "epub-rich-src"
OEBPS = SOURCE / "OEBPS"
OUTPUT = ROOT / "epub-rich-test.epub"
TITLE = "山风与书页 · 富文本回归测试书"
UID = "urn:uuid:jianye-n115-rich-fixture-v1"


def png(width: int, height: int, pixel) -> bytes:
    """Encode an RGB PNG without third-party libraries."""
    raw = bytearray()
    for y in range(height):
        raw.append(0)
        for x in range(width):
            raw.extend(pixel(x, y))

    def chunk(tag: bytes, data: bytes) -> bytes:
        return struct.pack(">I", len(data)) + tag + data + struct.pack(">I", zlib.crc32(tag + data) & 0xFFFFFFFF)

    header = struct.pack(">IIBBBBB", width, height, 8, 2, 0, 0, 0)
    return b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", header) + chunk(b"IDAT", zlib.compress(bytes(raw), 9)) + chunk(b"IEND", b"")


def blend(a: tuple[int, int, int], b: tuple[int, int, int], t: float) -> tuple[int, int, int]:
    return (int(a[0] + (b[0] - a[0]) * t), int(a[1] + (b[1] - a[1]) * t), int(a[2] + (b[2] - a[2]) * t))


def cover_pixel(x: int, y: int) -> tuple[int, int, int]:
    base = blend((232, 225, 207), (150, 177, 155), y / 399)
    if 48 <= x < 252 and (70 <= y < 110 or 290 <= y < 330):
        return (91, 109, 86)
    if 120 <= x < 180 and 140 <= y < 260:
        return (154, 92, 60)
    return base


def logo_pixel(x: int, y: int) -> tuple[int, int, int]:
    if x < 6 or x >= 154 or y < 6 or y >= 114:
        return (243, 238, 225)
    border = (83, 118, 96)
    if x < 14 or x >= 146 or y < 14 or y >= 106:
        return border
    if 42 <= x < 62 and 32 <= y < 88:
        return (154, 92, 60)
    if 70 <= x < 118 and (48 <= y < 58 or 78 <= y < 88):
        return border
    return (250, 247, 238)


def illustration_pixel(x: int, y: int) -> tuple[int, int, int]:
    if 20 <= x < 460 and 18 <= y < 262:
        horizon = 170
        if y < horizon:
            return blend((156, 199, 224), (228, 233, 211), y / horizon)
        return blend((228, 208, 166), (174, 137, 94), (y - horizon) / (262 - horizon))
    if 320 <= x < 430 and 72 <= y < 128:
        return (246, 225, 160)
    if 60 <= x < 96 and 150 <= y < 262:
        return (97, 72, 52)
    return (244, 239, 226)


def fenge_pixel(x: int, y: int) -> tuple[int, int, int]:
    if 3 <= y < 21 and (x // 20) % 2 == 0 and x % 20 < 14:
        return (20, 74, 116)
    return (247, 244, 235)


def save_png(name: str, data: bytes) -> None:
    target = OEBPS / name
    target.parent.mkdir(parents=True, exist_ok=True)
    target.write_bytes(data)


STYLE = """@font-face { font-family: "MissingReaderFont"; src: url("Fonts/missing.ttf"); }
@page { margin: 0; }
body { margin: 0; padding: 0; color: #2b2b2b; font-family: "NoSuchFont"; font-size: 100%; }
p { font-size: 100%; line-height: 150%; text-indent: 2em; }
p.a { text-indent: 0em; }
h2.title-l2 { color: #b50a02; margin: 10% 0 10% 0; text-align: center; font-size: 110%; }
span.num { color: white; background-color: rgba(181, 10, 2, 0.7); font-size: 100%; padding: 2px; }
span.subtitle { color: #b50a02; font-size: 80%; }
div.logo { margin: 0; text-align: center; text-indent: 0em; }
.image { width: 100%; }
.fenge { display: block; width: 50%; margin: 0 auto; }
body.p-intro { background-color: #f2efe4; padding: 18% 8% 0; }
div.card { border: 1.5px solid #474747; border-radius: 12px; padding: 0.5em; background-color: rgba(236, 236, 236, 0.85); }
h2.intro-title { color: #5b4636; text-align: center; font-size: 130%; }
span.intro-accent { color: #0080c0; }
p.intro-note { color: #006a88; font-size: 75%; text-indent: 0em; }
strong { color: #ab372f; }
hr.deco { border: dashed #144a74; margin: 15px 0; }
.small { font-size: 75%; color: #555555; }
.lede { font-size: 120%; color: #1d4e89; }
.center { text-align: center; }
.right { text-align: right; }
.note-box { color: #245c5a; background-color: #e2f1ea; padding: 6px; }
.badge { color: #ffffff; background-color: #b50a02; font-size: 90%; }
blockquote { color: #6b4a2b; }
h3.chapter-three { color: #5b4636; text-align: center; font-size: 120%; }
"""

CHAPTER0 = """<?xml version="1.0" encoding="utf-8"?>
<html xmlns="http://www.w3.org/1999/xhtml" xml:lang="zh-CN">
<head><title>卷首 · 山风与书页</title><link rel="stylesheet" type="text/css" href="style.css"/></head>
<body class="p-intro"><div class="card"><div class="frame">
<h2 class="intro-title">山风与书页</h2>
<p class="a" style="text-align: center">清晨的山路通向远方，<span class="intro-accent">阅读让平静的日子有了新的方向</span>。风从窗缝里进来，翻动桌上摊开的书页，远处的铃声轻轻响了一下。</p>
<img alt="卷首插图：窗边书桌与远山" class="image" src="illustration.png"/>
<hr class="deco"/>
<p class="intro-note"><strong>简页原创样张</strong>　这一页的图片、分隔线和说明文字都用于公开回归，不含任何正式书籍内容。</p>
</div></div></body></html>
"""

CHAPTER1_PARAS = [
    "清晨的书店刚刚开门，风铃在门边轻轻响了一声。木架上的旧书带着淡淡的纸香，窗外的光线落在木桌上，把一行行小字照得温暖而安静。",
    "店主把新到的书排在窗边，又把门口那盆绿植的叶子擦了一遍。他说，读书的人总会在某个时刻停下，抬头看看窗外，然后再低头继续。",
    "山间的路从门前经过，偶尔有早起的人推门进来。他们不急着寻找什么，只是沿着书架慢慢走，让指尖滑过一排排书脊，像在跟旧朋友打招呼。",
    "角落里的钟摆一下一下地走着，声音很轻，却把屋子里的时间分成了均匀的小段。每一段里都有翻页的沙沙声，也有茶杯落在桌面上的轻响。",
    "有一本旧书的扉页上写着几行铅笔字，字迹已经有些淡了。读着那些字，仿佛能看见多年以前的一个下午，也有人坐在这个位置，望着同一扇窗。",
    "窗外的山色从浅青变成深绿，云影在地面上慢慢移动。书页上偶尔落下一小片阳光，随着风轻轻晃动，像一枚不用夹的书签。",
    "店员把一张手写的推荐卡夹在书架上，上面只写了一句话：慢慢读，不必赶路。很多客人看到这里都会笑一下，然后把脚步放得更慢。",
    "如果你愿意坐得久一点，就会发现书店里有许多细小的声音：纸页摩擦的声音、铅笔在纸上走过的声音、远处水壶将要烧开的声音。",
    "午前的客人渐渐多了起来。有人点了一杯清茶，有人只要一杯温水，还有人只是坐在靠窗的位置，看一会儿书，又看一会儿山。",
    "书架最上层放着几本厚重的图册，封面被岁月磨得发亮。店主说那些书很少被带走，但它们一直在这里，像一面沉默的墙，让人安心。",
    "一个孩子踮起脚，从第二层抽出一本画册。他坐在台阶上翻看，每翻一页都要停下来很久，好像怕惊动了纸上的鸟。",
    "书店里的灯光是暖黄色的，不刺眼，也不昏暗。它照着木纹、书脊和每一位读者的侧脸，让整个下午都显得从容而清楚。",
    "有人问店主，为什么要把书店开在山间。店主正在整理一摞新书，头也没有抬，只是笑着说：山里的风会把好书的声音带得更远。",
    "这句话后来被写在门口的小黑板上，字不是很工整，却让人过目难忘。来的人总会站在黑板前看一会儿，然后再推门进来。",
    "午后的阳光从西窗照进来，把一排书脊染成金色。尘埃在光里慢慢浮动，没有人说话，只有钟摆还在一下一下地走着。",
    "靠窗的木桌上放着一只白瓷杯，杯沿有一道细细的缺口。它的主人正在读一本厚厚的游记，读到有趣的地方，会轻轻把书页按平。",
    "墙边的地图已经泛黄，上面用细线标着许多小路和村庄。沿着那些线看下去，仿佛能听见溪水声，也能闻见雨后泥土的味道。",
    "傍晚之前，天边聚起了薄薄的云。山风穿过半开的窗，把窗帘吹得微微鼓起。有人合上书，把书签夹在刚读过的那一页。",
    "书店开始安静下来。灯光亮起，把窗外的山影衬得更深。店主把散落的书一本本放回原处，又把推荐卡重新摆正。",
    "最后一个离开的客人把门轻轻带上，风铃又响了一声。屋里只剩下钟摆、灯光和满架的旧书，它们安静地等待下一个清晨。",
]

CHAPTER1_HEAD = """<?xml version="1.0" encoding="utf-8"?>
<html xmlns="http://www.w3.org/1999/xhtml" xml:lang="zh-CN">
<head><title>第一章 清晨的书店</title><link rel="stylesheet" type="text/css" href="style.css"/></head>
<body>
<div class="logo"><img alt="山间书店徽标" class="image" src="logo.png"/></div>
<h2 class="title-l2" id="title"><span class="num">第一章</span><br/><span class="subtitle">清晨的书店</span></h2>
"""

CHAPTER2 = """<?xml version="1.0" encoding="utf-8"?>
<html xmlns="http://www.w3.org/1999/xhtml" xml:lang="zh-CN">
<head><title>第二章 文字的衣裳</title><link rel="stylesheet" type="text/css" href="style.css"/></head>
<body>
<h3 class="chapter-three">第二章 文字的衣裳</h3>
<p class="a">普通的墨色文字，<strong>加粗的强调</strong>，<em>斜体的旁白</em>，<u>带下划线的注记</u>，还有<s>划去的旧价签</s>。</p>
<p class="a"><span style="color: #8a3b12">赭色的批注</span>之后，是<span style="color: #0080c0; background-color: #e8f4fa">浅蓝色底纹的提示</span>，还有<span class="badge">圆角小标签</span>和<span class="small">较小的附记</span>。</p>
<p class="a center">居中的短句像一枚书签，落在页面的正中。</p>
<p class="a right">靠右的落款：山间书店</p>
<p class="lede">这一段字号稍大，用来检查行高与分页测量是否一致；句子里有标点，也有“引号”。</p>
<blockquote>引用的一段话：书页之间，风从窗缝里进来，又轻轻出去。</blockquote>
<p class="note-box">带浅色底纹的整段说明，应当保留文字颜色和底色。</p>
<h4>小节标题：灯下的注记</h4>
<p class="a">夜里整理书单时，店主会把重要的句子抄在卡片上。卡片边缘留白很宽，字写得不大，却总能让人一眼记住。</p>
<img alt="章节插图：灯下的书页" class="image" src="illustration.png"/>
<p class="a">插图之后还有一段正文。它应当在下一页或本页下方继续出现，而不是被图片遮住或被分页丢掉。</p>
<hr class="deco"/>
<p class="a">分隔线之后是收尾的一句：把书放回架上，明天再读。</p>
</body></html>
"""


def main() -> None:
    OEBPS.mkdir(parents=True, exist_ok=True)
    # 300x400 cover, 160x120 logo, 480x280 illustration, 240x24 divider
    save_png("cover.png", png(300, 400, cover_pixel))
    save_png("logo.png", png(160, 120, logo_pixel))
    save_png("illustration.png", png(480, 280, illustration_pixel))
    save_png("fenge.png", png(240, 24, fenge_pixel))

    (OEBPS / "style.css").write_text(STYLE, encoding="utf-8", newline="\n")

    chapter1 = [CHAPTER1_HEAD]
    for index, text in enumerate(CHAPTER1_PARAS):
        if index == 2:
            text = text.replace("风铃在门边轻轻响了一声", '<span style="color: #008080">风铃在门边轻轻响了一声</span>')
        elif index == 5:
            text = text.replace("像一枚不用夹的书签", '<span style="color: #008080">像一枚不用夹的书签</span>')
        elif index == 9:
            text = text.replace("像一面沉默的墙", '<span style="color: #008080">像一面沉默的墙</span>')
        chapter1.append(f'<p class="a">{text}</p>\n')
        if index == 5:
            chapter1.append('<img alt="书店窗边的木桌" class="image" src="illustration.png"/>\n')
        elif index == 10:
            chapter1.append('<div class="fenge-wrap"><img alt="分段装饰线" class="fenge" src="fenge.png"/></div>\n')
        elif index == 15:
            chapter1.append('<img alt="窗边读游记的人" class="image" src="illustration.png"/>\n')
    chapter1.append("</body></html>\n")
    (OEBPS / "chapter1.xhtml").write_text("".join(chapter1), encoding="utf-8", newline="\n")
    (OEBPS / "chapter0.xhtml").write_text(CHAPTER0, encoding="utf-8", newline="\n")
    (OEBPS / "chapter2.xhtml").write_text(CHAPTER2, encoding="utf-8", newline="\n")

    (SOURCE / "META-INF").mkdir(parents=True, exist_ok=True)
    (SOURCE / "META-INF" / "container.xml").write_text(
        '<?xml version="1.0" encoding="utf-8"?>\n'
        '<container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container">'
        '<rootfiles><rootfile full-path="OEBPS/content.opf" media-type="application/oebps-package+xml"/></rootfiles></container>\n',
        encoding="utf-8",
        newline="\n",
    )
    (SOURCE / "mimetype").write_text("application/epub+zip", encoding="utf-8", newline="")

    manifest = (
        '<item id="cover-image" href="cover.png" media-type="image/png"/>'
        '<item id="style" href="style.css" media-type="text/css"/>'
        '<item id="ch0" href="chapter0.xhtml" media-type="application/xhtml+xml"/>'
        '<item id="ch1" href="chapter1.xhtml" media-type="application/xhtml+xml"/>'
        '<item id="ch2" href="chapter2.xhtml" media-type="application/xhtml+xml"/>'
        '<item id="logo" href="logo.png" media-type="image/png"/>'
        '<item id="illustration" href="illustration.png" media-type="image/png"/>'
        '<item id="fenge" href="fenge.png" media-type="image/png"/>'
        '<item id="ncx" href="toc.ncx" media-type="application/x-dtbncx+xml"/>'
    )
    opf = (
        '<?xml version="1.0" encoding="utf-8"?>\n'
        '<package xmlns="http://www.idpf.org/2007/opf" version="2.0" unique-identifier="id">'
        '<metadata xmlns:dc="http://purl.org/dc/elements/1.1/">'
        f"<dc:title>{TITLE}</dc:title><dc:creator>简页测试</dc:creator>"
        f'<dc:identifier id="id">{UID}</dc:identifier><dc:language>zh-CN</dc:language>'
        '<meta name="cover" content="cover-image"/></metadata>'
        f'<manifest>{manifest}</manifest>'
        '<spine toc="ncx"><itemref idref="ch0"/><itemref idref="ch1"/><itemref idref="ch2"/></spine>'
        "</package>\n"
    )
    (OEBPS / "content.opf").write_text(opf, encoding="utf-8", newline="\n")

    ncx = (
        '<?xml version="1.0" encoding="utf-8"?>\n'
        '<ncx xmlns="http://www.daisy.org/z3986/2005/ncx/" version="2005-1">'
        f'<head><meta name="dtb:uid" content="{UID}"/>'
        '<meta name="dtb:depth" content="1"/><meta name="dtb:totalPageCount" content="0"/>'
        '<meta name="dtb:maxPageNumber" content="0"/></head>'
        f"<docTitle><text>{TITLE}</text></docTitle><navMap>"
        f'<navPoint id="p0" playOrder="1"><navLabel><text>卷首 · 山风与书页</text></navLabel><content src="chapter0.xhtml"/></navPoint>'
        f'<navPoint id="p1" playOrder="2"><navLabel><text>第一章 清晨的书店</text></navLabel><content src="chapter1.xhtml"/></navPoint>'
        f'<navPoint id="p2" playOrder="3"><navLabel><text>第二章 文字的衣裳</text></navLabel><content src="chapter2.xhtml"/></navPoint>'
        "</navMap></ncx>\n"
    )
    (OEBPS / "toc.ncx").write_text(ncx, encoding="utf-8", newline="\n")

    with ZipFile(OUTPUT, "w") as archive:
        archive.writestr("mimetype", "application/epub+zip", compress_type=ZIP_STORED)
        archive.write(SOURCE / "META-INF" / "container.xml", "META-INF/container.xml", ZIP_DEFLATED)
        for name in [
            "content.opf", "toc.ncx", "style.css", "chapter0.xhtml", "chapter1.xhtml", "chapter2.xhtml",
            "cover.png", "logo.png", "illustration.png", "fenge.png",
        ]:
            archive.write(OEBPS / name, f"OEBPS/{name}", ZIP_DEFLATED)
    print(f"Wrote {OUTPUT} ({OUTPUT.stat().st_size} bytes) with 3 rich chapters and 4 original PNGs")


if __name__ == "__main__":
    main()
