import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { performance } from 'node:perf_hooks';
import {
  EPUB_TOC_MAX_NODES,
  EpubTocEntry,
  EpubTocNode,
  flattenEpubTocCandidate,
  tocPageStarts,
  visibleEpubToc,
} from '../entry/src/main/ets/model/EpubToc.ts';

const reader = readFileSync('entry/src/main/ets/pages/Reader.ets', 'utf8').replace(/\r\n/g, '\n');
const resolveRootHref = (href) => '/r/' + href.split('#')[0];

function sourceSlice(source, start, end) {
  const from = source.indexOf(start);
  const to = source.indexOf(end, from);
  assert.ok(from >= 0 && to > from, 'missing source range: ' + start + ' .. ' + end);
  return source.slice(from, to);
}

function leaf(id, title, chapter) {
  const node = new EpubTocNode();
  node.id = id;
  node.title = title;
  node.href = 'c' + chapter + '.xhtml';
  return node;
}

function sparseCandidate(count) {
  const nodes = [];
  for (let chapter = 0; chapter < count; chapter += 2) {
    nodes.push(leaf('e' + chapter, 'Explicit ' + chapter, chapter));
  }
  return {
    nodes,
    paths: Array.from({ length: count }, (_, index) => '/r/c' + index + '.xhtml'),
    titles: Array.from({ length: count }, (_, index) => 'Chapter ' + index),
  };
}

function nestedCandidate(blocks, span) {
  const nodes = [];
  const count = blocks * span;
  for (let block = 0; block < blocks; block++) {
    const start = block * span;
    const group = new EpubTocNode();
    group.id = 'g' + block;
    group.title = 'Group ' + block;
    group.href = 'c' + start + '.xhtml';
    group.children = [
      leaf('g' + block + '-start', 'Explicit ' + start, start),
      leaf('g' + block + '-end', 'Explicit ' + (start + span - 1), start + span - 1),
    ];
    nodes.push(group);
  }
  return {
    nodes,
    paths: Array.from({ length: count }, (_, index) => '/r/c' + index + '.xhtml'),
    titles: Array.from({ length: count }, (_, index) => 'Chapter ' + index),
  };
}

function medianFlattenMs(candidate, runs = 7) {
  const times = [];
  for (let run = 0; run < runs; run++) {
    const started = performance.now();
    const rows = flattenEpubTocCandidate(candidate.nodes, resolveRootHref, candidate.paths, candidate.titles);
    times.push(performance.now() - started);
    assert.ok(rows, 'large synthetic TOC must not fall back to null');
  }
  times.sort((a, b) => a - b);
  return times[runs >> 1];
}

test('N87 tocPageStarts matches the previous per-row page-offset sum without mutating counts', () => {
  const samples = [
    [],
    [0],
    [0, 0, 0],
    [3],
    [0, 3, 0, 2],
    [1, 1, 1, 1, 1],
    [12, 0, 0, 7, 31, 0, 2],
  ];
  for (const counts of samples) {
    const before = counts.slice();
    const starts = tocPageStarts(counts);
    assert.equal(starts.length, counts.length);
    assert.deepEqual(counts, before, 'prefix build must not mutate chapter counts');
    let running = 0;
    for (let chapter = 0; chapter < counts.length; chapter++) {
      const oldOffset = counts.slice(0, chapter).reduce((sum, value) => sum + value, 0);
      assert.equal(starts[chapter], oldOffset, 'page offset differs at chapter ' + chapter);
      running += counts[chapter];
    }
    assert.ok(starts.every((value) => Number.isInteger(value) && value >= 0));
  }
});

test('N87 flat TOC with 2500 omitted middle chapters stays spine-ordered and reaches the node limit', () => {
  const count = 5000;
  const candidate = sparseCandidate(count);
  const rows = flattenEpubTocCandidate(candidate.nodes, resolveRootHref, candidate.paths, candidate.titles);
  assert.ok(rows);
  assert.equal(rows.length, EPUB_TOC_MAX_NODES);
  assert.deepEqual(rows.map((row) => row.chapter), Array.from({ length: count }, (_, index) => index));
  for (let chapter = 0; chapter < count; chapter++) {
    assert.equal(rows[chapter].title, chapter % 2 === 0 ? 'Explicit ' + chapter : 'Chapter ' + chapter);
    assert.equal(rows[chapter].depth, 0);
    assert.equal(rows[chapter].group, false);
  }
  assert.equal(new Set(rows.map((row) => row.id)).size, rows.length, 'row ids must stay unique');
});

