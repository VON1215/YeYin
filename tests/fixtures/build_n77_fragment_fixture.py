"""Build the synthetic EPUB for the N77 fragment/omitted-chapter regression.

All text is original test prose.  The book deliberately uses one XHTML file
with several anchor targets and leaves a middle spine chapter out of the NCX.
Run with any Python 3:

    python tests/fixtures/build_n77_fragment_fixture.py
"""

from __future__ import annotations

from html import escape
from pathlib import Path
from zipfile import ZIP_DEFLATED, ZIP_STORED, ZipFile


ROOT = Path(__file__).resolve().parent
SOURCE = ROOT / "epub-fragment-src"
OUTPUT = ROOT / "n77-fragment-test.epub"
TITLE = "片段锚点回归测试书"


def filler(label: str, count: int) -> list[str]:
    return [
        f"{label}前的铺垫第{i:02d}段。窗外的云慢慢移动，桌上的书页被风轻轻翻动，"
        f"远处传来一阵细碎的铃声。读者把目光从一行移到下一行，故事也沿着纸面继续向前。"
        for i in range(1, count + 1)
    ]


def page(title: str, paragraphs: list[str]) -> str:
    body = "".join(f"<p>{escape(text)}</p>" for text in paragraphs)
    return (
        '<?xml version="1.0" encoding="utf-8"?>\n'
        '<html xmlns="http://www.w3.org/1999/xhtml" xml:lang="zh-CN">'
        f"<head><title>{escape(title)}</title></head>"
        f"<body><h1>{escape(title)}</h1>{body}</body></html>\n"
    )


PAGES = {
    "start": (
        "第一章 起点",
        [
            "清晨的书店刚开门，风铃在门边轻轻响了一声。",
            "店主把新到的书摆上木架，又在窗边留出一个安静的位置。",
        ],
    ),
    "middle": (
        "第三章 漏列中章",
        [
            "这一章没有出现在目录里，却按正文顺序站在第二章与第四章之间。",
            "它应当在目录中紧接第二章的长卷之后出现，而不是被放到全书末尾。",
        ],
    ),
    "after": (
        "第四章 续章",
        [
            "目录里的后续章节仍应保持原来的顺序与可读性。",
            "翻到这一页时，书店的灯已经亮了，窗外还有几声晚归的脚步。",
        ],
    ),
    "ending": (
        "第五章 收束",
        ["合上书时，窗外的天色刚刚暗下来，风铃也安静了。"],
    ),
}

LONG_TITLE = "第二章 长卷"
LONG_ANCHORS = {
    "alpha": "【锚点甲】溪桥边的石阶还带着晨露，几只麻雀在栏杆上跳来跳去。",
    "beta": "【锚点乙】旧钟楼的指针停在了午后三点，广场上的人却仍旧慢慢走过。",
    "gamma": "【锚点丙】傍晚的河岸亮起一排暖黄的灯，远处的船影渐渐靠岸。",
}


def long_xhtml() -> str:
    parts: list[str] = [
        '<?xml version="1.0" encoding="utf-8"?>\n',
        '<html xmlns="http://www.w3.org/1999/xhtml" xml:lang="zh-CN">'
        f"<head><title>{escape(LONG_TITLE)}</title></head><body>",
        f'<h1 id="intro">{escape(LONG_TITLE)}</h1>',
        "<p>第二章的故事从一条石板路开始，路旁的树叶还沾着昨夜的水汽。</p>",
    ]
    for name, before in (("alpha", 16), ("beta", 16), ("gamma", 16)):
        parts.extend(f"<p>{escape(text)}</p>" for text in filler(f"锚点{name}", before))
        parts.append(f'<p id="{name}">{escape(LONG_ANCHORS[name])}</p>')
    parts.extend(
        f"<p>{escape(text)}</p>"
        for text in [
            "长卷的末尾还有一小段余韵，提醒读者下一章仍在书脊里等着。",
            "这一段与正文一起参与分页，用来确认新增锚点不会重排原有内容。",
        ]
    )
    parts.append("</body></html>\n")
    return "".join(parts)


def nav(label: str, href: str, point_id: str, children: str = "") -> str:
    return (
        f'<navPoint id="{point_id}"><navLabel><text>{escape(label)}</text></navLabel>'
        f'<content src="{href}"/>{children}</navPoint>'
    )


