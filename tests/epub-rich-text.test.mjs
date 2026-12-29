import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  EpubImageSize,
  EpubPaintSpan,
  EpubRichChapter,
  EpubRichPageBlock,
  EpubRichParagraph,
  EpubRichRun,
  buildEpubRichSpans,
  epubRichFontSize,
  extractEpubRich,
  imageDimensions,
  paginateEpubRich,
  remapEpubRichRuns,
} from '../entry/src/main/ets/model/EpubRichText.ts';
import { extractEpubText, htmlText } from '../entry/src/main/ets/service/EpubText.ts';
import { replaceText } from '../entry/src/main/ets/service/Replacements.ts';

const OEBPS = 'tests/fixtures/epub-rich-src/OEBPS';
const CSS = readFileSync(`${OEBPS}/style.css`, 'utf8');
const CHAPTERS = ['chapter0', 'chapter1', 'chapter2'];
const html = {};
const rich = {};
for (const name of CHAPTERS) {
  html[name] = readFileSync(`${OEBPS}/${name}.xhtml`, 'utf8');
  rich[name] = extractEpubRich(html[name], [CSS]);
}
// Mimic BookParsing.enrichRichExtras(): header-only dimensions and the
// resolved cache path.  The pure parser deliberately does not touch the disk.
for (const name of CHAPTERS) {
  for (const extra of rich[name].extras) {
    if (extra.kind !== 'image') { continue; }
    const bytes = new Uint8Array(readFileSync(`${OEBPS}/${extra.src}`));
    const size = imageDimensions(bytes);
    extra.imageWidth = size.width;
    extra.imageHeight = size.height;
    extra.path = `/cache/epub/n115/${extra.src}`;
  }
}
const readerSource = readFileSync('entry/src/main/ets/pages/Reader.ets', 'utf8').replace(/\r\n/g, '\n');
const parsingSource = readFileSync('entry/src/main/ets/service/BookParsing.ets', 'utf8').replace(/\r\n/g, '\n');
const tasksSource = readFileSync('entry/src/main/ets/service/BookTasks.ets', 'utf8').replace(/\r\n/g, '\n');
const paginationSource = readFileSync('entry/src/main/ets/service/Pagination.ts', 'utf8').replace(/\r\n/g, '\n');
const layoutSource = readFileSync('entry/src/main/ets/service/TextLayout.ets', 'utf8').replace(/\r\n/g, '\n');
const richSource = readFileSync('entry/src/main/ets/model/EpubRichText.ts', 'utf8').replace(/\r\n/g, '\n');

function para(chapter, index) {
  const item = rich[chapter].items.find((candidate) => candidate.paragraph === index);
  assert.ok(item, `missing paragraph ${index} in ${chapter}`);
  return item;
}

function runOf(item, needle) {
  const run = item.runs.find((candidate) => item.text.slice(candidate.start, candidate.end) === needle);
  assert.ok(run, `missing run ${JSON.stringify(needle)} in ${JSON.stringify(item.text.slice(0, 30))}`);
  return run;
}

function makeRun(start, end, fields = {}) {
  const run = new EpubRichRun();
  run.start = start;
  run.end = end;
  run.color = fields.color || '';
  run.background = fields.background || '';
  run.bold = fields.bold === true;
  run.italic = fields.italic === true;
  run.underline = fields.underline === true;
  run.strike = fields.strike === true;
  run.fontScale = fields.fontScale === undefined ? 1 : fields.fontScale;
  return run;
}

// Deterministic measurement used by the pure pagination tests: 10 code units
// per line, line height = largest run font + 10.
function mockMeasure(readerSize, charsPerLine = 10, extraLine = 10) {
  return (item, text, start) => {
    const base = epubRichFontSize(readerSize, item.fontScale);
    let largest = base;
    const blockEnd = start + text.length;
    for (const run of item.runs) {
      if (run.end <= start || run.start >= blockEnd) { continue; }
      if (run.fontScale > 0) { largest = Math.max(largest, epubRichFontSize(readerSize, run.fontScale)); }
    }
    const lines = Math.max(1, Math.ceil(text.length / charsPerLine));
    return { height: lines * (largest + extraLine), lineCount: lines };
  };
}