test('N87 grouped partial TOC inserts omitted chapters inside the tightest group in order', () => {
  const blocks = 90;
  const span = 50;
  const candidate = nestedCandidate(blocks, span);
  const rows = flattenEpubTocCandidate(candidate.nodes, resolveRootHref, candidate.paths, candidate.titles);
  assert.ok(rows);
  assert.equal(rows.length, blocks * (span + 1)); // one group header + 50 children per block
  let cursor = 0;
  for (let block = 0; block < blocks; block++) {
    const start = block * span;
    const group = rows[cursor++];
    assert.equal(group.group, true);
    assert.equal(group.depth, 0);
    assert.equal(group.title, 'Group ' + block);
    assert.equal(group.chapter, start);
    assert.equal(group.childCount, span);
    for (let offset = 0; offset < span; offset++) {
      const row = rows[cursor++];
      const chapter = start + offset;
      const listed = offset === 0 || offset === span - 1;
      assert.equal(row.group, false);
      assert.equal(row.depth, 1);
      assert.equal(row.chapter, chapter);
      assert.equal(row.title, listed ? 'Explicit ' + chapter : 'Chapter ' + chapter);
    }
  }
  assert.equal(cursor, rows.length);
  assert.equal(new Set(rows.map((row) => row.id)).size, rows.length);
});

test('N87 unordered TOC fallback keeps previous first-greater insertion semantics and all chapters', () => {
  // Root chapters arrive as 4, 1, 3: there is no increasing span/order to
  // binary-search, so the linear compatibility path must insert 0 and 2 in the
  // same places as before (before the first sibling whose firstChapter is greater).
  const root = sparseCandidate(1);
  root.nodes = [
    leaf('c4', 'Four', 4),
    leaf('c1', 'One', 1),
    leaf('c3', 'Three', 3),
  ];
  root.paths = [0, 1, 2, 3, 4].map((chapter) => '/r/c' + chapter + '.xhtml');
  root.titles = [0, 1, 2, 3, 4].map((chapter) => 'Chapter ' + chapter);
  const rows = flattenEpubTocCandidate(root.nodes, resolveRootHref, root.paths, root.titles);
  assert.ok(rows);
  assert.deepEqual(rows.map((row) => row.chapter), [0, 2, 4, 1, 3]);

  // A group whose children are out of order also takes the fallback insertion
  // path inside its children; an overlapping root leaf makes the root fallback
  // too.  Neither path may drop the group's omitted middle chapter (2).
  const unordered = nestedCandidate(1, 4);
  unordered.nodes[0].children = [
    leaf('g0-late', 'Late', 3),
    leaf('g0-early', 'Early', 1),
  ];
  unordered.nodes.push(leaf('root-one', 'Root one', 1));
  unordered.titles = [0, 1, 2, 3].map((chapter) => 'Chapter ' + chapter);
  const mixed = flattenEpubTocCandidate(unordered.nodes, resolveRootHref, unordered.paths, unordered.titles);
  assert.ok(mixed);
  // Root order is [group span 0..3, root chapter 1] (last spans decrease), so
  // the linear fallback chooses the group for missing chapter 2; its children
  // [3, 1] are unsorted too, so the replacement leaf goes before 3.
  assert.deepEqual(mixed.map((row) => row.chapter), [0, 2, 3, 1, 1]);
  assert.equal(mixed[0].group, true);
  assert.equal(mixed[0].childCount, 3);
  assert.deepEqual(mixed.slice(1, 4).map((row) => row.depth), [1, 1, 1]);
});

