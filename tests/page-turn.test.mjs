import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { stripTypeScriptTypes } from 'node:module';
import vm from 'node:vm';
import {
  PAGE_MOTIONS,
  normalizePageMotion,
  pageMotionHint,
  pageMotionInfo,
  pageMotionLabel,
  pageTurnEnd,
  pageTurnShadowEnd,
  pageTurnShadowStart,
  pageTurnStart,
  pageTurnFrame,
  pageTurnDragDirection,
  pageTurnIncomingOnTop,
} from '../entry/src/main/ets/model/PageTurn.ts';

const source = (path) => readFileSync(new URL(path, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const reader = source('../entry/src/main/ets/pages/Reader.ets');
const settings = source('../entry/src/main/ets/pages/Settings.ets');
const readingPreferencesScript = source('./ReadingPreferencesRegression.ps1');
const bookSettingsScript = source('./BookSettingsEntryRegression.ps1');
const pageAnimationScript = source('./PageAnimationRegression.ps1');

test('page motion catalogue keeps the five existing choices and adds scroll before none', () => {
  assert.deepEqual(PAGE_MOTIONS.map((motion) => motion.id), ['cover', 'curl', 'slide', 'fade', 'scroll', 'none']);
  assert.deepEqual(PAGE_MOTIONS.map((motion) => motion.label), ['覆盖', '仿真', '平移', '淡入', '滚动', '无动画']);
  assert.equal(PAGE_MOTIONS.length, 6);
  assert.equal(new Set(PAGE_MOTIONS.map((motion) => motion.id)).size, 6, 'choice ids stay unique');
  assert.equal(normalizePageMotion('curl'), 'curl');
  assert.equal(normalizePageMotion('scroll'), 'scroll');
  assert.equal(normalizePageMotion('legacy-unknown'), 'none');
  assert.equal(normalizePageMotion(''), 'none');
  assert.equal(normalizePageMotion('Scroll'), 'none', 'normalization is exact, unknown casing falls back to none');
  assert.equal(pageMotionLabel('curl'), '仿真');
  assert.equal(pageMotionLabel('scroll'), '滚动');
  assert.equal(pageMotionHint('scroll'), '页面沿竖直方向连续滚动换页');
  assert.match(pageMotionHint('scroll'), /竖直/);
});

test('a persisted scroll preference still resolves after restart', () => {
  const persisted = 'scroll';
  assert.equal(normalizePageMotion(persisted), 'scroll');
  assert.equal(pageMotionInfo(persisted).id, 'scroll');
  assert.equal(pageMotionInfo(persisted).label, '滚动');
  assert.equal(pageMotionInfo(persisted).hint, '页面沿竖直方向连续滚动换页');
});

test('curl pivots from the opposite edge when turning backward', () => {
  const forwardStart = pageTurnStart('curl', 1, 360);
  const backwardStart = pageTurnStart('curl', -1, 360);
  const forwardEnd = pageTurnEnd('curl', 1, 360);
  const backwardEnd = pageTurnEnd('curl', -1, 360);

  assert.equal(forwardStart.previousOriginX, '0%');
  assert.equal(backwardStart.previousOriginX, '100%');
  assert.equal(forwardEnd.previousOriginX, '0%');
  assert.equal(backwardEnd.previousOriginX, '100%');
  assert.ok(forwardEnd.previousAngle < 0, 'forward curl should lift toward the left hinge');
  assert.ok(backwardEnd.previousAngle > 0, 'backward curl should lift toward the right hinge');
  assert.equal(Math.abs(forwardEnd.previousAngle), Math.abs(backwardEnd.previousAngle));
  assert.equal(forwardEnd.previousShift, 0);
  assert.equal(backwardEnd.previousShift, 0);
  assert.equal(forwardStart.pageY, 0);
  assert.equal(forwardStart.previousY, 0);
  assert.equal(forwardEnd.pageY, 0);
  assert.equal(forwardEnd.previousY, 0);
  assert.equal(backwardStart.pageY, 0);
  assert.equal(backwardStart.previousY, 0);
  assert.equal(backwardEnd.pageY, 0);
  assert.equal(backwardEnd.previousY, 0);
});

test('curl keeps a visible hinge shadow and mirrors it for backward turns', () => {
  for (const direction of [1, -1]) {
    const start = pageTurnShadowStart('curl', direction);
    const end = pageTurnShadowEnd('curl', direction);
    assert.ok(start.previousShade >= 0.5, 'turning sheet needs an obvious shadow at lift-off');
    assert.ok(start.gutterShade >= 0.35, 'revealed page needs a cast shadow at lift-off');
    assert.ok(end.previousShade > 0.1);
    assert.ok(end.gutterShade > 0.05);
  }
  assert.equal(pageTurnShadowStart('curl', 1).hingeOnTrailingEdge, false);
  assert.equal(pageTurnShadowStart('curl', -1).hingeOnTrailingEdge, true);
  assert.equal(pageTurnShadowEnd('curl', -1).hingeOnTrailingEdge, true);
  for (const mode of ['cover', 'slide', 'fade', 'scroll', 'none']) {
    for (const direction of [1, -1]) {
      const start = pageTurnShadowStart(mode, direction);
      const end = pageTurnShadowEnd(mode, direction);
      assert.equal(start.previousShade, 0, `${mode} must not cast a turning-sheet shadow`);
      assert.equal(start.gutterShade, 0, `${mode} must not cast a gutter shadow`);
      assert.equal(end.previousShade, 0, `${mode} must not keep a turning-sheet shadow`);
      assert.equal(end.gutterShade, 0, `${mode} must not keep a gutter shadow`);
      assert.equal(start.hingeOnTrailingEdge, direction < 0);
      assert.equal(end.hingeOnTrailingEdge, direction < 0);
    }
  }
});

test('cover moves only the top sheet, slide moves both, and fade keeps the page opaque behind it', () => {
  const width = 360;
  for (const direction of [1, -1]) {
    const coverStart = pageTurnStart('cover', direction, width);
    const coverEnd = pageTurnEnd('cover', direction, width);
    assert.equal(coverStart.pageShift, direction < 0 ? -width : 0);
    assert.equal(coverEnd.pageShift, 0);
    assert.equal(coverEnd.previousShift, direction > 0 ? -width : 0);
    assert.equal(pageTurnIncomingOnTop('cover', direction), direction < 0);
    assert.equal(coverEnd.previousAngle, 0);
    assert.equal(coverStart.pageY, 0);
    assert.equal(coverStart.previousY, 0);
    assert.equal(coverEnd.pageY, 0);
    assert.equal(coverEnd.previousY, 0);

    const slideStart = pageTurnStart('slide', direction, width);
    const slideEnd = pageTurnEnd('slide', direction, width);
    assert.equal(slideStart.pageShift, direction * width);
    assert.equal(slideEnd.pageShift, 0);
    assert.equal(slideEnd.previousShift, -direction * width);
    assert.equal(slideEnd.previousAngle, 0);
    assert.equal(slideStart.pageY, 0);
    assert.equal(slideStart.previousY, 0);
    assert.equal(slideEnd.pageY, 0);
    assert.equal(slideEnd.previousY, 0);

    const fadeStart = pageTurnStart('fade', direction, width);
    const fadeEnd = pageTurnEnd('fade', direction, width);
    assert.equal(fadeStart.pageOpacity, 0);
    assert.equal(fadeEnd.pageOpacity, 1);
    assert.equal(fadeStart.previousOpacity, 1);
    assert.equal(fadeEnd.previousOpacity, 1);
    assert.equal(fadeStart.pageShift, 0);
    assert.equal(fadeEnd.previousShift, 0);
    assert.equal(fadeStart.pageY, 0);
    assert.equal(fadeStart.previousY, 0);
    assert.equal(fadeEnd.pageY, 0);
    assert.equal(fadeEnd.previousY, 0);

    const noneStart = pageTurnStart('none', direction, width);
    const noneEnd = pageTurnEnd('none', direction, width);
    assert.deepEqual(noneStart, { pageOpacity: 1, pageShift: 0, previousShift: 0, previousAngle: 0, previousOpacity: 1, previousOriginX: direction < 0 ? '100%' : '0%', pageY: 0, previousY: 0 });
    assert.deepEqual(noneEnd, { pageOpacity: 1, pageShift: 0, previousShift: 0, previousAngle: 0, previousOpacity: 1, previousOriginX: direction < 0 ? '100%' : '0%', pageY: 0, previousY: 0 });
  }
});

test('paged motions have deterministic endpoints in both directions', () => {
  const width = 360;
  const state = (direction, overrides = {}) => ({
    pageOpacity: 1,
    pageShift: 0,
    previousShift: 0,
    previousAngle: 0,
    previousOpacity: 1,
    previousOriginX: direction < 0 ? '100%' : '0%',
    pageY: 0,
    previousY: 0,
    ...overrides
  });
  for (const direction of [1, -1]) {
    assert.deepEqual(pageTurnStart('cover', direction, width), state(direction, { pageShift: direction < 0 ? -width : 0 }));
    assert.deepEqual(pageTurnEnd('cover', direction, width), state(direction, { previousShift: direction > 0 ? -width : 0 }));
    assert.deepEqual(pageTurnStart('curl', direction, width), state(direction));
    assert.deepEqual(pageTurnEnd('curl', direction, width), state(direction, { previousAngle: -direction * 84 }));
    assert.deepEqual(pageTurnStart('slide', direction, width), state(direction, { pageShift: direction * width }));
    assert.deepEqual(pageTurnEnd('slide', direction, width), state(direction, { previousShift: -direction * width }));
    assert.deepEqual(pageTurnStart('fade', direction, width), state(direction, { pageOpacity: 0 }));
    assert.deepEqual(pageTurnEnd('fade', direction, width), state(direction));
    assert.deepEqual(pageTurnStart('none', direction, width), state(direction));
    assert.deepEqual(pageTurnEnd('none', direction, width), state(direction));
    assert.deepEqual(pageTurnStart('legacy-unknown', direction, width), state(direction), 'unknown modes fall back to none');
    assert.deepEqual(pageTurnEnd('legacy-unknown', direction, width), state(direction), 'unknown modes fall back to none');
  }
});

test('scroll rolls the new page in from the turn direction and the old page out the opposite way', () => {
  const width = 360;
  const height = 640;

  const forwardStart = pageTurnStart('scroll', 1, width, height);
  const forwardEnd = pageTurnEnd('scroll', 1, width, height);
  assert.equal(forwardStart.pageY, height, 'next: the new page waits just below the viewport');
  assert.equal(forwardStart.previousY, 0, 'next: the old page starts in place');
  assert.equal(forwardEnd.pageY, 0, 'next: the new page lands in place');
  assert.equal(forwardEnd.previousY, -height, 'next: the old page leaves upward');

  const backwardStart = pageTurnStart('scroll', -1, width, height);
  const backwardEnd = pageTurnEnd('scroll', -1, width, height);
  assert.equal(backwardStart.pageY, -height, 'prev: the new page waits just above the viewport');
  assert.equal(backwardStart.previousY, 0, 'prev: the old page starts in place');
  assert.equal(backwardEnd.pageY, 0, 'prev: the new page lands in place');
  assert.equal(backwardEnd.previousY, height, 'prev: the old page leaves downward');

  assert.equal(Math.sign(forwardStart.pageY), 1);
  assert.equal(Math.sign(forwardEnd.previousY), -1, 'next: old page moves opposite to the entering page');
  assert.equal(Math.sign(backwardStart.pageY), -1);
  assert.equal(Math.sign(backwardEnd.previousY), 1, 'prev: old page moves opposite to the entering page');

  for (const state of [forwardStart, forwardEnd, backwardStart, backwardEnd]) {
    assert.equal(state.pageShift, 0, 'scroll must not drift horizontally');
    assert.equal(state.previousShift, 0, 'scroll must not drift horizontally');
    assert.equal(state.previousAngle, 0, 'scroll must not rotate the sheet');
    assert.equal(state.pageOpacity, 1, 'scroll must not fade the new page');
    assert.equal(state.previousOpacity, 1, 'scroll must not fade the old page');
  }
  assert.equal(forwardStart.previousOriginX, '0%');
  assert.equal(backwardStart.previousOriginX, '100%');
  assert.equal(forwardEnd.previousOriginX, '0%');
  assert.equal(backwardEnd.previousOriginX, '100%');
});

test('scroll travels the supplied page height, falls back to page width and never travels backward on bad input', () => {
  // Existing three-argument callers get a full-page vertical travel from pageWidth.
  assert.equal(pageTurnStart('scroll', 1, 320).pageY, 320);
  assert.equal(pageTurnEnd('scroll', 1, 320).previousY, -320);
  assert.equal(pageTurnStart('scroll', -1, 320).pageY, -320);
  assert.equal(pageTurnEnd('scroll', -1, 320).previousY, 320);

  // A supplied height drives vertical travel without leaking into horizontal travel.
  const tall = pageTurnStart('scroll', 1, 360, 640);
  assert.equal(tall.pageY, 640);
  assert.equal(tall.pageShift, 0);
  assert.equal(pageTurnEnd('scroll', -1, 360, 640).previousY, 640);

  for (const badHeight of [0, -10]) {
    assert.equal(pageTurnStart('scroll', 1, 360, badHeight).pageY, 0);
    assert.equal(pageTurnStart('scroll', -1, 360, badHeight).pageY, 0);
    assert.equal(pageTurnEnd('scroll', 1, 360, badHeight).previousY, 0);
    assert.equal(pageTurnEnd('scroll', -1, 360, badHeight).previousY, 0);
  }
});

test('vertical travel stays zero for every non-scroll motion even when a page height is supplied', () => {
  for (const mode of ['cover', 'curl', 'slide', 'fade', 'none', 'legacy-unknown']) {
    for (const direction of [1, -1]) {
      for (const state of [pageTurnStart(mode, direction, 360, 640), pageTurnEnd(mode, direction, 360, 640)]) {
        assert.equal(state.pageY, 0, `${mode} must not travel vertically`);
        assert.equal(state.previousY, 0, `${mode} must not travel vertically`);
      }
    }
  }
});

test('Settings shows the current motion and opens the native choice menu beside it', () => {
  assert.match(settings, /id\('pageMotionEntry'\)/);
  assert.match(settings, /Text\(this.t\(pageMotionLabel\(this.pageMotion\)\)\)\.id\('pageMotionValue'\)/);
  assert.match(settings, /\.id\('pageMotionSelect'\)[\s\S]*?\.bindMenu\(this\.pageMotionMenu, \{ placement: Placement.BottomRight \}\)/);
  assert.match(settings, /@Builder pageMotionMenu\(\)[\s\S]*?ForEach\(PAGE_MOTIONS, \(motion: PageMotionInfo, index: number\) => \{/);
  assert.match(settings, /this\.savePageMotion\(index\)/);
});

test('reader curls a native snapshot, with a direction-aware hinge when a snapshot is unavailable', () => {
  assert.match(reader, /getComponentSnapshot\(\)\.getSync\('readerContent', \{ scale: 0.75 \}\)/);
  assert.match(reader, /ReaderPageCurl\(\{ snapshot: this.curlSnapshot, turnDirection:/);
  assert.match(reader, /centerX: this\.previousCenterX/);
  assert.doesNotMatch(reader, /centerX: '0%'/);
  assert.match(reader, /const start = pageTurnFrame\(this\.pageAnimation, direction, width, height, dragProgress\);/);
  assert.match(reader, /const end = pageTurnEnd\(this\.pageAnimation, direction, width(?:, [A-Za-z0-9_]+)?\);/);
  assert.match(reader, /this\.previousCenterX = start\.previousOriginX; this\.previousHingeOnRight = shadeStart\.hingeOnTrailingEdge;/);
  assert.match(reader, /this\.previousShade = shadeStart\.previousShade; this\.curlGutterShade = shadeStart\.gutterShade;/);
  assert.match(reader, /@Builder curlGutterShadow\(\)/);
  assert.match(reader, /if \(this\.pageAnimation === 'curl' && this\.previousShade > 0\) \{/);
  assert.match(reader, /\.linearGradient\(\{ angle: this\.previousHingeOnRight \? 270 : 90, colors: \[\['#d9000000', 0\.0\], \['#a6000000', 0\.25\], \['#40000000', 0\.6\], \['#00000000', 1\.0\]\] \}\)/);
  assert.match(reader, /else if \(this\.previousBlocks\.length && this\.pageAnimation === 'curl'\) \{\s*if \(this\.curlGutterShade > 0\) \{ this\.curlGutterShadow\(\) \}/);
  assert.match(reader, /this\.animationTimer = setTimeout\([\s\S]*?if \(this\.curlSnapshot\) \{ this\.releasePageCurl\(\); \}\s*\}, motion\.cleanupMs\)/);
  assert.doesNotMatch(reader, /pageAnimation === 'curl' \? -direction \* 88/);
  assert.match(reader, /this\.toast\(direction > 0 \? '已读到全书结尾' : '已经是全书开头'\)/);
});

test('interactive motion has mirrored direction and starts settling from the dragged frame', () => {
  assert.equal(pageTurnDragDirection('slide', -90, 15), 1);
  assert.equal(pageTurnDragDirection('slide', 90, 15), -1);
  assert.equal(pageTurnDragDirection('slide', 15, 90), 0);
  assert.equal(pageTurnFrame('slide', 1, 360, 640, 0.25).pageShift, 270);
  assert.equal(pageTurnFrame('cover', 1, 360, 640, 0.25).previousShift, -90);
  assert.equal(pageTurnFrame('cover', -1, 360, 640, 0.25).pageShift, -270);
  assert.match(reader, /List\(\{ scroller: this\.continuousList[\s\S]+?LazyForEach\(this\.continuousPages[\s\S]+?\.maintainVisibleContentPosition\(true\)/);
});

test('continuous reading adds adjacent pages without reloading the visible items and drops distant chapters', () => {
  const script = source('../entry/src/main/ets/service/ReaderScrollSource.ets').replace(/^import .*\n/, '').replaceAll('export class', 'class');
  const context = { DataOperationType: { RELOAD: 'reload', ADD: 'add', DELETE: 'delete' } };
  vm.runInNewContext(stripTypeScriptTypes(script + '\nglobalThis.data = new ReaderScrollSource();'), context);
  const data = context.data;
  const operations = [];
  data.registerDataChangeListener({ onDatasetChange: ([change]) => operations.push([change.type, change.index, change.count]) });
  const pages = (chapter) => [{ chapter, index: 0, key: chapter + ':0' }, { chapter, index: 1, key: chapter + ':1' }];
  data.reset(pages(2));
  const visible = data.getData(0);
  data.addChapter(1, pages(1), 2);
  data.addChapter(3, pages(3), 2);
  assert.equal(data.getData(data.position(2, 0)), visible);
  data.addChapter(3, pages(3), 2);
  data.addChapter(4, pages(4), 3);
  assert.equal(data.totalCount(), 6);
  assert.equal(data.position(1, 0), -1);
  assert.equal(data.getData(0), visible);
  assert.deepEqual(operations, [
    ['reload', undefined, undefined], ['add', 0, 2], ['add', 4, 2], ['add', 6, 2], ['delete', 0, 2]
  ]);
});

test('existing and new device scripts use the dedicated page animation page', () => {
  assert.match(readingPreferencesScript, /pageMotionEntry/);
  assert.match(readingPreferencesScript, /pageMotionPanel/);
  assert.match(readingPreferencesScript, /pageMotionConfirm/);
  assert.match(readingPreferencesScript, /pageAnimation_/);
  assert.match(readingPreferencesScript, /Wait-Counter '1 \/ 2'/);
  assert.doesNotMatch(readingPreferencesScript, /pageMotionToggle/);
  assert.match(bookSettingsScript, /id -eq 'pageMotionEntry'/);
  assert.match(bookSettingsScript, /pageMotionPanel/);
  assert.match(bookSettingsScript, /pageAnimation_cover/);
  assert.match(bookSettingsScript, /pageMotionConfirm/);
  assert.doesNotMatch(bookSettingsScript, /pageMotionToggle/);
  assert.match(pageAnimationScript, /pageMotionEntry/);
  assert.match(pageAnimationScript, /pageMotionPanel/);
  assert.match(pageAnimationScript, /pageAnimation_cover/);
  assert.match(pageAnimationScript, /pageAnimation_curl/);
  assert.match(pageAnimationScript, /pageMotionConfirm/);
  assert.match(pageAnimationScript, /Expect-Counter "\$\(\$startPage - 1\) \/ \$total"/);
  assert.match(pageAnimationScript, /Expect-Current '仿真'/);
  assert.match(pageAnimationScript, /Expect-Current '无动画'/);
});