test('N115 rich extraction keeps the exact plain-text projection', () => {
  for (const name of CHAPTERS) {
    const plain = extractEpubText(html[name]);
    assert.equal(rich[name].valid, true, `${name} should report valid extraction`);
    assert.deepEqual(rich[name].paragraphs, plain.paragraphs, `${name} paragraphs must match EpubText`);
    assert.equal(rich[name].items.length, rich[name].paragraphs.length);
  }
  assert.equal(rich.chapter1.paragraphs[0], '第一章');
  assert.equal(rich.chapter1.paragraphs[1], '清晨的书店');

  const edge = '<html><head><title>T</title><style>.x{color:#123456}</style></head><body>' +
    '<p class="x">甲&amp;乙&nbsp;丙 <b>丁</b><br/>戊&#x4f60;&#22909;</p>' +
    '<script>bad()</script><div>己<hr/>庚<img src="a.png" alt="图"/>辛</div>' +
    '<p>壬<!-- c -->癸</p></body></html>';
  const richEdge = extractEpubRich(edge);
  assert.equal(richEdge.valid, true);
  assert.deepEqual(richEdge.paragraphs, extractEpubText(edge).paragraphs);
  assert.deepEqual(richEdge.paragraphs, ['甲&乙 丙 丁', '戊你好', '己', '庚辛', '壬癸']);
  assert.equal(richEdge.items[0].runs.find((run) => edgeRunText(richEdge.items[0], run) === '丁').bold, true);
  assert.equal(richEdge.extras.length, 2);
  assert.equal(richEdge.extras[0].kind, 'hr');
  assert.equal(richEdge.extras[1].kind, 'image');
  assert.equal(richEdge.extras[1].src, 'a.png');
  assert.equal(richEdge.extras[1].alt, '图');
});

function edgeRunText(item, run) {
  return item.text.slice(run.start, run.end);
}

test('N115 linked CSS and inline colour drive chapter 0 the intro page', () => {
  const title = para('chapter0', 0);
  assert.equal(title.text, '山风与书页');
  assert.equal(title.headingLevel, 2);
  assert.equal(title.color, '#5b4636');
  assert.equal(title.fontScale, 1.3);
  assert.equal(title.align, 'center');
  assert.equal(title.bold, true);

  const intro = para('chapter0', 1);
  assert.equal(intro.align, 'center');
  assert.equal(intro.fontScale, 1);
  assert.equal(intro.indentEm, 0);
  assert.equal(intro.color, '#2b2b2b');
  const accent = runOf(intro, '阅读让平静的日子有了新的方向');
  assert.equal(accent.color, '#0080c0');
  assert.equal(accent.bold, false);
  assert.equal(accent.fontScale, 1);
  assert.equal(intro.runs[0].color, '#2b2b2b');

  const note = para('chapter0', 2);
  assert.equal(note.fontScale, 0.75);
  assert.equal(note.color, '#006a88');
  assert.equal(note.indentEm, 0);
  const strong = runOf(note, '简页原创样张');
  assert.equal(strong.color, '#ab372f');
  assert.equal(strong.bold, true);
  assert.equal(strong.fontScale, 0.75);
});

test('N115 h2 num + br + subtitle becomes two styled paragraphs', () => {
  const badge = para('chapter1', 0);
  assert.equal(badge.text, '第一章');
  assert.equal(badge.headingLevel, 2);
  assert.equal(badge.align, 'center');
  assert.equal(badge.color, '#b50a02');
  assert.equal(badge.fontScale, 1.1);
  assert.equal(badge.bold, true);
  assert.equal(badge.indentEm, -1);
  const num = runOf(badge, '第一章');
  assert.equal(num.color, '#ffffff');
  assert.equal(num.background, '#b3b50a02'); // rgba(181,10,2,.7) converted to Ark #AARRGGBB
  assert.equal(num.fontScale, 1.1);
  assert.equal(num.bold, true);

  const subtitle = para('chapter1', 1);
  assert.equal(subtitle.text, '清晨的书店');
  assert.equal(subtitle.headingLevel, 2);
  assert.equal(subtitle.align, 'center');
  assert.equal(subtitle.color, '#b50a02');
  assert.equal(subtitle.fontScale, 1.1);
  assert.equal(subtitle.bold, true);
  const subRun = runOf(subtitle, '清晨的书店');
  assert.equal(subRun.color, '#b50a02');
  assert.equal(subRun.fontScale, 0.88);
  assert.equal(subRun.bold, true);

  // The first normal paragraph inherits body text colour and p.a indent reset.
  const body = para('chapter1', 2);
  assert.equal(body.headingLevel, 0);
  assert.equal(body.indentEm, 0);
  assert.equal(body.fontScale, 1);
  assert.equal(body.color, '#2b2b2b');
  assert.equal(body.align, '');
});

