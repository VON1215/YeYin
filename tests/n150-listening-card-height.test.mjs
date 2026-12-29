import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  LISTENING_COLOR_PANEL_HEIGHT,
  LISTENING_HEADER_HEIGHT,
  LISTENING_LIST_BOTTOM_INSET,
  LISTENING_LIST_TOP_INSET,
  LISTENING_PANEL_HEIGHT,
  LISTENING_SCROLL_TOP_MARGIN,
  listeningListViewportHeight,
  listeningPanelHeight,
  listeningSheetTopRatio
} from '../entry/src/main/ets/model/ListeningPanelLayout.ts';
import {
  READER_FLOATING_SHEET_CHROME,
  READER_FLOATING_SHEET_TOP
} from '../entry/src/main/ets/model/ReaderPanelLayout.ts';

const read = (path) => readFileSync(new URL('../' + path, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const layout = read('entry/src/main/ets/model/ListeningPanelLayout.ts');
const panel = read('entry/src/main/ets/components/ListeningPanel.ets');
const reader = read('entry/src/main/ets/pages/Reader.ets');
const player = read('entry/src/main/ets/pages/Player.ets');

function blockAfter(source, marker) {
  const start = source.indexOf(marker);
  assert.ok(start >= 0, 'missing source block: ' + marker);
  const open = source.indexOf('{', start);
  let depth = 0;
  for (let i = open; i < source.length; i++) {
    if (source[i] === '{') { depth++; }
    else if (source[i] === '}') { depth--; if (depth === 0) { return source.slice(start, i + 1); } }
  }
  assert.fail('unbalanced source block: ' + marker);
}

test('N150: the listening list card is a fixed 420vp card; the color editor keeps 480vp + chrome', () => {
  assert.equal(LISTENING_PANEL_HEIGHT, 420);
  assert.equal(LISTENING_COLOR_PANEL_HEIGHT, 480);
  assert.ok(!layout.includes("'90%'"), 'the old 90% list height is gone');
  assert.equal(listeningPanelHeight(false), 420, 'Player embeds the 420vp list card without floating chrome');
  assert.equal(listeningPanelHeight(false, READER_FLOATING_SHEET_CHROME), 420 + READER_FLOATING_SHEET_CHROME,
    'Reader adds the N147 chrome around the 420vp inner list card');
  assert.equal(listeningPanelHeight(true), 480, 'the color wheel editor keeps its 480vp inner card');
  assert.equal(listeningPanelHeight(true, READER_FLOATING_SHEET_CHROME), 480 + READER_FLOATING_SHEET_CHROME);
  assert.ok(LISTENING_PANEL_HEIGHT < LISTENING_COLOR_PANEL_HEIGHT, 'the list stays shorter than the temporary color editor');
  assert.match(reader, /bindSheet\(\$\$this\.showListening,\s*this\.listeningPanel\(\),\s*\{\s*height:\s*listeningPanelHeight\(this\.listeningColorOpen,\s*READER_FLOATING_SHEET_CHROME\)/);
  assert.match(player, /bindSheet\(\$\$this\.showListening,\s*this\.listeningPanel\(\),\s*\{\s*height:\s*listeningPanelHeight\(this\.listeningColorOpen\),/);
});

test('N150: on 740vp+ screens the 420vp list card + N147 chrome starts at or below 40% from the top', () => {
  for (const screen of [740, 760, 781, 809]) {
    const readerSheetTop = screen - listeningPanelHeight(false, READER_FLOATING_SHEET_CHROME);
    const readerCardTop = readerSheetTop + READER_FLOATING_SHEET_TOP;
    assert.ok(listeningSheetTopRatio(screen, READER_FLOATING_SHEET_CHROME) >= 0.4,
      `Reader sheet top at ${screen}vp is ${readerSheetTop}vp (${(listeningSheetTopRatio(screen, READER_FLOATING_SHEET_CHROME) * 100).toFixed(1)}%)`);
    assert.ok(readerCardTop / screen >= 0.4, `Reader inner card top at ${screen}vp is ${readerCardTop}vp`);
    assert.ok(listeningSheetTopRatio(screen) >= 0.4,
      `Player sheet top at ${screen}vp is only ${(listeningSheetTopRatio(screen) * 100).toFixed(1)}% from the top`);
  }
  // 740vp is the tightest screen checked: 740 - 440 = 300vp -> 40.5%, inner card 308vp -> 41.6%.
  assert.ok(listeningSheetTopRatio(740, READER_FLOATING_SHEET_CHROME) >= 0.405);
  // Old 90%: 666vp total at 740vp (10% from the top). The list sheet is now
  // 440vp total (420 inner + 20 chrome) = 226vp / 34% shorter and under 60%.
  assert.ok(740 * 0.9 - listeningPanelHeight(false, READER_FLOATING_SHEET_CHROME) >= 200);
  assert.ok(listeningPanelHeight(false, READER_FLOATING_SHEET_CHROME) / 740 <= 0.6);
});

test('N150: the 344vp list viewport fits a zero-role card with status at 320vp and still scrolls four roles with 44vp targets', () => {
  assert.equal(LISTENING_HEADER_HEIGHT, 56);
  assert.equal(LISTENING_LIST_TOP_INSET, 4);
  assert.equal(LISTENING_LIST_BOTTOM_INSET, 12);
  assert.equal(LISTENING_SCROLL_TOP_MARGIN, 4);
  assert.equal(listeningListViewportHeight(), 344, '420 - 4 (top inset) - 12 (bottom inset) - 56 (header) - 4 (scroll margin) = 344vp for the Scroll');

  // The budget constants mirror the fixed chrome in ListeningPanel.listView.
  const header = blockAfter(panel, '@Builder panelHeader(');
  assert.ok(header.includes("}.width('100%').height(" + LISTENING_HEADER_HEIGHT + ")"), 'panelHeader keeps the fixed 56vp height');
  const list = blockAfter(panel, '@Builder listView()');
  assert.ok(list.includes("width('100%').height('100%').padding({ left: 16, right: 16, top: " + LISTENING_LIST_TOP_INSET + ", bottom: " + LISTENING_LIST_BOTTOM_INSET + " })"),
    'list root keeps the 4/12 top/bottom inset');
  assert.ok(list.includes('.margin({ top: ' + LISTENING_SCROLL_TOP_MARGIN + ' })'), 'the Scroll keeps its 4vp top margin');
  assert.ok(list.includes('Column({ space: 10 })'), 'N150: list cards use 10vp gaps');
  assert.ok(list.includes("}.padding({ bottom: 8 }).width('100%')"), 'N150: scroll content ends 8vp after the manage button');
  const row = blockAfter(panel, '@Builder highlightRow()');
  assert.match(row, /padding\(\{ left: 16, right: 12, top: 10, bottom: 10 \}\)/);

  const scrollStart = list.indexOf('Scroll() {');
  const scrollEnd = list.indexOf(".layoutWeight(1).width('100%').align(Alignment.TopStart)", scrollStart);
  assert.ok(scrollStart >= 0 && scrollEnd > scrollStart);
  const scroll = list.slice(scrollStart, scrollEnd);
  assert.ok(scroll.includes('this.highlightRow()'));
  assert.ok(scroll.includes("id('listeningExplanation')"));
  assert.ok(scroll.includes("id('listeningManageVoices')"));
  assert.match(scroll, /ForEach\(this\.cast\.roles,[\s\S]*?this\.roleRow\(role, index\)/, 'the role list scrolls inside the same Scroll');
  assert.match(list.slice(scrollEnd), /\.layoutWeight\(1\)[\s\S]*?\.margin\(\{ top: 4 \}\)/, 'the Scroll takes the leftover viewport (not the old full-height list)');

  // Vertical budget at 320vp (the narrowest supported width). Metrics from
  // the markup: highlight card = 10 top + ceil(15*1.5)=23 title line + 8 gap +
  // 44vp swatches + 10 bottom = 95; explanation = 86 CJK glyphs at 12vp /
  // lineHeight 20 on a 288vp text column (24/line) = 4 lines = 80; analyze
  // row 44; manage button 48; status line 22.
  const highlight = 10 + 23 + 8 + 44 + 10;
  const zeroRoleBase = highlight + 44 + 80 + 48 + 3 * 10 + 8;
  assert.equal(zeroRoleBase, 305);
  assert.equal(listeningListViewportHeight() - zeroRoleBase, 39,
    'a zero-role card leaves under 40vp unused inside the 344vp Scroll (was 247vp at 90%)');
  const withStatus = zeroRoleBase + 22 + 10;
  assert.equal(withStatus, 337);
  assert.ok(withStatus <= listeningListViewportHeight(), 'a zero-role card with one status line fits 320vp without scrolling');
  // role row = max(38 avatar, 24+2+18 text) + 10+10 padding = 64; preview 44.
  const firstRoleTopWithStatus = highlight + 10 + 22 + 10 + 44 + 10;
  assert.equal(firstRoleTopWithStatus, 191);
  assert.ok(firstRoleTopWithStatus + 64 <= listeningListViewportHeight(), 'role 0 and its 44vp preview button stay fully visible');
  // Four roles: 305 + 4*(58+10) = 577 > 344 even with the conservative 58vp row.
  assert.equal(zeroRoleBase + 4 * (58 + 10), 577);
  assert.ok(zeroRoleBase + 4 * (58 + 10) > listeningListViewportHeight(), 'four role cards still scroll inside the fixed 420vp card');

  // Touch targets are untouched by the tighter spacing.
  assert.match(list, /id\('listeningAnalyze'\)[\s\S]{0,60}?\.height\(44\)/);
  assert.match(list, /id\('listeningManageVoices'\)[\s\S]{0,120}?\.height\(48\)/);
  assert.match(row, /\.id\('speechHighlightSwatch_' \+ index\)\s*\.width\(44\)\s*\.height\(44\)/);
  const preview = blockAfter(panel, '@Builder previewButton(');
  assert.match(preview, /\.width\(44\)\s*\.height\(44\)/);
});