def main() -> None:
    SOURCE.mkdir(parents=True, exist_ok=True)
    (SOURCE / "META-INF").mkdir(exist_ok=True)
    (SOURCE / "OEBPS" / "Text").mkdir(parents=True, exist_ok=True)
    (SOURCE / "mimetype").write_text("application/epub+zip", encoding="utf-8", newline="")
    (SOURCE / "META-INF" / "container.xml").write_text(
        '<?xml version="1.0" encoding="utf-8"?>\n'
        '<container xmlns="urn:oasis:names:tc:opendocument:xmlns:container" version="1.0">'
        "<rootfiles><rootfile full-path=\"OEBPS/content.opf\" "
        'media-type="application/oebps-package+xml"/></rootfiles></container>\n',
        encoding="utf-8",
        newline="",
    )

    for name, (title, paragraphs) in PAGES.items():
        (SOURCE / "OEBPS" / "Text" / f"{name}.xhtml").write_text(
            page(title, paragraphs), encoding="utf-8", newline=""
        )
    (SOURCE / "OEBPS" / "Text" / "long.xhtml").write_text(
        long_xhtml(), encoding="utf-8", newline=""
    )

    spine_names = ["start", "long", "middle", "after", "ending"]
    manifest_items = "".join(
        f'<item id="{name}" href="Text/{name}.xhtml" media-type="application/xhtml+xml"/>'
        for name in spine_names
    )
    spine = "".join(f'<itemref idref="{name}"/>' for name in spine_names)
    opf = (
        '<?xml version="1.0" encoding="utf-8"?>\n'
        '<package xmlns="http://www.idpf.org/2007/opf" version="3.0" unique-identifier="id">'
        '<metadata xmlns:dc="http://purl.org/dc/elements/1.1/">'
        f"<dc:title>{TITLE}</dc:title><dc:creator>简页测试</dc:creator>"
        '<dc:identifier id="id">urn:uuid:jianye-n77-fragments-v1</dc:identifier>'
        "<dc:language>zh-CN</dc:language></metadata>"
        f'<manifest><item id="ncx" href="toc.ncx" media-type="application/x-dtbncx+xml"/>{manifest_items}</manifest>'
        f'<spine toc="ncx">{spine}</spine></package>\n'
    )
    (SOURCE / "OEBPS" / "content.opf").write_text(opf, encoding="utf-8", newline="")

    long_children = (
        nav("锚点甲 · 溪桥", "Text/long.xhtml#alpha", "p_alpha")
        + nav("锚点乙 · 旧钟", "Text/long.xhtml#beta", "p_beta")
        + nav("锚点丙 · 晚灯", "Text/long.xhtml#gamma", "p_gamma")
    )
    nav_map = (
        nav("第一章 · 起点", "Text/start.xhtml", "p_start")
        + nav("第二章 · 长卷", "Text/long.xhtml#intro", "p_long", long_children)
        + nav("第四章 · 续章", "Text/after.xhtml", "p_after")
        + nav("第五章 · 收束", "Text/ending.xhtml", "p_ending")
    )
    ncx = (
        '<?xml version="1.0" encoding="utf-8"?>\n'
        '<ncx xmlns="http://www.daisy.org/z3986/2005/ncx/" version="2005-1">'
        '<head><meta name="dtb:uid" content="urn:uuid:jianye-n77-fragments-v1"/>'
        '<meta name="dtb:depth" content="2"/>'
        '<meta name="dtb:totalPageCount" content="0"/>'
        '<meta name="dtb:maxPageNumber" content="0"/></head>'
        "<docTitle><text>片段锚点回归测试书</text></docTitle>"
        f"<navMap>{nav_map}</navMap></ncx>\n"
    )
    (SOURCE / "OEBPS" / "toc.ncx").write_text(ncx, encoding="utf-8", newline="")

    with ZipFile(OUTPUT, "w") as archive:
        archive.writestr("mimetype", "application/epub+zip", compress_type=ZIP_STORED)
        archive.write(SOURCE / "META-INF" / "container.xml", "META-INF/container.xml", ZIP_DEFLATED)
        archive.write(SOURCE / "OEBPS" / "content.opf", "OEBPS/content.opf", ZIP_DEFLATED)
        archive.write(SOURCE / "OEBPS" / "toc.ncx", "OEBPS/toc.ncx", ZIP_DEFLATED)
        for name in spine_names:
            archive.write(
                SOURCE / "OEBPS" / "Text" / f"{name}.xhtml",
                f"OEBPS/Text/{name}.xhtml",
                ZIP_DEFLATED,
            )
    print(f"Wrote {OUTPUT} with {len(spine_names)} spine chapters, 4 NCX anchors and 1 omitted middle chapter")


if __name__ == "__main__":
    main()