test('N115 inline emphasis, decorations, colours, backgrounds and alignment render in chapter 2', () => {
  const first = para('chapter2', 1);
  assert.equal(runOf(first, '加粗的强调').bold, true);
  assert.equal(runOf(first, '加粗的强调').color, '#ab372f');
  assert.equal(runOf(first, '斜体的旁白').italic, true);
  assert.equal(runOf(first, '带下划线的注记').underline, true);
  assert.equal(runOf(first, '划去的旧价签').strike, true);
  assert.equal(runOf(first, '普通的墨色文字，').bold, false);

  const second = para('chapter2', 2);
  assert.equal(runOf(second, '赭色的批注').color, '#8a3b12');
  const tinted = runOf(second, '浅蓝色底纹的提示');
  assert.equal(tinted.color, '#0080c0');
  assert.equal(tinted.background, '#e8f4fa');
  const badge = runOf(second, '圆角小标签');
  assert.equal(badge.color, '#ffffff');
  assert.equal(badge.background, '#b50a02');
  assert.equal(badge.fontScale, 0.9);
  const small = runOf(second, '较小的附记');
  assert.equal(small.color, '#555555');
  assert.equal(small.fontScale, 0.75);

  assert.equal(para('chapter2', 3).align, 'center');
  assert.equal(para('chapter2', 4).align, 'end');
  const lede = para('chapter2', 5);
  assert.equal(lede.fontScale, 1.2);
  assert.equal(lede.color, '#1d4e89');
  assert.equal(lede.indentEm, 2);
  const quote = para('chapter2', 6);
  assert.equal(quote.quote, true);
  assert.equal(quote.insetLeft, 14);
  assert.equal(quote.color, '#6b4a2b');
  const box = para('chapter2', 7);
  assert.equal(box.color, '#245c5a');
  assert.equal(runOf(box, '带浅色底纹的整段说明，应当保留文字颜色和底色。').background, '#e2f1ea');
  const heading = para('chapter2', 8);
  assert.equal(heading.headingLevel, 4);
  assert.equal(heading.fontScale, 1.15);
  assert.equal(heading.bold, true);
});

test('N115 image and rule extras keep DOM order and the paragraph they follow', () => {
  assert.equal(rich.chapter0.extras.length, 2);
  assert.deepEqual(rich.chapter0.extras.map((extra) => extra.kind), ['image', 'hr']);
  assert.equal(rich.chapter0.extras[0].paragraph, 2);
  assert.equal(rich.chapter0.extras[0].src, 'illustration.png');
  assert.equal(rich.chapter0.extras[0].alt, '卷首插图：窗边书桌与远山');
  assert.equal(rich.chapter0.extras[0].decorative, false);
  assert.equal(rich.chapter0.extras[1].paragraph, 2);
  assert.equal(rich.chapter0.extras[1].ruleStyle, 'dashed');
  assert.equal(rich.chapter0.extras[1].ruleColor, '#144a74');

  const extras = rich.chapter1.extras;
  assert.deepEqual(extras.map((extra) => extra.kind), ['image', 'image', 'image', 'image']);
  assert.deepEqual(extras.map((extra) => extra.paragraph), [0, 8, 13, 18]);
  assert.equal(extras[0].src, 'logo.png');
  assert.equal(extras[0].decorative, true);
  assert.equal(extras[0].alt, '山间书店徽标');
  assert.equal(extras[1].src, 'illustration.png');
  assert.equal(extras[1].alt, '书店窗边的木桌');
  assert.equal(extras[1].decorative, false);
  assert.equal(extras[2].src, 'fenge.png');
  assert.equal(extras[2].widthRatio, 0.5);
  assert.equal(extras[2].decorative, false);
  assert.equal(extras[3].src, 'illustration.png');
  assert.equal(extras[3].alt, '窗边读游记的人');
  for (const extra of extras) {
    assert.ok(extra.paragraph >= 0 && extra.paragraph <= rich.chapter1.paragraphs.length);
    assert.ok(extra.rawPos >= 0);
  }

  assert.equal(rich.chapter2.extras.length, 2);
  assert.equal(rich.chapter2.extras[0].kind, 'image');
  assert.equal(rich.chapter2.extras[0].paragraph, 10);
  assert.equal(rich.chapter2.extras[1].kind, 'hr');
  assert.equal(rich.chapter2.extras[1].paragraph, 11);
});

