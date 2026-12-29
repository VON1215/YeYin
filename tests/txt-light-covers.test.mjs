import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import {
  TXT_COVER_HASH_PREFIX,
  TXT_COVER_TONES,
  isDefaultTxtCover,
  txtCoverKey,
  txtCoverSeed,
  txtCoverTone,
  txtCoverToneIndex
} from '../entry/src/main/ets/model/TxtCovers.ts';

const ROOT = new URL('../', import.meta.url);
const INDEX = readFileSync(new URL('entry/src/main/ets/pages/Index.ets', ROOT), 'utf8');
const RECORDS = readFileSync(new URL('entry/src/main/ets/pages/ReadingRecords.ets', ROOT), 'utf8');
const COMPONENT = readFileSync(new URL('entry/src/main/ets/components/TxtCover.ets', ROOT), 'utf8');
const MODEL = readFileSync(new URL('entry/src/main/ets/model/TxtCovers.ts', ROOT), 'utf8');

function hexToRgb(hex) {
  const match = /^#([0-9a-fA-F]{6})$/.exec(hex);
  assert.ok(match, `expected a 6-digit hex colour, got ${hex}`);
  return [0, 2, 4].map((offset) => parseInt(match[1].slice(offset, offset + 2), 16));
}
function luminance(hex) {
  const channels = hexToRgb(hex).map((value) => {
    const channel = value / 255;
    return channel <= 0.04045 ? channel / 12.92 : Math.pow((channel + 0.055) / 1.055, 2.4);
  });
  return channels[0] * 0.2126 + channels[1] * 0.7152 + channels[2] * 0.0722;
}
function contrast(first, second) {
  const a = luminance(first);
  const b = luminance(second);
  return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
}
function jpegSize(buffer) {
  assert.equal(buffer[0], 0xFF);
  assert.equal(buffer[1], 0xD8);
  let offset = 2;
  while (offset + 9 < buffer.length) {
    assert.equal(buffer[offset], 0xFF);
    const marker = buffer[offset + 1];
    if (marker >= 0xC0 && marker <= 0xCF && ![0xC4, 0xC8, 0xCC].includes(marker)) {
      return { width: buffer.readUInt16BE(offset + 7), height: buffer.readUInt16BE(offset + 5) };
    }
    offset += 2 + buffer.readUInt16BE(offset + 2);
  }
  throw new Error('no JPEG SOF marker');
}
function builderSource(source, startToken, endToken) {
  const start = source.indexOf(startToken);
  assert.ok(start >= 0, `missing ${startToken}`);
  const end = source.indexOf(endToken, start + startToken.length);
  assert.ok(end > start, `missing ${endToken}`);
  return source.slice(start, end);
}

test('only coverless TXT books are eligible for the light default cover', () => {
  assert.equal(isDefaultTxtCover('txt', '', ''), true);
  assert.equal(isDefaultTxtCover('txt', '/cache/book/cover.jpg', ''), false);
  assert.equal(isDefaultTxtCover('txt', '', 'content://docs/folder'), false);
  assert.equal(isDefaultTxtCover('epub', '', ''), false);
  assert.equal(isDefaultTxtCover('EPUB', '', ''), false);
  assert.equal(isDefaultTxtCover('', '', ''), false);
  assert.equal(isDefaultTxtCover('txt', '', 'content://anything'), false);
});

test('the light cover catalogue has three distinct low-saturation tones', () => {
  assert.deepEqual(TXT_COVER_TONES.map((tone) => tone.key), ['moss', 'oat', 'mist']);
  assert.deepEqual(TXT_COVER_TONES.map((tone) => tone.name), ['苔笺', '米笺', '雾笺']);
  assert.equal(new Set(TXT_COVER_TONES.map((tone) => tone.background)).size, 3);
  assert.equal(new Set(TXT_COVER_TONES.map((tone) => tone.ink)).size, 3);
  assert.equal(new Set(TXT_COVER_TONES.map((tone) => tone.asset)).size, 3);
  for (const tone of TXT_COVER_TONES) {
    assert.match(tone.asset, /^book_txt_[a-z]+_v1\.jpg$/);
    for (const colour of [tone.background, tone.ink]) {
      const [red, green, blue] = hexToRgb(colour);
      assert.ok(Math.max(red, green, blue) - Math.min(red, green, blue) <= 34, `${tone.key} should stay low-saturation`);
    }
    // The cloth itself is deliberately light; the ink must stay comfortably
    // above WCAG AA for small text and near AAA for these 19fp titles.
    const [red, green, blue] = hexToRgb(tone.background);
    assert.ok((red + green + blue) / 3 >= 215, `${tone.key} background should be light`);
    const ratio = contrast(tone.ink, tone.background);
    assert.ok(ratio >= 7.5, `${tone.key} ink/background contrast ${ratio.toFixed(2)} is below 7.5:1`);
  }
  assert.ok(contrast('#304438', '#D6E2D1') > contrast('#f6f4ed', '#315579'));
  assert.match(TXT_COVER_HASH_PREFIX, /^jianye-txt-cover-v\d+:$/);
});

