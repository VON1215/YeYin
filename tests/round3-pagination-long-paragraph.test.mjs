import {test} from 'node:test';
import assert from 'node:assert/strict';
import {paginate} from '../entry/src/main/ets/service/Pagination.ts';

const equal = (text, _indent, _heading, room) => ({
  height: text.length, lineCount: text.length,
  ...(room !== undefined && text.length > room ? {fitHint: Math.max(0, Math.floor(room))} : {})
});

test('long simple native-hint path shapes bounded prefixes, not the rest of the book on every page', async () => {
  const text = 'a'.repeat(300000);
  let chars = 0, longest = 0;
  const pages = await paginate([text], 500, 0, (s, ...args) => {
    chars += s.length;
    longest = Math.max(longest, s.length);
    return equal(s, ...args);
  }, async () => {});
  assert.equal(pages.length, 600);
  assert.ok(longest <= 4096, 'native single probe must be bounded for this fixture');
  assert.ok(chars < 2500000, 'avoid quadratic re-shaping of the same remainder');
  for (let i = 0; i < pages.length; i++) {
    const page = pages[i];
    assert.equal(page.height, 500);
    assert.equal(page.blocks.length, 1);
    assert.equal(page.blocks[0].start, i * 500);
    assert.equal(page.blocks[0].end, (i + 1) * 500);
  }
  assert.equal(pages.flatMap(p => p.blocks.map(b => b.text)).join(''), text);
});

function variableMeasure(text, indent, _heading, room, mode = 'exact') {
  let lines = 1, used = indent ? 4 : 0;
  let end = 0;
  const lineEnds = [];
  for (const character of text) {
    const width = character === 'b' || character.charCodeAt(0) > 255 ? 3 : character === 'x' ? 2 : 1;
    if (used + width > 39) {
      lineEnds.push(end);
      lines++;
      used = 0;
    }
    used += width;
    end += character.length;
  }
  lineEnds.push(end);
  const result = {height: lines * 24, lineCount: lines};
  if (room !== undefined && result.height > room && mode !== 'none') {
    const line = Math.max(0, Math.floor(room / 24));
    const exact = line ? lineEnds[Math.min(line, lineEnds.length) - 1] : 0;
    result.fitHint = mode === 'approximate' ? Math.max(0, exact - 3)
      : mode === 'invalid' ? text.length + 99999 : exact;
  }
  return result;
}

test('bounded and legacy full-remainder searches produce identical variable-width page geometry and punctuation', async () => {
  const long = 'a bx.\u7532\u4e59\uff08\u4e2d\uff09?xyz'.repeat(1700);
  const paragraphs = ['Header', long, 'Tail'];
  const legacy = await paginate(paragraphs, 312, 4,
    (...a) => variableMeasure(...a, 'none'), async () => {});
  for (const mode of ['exact', 'approximate', 'invalid']) {
    const actual = await paginate(paragraphs, 312, 4,
      (...a) => variableMeasure(...a, mode), async () => {});
    assert.deepEqual(actual, legacy);
    assert.equal(actual.flatMap(p => p.blocks).filter(b => b.paragraph === 1).map(b => b.text).join(''), long);
  }
});

test('exponential prefix expansion retains large fitting viewports and a completely fitting remainder', async () => {
  for (const available of [2600, 5500, 30000]) {
    const text = '\u7532a'.repeat(6500);
    const full = await paginate([text], available, 0, s => ({height:s.length, lineCount:s.length}), async () => {});
    const optimized = await paginate([text], available, 0, equal, async () => {});
    assert.deepEqual(optimized, full);
  }
});

test('complex surrogate/combining text and long heading use the original full measurement', async () => {
  const complex = ('a\uD83D\uDE00e\u0301\u05D0').repeat(1100);
  const heading = '\u7ae0'.repeat(6000);
  for (const [p, headingIndex] of [[complex, -1], [heading, 0]]) {
    const probes = [];
    const layout = await paginate([p], 500, 0, (s, ...args) => {
      probes.push(s.length);
      return equal(s, ...args);
    }, async () => {}, headingIndex, 23);
    assert.equal(probes[0], p.length, 'full first probe retained');
    // Source text and Unicode boundaries remain exact.
    const blocks = layout.flatMap(page => page.blocks);
    assert.equal(blocks.map(b => b.text).join(''), p);
    assert.ok(blocks.every(b => !/^[\uDC00-\uDFFF]|[\uD800-\uDBFF]$/.test(b.text)));
  }
});


test('a clipped probe overflowing by only one line falls back to the full remainder', async () => {
  let observedFull = false;
  const text = 'a'.repeat(8000);
  const measure = (value, _indent, _heading, room) => {
    const lines = Math.ceil(value.length / 2000);
    if (value.length === text.length) observedFull = true;
    return {height: lines * 24, lineCount: lines,
      ...(room !== undefined && lines * 24 > room ? {fitHint: Math.floor(room / 24) * 2000} : {})};
  };
  const pages = await paginate([text], 24, 0, measure, async () => {});
  assert.equal(observedFull, true);
  assert.equal(pages.length, 4);
  assert.equal(pages.flatMap(p => p.blocks.map(b => b.text)).join(''), text);
});
