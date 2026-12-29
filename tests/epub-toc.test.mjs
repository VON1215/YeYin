import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  EPUB_TOC_MAX_NODES,
  EPUB_TOC_VERSION,
  EpubTocLanding,
  cleanNcxLabel,
  decodeCollapsedToc,
  decodeNcxText,
  flatTocEntries,
  flattenEpubToc,
  flattenEpubTocCandidate,
  parseNavNodes,
  parseNcxNodes,
  serializeCollapsedToc,
  toggleCollapsedToc,
  visibleEpubToc,
} from '../entry/src/main/ets/model/EpubToc.ts';
import { extractEpubText, htmlText } from '../entry/src/main/ets/service/EpubText.ts';
import { paragraphSlices } from '../entry/src/main/ets/service/TxtStructure.ts';

const ROOT = '/cache/epub/abc123';
const NCX = `<?xml version="1.0" encoding="utf-8"?>
<ncx:ncx xmlns:ncx="http://www.daisy.org/z3986/2005/ncx/" version="2005-1">
  <ncx:head><ncx:meta name="dtb:depth" content="3"/></ncx:head>
  <ncx:docTitle><ncx:text>ignored book title</ncx:text></ncx:docTitle>
  <ncx:navMap>
    <ncx:navPoint id="part1" playOrder="1">
      <ncx:navLabel><ncx:text>卷一 &amp; 开端</ncx:text></ncx:navLabel>
      <ncx:content src="Text/part1.xhtml#top"/>
      <ncx:navPoint id="c1">
        <ncx:navLabel><ncx:text>第一章 &#x661F;光</ncx:text></ncx:navLabel>
        <ncx:content src="Text/c1.xhtml"/>
      </ncx:navPoint>
      <ncx:navPoint id="sub">
        <ncx:navLabel><ncx:text><![CDATA[小节 <上>]]></ncx:text></ncx:navLabel>
        <ncx:content src="Text/sub.xhtml"/>
        <ncx:navPoint id="sub1">
          <ncx:navLabel><ncx:text>  小节一\n续</ncx:text></ncx:navLabel>
          <ncx:content src="Text/sub1.xhtml#frag"/>
        </ncx:navPoint>
      </ncx:navPoint>
    </ncx:navPoint>
    <ncx:navPoint id="solo">
      <ncx:navLabel><ncx:text>尾声 &lt;完&gt;</ncx:text></ncx:navLabel>
      <ncx:content src="Text/end.xhtml"/>
    </ncx:navPoint>
  </ncx:navMap>
</ncx:ncx>`;
const TITLES = ['第一部分页', '第一章', '小节', '小节一', '附录', '尾声'];
const PATHS = ['part1', 'c1', 'sub', 'sub1', 'appendix', 'end'].map((name) => `${ROOT}/OEBPS/Text/${name}.xhtml`);
const resolveHref = (href) => {
  const clean = decodeURIComponent(href.split('#')[0]);
  return `${ROOT}/OEBPS/${clean}`;
};

test('NCX tokenizer keeps namespace prefixes, nesting, entities and CDATA labels', () => {
  const nodes = parseNcxNodes(NCX);
  assert.equal(nodes.length, 2);
  assert.equal(nodes[0].id, 'part1');
  assert.equal(nodes[0].title, '卷一 & 开端');
  assert.equal(nodes[0].href, 'Text/part1.xhtml#top');
  assert.equal(nodes[0].children.length, 2);
  assert.equal(nodes[0].children[0].id, 'c1');
  assert.equal(nodes[0].children[0].title, '第一章 星光');
  assert.equal(nodes[0].children[1].title, '小节 <上>');
  assert.equal(nodes[0].children[1].children[0].title, '小节一 续');
  assert.equal(nodes[1].title, '尾声 <完>');
  assert.equal(nodes[1].href, 'Text/end.xhtml');
});

test('single-pass entity decoding does not double-decode labels', () => {
  assert.equal(decodeNcxText('&amp;lt; &lt; &gt; &quot; x &apos;'), '&lt; < > " x \'');
  assert.equal(decodeNcxText('&#x4E2D;&#25991; &amp;nbsp;'), '中文 &nbsp;');
  assert.equal(cleanNcxLabel('  A\t\n B  '), 'A B');
  assert.equal(cleanNcxLabel('&#0;valid'), 'valid');
});

test('flatten preserves TOC order, inserts omitted chapters by spine and keeps group counts', () => {
  const entries = flattenEpubToc(parseNcxNodes(NCX), resolveHref, PATHS, TITLES);
  assert.deepEqual(entries.map((e) => e.title), ['卷一 & 开端', '第一章 星光', '小节 <上>', '小节一 续', '附录', '尾声 <完>']);
  assert.deepEqual(entries.map((e) => e.chapter), [0, 1, 2, 3, 4, 5]);
  assert.deepEqual(entries.map((e) => e.depth), [0, 1, 1, 2, 0, 0]);
  assert.deepEqual(entries.map((e) => e.group), [true, false, true, false, false, false]);
  assert.deepEqual(entries.map((e) => e.childCount), [3, 0, 1, 0, 0, 0]);
  assert.equal(new Set(entries.map((e) => e.id)).size, entries.length);
  // Group counts include every descendant chapter, including nested group landing pages.
  assert.equal(entries[0].childCount, 3);
  assert.equal(entries[2].childCount, 1);
});