test('N87 visibleEpubToc keeps row identity for the refreshToc equality fast path', () => {
  const entries = [];
  for (const [id, chapter, depth, group] of [
    ['g', 0, 0, true],
    ['c1', 1, 1, false],
    ['c2', 2, 1, false],
  ]) {
    const entry = new EpubTocEntry();
    entry.id = id;
    entry.title = id;
    entry.chapter = chapter;
    entry.depth = depth;
    entry.group = group;
    entries.push(entry);
  }
  const expanded = visibleEpubToc(entries, []);
  assert.equal(expanded.length, 3);
  assert.ok(expanded.every((entry, index) => entry === entries[index]), 'unchanged rows must keep object identity');
  assert.deepEqual(visibleEpubToc(entries, ['g']).map((entry) => entry.id), ['g']);
  assert.deepEqual(visibleEpubToc(entries, ['missing']).map((entry) => entry.id), ['g', 'c1', 'c2']);
});

test('N87 large partial TOC flatten is sub-quadratic on the 4500-chapter regression shape', () => {
  const candidate = nestedCandidate(90, 50);
  flattenEpubTocCandidate(candidate.nodes, resolveRootHref, candidate.paths, candidate.titles); // warm-up/JIT
  const medianMs = medianFlattenMs(candidate);
  assert.ok(medianMs < 25, '4500-chapter grouped partial TOC flatten took ' + medianMs.toFixed(2) + 'ms (expected <25ms)');
});

test('N87 Reader wires the directory pause, lazy tab cache, cached rows and O(1) page labels', () => {
  assert.match(reader, /import \{[^}]*tocPageStarts[^}]*\} from '\.\.\/model\/EpubToc';/);
  assert.ok(reader.includes('private backgroundPaused(): boolean {'));
  assert.ok(reader.includes('return !this.pageVisible || this.loading || this.drawer || Date.now() - this.lastInteraction < 700;'));

  const buildChapter = sourceSlice(reader, 'private async buildChapter(', 'private async open(');
  assert.ok(
    buildChapter.includes('while (background && index !== this.requestedChapter && this.backgroundPaused() && layout === this.layoutGeneration)'),
    'background pagination must yield while the directory overlay or recent interaction is active',
  );
  const countAll = sourceSlice(reader, 'private async countAll(', 'private persistCounts(');
  assert.ok(countAll.includes('while (this.backgroundPaused() && layout === this.layoutGeneration)'));
  assert.ok(!countAll.includes('const paused ='), 'countAll must re-evaluate the pause condition while waiting');

  const directory = sourceSlice(reader, 'private refreshToc(): void', 'private tocGroupExpanded(');
  assert.ok(directory.includes('if (this.tocDirty) {'));
  assert.ok(directory.includes('this.tocEntries = this.currentTocEntries();'));
  assert.ok(directory.includes('if (!this.sameTocRows(this.tocVisible, rows)) {'));
  assert.ok(directory.includes('this.tocSource.replace(rows);'));
  assert.ok(directory.includes('visibleEpubToc(this.tocEntries, this.tocCollapsed)'));
  assert.ok(!directory.includes('toggleCollapsedToc') && !directory.includes('this.tocCollapsed ='));

  const tocInitial = sourceSlice(reader, 'private tocInitialIndex(): number', 'private tocPageLabel(');
  assert.ok(tocInitial.includes('this.tocVisible[index].chapter === this.book.chapter'));
  assert.ok(!tocInitial.includes('currentTocEntries') && !tocInitial.includes('visibleEpubToc'));

  const pageLabel = sourceSlice(reader, 'private tocPageLabel(chapter: number): string', 'private backgroundPaused(');
  assert.ok(pageLabel.includes('this.tocPagePrefix[chapter]'));
  assert.ok(pageLabel.includes('return String(offset + 1);'));
  assert.ok(!pageLabel.includes('.slice(') && !pageLabel.includes('.reduce('), 'per-row page offset must be O(1)');

  assert.ok(reader.includes('this.tocPagePrefix = tocPageStarts(this.counts);'));
  assert.ok(reader.includes('this.tocDirty = true;'));
  assert.ok(reader.includes('.cachedCount(1).layoutWeight(1)'), 'directory Swiper must not eagerly build three tabs');
  const list = sourceSlice(reader, 'List({ initialIndex: this.tocInitialIndex(), scroller: this.directoryScrollers[0] })', '.cachedCount(1).layoutWeight(1)');
  assert.ok(list.includes('LazyForEach(this.tocSource'), 'directory rows must remain lazy');
});
