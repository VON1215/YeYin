import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const reader = readFileSync(new URL('../entry/src/main/ets/pages/Reader.ets', import.meta.url), 'utf8');
const icon=(name)=>readFileSync(new URL('../entry/src/main/resources/rawfile/icons/'+name+'.svg', import.meta.url), 'utf8');
test('only upper-right bookmark preserves original Lucide outline and gets a small vertical elongation, unchanged width and touch geometry', () => {
  const flag = reader.split('\n').find(line => line.includes(".id('pageBookmarkFlag')"));
  assert.ok(flag);
  assert.match(flag, /name: 'bookmark-page', iconSize: 20/);
  assert.match(flag, /width\(28\)\.height\(READER_HEADER_BASE_HEIGHT\)\.responseRegion\(\{ x: -8, y: 0, width: READER_OVERLAY_TOUCH, height: READER_OVERLAY_TOUCH \}\)/);
  assert.match(flag, /onClick\(\(\) => this\.bookmark\(\)\)/);
  assert.match(reader, /name: 'bookmark', iconSize: 18/);
  assert.equal((reader.match(/name: 'bookmark-page'/g)||[]).length,1);
  for (const suffix of ['', '-light']) {
    const svg=icon('bookmark-page'+suffix),original=icon('bookmark'+suffix);
    assert.match(svg, /@license lucide-static v1.94.0 - ISC/);
    assert.match(svg, /viewBox="0 0 24 24"/);
    for(const property of ['stroke','stroke-width','stroke-linecap','stroke-linejoin']){
      const re=new RegExp(property+'="([^"]+)"');assert.equal(svg.match(re)[1],original.match(re)[1]);
    }
    assert.equal(svg.match(/<path d="([^"]+)"/)[1],original.match(/<path d="([^"]+)"/)[1]);
    assert.match(svg,/transform="translate\(0 -1.44\) scale\(1 1.12\)"/);
    assert.doesNotMatch(original,/transform=/);
    assert.ok(18*(1.12-1)*20/24>1.5 && 18*(1.12-1)*20/24<2.0);
  }
});