test('N115 imageDimensions reads PNG/GIF/JPEG/WebP headers and rejects junk', () => {
  const dims = (name) => {
    const size = imageDimensions(new Uint8Array(readFileSync(`${OEBPS}/${name}`)));
    return [size.width, size.height];
  };
  assert.deepEqual(dims('logo.png'), [160, 120]);
  assert.deepEqual(dims('illustration.png'), [480, 280]);
  assert.deepEqual(dims('fenge.png'), [240, 24]);
  assert.deepEqual(dims('cover.png'), [300, 400]);

  assert.deepEqual(imageDimensions(Uint8Array.from([71, 73, 70, 56, 57, 97, 0x40, 0x01, 0xc8, 0x00])), Object.assign(new EpubImageSize(), { width: 320, height: 200 }));
  const jpeg = Uint8Array.from([0xff, 0xd8, 0xff, 0xc0, 0x00, 0x11, 0x08, 0x02, 0x80, 0x04, 0x00, 0, 0, 0, 0, 0, 0]);
  assert.deepEqual(imageDimensions(jpeg), Object.assign(new EpubImageSize(), { width: 1024, height: 640 }));

  const webp = new Uint8Array(32);
  for (const [offset, char] of [[0, 'R'], [1, 'I'], [2, 'F'], [3, 'F'], [8, 'W'], [9, 'E'], [10, 'B'], [11, 'P'], [12, 'V'], [13, 'P'], [14, '8'], [15, 'X']]) {
    webp[offset] = char.charCodeAt(0);
  }
  webp[24] = 0x1f; webp[25] = 0x03; webp[26] = 0x00; // 800 - 1
  webp[27] = 0x57; webp[28] = 0x02; webp[29] = 0x00; // 600 - 1
  assert.deepEqual(imageDimensions(webp), Object.assign(new EpubImageSize(), { width: 800, height: 600 }));

  const junk = imageDimensions(Uint8Array.from([1, 2, 3, 4, 5, 6, 7, 8]));
  assert.equal(junk.width, 0);
  assert.equal(junk.height, 0);
  assert.equal(imageDimensions(new Uint8Array(0)).width, 0);
});

test('N115 remapEpubRichRuns carries colour through replacement anchors', () => {
  const original = '普通墨色文字';
  const runs = [
    makeRun(0, 2, { color: '#111111' }),
    makeRun(2, 4, { color: '#ff0000', bold: true }),
    makeRun(4, 6, { color: '#333333' }),
  ];
  const replaced = replaceText(original, [{ from: '墨色', to: '深色墨迹' }]);
  assert.equal(replaced.text, '普通深色墨迹文字');
  const mapped = remapEpubRichRuns(runs, replaced.anchors, replaced.text.length);
  assert.equal(mapped.map((run) => replaced.text.slice(run.start, run.end)).join(''), replaced.text);
  const red = mapped.find((run) => run.color === '#ff0000');
  assert.ok(red);
  assert.equal(replaced.text.slice(red.start, red.end), '深色墨迹');
  assert.equal(red.bold, true);
  assert.equal(mapped.find((run) => run.color === '#111111').start, 0);
  assert.equal(replaced.text.slice(mapped.find((run) => run.color === '#333333').start, mapped.find((run) => run.color === '#333333').end), '文字');

  // Deletion still produces a gap-free mapping over the shortened paragraph.
  const deleted = replaceText(original, [{ from: '墨色', to: '' }]);
  assert.equal(deleted.text, '普通文字');
  const mappedDeleted = remapEpubRichRuns(runs, deleted.anchors, deleted.text.length);
  assert.equal(mappedDeleted.map((run) => deleted.text.slice(run.start, run.end)).join(''), deleted.text);
  assert.equal(mappedDeleted.some((run) => run.color === '#ff0000'), false);

  assert.deepEqual(remapEpubRichRuns([], replaced.anchors, 4), []);
  assert.deepEqual(remapEpubRichRuns(runs, [], 0), []);
});