test('partial, absent or fully unrelated NCX falls back without losing chapters', () => {
  const partial = parseNcxNodes(`<navMap><navPoint><navLabel><text>丢失项</text></navLabel><content src="Text/missing.xhtml"/></navPoint>
    <navPoint><navLabel><text>只含丢失子项</text></navLabel><content src="Text/missing-group.xhtml"/><navPoint><navLabel><text>也不存在</text></navLabel><content src="Text/missing2.xhtml"/></navPoint></navPoint>
    <navPoint><navLabel><text>尾声</text></navLabel><content src="Text/end.xhtml"/></navPoint></navMap>`);
  const paths = [`${ROOT}/OEBPS/Text/end.xhtml`, `${ROOT}/OEBPS/Text/only.xhtml`];
  const entries = flattenEpubToc(partial, resolveHref, paths, ['尾声', '仅正文有']);
  assert.deepEqual(entries.map((e) => [e.title, e.chapter, e.depth, e.group]), [['尾声', 0, 0, false], ['仅正文有', 1, 0, false]]);
  assert.equal(entries[0].id, 'toc_0');
  assert.equal(entries[1].id, 'toc_1');
  const empty = flattenEpubToc(parseNcxNodes('<ncx><navMap/></ncx>'), resolveHref, paths, ['甲', '乙']);
  assert.deepEqual(empty.map((e) => e.chapter), [0, 1]);
  assert.deepEqual(empty.map((e) => e.depth), [0, 0]);
  assert.equal(flattenEpubToc([], resolveHref, [], []).length, 0);
  const flat = flatTocEntries(['', '  第二篇  ']);
  assert.equal(flat[0].title, '第 1 节');
  assert.equal(flat[1].title, '第二篇');
  assert.equal(flat[1].id, 'toc_1');
});

test('collapsed groups hide their descendants at every depth, while other rows remain', () => {
  const entries = flattenEpubToc(parseNcxNodes(NCX), resolveHref, PATHS, TITLES);
  const groupId = entries[0].id;
  const subId = entries[2].id;
  let collapsed = toggleCollapsedToc([], groupId);
  assert.deepEqual(visibleEpubToc(entries, collapsed).map((e) => e.title), ['卷一 & 开端', '附录', '尾声 <完>']);
  collapsed = toggleCollapsedToc(collapsed, subId);
  assert.deepEqual(visibleEpubToc(entries, collapsed).map((e) => e.title), ['卷一 & 开端', '附录', '尾声 <完>']);
  collapsed = toggleCollapsedToc(collapsed, groupId);
  assert.deepEqual(visibleEpubToc(entries, collapsed).map((e) => e.title), ['卷一 & 开端', '第一章 星光', '小节 <上>', '附录', '尾声 <完>']);
  collapsed = toggleCollapsedToc(collapsed, subId);
  assert.deepEqual(visibleEpubToc(entries, collapsed).map((e) => e.title), entries.map((e) => e.title));
  // toggleCollapsedToc must not mutate its input.
  const original = [];
  const next = toggleCollapsedToc(original, groupId);
  assert.deepEqual(original, []);
  assert.deepEqual(next, [groupId]);
});

test('malformed, over-deep and oversized NCX input stays bounded', () => {
  assert.deepEqual(parseNcxNodes(''), []);
  assert.deepEqual(parseNcxNodes('<html><body>not a toc</body></html>'), []);
  assert.deepEqual(parseNcxNodes('<navMap><navPoint><navLabel><text>unclosed</text></navLabel><content src="a.xhtml"/></navMap>').map((n) => n.title), ['unclosed']);
  for (const depth of [25, 31]) {
    const xml = '<navMap>' + '<navPoint><navLabel><text>x</text></navLabel><content src="a.xhtml"/>'.repeat(depth) + '</navPoint>'.repeat(depth) + '</navMap>';
    const nodes = parseNcxNodes(xml);
    assert.equal(nodes.length, 1);
    let node = nodes[0];
    let seen = 1;
    while (node.children.length) { node = node.children[0]; seen++; }
    assert.equal(seen, 24);
  }
  const many = '<navMap>' + '<navPoint><navLabel><text>x</text></navLabel><content src="a.xhtml"/></navPoint>'.repeat(EPUB_TOC_MAX_NODES + 20) + '</navMap>';
  assert.equal(parseNcxNodes(many).length, EPUB_TOC_MAX_NODES);
});

