"""Build the synthetic EPUB used by the hierarchical TOC regression.

All story text in this fixture is original test prose.  Run with any Python 3:

    python tests/fixtures/build_toc_groups_fixture.py

The generated file has nested NCX groups, group landing pages, a nested
subgroup, a top-level leaf and one spine chapter intentionally absent from the
NCX.  It never reads any real book.
"""

from __future__ import annotations

from pathlib import Path
from zipfile import ZIP_DEFLATED, ZIP_STORED, ZipFile


ROOT = Path(__file__).resolve().parent
SOURCE = ROOT / "epub-toc-src"
OUTPUT = ROOT / "toc-groups-test.epub"

PAGES = {
    "group-a": (
        "上卷 书页之间",
        ["上卷导读：从一间晨光里的书店开始，沿着书架慢慢向前走。"],
    ),
    "ch01": (
        "第一章 清晨开门",
        [
            "清晨的风穿过半开的木门，门上的小铃轻轻响了一声。",
            "店主把昨夜的茶杯洗净，又把新到的书一本本摆回窗边。",
        ],
    ),
    "ch02": (
        "第二章 雨后读书",
        [
            "雨停以后，石板路上还留着亮晶晶的水痕。",
            "有人推开店门，带着一身微凉的湿气，在靠窗的位置坐下。",
        ],
    ),
    "subgroup": (
        "小辑 灯下拾页",
        ["小辑导读：夜里的灯只够照亮一方桌面，正好用来读几页旧书。"],
    ),
    "ch03": (
        "第三章 灯下拾页",
        [
            "台灯的光落在纸页上，字迹显得格外安静。",
            "读到有趣的句子，便折起一角，留待明天再读一遍。",
        ],
    ),
    "ch04": (
        "第四章 风过书架",
        [
            "风从窗缝钻进来，翻动了桌上摊开的书。",
            "书页哗哗作响，像有人隔着很远的路在轻声应答。",
        ],
    ),
    "ending": (
        "尾声 归途",
        ["走出书店时，天色已经暗了，远处的小路亮起第一盏灯。"],
    ),
    "group-b": (
        "附录卷 纸页背后",
        ["附录卷导读：这些短文记录与书店有关的小物件和旧笔记。"],
    ),
    "app01": (
        "附录一 索引与说明",
        ["索引按主题整理：晨光、雨声、书架、灯影和归途。"],
    ),
    "subgroup-b": (
        "札记小辑",
        ["札记小辑导读：随手写下的几页，是阅读时留下的回声。"],
    ),
    "app02": (
        "附录二 札记",
        ["纸页会泛黄，但认真读过的句子总会在心里留下清楚的标记。"],
    ),
    "extra": (
        "番外 遗落的章节",
        ["这一章只在正文书脊里出现，用来验证目录不会漏掉未列出的章节。"],
    ),
}


def xhtml(title: str, paragraphs: list[str]) -> str:
    body = "".join(f"<p>{text}</p>" for text in paragraphs)
    return (
        '<?xml version="1.0" encoding="utf-8"?>\n'
        '<html xmlns="http://www.w3.org/1999/xhtml" xml:lang="zh-CN">'
        f"<head><title>{title}</title></head><body><h1>{title}</h1>{body}</body></html>\n"
    )


def nav(label: str, href: str, children: str = "") -> str:
    return (
        '<navPoint id="toc_'
        + href.split("/")[-1].split(".")[0]
        + '"><navLabel><text>'
        + label
        + "</text></navLabel><content src=\""
        + href
        + '"/>'
        + children
        + "</navPoint>"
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
    items = "".join(
        f'<item id="{name}" href="Text/{name}.xhtml" media-type="application/xhtml+xml"/>'
        for name in PAGES
    )
    spine = "".join(f'<itemref idref="{name}"/>' for name in PAGES)
    opf = (
        '<?xml version="1.0" encoding="utf-8"?>\n'
        '<package xmlns="http://www.idpf.org/2007/opf" version="3.0" unique-identifier="id">'
        '<metadata xmlns:dc="http://purl.org/dc/elements/1.1/">'
        "<dc:title>目录分层测试书</dc:title><dc:creator>简页测试</dc:creator>"
        '<dc:identifier id="id">urn:uuid:jianye-toc-groups-v1</dc:identifier>'
        "<dc:language>zh-CN</dc:language></metadata>"
        f'<manifest><item id="ncx" href="toc.ncx" media-type="application/x-dtbncx+xml"/>{items}</manifest>'
        f'<spine toc="ncx">{spine}</spine></package>\n'
    )
    (SOURCE / "OEBPS" / "content.opf").write_text(opf, encoding="utf-8", newline="")

    # A fragment on group-a also checks that NCX hrefs are resolved by path.
    group_a = nav(
        "上卷 · 书页之间",
        "Text/group-a.xhtml#start",
        nav("第一章 · 清晨开门", "Text/ch01.xhtml")
        + nav("第二章 · 雨后读书", "Text/ch02.xhtml#story")
        + nav(
            "小辑 · 灯下拾页",
            "Text/subgroup.xhtml",
            nav("第三章 · 灯下拾页", "Text/ch03.xhtml"),
        )
        + nav("第四章 · 风过书架", "Text/ch04.xhtml"),
    )
    group_b = nav(
        "附录卷 · 纸页背后",
        "Text/group-b.xhtml",
        nav("附录一 · 索引与说明", "Text/app01.xhtml")
        + nav(
            "札记小辑",
            "Text/subgroup-b.xhtml",
            nav("附录二 · 札记", "Text/app02.xhtml"),
        ),
    )
    ncx = (
        '<?xml version="1.0" encoding="utf-8"?>\n'
        '<ncx xmlns="http://www.daisy.org/z3986/2005/ncx/" version="2005-1">'
        '<head><meta name="dtb:uid" content="urn:uuid:jianye-toc-groups-v1"/>'
        '<meta name="dtb:depth" content="3"/>'
        '<meta name="dtb:totalPageCount" content="0"/>'
        '<meta name="dtb:maxPageNumber" content="0"/></head>'
        "<docTitle><text>目录分层测试书</text></docTitle>"
        "<navMap>"
        + group_a
        + nav("尾声 · 归途", "Text/ending.xhtml")
        + group_b
        + "</navMap></ncx>\n"
    )
    (SOURCE / "OEBPS" / "toc.ncx").write_text(ncx, encoding="utf-8", newline="")
    for name, (title, paragraphs) in PAGES.items():
        (SOURCE / "OEBPS" / "Text" / f"{name}.xhtml").write_text(
            xhtml(title, paragraphs), encoding="utf-8", newline=""
        )

    with ZipFile(OUTPUT, "w") as archive:
        archive.writestr("mimetype", "application/epub+zip", compress_type=ZIP_STORED)
        archive.write(SOURCE / "META-INF" / "container.xml", "META-INF/container.xml", ZIP_DEFLATED)
        archive.write(SOURCE / "OEBPS" / "content.opf", "OEBPS/content.opf", ZIP_DEFLATED)
        archive.write(SOURCE / "OEBPS" / "toc.ncx", "OEBPS/toc.ncx", ZIP_DEFLATED)
        for name in PAGES:
            archive.write(
                SOURCE / "OEBPS" / "Text" / f"{name}.xhtml",
                f"OEBPS/Text/{name}.xhtml",
                ZIP_DEFLATED,
            )
    print(f"Wrote {OUTPUT} with {len(PAGES)} chapters and nested NCX groups")


if __name__ == "__main__":
    main()