test('N115 buildEpubRichSpans partitions text, fills gaps, computes sizes and applies highlight', () => {
  // Gap-fill + clipping around a paragraph that carries one coloured run.
  const full = para('chapter1', 7);
  const block = new EpubRichPageBlock();
  block.kind = 'text';
  block.start = 40;
  block.end = 60;
  block.text = full.text.slice(40, 60);
  block.color = ''; // let the reader colour show through as the default
  block.fontScale = 1;
  const spans = buildEpubRichSpans(block, full.runs, 22, '#112233', -1, -1, '#ffffff', '#fde68a');
  assert.equal(spans.map((span) => span.text).join(''), block.text);
  assert.ok(spans.every((span) => span.text.length > 0));
  assert.equal(spans[0].color, '#2b2b2b');
  const accent = spans.find((span) => span.text === '像一枚不用夹的书签');
  assert.ok(accent, 'accent run should be present');
  assert.equal(accent.color, '#008080');
  assert.equal(accent.fontSize, 22);
  assert.equal(accent.highlight, false);

  // Gaps between runs (and before the first run) fall back to the reader's
  // default text colour instead of leaking an unrelated colour.
  const gap = new EpubRichPageBlock();
  gap.kind = 'text'; gap.start = 0; gap.end = 4; gap.text = 'abcd';
  gap.fontScale = 1;
  const gapSpans = buildEpubRichSpans(gap, [makeRun(2, 4, { color: '#ff0000' })], 22, '#112233', -1, -1, '#ffffff', '#fde68a');
  assert.deepEqual(gapSpans.map((span) => [span.text, span.color]), [['ab', '#112233'], ['cd', '#ff0000']]);

  // Per-run sizes and background colours from chapter 2 paragraph 2.
  const styled = para('chapter2', 2);
  const styledBlock = new EpubRichPageBlock();
  styledBlock.kind = 'text';
  styledBlock.start = 0;
  styledBlock.end = styled.text.length;
  styledBlock.text = styled.text;
  styledBlock.color = styled.color;
  styledBlock.fontScale = styled.fontScale;
  styledBlock.bold = styled.bold; styledBlock.italic = styled.italic;
  styledBlock.underline = styled.underline; styledBlock.strike = styled.strike;
  const painted = buildEpubRichSpans(styledBlock, styled.runs, 22, '#000000', -1, -1, '#ffffff', '#fde68a');
  assert.equal(painted.map((span) => span.text).join(''), styled.text);
  const badge = painted.find((span) => span.text === '圆角小标签');
  assert.equal(badge.color, '#ffffff');
  assert.equal(badge.background, '#b50a02');
  assert.equal(badge.fontSize, Math.round(22 * 0.9));
  const tiny = painted.find((span) => span.text === '较小的附记');
  assert.equal(tiny.color, '#555555');
  assert.equal(tiny.fontSize, Math.round(22 * 0.75));
  const tint = painted.find((span) => span.text === '浅蓝色底纹的提示');
  assert.equal(tint.background, '#e8f4fa');
  assert.equal(tint.color, '#0080c0');

  // Highlight overrides colours only inside the highlighted range and splits runs.
  const deco = para('chapter2', 1);
  const decoBlock = new EpubRichPageBlock();
  decoBlock.kind = 'text';
  decoBlock.start = 0;
  decoBlock.end = deco.text.length;
  decoBlock.text = deco.text;
  const decoRuns = deco.runs;
  const boldStart = deco.text.indexOf('加粗的强调');
  const highlighted = buildEpubRichSpans(decoBlock, decoRuns, 22, '#112233', boldStart, boldStart + 5, '#ffffff', '#fde68a');
  assert.equal(highlighted.map((span) => span.text).join(''), deco.text);
  const lit = highlighted.filter((span) => span.highlight);
  assert.equal(lit.map((span) => span.text).join(''), '加粗的强调');
  assert.ok(lit.every((span) => span.color === '#ffffff' && span.background === '#fde68a'));
  assert.equal(lit.every((span) => span.bold), true);
  assert.ok(highlighted.filter((span) => !span.highlight).every((span) => span.background !== '#fde68a'));

  // Font scale helpers clamp tiny sizes and tolerate a zero ratio.
  assert.equal(epubRichFontSize(22, 0), 22);
  assert.equal(epubRichFontSize(22, 0.1), 10);
  assert.equal(epubRichFontSize(22, 0.88), 19);
  assert.equal(epubRichFontSize(24, 1.3), 31);

  // A block carrying a 130 % scale uses that as its base size.
  const big = para('chapter0', 0);
  const bigBlock = new EpubRichPageBlock();
  bigBlock.kind = 'text'; bigBlock.start = 0; bigBlock.end = big.text.length; bigBlock.text = big.text;
  bigBlock.fontScale = big.fontScale; bigBlock.bold = big.bold; bigBlock.color = big.color;
  const bigSpans = buildEpubRichSpans(bigBlock, [], 24, '#000000', -1, -1, '#ffffff', '#fde68a');
  assert.equal(bigSpans.length, 1);
  assert.equal(bigSpans[0].fontSize, 31);
  assert.equal(bigSpans[0].bold, true);
  assert.equal(bigSpans[0].color, '#5b4636');
});

