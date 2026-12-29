import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as typography from '../entry/src/main/ets/model/ReaderTypography.ts';
test('preset icons have increasing line gaps, all remaining within the visible circle',()=>{
  const gaps=[0,1,2].map(index=>typography.readerPresetIconLineSpace?.(index));
  assert.ok(gaps.every(Number.isFinite));assert.ok(gaps[0]<gaps[1]&&gaps[1]<gaps[2]); assert.deepEqual(gaps,[3,4,5]);
  for(let i=0;i<3;i++){const n=typography.READER_STYLE_PRESET_LINES[i].length;assert.ok(n*typography.READER_STYLE_PRESET_LINE_HEIGHT+(n-1)*gaps[i]<=typography.READER_STYLE_PRESET_SIZE-8);}
  const reader=readFileSync(new URL('../entry/src/main/ets/pages/Reader.ets',import.meta.url),'utf8');assert.match(reader,/Column\(\{ space: readerPresetIconLineSpace\(index\) \}\)/);
});
