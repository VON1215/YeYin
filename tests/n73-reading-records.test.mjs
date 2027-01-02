import test from 'node:test';
import assert from 'node:assert/strict';
import { readUiContractSource as readFileSync } from './ui-contract-source.mjs';
import { readingDuration } from '../entry/src/main/ets/service/ReadingTime.ts';

const page = readFileSync(new URL('../entry/src/main/ets/pages/ReadingRecords.ets', import.meta.url), 'utf8').replace(/\r\n/g, '\n');

function lineOf(token) {
  const found = page.split('\n').filter((line) => line.includes(token));
  assert.equal(found.length, 1, `${token} must identify exactly one source row`);
  return found[0];
}

function between(start, end) {
  const from = page.indexOf(start);
  assert.ok(from >= 0, `missing source start: ${start}`);
  const to = page.indexOf(end, from + start.length);
  assert.ok(to > from, `missing source end after ${start}: ${end}`);
  return page.slice(from, to);
}

function luminance(hex) {
  const channels = [1, 3, 5].map((at) => parseInt(hex.slice(at, at + 2), 16) / 255)
    .map((v) => (v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4)));
  return 0.2126 * channels[0] + 0.7152 * channels[1] + 0.0722 * channels[2];
}
function contrast(foreground, background) {
  const values = [luminance(foreground), luminance(background)].sort((a, b) => b - a);
  return (values[0] + 0.05) / (values[1] + 0.05);
}