test('N115 paginateEpubRich preserves order, heights, atomic images and aspect ratios', async () => {
  const measure = mockMeasure(20);
  const width = 200;
  const available = 300;
  const spacing = 14;
  const pages = await paginateEpubRich(rich.chapter1, width, available, spacing, measure, undefined, 140);
  assert.ok(pages.length > 1, 'the 22-paragraph chapter should span several pages');

  // Reassemble paragraph text from consecutive text blocks page by page.
  const rebuilt = Array.from({ length: rich.chapter1.paragraphs.length }, () => '');
  const blocks = pages.flatMap((page) => page.blocks);
  let lastParagraph = -1;
  for (const block of blocks) {
    assert.ok(block.paragraph >= lastParagraph, 'block order must not go backwards');
    lastParagraph = block.paragraph;
    if (block.kind === 'text') {
      assert.equal(block.text, rich.chapter1.paragraphs[block.paragraph].slice(block.start, block.end));
      rebuilt[block.paragraph] += block.text;
    } else {
      assert.equal(block.kind, 'image');
      assert.equal(block.lineCount, 1);
      assert.equal(block.height, block.imageHeight);
    }
  }
  assert.deepEqual(rebuilt, rich.chapter1.paragraphs);

  for (const page of pages) {
    assert.ok(page.height <= available + 0.01, `page height ${page.height} exceeds ${available}`);
    const expected = page.blocks.reduce((sum, block) => sum + block.height, 0) + spacing * Math.max(0, page.blocks.length - 1);
    assert.ok(Math.abs(page.height - expected) < 0.02, `page height ${page.height} != ${expected}`);
    assert.ok(page.blocks.length > 0);
  }

  // Text blocks: indent only for the first block, continuation only for the
  // non-final block of a paragraph, headings never continue.
  const byParagraph = new Map();
  for (const block of blocks.filter((candidate) => candidate.kind === 'text')) {
    if (!byParagraph.has(block.paragraph)) { byParagraph.set(block.paragraph, []); }
    byParagraph.get(block.paragraph).push(block);
  }
  for (const [paragraph, pieces] of byParagraph) {
    const item = rich.chapter1.items[paragraph];
    for (let index = 0; index < pieces.length; index++) {
      const piece = pieces[index];
      assert.equal(piece.indent, index === 0 && !piece.heading);
      assert.equal(piece.continues, index < pieces.length - 1 && !piece.heading);
      assert.equal(piece.start < piece.end, true);
      assert.equal(piece.fontScale, item.fontScale);
      assert.equal(piece.color, item.color);
    }
  }

  // Image blocks keep DOM order, paragraph anchors and source ratios.
  const images = blocks.filter((block) => block.kind === 'image');
  assert.equal(images.length, 4);
  assert.deepEqual(images.map((block) => block.paragraph), [0, 8, 13, 18]);
  assert.ok(images[0].imageWidth <= 200 * 0.26 + 0.01, 'decorative logo is capped to a quarter width');
  assert.ok(Math.abs(images[0].imageWidth - 200 * 0.26) < 0.01);
  assert.ok(Math.abs(images[0].imageHeight - 52 * 120 / 160) < 0.02);
  assert.ok(images[0].height <= 112);
  assert.ok(Math.abs(images[1].imageWidth - 200) < 0.01);
  assert.ok(Math.abs(images[1].imageHeight - 200 * 280 / 480) < 0.02);
  assert.ok(Math.abs(images[2].imageWidth - 100) < 0.01);
  assert.ok(Math.abs(images[2].imageHeight - 10) < 0.02);
  assert.ok(Math.abs(images[3].imageWidth - 200) < 0.01);

  // Chapter 0 exercises the inline intro image followed by a dashed rule, both
  // anchored to paragraph 2, and chapter 2 ends with an <hr> before its final paragraph.
  const pages0 = await paginateEpubRich(rich.chapter0, 200, 300, 14, measure, undefined, 140);
  const blocks0 = pages0.flatMap((page) => page.blocks);
  const imageIndex = blocks0.findIndex((block) => block.kind === 'image');
  const ruleIndex = blocks0.findIndex((block) => block.kind === 'hr');
  assert.ok(imageIndex >= 0 && ruleIndex === imageIndex + 1, 'chapter 0 image is directly followed by its rule');
  assert.equal(blocks0[ruleIndex].ruleStyle, 'dashed');
  assert.equal(blocks0[ruleIndex].ruleColor, '#144a74');
  assert.equal(blocks0[ruleIndex].height, 18);
  assert.equal(blocks0[imageIndex].paragraph, 2);

  const pages2 = await paginateEpubRich(rich.chapter2, 200, 300, 14, measure, undefined, 140);
  const blocks2 = pages2.flatMap((page) => page.blocks);
  const rule2 = blocks2.find((block) => block.kind === 'hr');
  assert.ok(rule2);
  assert.equal(rule2.paragraph, 11);
  assert.equal(blocks2[blocks2.length - 1].paragraph, 11);
  assert.equal(blocks2[blocks2.length - 1].kind, 'text');
});

test('N115 paginateEpubRich clamps tall images proportionally and keeps them atomic', async () => {
  const chapter = extractEpubRich('<p>甲</p><p>乙</p><img src="tall.png" alt="长图"/><p>丙</p>');
  assert.equal(chapter.paragraphs.length, 3);
  assert.equal(chapter.extras.length, 1);
  chapter.extras[0].imageWidth = 100;
  chapter.extras[0].imageHeight = 1000;
  chapter.extras[0].path = '/tmp/tall.png';

  const measure = mockMeasure(20);
  const pages = await paginateEpubRich(chapter, 200, 300, 14, measure, undefined, 200);
  const blocks = pages.flatMap((page) => page.blocks);
  const image = blocks.find((block) => block.kind === 'image');
  assert.ok(image);
  assert.ok(Math.abs(image.imageHeight - 200) < 0.01, 'tall image clamped to maxImageHeight');
  assert.ok(Math.abs(image.imageWidth - 20) < 0.01, 'width shrinks with the same aspect ratio');
  assert.equal(image.imagePath, '/tmp/tall.png');
  assert.equal(image.height, image.imageHeight);
  for (const page of pages) {
    assert.ok(page.height <= 300 + 0.01);
    assert.equal(page.blocks.filter((block) => block.kind === 'image').length <= 1, true);
  }
  // Paragraph 3 text still follows the image.
  assert.equal(blocks.filter((block) => block.kind === 'text').map((block) => block.text).join('|'), '甲|乙|丙');
});