test('EPUB TOC storage and reader wiring are versioned without bumping the parser', () => {
  const books = readFileSync(new URL('../entry/src/main/ets/model/Books.ets', import.meta.url), 'utf8');
  const parsing = readFileSync(new URL('../entry/src/main/ets/service/BookParsing.ets', import.meta.url), 'utf8');
  const library = readFileSync(new URL('../entry/src/main/ets/service/Library.ets', import.meta.url), 'utf8');
  const reader = readFileSync(new URL('../entry/src/main/ets/pages/Reader.ets', import.meta.url), 'utf8');
  assert.equal(EPUB_TOC_VERSION, 5);
  assert.match(books, /import \{ EpubTocEntry \} from '\.\/EpubToc';/);
  assert.match(books, /tocVersion: number = 0;/);
  assert.match(books, /toc: EpubTocEntry\[\] = \[\];/);
  assert.match(books, /export const PARSER_VERSION: number = 3;/);
  assert.match(parsing, /application\/x-dtbncx\+xml/);
  assert.match(parsing, /parseNcxNodes\(/);
  assert.match(parsing, /parseNavNodes\(/);
  assert.match(parsing, /attr\(item, 'properties'\).toLowerCase\(\)\.split\(\/\\s\+\/\)\.includes\('nav'\)/);
  assert.match(parsing, /let tocEntries: EpubTocEntry\[\] \| null = null;/);
  assert.match(parsing, /if \(tocEntries === null && navPath\)/);
  assert.match(parsing, /extractEpubText\(html\)/);
  assert.match(parsing, /chapterAnchors\.set\(/);
  assert.match(parsing, /chapterAnchors\.get\(chapter\)\?\.get\(fragment\)/);
  assert.match(parsing, /flattenEpubTocCandidate\(ncxNodes, resolveTocHref, chapterPaths, chapterTitles, resolveTocAnchor\)/);
  assert.match(parsing, /flattenEpubTocCandidate\(navNodes, resolveNavHref, chapterPaths, chapterTitles, resolveTocAnchor\)/);
  assert.doesNotMatch(parsing, /flattenEpubToc\(/);
  assert.ok(parsing.indexOf('flattenEpubTocCandidate(ncxNodes') < parsing.indexOf('flattenEpubTocCandidate(navNodes'));
  assert.ok(parsing.indexOf('flattenEpubTocCandidate(navNodes') < parsing.indexOf('flatTocEntries(chapterTitles)'));
  assert.match(parsing, /book\.tocVersion = EPUB_TOC_VERSION/);
  assert.match(parsing, /flatTocEntries\(/);
  assert.match(library, /book\.tocVersion !== EPUB_TOC_VERSION/);
  assert.match(library, /existing\.tocVersion === EPUB_TOC_VERSION/);
  assert.match(library, /old\.parserVersion !== PARSER_VERSION/);
  assert.match(reader, /private tocSource: ListSource<EpubTocEntry>/);
  assert.doesNotMatch(reader, /chapterSource/);
  assert.match(reader, /visibleEpubToc\(/);
  assert.match(reader, /toggleCollapsedToc\(/);
  assert.match(reader, /LazyForEach\(this\.tocSource/);
  // Replacing the visible rows must not reuse a slot by index: collapsing a group shifts
  // later groups into earlier slots, so every row needs its stable TOC entry id as key.
  assert.match(reader, /\(entry: EpubTocEntry\): string => entry\.id\)/);
  assert.match(reader, /initialIndex: this\.tocInitialIndex\(\)/);
  assert.match(reader, /id\('tocGroup_' \+ entry\.id\)/);
  assert.match(reader, /id\('tocToggle_' \+ entry\.id\)/);
  assert.match(reader, /id\('tocGroupTitle_' \+ entry\.id\)/);
  assert.match(reader, /id\('tocLeafTitle_' \+ entry\.id\)/);
  assert.match(reader, /textOverflow\(\{ overflow: TextOverflow\.Ellipsis \}\)/);
  assert.match(reader, /decodeCollapsedToc\(/);
  assert.match(reader, /serializeCollapsedToc\(/);
  assert.match(reader, /tocCollapsed:' \+ this\.book\.id/);
  assert.doesNotMatch(reader, /if \(tab === 0\) \{ this\.tocCollapsed = \[\]/);
  // TXT books keep the existing flat chapter-row look and interaction.
  assert.match(reader, /private currentTocEntries\(\): EpubTocEntry\[\]/);
  assert.equal((reader.match(/this\.navigateChapter\(entry\.chapter, entry\.paragraph, entry\.character\)/g) || []).length, 2);
});

test('comments cannot shadow the real navMap and common named entities decode once', () => {
  const xml = `<!-- <navMap><navPoint id="ghost"><navLabel><text>fake</text></navLabel><content src="ghost.xhtml"/></navPoint></navMap> -->
    <ncx:navMap><ncx:navPoint id="real"><ncx:navLabel><ncx:text>A &mdash; B &hellip; &ldquo;C&rdquo; &#8212;</ncx:text></ncx:navLabel><ncx:content src="a.xhtml"/></ncx:navPoint></ncx:navMap>`;
  const nodes = parseNcxNodes(xml);
  assert.equal(nodes.length, 1);
  assert.equal(nodes[0].id, 'real');
  assert.equal(nodes[0].title, 'A — B … “C” —');
  assert.equal(decodeNcxText('&amp;mdash; &middot; &bull;'), '&mdash; · •');
});

test('duplicate fragment anchors do not inflate group chapter counts', () => {
  const anchors = parseNcxNodes(`<navMap><navPoint><navLabel><text>卷一</text></navLabel><content src="Text/ch1.xhtml#a"/>
    <navPoint><navLabel><text>小节一</text></navLabel><content src="Text/ch1.xhtml#a"/></navPoint>
    <navPoint><navLabel><text>小节二</text></navLabel><content src="Text/ch1.xhtml#b"/></navPoint></navPoint>
    <navPoint><navLabel><text>第二章</text></navLabel><content src="Text/ch2.xhtml"/></navPoint></navMap>`);
  const paths = [`${ROOT}/OEBPS/Text/ch1.xhtml`, `${ROOT}/OEBPS/Text/ch2.xhtml`];
  const entries = flattenEpubToc(anchors, resolveHref, paths, ['第一章', '第二章']);
  assert.deepEqual(entries.map((e) => [e.title, e.chapter, e.depth, e.group, e.childCount]), [
    ['卷一', 0, 0, true, 1],
    ['小节一', 0, 1, false, 0],
    ['小节二', 0, 1, false, 0],
    ['第二章', 1, 0, false, 0],
  ]);
});

test('same-XHTML fragment anchors resolve to distinct paragraphs and characters', () => {
  const html = `<html><body>
    <h1 id="top">第一章 起点</h1>
    <p>开头段。</p>
    <p id="a">甲段第一段。</p>
    <p>过渡段。</p>
    <p id="b">乙段最后。</p>
    <p><span>正文中</span><a id="mid"></a>间落点。</p>
  </body></html>`;
  const extracted = extractEpubText(html);
  assert.deepEqual(extracted.paragraphs, ['第一章 起点', '开头段。', '甲段第一段。', '过渡段。', '乙段最后。', '正文中间落点。']);
  assert.deepEqual(extracted.paragraphs, paragraphSlices(htmlText(html)).map((slice) => slice.text));
  assert.deepEqual({ ...extracted.anchors.get('top') }, { paragraph: 0, character: 0 });
  assert.deepEqual({ ...extracted.anchors.get('a') }, { paragraph: 2, character: 0 });
  assert.deepEqual({ ...extracted.anchors.get('b') }, { paragraph: 4, character: 0 });
  assert.deepEqual({ ...extracted.anchors.get('mid') }, { paragraph: 5, character: 3 });
  const nodes = parseNcxNodes(`<navMap>
    <navPoint><navLabel><text>第一章 起点</text></navLabel><content src="Text/ch1.xhtml#top"/>
      <navPoint><navLabel><text>甲段</text></navLabel><content src="Text/ch1.xhtml#a"/></navPoint>
      <navPoint><navLabel><text>乙段</text></navLabel><content src="Text/ch1.xhtml#b"/></navPoint>
      <navPoint><navLabel><text>中间落点</text></navLabel><content src="Text/ch1.xhtml#mid"/></navPoint>
    </navPoint>
    <navPoint><navLabel><text>第二章</text></navLabel><content src="Text/ch2.xhtml#missing"/></navPoint>
  </navMap>`);
  const paths = [`${ROOT}/OEBPS/Text/ch1.xhtml`, `${ROOT}/OEBPS/Text/ch2.xhtml`];
  const entries = flattenEpubToc(nodes, resolveHref, paths, ['第一章 起点', '第二章'], (fragment, chapter) => {
    if (chapter !== 0) { return null; }
    return extracted.anchors.get(fragment) || null;
  });
  assert.deepEqual(entries.map((e) => [e.title, e.chapter, e.paragraph, e.character]), [
    ['第一章 起点', 0, 0, 0],
    ['甲段', 0, 2, 0],
    ['乙段', 0, 4, 0],
    ['中间落点', 0, 5, 3],
    ['第二章', 1, 0, 0],
  ]);
  assert.equal(entries[0].childCount, 1);
});

test('extractEpubText handles legacy name ids, singleton/quoted attributes, long paragraphs and duplicates', () => {
  const long = '长'.repeat(1005);
  const html = `<p id="first">首段</p>
    <a name="legacy"></a><h2 xml:id='two'>第二节</h2>
    <p id="dup">第一份</p><p id="dup">第二份</p>
    <p id="after-long">${long}</p>
    <p id="after-long-anchor">尾段</p>`;
  const extracted = extractEpubText(html);
  assert.equal(extracted.paragraphs.length, 7);
  assert.equal(extracted.paragraphs[4], long.substring(0, 1000));
  assert.equal(extracted.paragraphs[5], long.substring(1000));
  assert.equal(extracted.paragraphs[6], '尾段');
  assert.deepEqual({ ...extracted.anchors.get('first') }, { paragraph: 0, character: 0 });
  assert.deepEqual({ ...extracted.anchors.get('legacy') }, { paragraph: 1, character: 0 });
  assert.deepEqual({ ...extracted.anchors.get('two') }, { paragraph: 1, character: 0 });
  assert.deepEqual({ ...extracted.anchors.get('dup') }, { paragraph: 2, character: 0 });
  assert.deepEqual({ ...extracted.anchors.get('after-long') }, { paragraph: 4, character: 0 });
  assert.deepEqual({ ...extracted.anchors.get('after-long-anchor') }, { paragraph: 6, character: 0 });
  assert.equal(extracted.paragraphs.join('\n'), paragraphSlices(htmlText(html)).map((slice) => slice.text).join('\n'));
  assert.equal(htmlText(' <p>A &amp;amp; B</p> '), 'A &amp; B');
});

test('omitted chapters between group children are inserted in place and counted', () => {
  const nodes = parseNcxNodes(`<navMap>
    <navPoint><navLabel><text>第一编</text></navLabel><content src="Text/ch0.xhtml#g"/>
      <navPoint><navLabel><text>第1章</text></navLabel><content src="Text/ch1.xhtml"/></navPoint>
      <navPoint><navLabel><text>第3章</text></navLabel><content src="Text/ch3.xhtml"/></navPoint>
      <navPoint><navLabel><text>第5章</text></navLabel><content src="Text/ch5.xhtml"/></navPoint>
    </navPoint>
    <navPoint><navLabel><text>第6章</text></navLabel><content src="Text/ch6.xhtml"/></navPoint>
  </navMap>`);
  const paths = [0, 1, 2, 3, 4, 5, 6].map((chapter) => `${ROOT}/OEBPS/Text/ch${chapter}.xhtml`);
  const titles = [0, 1, 2, 3, 4, 5, 6].map((chapter) => `第${chapter}章`);
  const entries = flattenEpubToc(nodes, resolveHref, paths, titles, (fragment) => {
    const landing = new EpubTocLanding();
    if (fragment === 'g') { landing.paragraph = 0; landing.character = 0; return landing; }
    return null;
  });
  assert.deepEqual(entries.map((entry) => entry.title), ['第一编', '第1章', '第2章', '第3章', '第4章', '第5章', '第6章']);
  assert.deepEqual(entries.map((entry) => entry.chapter), [0, 1, 2, 3, 4, 5, 6]);
  assert.deepEqual(entries.map((entry) => entry.depth), [0, 1, 1, 1, 1, 1, 0]);
  assert.deepEqual(entries.map((entry) => entry.group), [true, false, false, false, false, false, false]);
  assert.equal(entries[0].childCount, 5);
  assert.equal(new Set(entries.map((entry) => entry.id)).size, entries.length);
});

test('collapse state round-trips by book and ignores stale or non-group ids', () => {
  const entries = flattenEpubToc(parseNcxNodes(NCX), resolveHref, PATHS, TITLES);
  const raw = serializeCollapsedToc([entries[2].id, entries[2].id, 'stale', entries[0].id]);
  assert.deepEqual(decodeCollapsedToc(raw, entries), [entries[2].id, entries[0].id]);
  assert.deepEqual(decodeCollapsedToc('not json', entries), []);
  assert.deepEqual(decodeCollapsedToc('{"nope":1}', entries), []);
  assert.deepEqual(decodeCollapsedToc('', entries), []);
});

test('generated EPUB fixture preserves nested groups and the unlisted spine chapter', () => {
  const ncx = readFileSync(new URL('./fixtures/epub-toc-src/OEBPS/toc.ncx', import.meta.url), 'utf8');
  const names = [
    'group-a', 'ch01', 'ch02', 'subgroup', 'ch03', 'ch04',
    'ending', 'group-b', 'app01', 'subgroup-b', 'app02', 'extra',
  ];
  const paths = names.map((name) => `${ROOT}/OEBPS/Text/${name}.xhtml`);
  const titles = [
    '上卷 书页之间', '第一章 清晨开门', '第二章 雨后读书', '小辑 灯下拾页',
    '第三章 灯下拾页', '第四章 风过书架', '尾声 归途', '附录卷 纸页背后',
    '附录一 索引与说明', '札记小辑', '附录二 札记', '番外 遗落的章节',
  ];
  const nodes = parseNcxNodes(ncx);
  assert.equal(nodes.length, 3);
  assert.equal(nodes[0].children.length, 4);
  assert.equal(nodes[0].children[2].children.length, 1);
  assert.equal(nodes[2].children.length, 2);

  const entries = flattenEpubToc(nodes, resolveHref, paths, titles);
  assert.deepEqual(
    entries.map((e) => [e.title, e.chapter, e.depth, e.group, e.childCount]),
    [
      ['上卷 · 书页之间', 0, 0, true, 5],
      ['第一章 · 清晨开门', 1, 1, false, 0],
      ['第二章 · 雨后读书', 2, 1, false, 0],
      ['小辑 · 灯下拾页', 3, 1, true, 1],
      ['第三章 · 灯下拾页', 4, 2, false, 0],
      ['第四章 · 风过书架', 5, 1, false, 0],
      ['尾声 · 归途', 6, 0, false, 0],
      ['附录卷 · 纸页背后', 7, 0, true, 3],
      ['附录一 · 索引与说明', 8, 1, false, 0],
      ['札记小辑', 9, 1, true, 1],
      ['附录二 · 札记', 10, 2, false, 0],
      ['番外 遗落的章节', 11, 0, false, 0],
    ],
  );
  assert.deepEqual(
    visibleEpubToc(entries, [entries[0].id]).map((e) => e.title),
    ['上卷 · 书页之间', '尾声 · 归途', '附录卷 · 纸页背后', '附录一 · 索引与说明', '札记小辑', '附录二 · 札记', '番外 遗落的章节'],
  );
  const withSub = toggleCollapsedToc([entries[0].id], entries[3].id);
  assert.deepEqual(
    visibleEpubToc(entries, withSub).map((e) => e.title),
    ['上卷 · 书页之间', '尾声 · 归途', '附录卷 · 纸页背后', '附录一 · 索引与说明', '札记小辑', '附录二 · 札记', '番外 遗落的章节'],
  );
});

const EPUB3_NAV = `<?xml version="1.0" encoding="utf-8"?>
<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops">
  <head><title>Navigation</title><style>nav { display: block; }</style></head>
  <body>
    <nav epub:type="landmarks"><ol><li><a href="Text/end.xhtml">Landmark should be ignored</a></li></ol></nav>
    <nav epub:type="toc" id="toc">
      <h1>目录</h1>
      <ol>
        <li><a href="Text/part1.xhtml">卷一 &amp; 开端</a>
          <ol>
            <li><a href="Text/c1.xhtml">第一章 <span>星光</span></a></li>
            <li><span>小辑 <em>上</em></span>
              <ol><li><a href="Text/sub1.xhtml#frag">小节一 &#x7EED;</a></li></ol>
            </li>
          </ol>
        </li>
        <li><a href="Text/end.xhtml">尾声 &mdash; 完</a></li>
      </ol>
    </nav>
    <nav epub:type="page-list"><ol><li><a href="Text/c1.xhtml#p1">1</a></li></ol></nav>
  </body>
</html>`;

test('EPUB3 nav tokenizer reads only the toc nav, nested lists, inline labels and entities', () => {
  const nodes = parseNavNodes(EPUB3_NAV);
  assert.equal(nodes.length, 2);
  assert.equal(nodes[0].title, '卷一 & 开端');
  assert.equal(nodes[0].href, 'Text/part1.xhtml');
  assert.equal(nodes[0].children.length, 2);
  assert.equal(nodes[0].children[0].title, '第一章 星光');
  assert.equal(nodes[0].children[0].href, 'Text/c1.xhtml');
  assert.equal(nodes[0].children[1].title, '小辑 上');
  assert.equal(nodes[0].children[1].href, '');
  assert.equal(nodes[0].children[1].children[0].title, '小节一 续');
  assert.equal(nodes[0].children[1].children[0].href, 'Text/sub1.xhtml#frag');
  assert.equal(nodes[1].title, '尾声 — 完');
  assert.deepEqual(parseNavNodes('   '), []);
});

test('EPUB3 nav supports prefixed tags, id/role semantics and a plain type attribute', () => {
  const normal = parseNavNodes(`<xhtml:nav xmlns:xhtml="http://www.w3.org/1999/xhtml" epub:type="toc">
    <xhtml:ol><xhtml:li><xhtml:a href="a.xhtml">A</xhtml:a></xhtml:li></xhtml:ol></xhtml:nav>`);
  assert.equal(normal[0].title, 'A');
  assert.equal(parseNavNodes('<nav id="toc"><ol><li><a href="i.xhtml">Id</a></li></ol></nav>')[0].title, 'Id');
  assert.equal(parseNavNodes('<nav role="doc-toc"><ol><li><a href="r.xhtml">Role</a></li></ol></nav>')[0].title, 'Role');
  assert.equal(parseNavNodes('<nav type="toc"><ol><li><a href="t.xhtml">Type</a></li></ol></nav>')[0].title, 'Type');
  assert.deepEqual(parseNavNodes('<nav><ol><li><a href="a.xhtml">No semantics</a></li></ol></nav>'), []);
  // A commented fake nav or script text must not shadow the real toc nav.
  const withComments = `<!-- <nav epub:type="toc"><ol><li><a href="fake.xhtml">fake</a></li></ol></nav> -->
    <script>const decoy = '<nav epub:type="toc"><ol><li><a href="fake.xhtml">fake</a></li></ol></nav>';</script>
    <nav epub:type="toc"><ol><li><a href="real.xhtml">Real</a></li></ol></nav>`;
  assert.deepEqual(parseNavNodes(withComments).map((node) => node.title), ['Real']);
  assert.deepEqual(parseNavNodes('<!-- <nav epub:type="toc"><ol><li><a href="fake.xhtml">fake</a></li></ol></nav> -->'), []);
});

test('EPUB3 nav maps fragment anchors without inflating group counts and keeps unlisted chapters', () => {
  const nav = parseNavNodes(`<nav epub:type="toc"><ol>
    <li><span>卷一</span><ol>
      <li><a href="Text/ch1.xhtml#a">小节一</a></li>
      <li><a href="Text/ch1.xhtml#b">小节二</a></li>
    </ol></li>
    <li><a href="Text/ch2.xhtml">第二章</a></li>
  </ol></nav>`);
  const paths = [`${ROOT}/OEBPS/Text/ch1.xhtml`, `${ROOT}/OEBPS/Text/ch2.xhtml`, `${ROOT}/OEBPS/Text/unlisted.xhtml`];
  const entries = flattenEpubToc(nav, resolveHref, paths, ['第一章', '第二章', '未列章']);
  assert.deepEqual(entries.map((e) => [e.title, e.chapter, e.depth, e.group, e.childCount]), [
    ['卷一', -1, 0, true, 1],
    ['小节一', 0, 1, false, 0],
    ['小节二', 0, 1, false, 0],
    ['第二章', 1, 0, false, 0],
    ['未列章', 2, 0, false, 0],
  ]);
  assert.equal(new Set(entries.map((e) => e.id)).size, entries.length);
  const anchored = flattenEpubToc(nav, resolveHref, paths, ['第一章', '第二章', '未列章'], (fragment, chapter) => {
    if (chapter !== 0 || fragment !== 'b') { return null; }
    const landing = new EpubTocLanding(); landing.paragraph = 3; landing.character = 7; return landing;
  });
  assert.deepEqual(anchored.map((e) => [e.title, e.paragraph, e.character]), [
    ['卷一', 0, 0],
    ['小节一', 0, 0],
    ['小节二', 3, 7],
    ['第二章', 0, 0],
    ['未列章', 0, 0],
  ]);
});

test('malformed, over-deep and oversized EPUB3 nav input stays bounded', () => {
  assert.deepEqual(parseNavNodes(''), []);
  assert.deepEqual(parseNavNodes('<nav epub:type="landmarks"><ol><li><a href="a.xhtml">A</a></li></ol></nav>'), []);
  assert.deepEqual(parseNavNodes('<nav epub:type="toc"><ol><li><a href="a.xhtml">unclosed</a></li></ol>').map((n) => n.title), ['unclosed']);
  assert.deepEqual(parseNavNodes('<nav epub:type="toc"><ol><li><a href="a.xhtml">unclosed').map((n) => n.title), ['']);
  for (const depth of [25, 31]) {
    let xml = '<nav epub:type="toc"><ol>';
    for (let i = 0; i < depth; i++) { xml += `<li><a href="a.xhtml">d${i}</a><ol>`; }
    for (let i = 0; i < depth; i++) { xml += '</ol></li>'; }
    xml += '</ol></nav>';
    const nodes = parseNavNodes(xml);
    assert.equal(nodes.length, 1);
    let node = nodes[0];
    let seen = 1;
    while (node.children.length) { node = node.children[0]; seen++; }
    assert.equal(seen, 24);
  }
  const many = '<nav epub:type="toc"><ol>' + '<li><a href="a.xhtml">x</a></li>'.repeat(EPUB_TOC_MAX_NODES + 20) + '</ol></nav>';
  assert.equal(parseNavNodes(many).length, EPUB_TOC_MAX_NODES);
});

test('generated fragment fixture maps same-XHTML anchors and inserts the omitted middle chapter in reading order', () => {
  const names = ['start', 'long', 'middle', 'after', 'ending'];
  const read = (name) => readFileSync(
    new URL(`./fixtures/epub-fragment-src/OEBPS/Text/${name}.xhtml`, import.meta.url),
    'utf8',
  );
  const extracted = names.map((name) => extractEpubText(read(name)));
  const paths = names.map((name) => `${ROOT}/OEBPS/Text/${name}.xhtml`);
  const titles = extracted.map((item) => item.paragraphs[0]);
  const anchors = new Map(extracted.map((item, chapter) => [chapter, item.anchors]));
  const ncx = readFileSync(new URL('./fixtures/epub-fragment-src/OEBPS/toc.ncx', import.meta.url), 'utf8');
  const entries = flattenEpubToc(
    parseNcxNodes(ncx),
    resolveHref,
    paths,
    titles,
    (fragment, chapter) => anchors.get(chapter)?.get(fragment) ?? null,
  );

  assert.deepEqual(extracted[1].paragraphs[0], '第二章 长卷');
  assert.deepEqual(
    ['intro', 'alpha', 'beta', 'gamma'].map((id) => anchors.get(1).get(id)?.paragraph),
    [0, 18, 35, 52],
  );
  assert.deepEqual(
    entries.map((entry) => [
      entry.id, entry.title, entry.chapter, entry.depth, entry.group,
      entry.childCount, entry.paragraph, entry.character,
    ]),
    [
      ['toc_0', '第一章 · 起点', 0, 0, false, 0, 0, 0],
      ['toc_4', '第二章 · 长卷', 1, 0, true, 1, 0, 0],
      ['toc_1', '锚点甲 · 溪桥', 1, 1, false, 0, 18, 0],
      ['toc_2', '锚点乙 · 旧钟', 1, 1, false, 0, 35, 0],
      ['toc_3', '锚点丙 · 晚灯', 1, 1, false, 0, 52, 0],
      ['toc_7', '第三章 漏列中章', 2, 0, false, 0, 0, 0],
      ['toc_5', '第四章 · 续章', 3, 0, false, 0, 0, 0],
      ['toc_6', '第五章 · 收束', 4, 0, false, 0, 0, 0],
    ],
  );
  assert.ok(entries.findIndex((entry) => entry.id === 'toc_7') < entries.findIndex((entry) => entry.id === 'toc_5'));
  assert.equal(visibleEpubToc(entries, ['toc_4']).length, 5);
});

test('anchored fixture and the original TOC fixture keep paragraph splitting identical to the old htmlText path', () => {
  const fixtures = [
    ['epub-toc-src', ['group-a', 'ch01', 'ch02', 'subgroup', 'ch03', 'ch04', 'ending', 'group-b', 'app01', 'subgroup-b', 'app02', 'extra']],
    ['epub-fragment-src', ['start', 'long', 'middle', 'after', 'ending']],
  ];
  let checked = 0;
  for (const [folder, names] of fixtures) {
    for (const name of names) {
      const html = readFileSync(
        new URL(`./fixtures/${folder}/OEBPS/Text/${name}.xhtml`, import.meta.url),
        'utf8',
      );
      assert.deepEqual(
        extractEpubText(html).paragraphs,
        paragraphSlices(htmlText(html)).map((slice) => slice.text),
        `${folder}/${name} paragraphs differ from the legacy htmlText path`,
      );
      checked++;
    }
  }
  assert.equal(checked, 17);
});

test('candidate flattening distinguishes an exhausted NCX from a real mapping so nav can rescue it', () => {
  const paths = ['a', 'b', 'c'].map((name) => `${ROOT}/OEBPS/Text/${name}.xhtml`);
  const titles = ['正文甲', '正文乙', '正文丙'];
  const broken = parseNcxNodes(`<navMap>
    <navPoint><navLabel><text>失效 NCX</text></navLabel><content src="Text/missing.xhtml"/></navPoint>
  </navMap>`);
  assert.equal(flattenEpubTocCandidate(broken, resolveHref, paths, titles), null);
  assert.equal(flattenEpubTocCandidate([], resolveHref, paths, titles), null);
  // The compatibility helper still guarantees a non-empty fallback for direct callers.
  assert.deepEqual(flattenEpubToc(broken, resolveHref, paths, titles).map((entry) => entry.title), titles);

  const nav = parseNavNodes(`<nav epub:type="toc"><ol>
    <li><a href="Text/a.xhtml">救援甲</a></li>
    <li><a href="Text/b.xhtml">救援乙</a></li>
  </ol></nav>`);
  const rescued = flattenEpubTocCandidate(nav, resolveHref, paths, titles);
  assert.ok(rescued);
  assert.deepEqual(rescued.map((entry) => [entry.title, entry.chapter]), [
    ['救援甲', 0], ['救援乙', 1], ['正文丙', 2],
  ]);
});

test('CDATA literals cannot shadow NCX or EPUB3 nav markup and keep readable labels', () => {
  const ncxDecoy = `<ncx>
    <docTitle><text><![CDATA[<navMap><navPoint><navLabel><text>FAKE</text></navLabel><content src="Text/fake.xhtml"/></navPoint></navMap>]]></text></docTitle>
    <navMap><navPoint><navLabel><text><![CDATA[真 </navMap> 章]]></text></navLabel><content src="Text/real.xhtml"/></navPoint></navMap>
  </ncx>`;
  const ncxNodes = parseNcxNodes(ncxDecoy);
  assert.deepEqual(ncxNodes.map((node) => [node.title, node.href]), [['真 </navMap> 章', 'Text/real.xhtml']]);

  const navDecoy = `<html><body>
    <p><![CDATA[<nav epub:type="toc"><ol><li><a href="fake.xhtml">FAKE</a></li></ol></nav>]]></p>
    <nav epub:type="toc"><ol><li><a href="Text/real.xhtml"><![CDATA[真 </nav> 章]]></a></li></ol></nav>
  </body></html>`;
  const navNodes = parseNavNodes(navDecoy);
  assert.deepEqual(navNodes.map((node) => [node.title, node.href]), [['真 </nav> 章', 'Text/real.xhtml']]);
});

test('quoted greater-than attributes keep text, script decoys and following fragment ids aligned', () => {
  const html = `<p title="1 > 0" id="first">甲 &amp; 乙</p>
    <script>const fake = '<p id="fake">FAKE</p>';</script>
    <p data-note="a < b" id="second">丙</p>`;
  const extracted = extractEpubText(html);
  assert.deepEqual(extracted.paragraphs, ['甲 & 乙', '丙']);
  assert.deepEqual({ ...extracted.anchors.get('first') }, { paragraph: 0, character: 0 });
  assert.deepEqual({ ...extracted.anchors.get('second') }, { paragraph: 1, character: 0 });
  assert.equal(extracted.anchors.has('fake'), false);
  assert.equal(htmlText(html), '甲 & 乙\n\n丙');
  assert.equal(htmlText('<p>1 < 2 and 3 > 2</p>'), '1 < 2 and 3 > 2');
  assert.equal(htmlText('<p>1 < 2 < 3 and 4 > 3</p>'), '1 < 2 < 3 and 4 > 3');
});

test('out-of-range and surrogate numeric entities are dropped without killing text extraction', () => {
  assert.equal(htmlText('<p>A&#x110000;B&#1114112;C&#xD800;D&#0;E</p>'), 'ABCDE');
  assert.equal(htmlText('<p>A&#x1F600;B&#65;</p>'), 'A😀BA');
  const extracted = extractEpubText('<p id="before">A&#x110000;B</p><p id="after">C&#99999999;D</p>');
  assert.deepEqual(extracted.paragraphs, ['AB', 'CD']);
  assert.deepEqual({ ...extracted.anchors.get('after') }, { paragraph: 1, character: 0 });
});

test('very long NCX and EPUB3 nav labels stay complete and keep following entries intact', () => {
  const longTitle = '超长标题'.repeat(3000);
  const ncx = parseNcxNodes(`<navMap>
    <navPoint><navLabel><text>${longTitle}</text></navLabel><content src="Text/long.xhtml"/></navPoint>
    <navPoint><navLabel><text>后续章节</text></navLabel><content src="Text/next.xhtml"/></navPoint>
  </navMap>`);
  assert.deepEqual(ncx.map((node) => [node.title.length, node.href]), [
    [longTitle.length, 'Text/long.xhtml'], [4, 'Text/next.xhtml'],
  ]);
  assert.equal(ncx[0].title, longTitle);

  const nav = parseNavNodes(`<html><body><nav epub:type="toc"><ol>
    <li><a href="Text/long.xhtml"><span>${longTitle}</span></a></li>
    <li><a href="Text/next.xhtml">后续章节</a></li>
  </ol></nav></body></html>`);
  assert.deepEqual(nav.map((node) => [node.title.length, node.href]), [
    [longTitle.length, 'Text/long.xhtml'], [4, 'Text/next.xhtml'],
  ]);
  assert.equal(nav[0].title, longTitle);
});

test('BookParsing shares the guarded single-pass entity decoder for OPF attributes', () => {
  assert.equal(decodeNcxText('A&#x110000;B&#1114112;C&#xD800;D&#0;E'), 'ABCDE');
  assert.equal(decodeNcxText('&amp;lt; &amp;#xD800;'), '&lt; &#xD800;');
  const parsing = readFileSync(new URL('../entry/src/main/ets/service/BookParsing.ets', import.meta.url), 'utf8');
  assert.match(parsing, /\bdecodeNcxText\b/);
  assert.match(parsing, /return match \? decodeNcxText\(match\[1\]\) : '';/);
  assert.doesNotMatch(parsing, /function entity\(/);
});
