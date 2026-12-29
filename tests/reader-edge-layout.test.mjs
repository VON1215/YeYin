import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  READER_EDGE_DEFAULT_MARGIN, READER_EDGE_LAYOUT_REVISION, READER_EDGE_MAX_MARGIN,
  READER_HEADER_BASE_HEIGHT, READER_FOOTER_BASE_HEIGHT, resolveReaderEdgePreferences
} from '../entry/src/main/ets/model/ReaderEdgeLayout.ts';

test('edge layout moves header up and footer down with nonzero default margins', () => {
  assert.equal(READER_EDGE_DEFAULT_MARGIN, 2);
  assert.equal(READER_EDGE_LAYOUT_REVISION, 1);
  const oldHeaderCenter = 40 / 2;
  const newHeaderCenter = READER_HEADER_BASE_HEIGHT / 2 + READER_EDGE_DEFAULT_MARGIN;
  const oldFooterCenterFromBottom = 32 / 2;
  const newFooterCenterFromBottom = READER_FOOTER_BASE_HEIGHT / 2 + READER_EDGE_DEFAULT_MARGIN;
  assert.ok(newHeaderCenter < oldHeaderCenter);
  assert.ok(newFooterCenterFromBottom < oldFooterCenterFromBottom);
  assert.ok(newHeaderCenter + newFooterCenterFromBottom > 0);
});

test('fresh and old zero defaults migrate to the new nonzero margins', () => {
  const fresh = resolveReaderEdgePreferences(0, null, null);
  assert.deepEqual({ ...fresh }, { headerMargin: 2, footerMargin: 2, revision: 1, needsSave: true });
  const oldZero = resolveReaderEdgePreferences(0, 0, 0);
  assert.deepEqual({ ...oldZero }, { headerMargin: 2, footerMargin: 2, revision: 1, needsSave: true });
  assert.equal(oldZero.headerMargin, READER_EDGE_DEFAULT_MARGIN);
  assert.equal(oldZero.footerMargin, READER_EDGE_DEFAULT_MARGIN);
});

test('legacy deliberate nonzero margins are retained independently and clamped', () => {
  const chosen = resolveReaderEdgePreferences(0, 8, 34);
  assert.deepEqual({ ...chosen }, { headerMargin: 8, footerMargin: 34, revision: 1, needsSave: true });
  const clamped = resolveReaderEdgePreferences(0, 88, 74);
  assert.deepEqual({ ...clamped }, { headerMargin: READER_EDGE_MAX_MARGIN, footerMargin: READER_EDGE_MAX_MARGIN, revision: 1, needsSave: true });
});

test('migration is idempotent and never overrides later manual values including zero', () => {
  const settled = resolveReaderEdgePreferences(1, 2, 2);
  assert.equal(settled.needsSave, false);
  const manualZero = resolveReaderEdgePreferences(1, 0, 0);
  assert.deepEqual({ ...manualZero }, { headerMargin: 0, footerMargin: 0, revision: 1, needsSave: false });
  const manualEdges = resolveReaderEdgePreferences(1, 0, 60);
  assert.deepEqual({ ...manualEdges }, { headerMargin: 0, footerMargin: 60, revision: 1, needsSave: false });
  const reparsed = resolveReaderEdgePreferences(manualZero.revision, manualZero.headerMargin, manualZero.footerMargin);
  assert.deepEqual({ ...reparsed }, { headerMargin: 0, footerMargin: 0, revision: 1, needsSave: false });
});

test('invalid stored values are sanitized without discarding a current revision choice', () => {
  assert.deepEqual({ ...resolveReaderEdgePreferences(1, NaN, -4) }, { headerMargin: 2, footerMargin: 0, revision: 1, needsSave: true });
  assert.deepEqual({ ...resolveReaderEdgePreferences(1, null, 62) }, { headerMargin: 2, footerMargin: 60, revision: 1, needsSave: true });
  assert.deepEqual({ ...resolveReaderEdgePreferences(2, 4, 6) }, { headerMargin: 4, footerMargin: 6, revision: 2, needsSave: false });
});