test('N115 paginateEpubRich splits with punctuation retreat and throws when nothing fits', async () => {
  const text = '一二三四五六七八九十，一二三四五六七八九十。';
  const chapter = new EpubRichChapter();
  chapter.valid = true;
  const item = new EpubRichParagraph();
  item.paragraph = 0;
  item.text = text;
  item.fontScale = 1;
  item.runs = [makeRun(0, text.length)];
  chapter.paragraphs = [text];
  chapter.items = [item];

  const measure = (it, chunk) => {
    const lines = Math.max(1, Math.ceil(chunk.length / 10));
    return { height: lines * 20, lineCount: lines };
  };
  const pages = await paginateEpubRich(chapter, 100, 20, 0, measure);
  assert.equal(pages.length, 3);
  const blocks = pages.flatMap((page) => page.blocks);
  // 10 chars would fit, but the 11th is a closing comma, so the line retreats.
  assert.equal(blocks[0].text, '一二三四五六七八九');
  assert.equal(blocks[0].start, 0);
  assert.equal(blocks[0].end, 9);
  assert.equal(blocks[0].indent, true);
  assert.equal(blocks[0].continues, true);
  assert.equal(blocks[1].indent, false);
  assert.equal(blocks[1].continues, true);
  assert.equal(blocks[1].start, 9);
  assert.equal(blocks[2].indent, false);
  assert.equal(blocks[2].continues, false);
  assert.equal(blocks.map((block) => block.text).join(''), text);
  assert.ok(blocks.every((block) => block.height === 20));
  assert.ok(pages.every((page) => page.height === 20));

  await assert.rejects(
    () => paginateEpubRich(chapter, 100, 10, 0, measure),
    /字号或行距超出阅读区域/,
  );
  await assert.rejects(() => paginateEpubRich(chapter, 100, 0, 0, measure), /阅读区域高度不足/);
  assert.equal(epubRichFontSize(22, 1), 22);
});