test('N73 P2: empty records offers reachable start-reading and back-to-shelf actions', () => {
  assert.ok(page.includes("import { Book } from '../model/Books';"), 'empty-state book discovery uses the Book model');
  assert.ok(page.includes('@State canStartReading: boolean = false;'));
  const empty = between('@Builder emptyView() {', '  build() {');
  assert.ok(empty.includes(".id('readingRecordsEmpty')"));
  assert.match(empty, /if \(this\.canStartReading\) \{\s*Button\('开始阅读'\)/, 'start-reading is only offered when a shelf book can be opened');

  const startLine = lineOf("Button('开始阅读')");
  assert.ok(startLine.includes(".id('readingRecordsStartReading')"));
  assert.ok(startLine.includes('.layoutWeight(1)'));
  assert.ok(startLine.includes('.height(48)'), 'start-reading CTA keeps a 48vp target');
  assert.ok(startLine.includes('.onClick(() => this.startReading())'));
  const backLine = lineOf("Button('返回书架')");
  assert.ok(backLine.includes(".id('readingRecordsGoShelf')"));
  assert.ok(backLine.includes('.layoutWeight(1)'));
  assert.ok(backLine.includes('.height(48)'), 'back-to-shelf CTA keeps a 48vp target');
  assert.ok(backLine.includes('.onClick(() => this.goShelf())'));

  const load = between('private async load()', 'private async firstAvailableBook()');
  assert.ok(load.includes('if (!this.records.length)'));
  assert.ok(load.includes('this.startBook = await this.firstAvailableBook();'));
  assert.ok(load.includes('this.canStartReading = !!this.startBook;'));

  const finder = between('private async firstAvailableBook()', 'private goShelf()');
  assert.ok(finder.includes('const shelf = await Library.books();'), 'direct shelf books are checked first');
  assert.ok(finder.includes('if (!item.folderUri) { return item; }'));
  assert.ok(finder.includes('await Library.books(folderUri)'), 'a book inside the first non-empty folder is still reachable');
  assert.ok(finder.includes('return undefined;'), 'no visible book resolves to no start-reading CTA');

  const goShelf = between('private goShelf()', 'private startReading()');
  assert.ok(goShelf.includes('this.getUIContext().getRouter().back();'), 'returns to the shelf through the existing navigation stack');
  const startReading = between('private startReading()', 'private totalReadMs()');
  assert.ok(startReading.includes('if (!book) { return; }'), 'missing candidate fails closed');
  assert.ok(startReading.includes('Library.current = book;'));
  assert.ok(startReading.includes("this.getUIContext().getRouter().pushUrl({ url: 'pages/Reader' })"), 'opens the existing Reader route');
});

test('N73 P2: extreme durations stay bounded in the summary and record cards without dropping 12sp metadata', () => {
  for (const id of ['readingRecordsTotalTime', 'readingRecordsCount']) {
    const row = lineOf(`.id('${id}')`);
    for (const token of [
      '.fontSize(24)',
      '.minFontSize(16)',
      '.maxFontSize(24)',
      '.heightAdaptivePolicy(TextHeightAdaptivePolicy.MIN_FONT_SIZE_FIRST)',
      '.maxLines(1)',
      '.textOverflow({ overflow: TextOverflow.Ellipsis })'
    ]) assert.ok(row.includes(token), `${id} needs ${token}`);
  }
  const time = lineOf(".id('readingRecordTime_' + index)");
  assert.ok(
    time.includes("Text('累计阅读 ' + readingDuration(record.readMs, (label: string): string => appUiText(label, this.appUiLanguage))).id('readingRecordTime_' + index).fontSize(12).fontColor(this.tv().muted).layoutWeight(1)"),
    'record duration keeps its N38/N73-B 12sp metadata contract'
  );
  assert.ok(time.includes('.maxLines(2)'), 'long record durations can use a second line instead of overflowing');
  assert.ok(time.includes('.textOverflow({ overflow: TextOverflow.Ellipsis })'));
  const date = lineOf('Text(readingDateLabel(record.book.lastRead, this.now, (label: string): string => appUiText(label, this.appUiLanguage))).fontSize(12).fontColor');
  assert.ok(date.includes('.maxLines(1)') && date.includes('.flexShrink(0)'), 'the recent date stays on one line and is not squeezed by a long duration');

  assert.equal(readingDuration(999 * 3600000 + 59 * 60000), '999 小时 59 分钟');
  assert.equal(readingDuration(999 * 3600000), '999 小时');
  assert.equal(readingDuration(1000 * 60000), '16 小时 40 分钟');
});

test('N73 P2: each record card exposes a complete spoken label and button role', () => {
  const card = between('@Builder recordCard(', '@Builder emptyView()');
  const row = lineOf(".id('readingRecord_' + index)");
  assert.ok(row.includes('.accessibilityRole(AccessibilityRoleType.BUTTON)'), 'the whole clickable card is announced as a button');
  assert.ok(row.includes('.accessibilityText(this.recordAccessibility(record))'));
  assert.ok(row.includes('.onClick(() => this.open(record))'), 'the whole-card tap target is unchanged');
  assert.ok(card.includes(".id('readingRecordTitle_' + index)"));
  assert.ok(card.includes('.width(44).height(60)'), 'compact 44x60 cover contract stays intact');

  const helper = between('private recordAccessibility(', '@Builder recordCard(');
  for (const token of [
    "record.book.title || '未命名书籍'",
    "record.book.author || '未知作者'",
    'this.statusLabel(record)',
    'readingPercent(record.progressBp)',
    'readingDuration(record.readMs)',
    "record.marks + ' 个",
    "record.notes + ' 条",
    'readingDateLabel(record.book.lastRead, this.now)',
    "'，继续阅读'"
  ]) assert.ok(helper.includes(token), `spoken card text must include ${token}`);
});

test('N73 P2: compact cards, ForEach identity, stable IDs and reading data remain wired', () => {
  for (const token of [
    ".id('readingRecordsList').layoutWeight(1).width('100%').padding({ top: 12 })",
    ".id('readingRecordsSummary').width('100%').padding(16).backgroundColor(this.tv().accentSoft).borderRadius(20)",
    ".padding(16).backgroundColor(this.tv().surface).borderRadius(18)",
    "record.book.id + ':' + record.readMs + ':' + record.progressBp + ':' + record.book.lastRead + ':' + record.marks + ':' + record.notes",
    ".id('readingRecordsRetry').height(44)",
    "Text('阅读进度').fontSize(12).fontColor(this.tv().muted)",
    "Text('继续阅读').fontSize(12).fontColor(this.tv().accent)",
    "TxtCover({ title: record.book.title || '', bookId: record.book.id, compact: true })"
  ]) assert.ok(page.includes(token), `records contract missing: ${token}`);

  const load = between('private async load()', 'private async firstAvailableBook()');
  assert.match(load, /catch \(_\) \{[\s\S]*?this\.error = '阅读记录暂时无法读取，请稍后重试'[\s\S]*?this\.canStartReading = false/, 'a read failure keeps the error state and hides start-reading');
  assert.ok(page.includes(".id('readingRecordsPage').width('100%').height('100%').padding({ left: 20, right: 20 }).backgroundColor(this.tv().bg)"));
});

test('N73 P2: new empty-state actions use the shared palette at AA contrast', () => {
  assert.ok(contrast('#ffffff', '#526954') >= 4.5, 'primary CTA label on green remains >= 4.5:1');
  assert.ok(contrast('#526954', '#e8eee3') >= 4.5, 'secondary CTA label on soft green remains >= 4.5:1');
  assert.ok(contrast('#5e6b58', '#f3f5f2') >= 4.5, 'empty-state description keeps AA contrast');
  assert.ok(contrast('#3a4d40', '#f3f5f2') >= 4.5, 'empty-state title keeps AA contrast');
});
