import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { searchSuggestionTerms } from '../entry/src/main/ets/service/SearchSuggestions.ts';

test('search suggestions prefer analyzed names that occur on the current page', () => {
  const page = '清晨，林晚和周伯走进书店。书店里很安静，林晚拿起一本书。';
  assert.deepEqual(searchSuggestionTerms(['林晚', '周伯', '未出场的名字'], page, 10), ['林晚', '周伯', '书店']);
  assert.deepEqual(searchSuggestionTerms(['未出场的名字'], page, 10), ['林晚', '书店']);
});

test('search suggestions ignore generic roles and terms not present on this page', () => {
  assert.deepEqual(
    searchSuggestionTerms(['  林晚  ', '正文', '默认', '默认角色', '旁白', '未知', '未知角色', '其他', '其它', '林晚', '一个明显超过十八个字符长度并且不能当做搜索词的角色名称'], '林晚在晨光里读书。', 10),
    ['林晚'],
  );
});

test('search suggestions extract quoted titles, likely names and repeated phrases from page text', () => {
  const page = '周伯把《山风与书页》放在窗边。清晨的风很轻，周伯说：“读一读清晨的山风吧。”';
  const terms = searchSuggestionTerms([], page, 10);
  for (const term of ['山风与书页', '周伯', '清晨']) { assert.ok(terms.includes(term), term); }
  assert.ok(terms.length <= 10);
  assert.deepEqual(searchSuggestionTerms([], '只有一句话。', 10), []);
  assert.deepEqual(searchSuggestionTerms([], page, 0), []);
});

test('book search panel is wired to warm reference styling and interactive suggestion chips', () => {
  const root = fileURLToPath(new URL('../entry/src/main/ets/', import.meta.url));
  const reader = readFileSync(root + 'pages/Reader.ets', 'utf8');
  for (const id of ['bookSearchBack', 'bookSearchQuery', 'bookSearchClear', 'bookSearchSubmit', 'bookSearchSuggestTitle', 'bookSearchSuggestion_', 'bookSearchStatus']) {
    assert.ok(reader.includes(id), id);
  }
  assert.ok(reader.includes("'搜索全文中的句子、章节、角色名'"), 'reference placeholder');
  assert.ok(reader.includes("placeholderColor(this.searchMutedColor())"));
  assert.ok(reader.includes("backgroundColor(this.searchFieldColor()).borderRadius(25)"));
  assert.ok(reader.includes("searchSuggestionTerms(names, pageText, 10)"));
  assert.ok(reader.includes("this.blocks.map((block: PageBlock): string => block.text).join('\\n')"), 'suggestions are derived from the current page blocks');
  assert.ok(reader.includes('const changed: boolean = value !== this.searchQuery;'), 'programmatic suggestion queries are not cancelled');
  assert.ok(reader.includes("this.searchQuery = term; this.searchBook();"));
  assert.ok(reader.includes("requestFocus('bookSearchQuery')"));
  assert.ok(reader.includes('.defaultFocus(true)'), 'search field should take focus when the sheet opens');
  assert.ok(reader.includes('placeholderFont({ size: 14 })'), 'placeholder should fit the full hint');
  assert.ok(reader.includes("maskColor: '#66000000'"));
  // N147: the search sheet layer is transparent and the panel itself is an
  // inset rounded card painted with the warm search surface.
  const searchSheet = reader.slice(reader.indexOf('bindSheet($$this.showSearch'), reader.indexOf('bindSheet($$this.showSearch') + 520);
  assert.ok(searchSheet.includes('backgroundColor: Color.Transparent'), 'search sheet layer must be transparent around the floating card');
  const searchPanel = reader.slice(reader.indexOf('@Builder searchPanel()'), reader.indexOf('@Builder selectionMenu()'));
  assert.ok(searchPanel.includes('.backgroundColor(this.searchSurfaceColor()).borderRadius(READER_FLOATING_SHEET_RADIUS)'), 'search card keeps the warm search surface');
  assert.ok(searchPanel.includes('READER_FLOATING_SHEET_SIDE'), 'search card floats with the shared side inset');
  assert.ok(reader.includes("accessibilityText('关闭书内搜索')"));
  assert.ok(reader.includes("accessibilityText('清空检索关键词')"));
  const regression = readFileSync(fileURLToPath(new URL('./SearchRegression.ps1', import.meta.url)), 'utf8');
  assert.ok(regression.includes("bookSearchResult_0_"), 'existing exact-jump regression is still present');
  assert.ok(regression.includes("Where-Object id -eq bookSearchClear"), 'old clear step is conditional now');
});