test('N115 static wiring: rich data reaches Reader and plain-text fallback remains intact', () => {
  // Pure module stays import-free so Node can load it directly.
  assert.equal(/^\s*import\s/m.test(richSource), false, 'EpubRichText.ts must not import other modules');

  // BookParsing: linked CSS + <style> styles, parity gate, image enrichment.
  assert.ok(parsingSource.includes('export function loadChapterRich(book: Book, index: number): EpubRichChapter'));
  assert.ok(parsingSource.includes('extractEpubRich(html, richStyles(book, chapter, html))'));
  assert.ok(parsingSource.includes('const plain = extractEpubText(html).paragraphs;'));
  assert.ok(parsingSource.includes('if (plain[i] !== rich.paragraphs[i]) { rich.valid = false; return rich; }'));
  assert.ok(parsingSource.includes('rich.extras = enrichRichExtras(book, chapter, rich.extras);'));
  assert.ok(parsingSource.includes("const rel = attr(tag, 'rel').toLowerCase();"));
  assert.ok(parsingSource.includes('rel === \'stylesheet\''));
  assert.ok(parsingSource.includes("const path = resolve(book.cache, base, href);"));
  assert.ok(parsingSource.includes('const size = imageDimensions(richImageHeader(path, stat.size));'));
  assert.ok(parsingSource.includes("let src = extra.src.split('?')[0].split('#')[0];"));
  // Non-ASCII illustration names are mirrored to an ASCII sandbox path for Image('file://').
  assert.ok(parsingSource.includes('function richImageDisplayPath(book: Book, path: string): string'));
  assert.ok(parsingSource.includes('extra.path = richImageDisplayPath(book, path);'));
  // Plain loadChapter still exists and is untouched as the offset source of truth.
  assert.ok(parsingSource.includes('export function loadChapter(book: Book, index: number): string[]'));
  assert.ok(parsingSource.includes('const extracted = extractEpubText(readText(chapter.path));'));

  // BookTasks: rich chapter worker.
  assert.ok(tasksSource.includes('workerRichChapter'));
  assert.ok(tasksSource.includes('static async chapterRich(book: Book, index: number): Promise<EpubRichChapter>'));
  assert.ok(tasksSource.includes('loadChapterRich(JSON.parse(metadata) as Book, index)'));
  assert.ok(tasksSource.includes('loadChapterRich'));

  // Pagination and measurement carry the rich fields.
  for (const field of ['rich: boolean = false', 'richKind: string = \'\'', 'runs: PageTextRun[] = []', 'richColor: string = \'\'', 'richAlign: string = \'\'', 'richFontScale: number = 1', 'richBold: boolean = false', 'richItalic: boolean = false', 'richUnderline: boolean = false', 'richStrike: boolean = false', 'richIndentEm: number = -1', 'richInsetLeft: number = 0', 'richQuote: boolean = false', 'imageSrc: string = \'\'', 'imageAlt: string = \'\'', 'imageWidth: number = 0', 'imageHeight: number = 0', 'ruleStyle: string = \'\'', 'ruleColor: string = \'\'']) {
    assert.ok(paginationSource.includes(field), `Pagination.ts missing ${field}`);
  }
  assert.ok(paginationSource.includes('export class PageTextRun {'));
  assert.ok(layoutSource.includes('export class RichTextSpanLayout {'));
  assert.ok(layoutSource.includes('export class RichBlockLayout {'));
  assert.ok(layoutSource.includes('export function measureRichBlock(content: string, layout: RichBlockLayout, offset: number = 0): BlockMeasurement'));
  assert.ok(layoutSource.includes('builder.pushStyle(richTextStyle(layout, span.fontSize, span.weight, span.italic));'));
  assert.ok(layoutSource.includes('firstLineHeadIndent: layout.indent'));
  assert.ok(layoutSource.includes('compressHeadPunctuation: layout.leadingCompression'));
  assert.ok(layoutSource.includes('punctuationOverflow: layout.hangingPunctuation'));

  // Reader: rich first for EPUB, legacy fallback intact.
  const dispatch = readerSource.slice(readerSource.indexOf('private async buildChapter('), readerSource.indexOf('private async open('));
  assert.ok(dispatch.includes("if (richTextBookFormat(this.book.format)) {\n      const rich = await this.buildRichChapter(index, layout, background);\n      if (rich) { return rich; }\n    }"));
  assert.ok(dispatch.includes('entry.paragraphs = await BookTasks.chapter('));
  assert.ok(dispatch.includes('while (background && index !== this.requestedChapter && this.backgroundPaused() && layout === this.layoutGeneration)'));
  const richBuilder = readerSource.slice(readerSource.indexOf('private async buildRichChapter('), readerSource.indexOf('private async buildChapter('));
  assert.ok(richBuilder.includes('try { rich = await BookTasks.chapterRich(this.book, index); } catch (_) { return null; }'));
  assert.ok(richBuilder.includes('remapEpubRichRuns(source.runs, anchors, text.length)'));
  assert.ok(richBuilder.includes('paginateEpubRich(chapter, w, this.bodyHeight - 2, this.paragraphSpacing,'));
  assert.ok(richBuilder.includes('measureRichBlock(text, lay, start)'));
  assert.ok(richBuilder.includes('lay.fontFamily = this.renderFontFamily();'));
  assert.ok(richBuilder.includes("block.imageSrc = rb.imagePath ? 'file://' + rb.imagePath : '';"));
  assert.equal((readerSource.match(/block\.rich && block\.richKind === 'image'/g) || []).length, 2, 'current and previous page both render image blocks');
  assert.equal((readerSource.match(/block\.rich && block\.richKind === 'hr'/g) || []).length, 2, 'current and previous page both render rules');
  for (const token of ['richImageBlock', 'richRuleBlock', 'richSpans', 'epubImage_', 'epubRule_', "fontStyle(segment.italic ? FontStyle.Italic : FontStyle.Normal)", 'TextDecorationType.Underline', 'TextDecorationType.LineThrough', 'textBackgroundStyle({ color: segment.background, radius: segment.highlight ? 3 : 4 })', '.padding({ left: block.rich ? block.richInsetLeft : 0 })', 'buildEpubRichSpans(view, this.richRunViews(block.runs), this.fontSize, block.richColor || this.bodyFg(),', 'epubRichFontSize(this.fontSize, block.richFontScale)']) {
    assert.ok(readerSource.includes(token), `Reader.ets missing ${token}`);
  }
  assert.equal((readerSource.match(/\.compressLeadingPunctuation\(true\)/g) || []).length, 2, 'punctuation compression remains limited to current/previous text');
  assert.equal((readerSource.match(/\.punctuationOverflow\(true\)/g) || []).length, 2, 'punctuation overflow remains limited to current/previous text');
});
