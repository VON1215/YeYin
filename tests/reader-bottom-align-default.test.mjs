import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  READER_BOTTOM_ALIGN_REVISION,
  resolveReaderBottomAlignPreference,
} from '../entry/src/main/ets/model/ReaderBottomAlign.ts';

test('N97 fresh and legacy installations enable bottom alignment once', () => {
  assert.equal(READER_BOTTOM_ALIGN_REVISION, 2);
  const fresh = resolveReaderBottomAlignPreference(0, false, false);
  assert.equal(fresh.enabled, true);
  assert.equal(fresh.needsSave, true);
  assert.equal(fresh.revision, 2);
  const oldFalse = resolveReaderBottomAlignPreference(0, true, false);
  assert.equal(oldFalse.enabled, true, 'old default false is migrated');
  assert.equal(oldFalse.needsSave, true);
  const currentFalse = resolveReaderBottomAlignPreference(1, true, false);
  assert.equal(currentFalse.enabled, true, 'N97 removes the toggle so a saved off choice is overridden');
  assert.equal(currentFalse.needsSave, true);
  assert.equal(currentFalse.revision, 2);
});

test('N97 bottom alignment stays on for every stored preference', () => {
  for (const revision of [0, 1, 2, 3]) {
    for (const has of [false, true]) {
      for (const saved of [false, true]) {
        const result = resolveReaderBottomAlignPreference(revision, has, saved);
        assert.equal(result.enabled, true, `revision=${revision} has=${has} saved=${saved}`);
        assert.ok(result.revision >= 2, `revision=${revision} has=${has} saved=${saved}`);
      }
    }
  }
});

test('N97 current on choice and missing record normalize safely', () => {
  assert.deepEqual({ ...resolveReaderBottomAlignPreference(2, true, true) }, { enabled: true, revision: 2, needsSave: false });
  const missing = resolveReaderBottomAlignPreference(2, false, false);
  assert.equal(missing.enabled, true);
  assert.equal(missing.needsSave, true);
  const invalid = resolveReaderBottomAlignPreference(Number.NaN, true, false);
  assert.equal(invalid.enabled, true);
  assert.equal(invalid.needsSave, true);
  assert.equal(invalid.revision, 2);
});

test('N97 defaults and preference wiring always keep bottom alignment enabled', () => {
  const root = new URL('../', import.meta.url);
  const read = (path) => readFileSync(new URL(path, root), 'utf8');
  const books = read('entry/src/main/ets/model/Books.ets');
  const reader = read('entry/src/main/ets/pages/Reader.ets');
  const library = read('entry/src/main/ets/service/Library.ets');
  assert.match(books, /bottomAlign: boolean = true;/);
  assert.match(reader, /@State bottomAlign: boolean = true;/);
  assert.match(library, /resolveReaderBottomAlignPreference\(bottomAlignRevision/);
  assert.match(library, /put\('readerBottomAlignRevision'/);
  assert.match(library, /await Library\.pref\.flush\(\)/);
  assert.match(reader, /this\.bottomAlign = true;/);
  assert.ok(!reader.includes('文字底部对齐'), 'N97 removes the bottom-alignment toggle row');
  assert.ok(!reader.includes('readingBottomAlign'), 'N97 removes the bottom-alignment toggle id');
});
