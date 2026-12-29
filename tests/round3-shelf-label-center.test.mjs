import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const source = readFileSync(new URL('../entry/src/main/ets/pages/Settings.ets', import.meta.url), 'utf8');
test('shelf mode label sits centered above its diagram with full-card selected semantics', () => {
  const start = source.indexOf('@Builder shelfModeCard(');
  const end = source.indexOf('@Builder shelfStylePicker(', start);
  const card = source.slice(start, end);
  assert.ok(start >= 0 && end > start);
  const previewAt = card.indexOf('this.shelfModePreview(mode.id)');
  const labelAt = card.indexOf('Text(this.t(mode.label))');
  assert.ok(labelAt >= 0 && previewAt > labelAt);
  assert.match(card, /Text\(this\.t\(mode\.label\)\)[^\n]*\.width\('100%'\)\.textAlign\(TextAlign\.Center\)/);
  assert.match(card, /accessibilitySelected\(this.shelfDraft === mode.id\)/);
  assert.doesNotMatch(card, /name: 'check'/);
  assert.match(card, /this\.shelfModePreview\(mode\.id\) \}\.width\('100%'\)\.height\(SHELF_MODE_PREVIEW_HEIGHT\)/);
  assert.match(card, /\.id\('shelfModeCard_' \+ mode\.id\)/);
  assert.match(card, /onClick\(\(\) => \{ this\.shelfDraft = mode\.id; \}\)/);
});