test('the three generated JPEG assets are present, distinct and lightweight', () => {
  const media = new URL('entry/src/main/resources/base/media/', ROOT);
  const oldBlue = readFileSync(new URL('book_cloth_blue.jpg', media));
  const hashes = new Set();
  let totalBytes = 0;
  for (const tone of TXT_COVER_TONES) {
    const file = new URL(tone.asset, media);
    assert.ok(existsSync(file), `missing ${tone.asset}`);
    const buffer = readFileSync(file);
    const size = jpegSize(buffer);
    assert.deepEqual(size, { width: 640, height: 928 }, `${tone.asset} has an unexpected size`);
    assert.ok(buffer.length <= 128 * 1024, `${tone.asset} is ${(buffer.length / 1024).toFixed(1)}KB; keep each under 128KB`);
    totalBytes += buffer.length;
    const digest = createHash('sha256').update(buffer).digest('hex');
    assert.ok(!hashes.has(digest), `${tone.asset} duplicates another tone`);
    hashes.add(digest);
    assert.ok(!buffer.equals(oldBlue), `${tone.asset} still uses the old blue artwork`);
  }
  assert.ok(totalBytes < oldBlue.length, `new light assets total ${totalBytes}B, expected below the old blue ${oldBlue.length}B`);
  assert.ok(totalBytes < 350 * 1024, `new light assets total ${(totalBytes / 1024).toFixed(1)}KB; keep the set under 350KB`);
});

