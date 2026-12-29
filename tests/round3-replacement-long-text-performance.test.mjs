import {test} from 'node:test';
import assert from 'node:assert/strict';
import {replaceText} from '../entry/src/main/ets/service/Replacements.ts';

// Former implementation, intentionally only used for small inputs where the
// argument-spread limit cannot mask semantic differences.
function reference(source, rules) {
  let text = source;
  let anchors = Array.from({length: source.length + 1}, (_, index) => index);
  for (const rule of rules) {
    if (!rule.from || rule.from.length > 200 || rule.to.length > 200) continue;
    const pieces = [], mapped = [];
    let position = 0, found = text.indexOf(rule.from);
    while (found >= 0) {
      pieces.push(text.substring(position, found));
      mapped.push(...anchors.slice(position, found));
      pieces.push(rule.to);
      const start = anchors[found], end = anchors[found + rule.from.length];
      for (let i = 0; i < rule.to.length; i++) mapped.push(start + (end - start) * i / rule.to.length);
      position = found + rule.from.length;
      found = text.indexOf(rule.from, position);
    }
    pieces.push(text.substring(position));
    mapped.push(...anchors.slice(position));
    text = pieces.join('');
    anchors = mapped;
  }
  return {text, anchors};
}

test('long source with 500 non-matching rules retains all UTF-16 anchors', () => {
  const source = 'a'.repeat(180000) + '\u7532\uD83D\uDE00';
  const rules = Array.from({length: 500}, (_, i) => ({from: 'missing' + i, to: 'unused'}));
  const result = replaceText(source, rules);
  assert.equal(result.text, source);
  assert.equal(result.anchors.length, source.length + 1);
  assert.ok(result.anchors.every((anchor, index) => anchor === index));
});

test('long unmatched prefix and tail survive sequential expansion and deletion rules', () => {
  const prefix = 'x'.repeat(140000), suffix = 'y'.repeat(160000);
  const source = prefix + '\u7532\uD83D\uDE00\u4e59' + suffix;
  const rules = [
    {from: '\u7532\uD83D\uDE00', to: '\u7532'},
    {from: '\u7532\u4e59', to: '\uD83D\uDE00\u7ec8'},
    {from: '\u7ec8', to: ''},
    {from: 'unused', to: 'value'}
  ];
  const result = replaceText(source, rules);
  const point = prefix.length;
  assert.equal(result.text, prefix + '\uD83D\uDE00' + suffix);
  assert.equal(result.anchors.length, result.text.length + 1);
  assert.equal(result.anchors[point], point);
  assert.equal(result.anchors[point + 1], point + 4 / 3);
  assert.equal(result.anchors[point + 2], point + 4);
  assert.equal(result.anchors.at(-1), source.length);
  assert.ok(result.anchors.slice(0, point).every((anchor, i) => anchor === i));
  assert.ok(result.anchors.slice(point + 2).every((anchor, i) => anchor === point + 4 + i));
});

test('optimized replacements exactly match the sequential legacy anchor algorithm', () => {
  const rules = [
    {from: '', to: 'x'}, {from: 'unused', to: ''}, {from: 'ab', to: 'bba'},
    {from: 'a', to: ''}, {from: 'b', to: '\u7532\uD83D\uDE00'},
    {from: '\uD83D\uDE00\u7532', to: 'x'}, {from: '\u7532', to: 'q'},
    {from: 'q', to: 'q'}, {from: 'x', to: 'qqqq'}
  ];
  const alphabet = ['a', 'b', 'x', '\u7532', '\uD83D\uDE00'];
  for (let n = 0; n < 250; n++) {
    let seed = n + 1, source = '';
    for (let k = 0; k < 20; k++) {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      source += alphabet[seed % alphabet.length];
    }
    // Rotate the order to check matches introduced by earlier rules.
    const ordered = rules.slice(n % rules.length).concat(rules.slice(0, n % rules.length));
    const expected = reference(source, ordered);
    const actual = replaceText(source, ordered);
    assert.equal(actual.text, expected.text);
    assert.deepEqual(actual.anchors, expected.anchors);
  }
});