test('tone assignment is deterministic from book id, with title as fallback', () => {
  assert.equal(txtCoverSeed('雨后的书店', ' txt-c '), 'txt-c');
  assert.equal(txtCoverSeed(' 雨后的书店 ', ''), '雨后的书店');
  assert.equal(txtCoverSeed('', 'f47ac10b58cc4372a5670e02b2c3d479'), 'f47ac10b58cc4372a5670e02b2c3d479');

  // Id has priority: the title does not change the assignment of a book with an id.
  assert.equal(txtCoverToneIndex('雨后的书店', 'f47ac10b58cc4372a5670e02b2c3d479'), 1);
  assert.equal(txtCoverToneIndex('长夜将明', 'f47ac10b58cc4372a5670e02b2c3d479'), 1);
  assert.equal(txtCoverKey('anything', 'book-002'), 'moss');
  assert.equal(txtCoverKey('anything', '7d793037a0760186574b0282f2f435e7'), 'moss');
  assert.equal(txtCoverKey('anything', 'txt-c'), 'oat');
  assert.equal(txtCoverKey('anything', 'txt-a'), 'mist');

  // Old/minimal books without an id fall back to the trimmed title.
  assert.equal(txtCoverKey('雨后的书店', ''), 'moss');
  assert.equal(txtCoverKey('长夜将明', ''), 'mist');
  assert.equal(txtCoverKey('临江仙', ''), 'oat');
  assert.equal(txtCoverKey('未命名书籍', ''), 'mist');
  // Empty inputs stay stable too.
  assert.equal(txtCoverToneIndex('', ''), 0);
  assert.equal(txtCoverTone('', '').key, 'moss');

  const longTitle = '在风和星光之间慢慢读完这本名字很长的书并且确认完整书名能够显示而不会被省略号截断的公开测试故事';
  const first = txtCoverToneIndex(longTitle, '');
  assert.equal(first, 2);
  for (let attempt = 0; attempt < 100; attempt++) {
    assert.equal(txtCoverToneIndex(longTitle, ''), first);
    assert.equal(txtCoverToneIndex('雨后的书店', 'f47ac10b58cc4372a5670e02b2c3d479'), 1);
  }
  assert.ok(!/Math\.random\s*\(/.test(MODEL), 'assignment must not depend on randomness');
  assert.ok(!/Date\.now\s*\(/.test(MODEL), 'assignment must not depend on time');
  assert.ok(!/seed\+\+/.test(MODEL), 'assignment must not depend on a mutable counter');
});

test('the three tones are actually reached across a typical Chinese shelf', () => {
  const titles = ['雨后的书店', '山风与书页', '长夜将明', '故园旧事', '临江仙', '春水向东流', '两生花', '妖颜', '空白前缀', '未命名书籍'];
  const fromTitles = titles.map((title) => txtCoverKey(title, ''));
  const counts = Object.fromEntries(['moss', 'oat', 'mist'].map((key) => [key, fromTitles.filter((value) => value === key).length]));
  assert.ok(counts.moss >= 2 && counts.oat >= 2 && counts.mist >= 2, `title distribution too narrow: ${JSON.stringify(counts)}`);
  assert.equal(counts.moss + counts.oat + counts.mist, titles.length);

  const fromIds = Array.from({ length: 24 }, (_, index) => txtCoverKey('同名', `book-${String(index).padStart(3, '0')}`));
  assert.equal(new Set(fromIds).size, 3, 'id-based assignment should reach all three tones across a shelf');
  // Deterministic for the same ordered inputs.
  assert.deepEqual(Array.from({ length: 24 }, (_, index) => txtCoverKey('同名', `book-${String(index).padStart(3, '0')}`)), fromIds);
});

test('N86 folder mini previews use the same light TXT cover and keep legacy blue only as a fallback', () => {
  const mini = builderSource(INDEX, '@Builder miniCover(', '@Builder cover(');
  const miniRealCoverAt = mini.indexOf('if (book.cover)');
  const miniTxtAt = mini.indexOf('else if (isDefaultTxtCover(book.format, book.cover, book.folderUri))');
  const miniBlueAt = mini.indexOf("$r('app.media.book_cloth_blue')");
  assert.ok(miniRealCoverAt >= 0 && miniRealCoverAt < miniTxtAt && miniTxtAt < miniBlueAt, 'mini branch order must be real cover → TXT light cover → legacy blue');
  assert.ok(mini.includes('TxtCover({ title: book.title, bookId: book.id, compact: true, preview: true })'), 'folder previews match the opened cover tone/art and include the same tiny title as the full cover');
  assert.equal((mini.match(/TxtCover\(\{/g) || []).length, 1, 'miniCover calls TxtCover once');
  assert.equal((mini.match(/book_cloth_blue/g) || []).length, 1, 'only the non-TXT fallback keeps legacy blue');
  assert.ok(!mini.includes('selectMark'), 'mini previews never paint a selection mark');

  const cover = builderSource(INDEX, '@Builder cover(', 'private recentPlacement(');
  const folderAt = cover.indexOf('if (book.folderUri)');
  const realCoverAt = cover.indexOf('else if (book.cover)');
  const txtAt = cover.indexOf('else if (isDefaultTxtCover(book.format, book.cover, book.folderUri))');
  const oldBlueAt = cover.indexOf("$r('app.media.book_cloth_blue')");
  assert.ok(folderAt >= 0 && folderAt < realCoverAt && realCoverAt < txtAt && txtAt < oldBlueAt, 'branch order must be folder → real cover → TXT light cover → legacy blue');
  assert.ok(cover.includes('TxtCover({ title: book.title, bookId: book.id })'));
  assert.equal((cover.match(/TxtCover\(\{/g) || []).length, 1, 'cover() should paint exactly one new cover component');
  assert.equal((cover.match(/book_cloth_blue/g) || []).length, 1, 'only the legacy fallback of cover() may keep old blue');
  assert.ok(cover.includes("id('bookCover_' + book.id)"), 'shelf cover geometry node id must remain');
  assert.ok(INDEX.includes("import { isDefaultTxtCover } from '../model/TxtCovers'"));
  assert.ok(INDEX.includes("import { TxtCover } from '../components/TxtCover'"));
  assert.equal((INDEX.match(/TxtCover\(\{/g) || []).length, 2, 'cover and its folder preview use the same light TXT cover component');
});

test('ReadingRecords shows the compact light cover only for coverless TXT and keeps the icon fallback', () => {
  const card = builderSource(RECORDS, '@Builder recordCard(', '@Builder emptyView(');
  const realCoverAt = card.indexOf('if (record.book.cover)');
  const txtAt = card.indexOf('else if (isDefaultTxtCover(record.book.format, record.book.cover, record.book.folderUri))');
  const iconAt = card.indexOf("AppIcon({ name: 'book-open'");
  assert.ok(realCoverAt >= 0 && realCoverAt < txtAt && txtAt < iconAt, 'record cover branch order must be real cover → TXT light cover → legacy icon');
  assert.ok(card.includes("TxtCover({ title: record.book.title || '', bookId: record.book.id, compact: true })"), 'records must not request full-sized title text on the 44×60 thumbnail');
  assert.equal((card.match(/TxtCover\(\{/g) || []).length, 1);
  assert.ok(card.includes("Image('file://' + record.book.cover)"), 'real cover path must stay untouched');
  assert.ok(card.includes("AppIcon({ name: 'book-open', iconSize: 25 })"), 'non-TXT coverless records must keep the existing icon');
  assert.ok(card.includes('.width(44).height(60).backgroundColor(this.tv().accentSoft)'), 'record thumbnail geometry stays, background follows the theme');
  assert.ok(RECORDS.includes("import { isDefaultTxtCover } from '../model/TxtCovers'"));
  assert.ok(RECORDS.includes("import { TxtCover } from '../components/TxtCover'"));
});

test('TxtCover keeps the old full-cover typography/padding and maps each tone to its own asset', () => {
  for (const tone of TXT_COVER_TONES) {
    const resource = tone.asset.replace(/\.jpg$/, '');
    assert.ok(COMPONENT.includes(`$r('app.media.${resource}')`), `TxtCover.ets must draw ${tone.asset}`);
  }
  assert.equal((COMPONENT.match(/\$r\('app\.media\.book_txt_/g) || []).length, 3);
  assert.match(COMPONENT, /\.fontSize\(this\.preview \? 9 : 19\)\s*\.minFontSize\(this\.preview \? 5 : 9\)\s*\.maxFontSize\(this\.preview \? 9 : 19\)/, 'full cover keeps the old 19→9fp adaptive range while compact previews use a readable 9→5→9fp range');
  assert.ok(COMPONENT.includes('.heightAdaptivePolicy(TextHeightAdaptivePolicy.MIN_FONT_SIZE_FIRST)'));
  assert.ok(COMPONENT.includes('.fontWeight(FontWeight.Medium)'));
  assert.ok(COMPONENT.includes('.fontColor(this.tone().ink)'), 'title must use the light-series dark ink rather than legacy white');
  assert.ok(COMPONENT.includes('.maxLines(this.preview ? 10 : 12)'));
  assert.ok(COMPONENT.includes('.textAlign(TextAlign.Center)'));
  assert.ok(COMPONENT.includes('.wordBreak(WordBreak.BREAK_ALL)'));
  assert.ok(COMPONENT.includes(".id('coverTitle_' + this.bookId)"), 'existing coverTitle_<id> contract must survive for CoverTitleRegression');
  assert.ok(COMPONENT.includes(".padding({ left: this.preview ? 5 : 16, right: this.preview ? 4 : 12, top: this.preview ? 5 : 12, bottom: this.preview ? 5 : 12 })"), 'full cover text inset stays fixed while mini previews get a smaller inset');
  assert.ok(COMPONENT.includes('if (!this.compact || this.preview)'), 'compact records keep omitting the tiny title, while folder previews opt in');
  assert.ok(COMPONENT.includes('@Prop preview: boolean = false'), 'folder previews need an explicit preview switch');
  assert.ok(COMPONENT.includes('@Prop compact: boolean = false'), 'the compact contract used by ReadingRecords must survive');
  assert.ok(!COMPONENT.includes('#f6f4ed'), 'legacy white cover ink must not leak onto light cloth');
  assert.ok(!COMPONENT.includes('book_cloth_blue'), 'TxtCover must not reference the old blue asset');
  assert.ok(COMPONENT.includes(".id('txtCover_' + this.bookId)"));
  assert.ok(COMPONENT.includes(".id('txtCoverArt_' + this.bookId)"));
});
