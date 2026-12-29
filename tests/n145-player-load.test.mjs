import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  PLAYER_CHAPTER_CACHE_LIMIT,
  PlayerChapterCache,
  playerChapterCacheKey,
  pickPlayerBook,
  parsePlayerSpeechAnchor,
} from '../entry/src/main/ets/service/PlayerLoad.ts';

const root = new URL('../entry/src/main/ets/', import.meta.url);
const player = readFileSync(new URL('pages/Player.ets', root), 'utf8').replace(/\r\n/g, '\n');

function between(source, from, to) {
  const start = source.indexOf(from);
  assert.ok(start >= 0, `missing marker: ${from}`);
  const end = source.indexOf(to, start + from.length);
  assert.ok(end > start, `missing end marker ${to} after ${from}`);
  return source.slice(start, end);
}

const aChapter = [{ start: 0, end: 200, title: '第一章 清晨' }];
const aBook = (id, chapters = aChapter) => ({ id, chapters });
const aSentence = (index, text) => ({ index, paragraph: 0, start: index, end: index + 1, text });

test('N145: chapter cache keys separate every input that can change rendered sentences', () => {
  const base = playerChapterCacheKey('b1', 'fp1', 3, 1, 0, 120, '第一章', false);
  assert.equal(base, playerChapterCacheKey('b1', 'fp1', 3, 1, 0, 120, '第一章', false));
  const variants = [
    ['b2', 'fp1', 3, 1, 0, 120, '第一章', false],
    ['b1', 'fp2', 3, 1, 0, 120, '第一章', false],
    ['b1', 'fp1', 4, 1, 0, 120, '第一章', false],
    ['b1', 'fp1', 3, 2, 0, 120, '第一章', false],
    ['b1', 'fp1', 3, 1, 1, 120, '第一章', false],
    ['b1', 'fp1', 3, 1, 0, 121, '第一章', false],
    ['b1', 'fp1', 3, 1, 0, 120, '第二章', false],
    ['b1', 'fp1', 3, 1, 0, 120, '第一章', true],
  ];
  for (const variant of variants) {
    assert.notEqual(base, playerChapterCacheKey(...variant), `key should differ for ${JSON.stringify(variant)}`);
  }
});

test('N145: chapter cache serves only the matching replacement version and hands out array copies', () => {
  const cache = new PlayerChapterCache();
  const original = [aSentence(0, '甲'), aSentence(1, '乙')];
  cache.put('book:chapter', 'v1', original);
  assert.equal(cache.size(), 1);
  assert.equal(cache.has('book:chapter'), true);

  original.push(aSentence(2, '事后修改'));
  const first = cache.get('book:chapter', 'v1');
  assert.deepEqual(first.map((sentence) => sentence.text), ['甲', '乙']);
  assert.notEqual(first, original, 'a cache hit must not expose the stored array');
  first.pop();
  const second = cache.get('book:chapter', 'v1');
  assert.deepEqual(second.map((sentence) => sentence.text), ['甲', '乙'], 'mutating a hit must not poison the cache');
  assert.notEqual(second, first);
  assert.equal(cache.get('book:chapter', 'v2'), undefined, 'replacement rule changes invalidate the hit');
  assert.equal(cache.get('other:chapter', 'v1'), undefined);
});

test('N145: chapter cache ignores empty entries and evicts the oldest chapter in insertion order', () => {
  const cache = new PlayerChapterCache();
  cache.put('', 'v', [aSentence(0, 'x')]);
  cache.put('k', '', [aSentence(0, 'x')]);
  cache.put('k', 'v', []);
  assert.equal(cache.size(), 0);
  assert.equal(cache.get('k', 'v'), undefined);
  assert.equal(cache.has('k'), false, 'skipped empty entries are not visible to the cold-read check');

  assert.equal(PLAYER_CHAPTER_CACHE_LIMIT, 4);
  for (let index = 0; index < PLAYER_CHAPTER_CACHE_LIMIT; index++) {
    cache.put('k' + index, 'v', [aSentence(index, '第' + index + '章')]);
  }
  assert.equal(cache.size(), 4);
  cache.put('k0', 'v', [aSentence(0, '重读')]);
  assert.equal(cache.size(), 4, 'replacing an existing key must not grow the cache');
  assert.equal(cache.get('k0', 'v')[0].text, '重读');
  cache.put('k4', 'v', [aSentence(4, '新章')]);
  assert.equal(cache.size(), 4);
  assert.equal(cache.get('k0', 'v'), undefined, 'oldest inserted key is evicted');
  assert.ok(cache.get('k1', 'v'));
  assert.ok(cache.get('k4', 'v'));
  cache.clear();
  assert.equal(cache.size(), 0);
  assert.equal(cache.has('k1'), false);
  assert.equal(cache.get('k2', 'v'), undefined);
});

test('N145: Player picks the live session or the reader own book synchronously, never a stale copy', () => {
  const session = aBook('A');
  const reader = aBook('A');
  assert.equal(pickPlayerBook('', session, reader), undefined);
  assert.equal(pickPlayerBook('A', session, reader), session, 'a live or paused session wins for the active book');
  assert.equal(pickPlayerBook('A', session, undefined), session);
  assert.equal(pickPlayerBook('A', aBook('B'), reader), reader, 'a different session must not leak into the reader book');
  assert.equal(pickPlayerBook('A', undefined, reader), reader, 'reader current book is used before any DB lookup');
  assert.equal(pickPlayerBook('C', session, reader), undefined, 'mismatched ids must fall back to Library.find');
  assert.equal(pickPlayerBook('A', aBook('A', []), undefined), undefined, 'a book without chapters cannot be shown');
  assert.equal(pickPlayerBook('A', undefined, aBook('A', [])), undefined);
});

test('N145: Player route speech anchor parses defensively and carries the session position', () => {
  const parsed = parsePlayerSpeechAnchor(JSON.stringify({ id: 'A', title: '书A', chapters: aChapter, chapter: 2, paragraph: 7, character: 9 }));
  assert.ok(parsed);
  assert.equal(parsed.book.id, 'A');
  assert.equal(parsed.book.title, '书A');
  assert.equal(parsed.book.chapters.length, 1);
  assert.equal(parsed.chapter, 2);
  assert.equal(parsed.paragraph, 7);
  assert.equal(parsed.character, 9);

  const partial = parsePlayerSpeechAnchor(JSON.stringify({ id: 'A', chapter: 1 }));
  assert.ok(partial, 'an id/position anchor can be completed through Library.find');
  assert.deepEqual(partial.book.chapters, []);
  assert.equal(partial.chapter, 1);
  assert.equal(partial.paragraph, 0);
  assert.equal(partial.character, 0);

  const normalized = parsePlayerSpeechAnchor(JSON.stringify({ id: 'A', chapters: [], chapter: -3, paragraph: '4', character: 2.9 }));
  assert.equal(normalized.chapter, 0);
  assert.equal(normalized.paragraph, 0);
  assert.equal(normalized.character, 2);

  for (const bad of ['', '   ', 'not json', 'null', '[]', '{}', '{"id":""}', '{"id":42}', '{"chapter":1}']) {
    assert.equal(parsePlayerSpeechAnchor(bad), undefined, `invalid anchor must be ignored: ${bad}`);
  }
});

test('N145: Player route speech anchor wins over session/reader fallback and refreshes book details only through Library.find', () => {
  const appear = between(player, 'aboutToAppear(): void {', 'private tv()');
  const readAt = appear.indexOf('this.readSpeechAnchor();');
  assert.ok(readAt >= 0 && readAt < appear.indexOf('this.attachSpeech();'), 'route params are read synchronously before the async selection starts');
  assert.ok(readAt < appear.indexOf('this.initialize();'));

  const read = between(player, 'private readSpeechAnchor(): void {', 'private initialBook(): Book | undefined {');
  assert.match(read, /getUIContext\(\)\.getRouter\(\)\.getParams\(\) as PlayerRouteParams/);
  assert.match(read, /typeof params\.playerSpeechAnchor === 'string'/);
  assert.match(read, /this\.speechAnchor = parsePlayerSpeechAnchor\(raw\);/);
  assert.match(read, /catch \(_\) \{\s*this\.speechAnchor = undefined;\s*\}/, 'unreadable route params leave the anchor empty and fall back to the normal selection path');
  assert.match(player, /class PlayerRouteParams \{\s*playerSpeechAnchor: string = '';\s*\}/, 'Player reads the same playerSpeechAnchor param Reader writes');

  const init = between(player, 'private async initialize(): Promise<void> {', 'private async readSentences(');
  const anchorAt = init.indexOf('const anchor: PlayerSpeechAnchor | undefined = this.speechAnchor;');
  const anchorSelectAt = init.indexOf('if (anchor) {\n        // PlayerLoad is plain TypeScript (Node-testable) and therefore describes\n        // Book structurally. Turn the decoded JSON back into the real Book type\n        // at this ArkTS boundary.\n        const anchorBook: Book = JSON.parse(JSON.stringify(anchor.book)) as Book;\n        selected = anchorBook.chapters.length ? anchorBook : undefined;');
  const anchorFindAt = init.indexOf('selected = await Library.find(anchor.book.id);');
  const fallbackAt = init.indexOf('} else {\n        selected = this.initialBook();');
  assert.ok(anchorAt >= 0 && anchorSelectAt > anchorAt && anchorFindAt > anchorSelectAt && fallbackAt > anchorFindAt, 'anchor is preferred first; incomplete anchor details are refreshed by id; normal selection lives in the else branch');
  assert.equal((init.match(/this\.speechAnchor = undefined;/g) || []).length, 1, 'the route anchor is released exactly once so later reloads use normal selection');

  const anchorBranch = init.slice(anchorSelectAt, fallbackAt);
  assert.match(anchorBranch, /try \{ selected = await Library\.find\(anchor\.book\.id\); \} catch \(_\) \{\}/, 'anchor book details come from Library.find by id and a failed read is contained');
  assert.doesNotMatch(anchorBranch, /Library\.recent\(|Library\.current|initialBook\(/, 'the route anchor is never replaced by recent or reader current');
  assert.match(anchorBranch, /this\.noBook = false; this\.error = '朗读正文暂时无法读取，请稍后重试'; return;/, 'an unresolvable anchor reports an error instead of showing another book');
  assert.match(anchorBranch, /this\.error = '朗读正文暂时无法读取，请稍后重试'; return;\s*\}\s*this\.speechAnchor = undefined;/, 'a failed anchor resolution keeps the anchor for retry; only a resolved anchor is released');

  const cloneAt = init.indexOf('this.book = JSON.parse(JSON.stringify(selected)) as Book;');
  const anchorApplyAt = init.indexOf('if (anchor) {\n        this.book.chapter = anchor.chapter;');
  const overlayAt = init.indexOf('if (!anchor && !fromReader && !fromSession && Speech.activeBookId === this.book.id && position.bookId === this.book.id)');
  assert.ok(cloneAt > fallbackAt && anchorApplyAt > cloneAt && overlayAt > anchorApplyAt, 'anchor chapter/paragraph/character are applied after any Library.find refresh and before Speech.position overlay');
  assert.match(init.slice(anchorApplyAt, overlayAt), /this\.book\.chapter = anchor\.chapter;\s*this\.book\.paragraph = anchor\.paragraph;\s*this\.book\.character = anchor\.character;/);
  assert.match(init.slice(overlayAt, overlayAt + 400), /paragraph = position\.paragraph; character = position\.character;/, 'Speech.position still must not override the route anchor');
});

test('N145: Player never swaps the page shell for a full-page loading cover', () => {
  assert.doesNotMatch(player, /playerLoading|LoadingProgress/, 'the centered LoadingProgress cover must stay removed');
  assert.doesNotMatch(player, /else\s+if\s*\(\s*this\.loading\s*&&\s*!this\.sentences\.length\s*\)/, 'loading must not be an exclusive page branch');
  const build = player.slice(player.indexOf('build() {'));
  const guarded = build.match(/this\.loading\s*&&\s*!this\.sentences\.length/g) || [];
  assert.equal(guarded.length, 1, 'only one compact loading affordance remains in build()');

  const mainAt = build.indexOf('Stack({ alignContent: Alignment.Bottom }) {');
  const hintAt = build.indexOf("Text('正在准备朗读正文…').id('playerPreparing')");
  const listAt = build.indexOf('Stack({ alignContent: Alignment.TopStart }) {');
  assert.ok(mainAt >= 0 && hintAt > mainAt && listAt > hintAt, 'the hint lives inside the normal reading shell, not in its place');
  assert.match(build.slice(0, hintAt), /if \(this\.loading && !this\.sentences\.length\) \{\s*$/, 'the inline hint is gated by the loading state');
  assert.match(build.slice(hintAt), /^Text\('正在准备朗读正文…'\)\.id\('playerPreparing'\)\.fontSize\(13\)/);

  const titleAt = build.indexOf("Text(this.book.title || (this.loading ? '正在打开听书…' : '还没有最近阅读'))");
  assert.ok(titleAt > 0 && titleAt < hintAt, 'the header title renders before and independently of the hint');
  assert.ok(build.indexOf('PageHeader({') < titleAt, 'page header stays visible while loading');
  assert.match(build, /this\.controls\(\)/, 'controls remain part of the same shell');
  assert.match(player, /\.id\('playerControls'\)/);
});

test('N145: Player starts loading once in aboutToAppear and onPageShow does not reload after a prewarm', () => {
  const appear = between(player, 'aboutToAppear(): void {', 'private tv()');
  assert.match(appear, /this\.attachSpeech\(\);/);
  assert.match(appear, /this\.syncReaderTypography\(\);/);
  const prewarmAt = appear.indexOf('this.showPrewarm = true;');
  const initAt = appear.indexOf('this.initialize();');
  assert.ok(prewarmAt >= 0 && initAt > prewarmAt, 'initialize begins before the page is shown');

  const show = between(player, 'onPageShow(): void {', 'onBackPress(): boolean {');
  assert.match(show, /if \(this\.showPrewarm\) \{\s*this\.showPrewarm = false;[\s\S]*?return;\s*\}\s*this\.initialize\(\);/, 'the first onPageShow must consume the prewarm instead of reading the chapter twice');
  assert.equal((show.match(/this\.initialize\(\)/g) || []).length, 1);
});

test('N145: Player shows the selected book before its first await and keeps speech position overlay semantics', () => {
  const initial = between(player, 'private initialBook(): Book | undefined {', 'private chapterCacheKey(');
  assert.match(initial, /if \(!Speech\.activeBookId\) \{ return undefined; \}/);
  assert.match(initial, /pickPlayerBook\(Speech\.activeBookId, Speech\.sessionBook\(\), Library\.current\)/);

  const init = between(player, 'private async initialize(): Promise<void> {', 'private async readSentences(');
  const anchorAt = init.indexOf('const anchor: PlayerSpeechAnchor | undefined = this.speechAnchor;');
  const selectAt = init.indexOf('selected = this.initialBook();');
  const fromAt = init.indexOf('fromReader = !!selected && selected === Library.current;');
  const sessionAt = init.indexOf('fromSession = !!selected && selected === Speech.sessionBook();');
  const findAt = init.indexOf('selected = await Library.find(Speech.activeBookId);');
  const loadAt = init.indexOf('const loaded = await this.loadChapter(');
  assert.ok(anchorAt >= 0 && selectAt > anchorAt && fromAt > selectAt && sessionAt > fromAt && findAt > sessionAt && loadAt > findAt, 'selection order: route anchor check, sync pick, session/reader source flags, find fallback, then chapter load');
  assert.ok(init.indexOf('let paragraph = this.book.paragraph;') > fromAt, 'chapter position is set after the synchronous clone');

  const cloneAt = init.indexOf('this.book = JSON.parse(JSON.stringify(selected)) as Book;');
  const chapterAt = init.indexOf('this.chapter = this.book.chapter;');
  const paragraphAt = init.indexOf('let paragraph = this.book.paragraph;');
  assert.ok(cloneAt >= 0 && chapterAt > cloneAt && chapterAt < paragraphAt, 'first frame gets chapter and title synchronously');

  assert.match(init, /if \(!anchor && !fromReader && !fromSession && Speech\.activeBookId === this\.book\.id && position\.bookId === this\.book\.id\) \{\s*paragraph = position\.paragraph; character = position\.character;\s*\}/, 'route anchors, reader and live session anchors already carry the current position; only stale DB fallbacks overlay Speech.position');
});

test('N145: Player caches transformed sentences per snapshot and overlaps cold chapter IO with snapshot and conversion setup', () => {
  const read = between(player, 'private async readSentences(chapter: number): Promise<PlayerSentence[]> {', 'private async loadChapter(');
  const keyAt = read.indexOf('const cacheKey = this.chapterCacheKey(chapter);');
  const hasAt = read.indexOf('if (!playerChapterCache.has(cacheKey)) {');
  const coldStartAt = read.indexOf('chapterTask = BookTasks.chapter(this.book, chapter);');
  const snapshotAt = read.indexOf('const snapshot = await ReplacementStore.snapshot(this.book.id);');
  const getAt = read.indexOf('const cached = playerChapterCache.get(cacheKey, snapshot.version);');
  const hitAt = read.indexOf('if (cached) { return cached; }');
  const missAt = read.indexOf('if (!chapterTask) {', hitAt);
  const ensureAt = read.indexOf('if (this.readerTraditional) { await ChineseText.ensure(); }');
  const paragraphsAt = read.indexOf('const paragraphs: string[] = await chapterTask;');
  assert.ok(keyAt >= 0 && hasAt > keyAt && coldStartAt > hasAt && snapshotAt > coldStartAt && getAt > snapshotAt && hitAt > getAt, 'a cold chapter starts reading before the replacement snapshot; a cache hit returns before any new read');
  assert.ok(missAt > hitAt && ensureAt > missAt && paragraphsAt > ensureAt, 'the miss path starts a read only when no cold read is in flight, then awaits ensure and that read');
  assert.equal(read.match(/BookTasks\.chapter\(this\.book, chapter\)/g).length, 2, 'chapter IO is only started by the cold prefetch and by the cache-miss fallback');

  const coldSlice = read.slice(hasAt, snapshotAt);
  assert.doesNotMatch(coldSlice, /\bawait\b/, 'the cold taskpool read is not awaited before the snapshot');
  assert.match(coldSlice, /chapterTask\.catch\(\(\): void => \{\}\);/, 'the cold read keeps a rejection handler while the snapshot/ensure await');
  const missSlice = read.slice(hitAt, ensureAt);
  assert.match(missSlice, /if \(!chapterTask\) \{\s*chapterTask = BookTasks\.chapter\(this\.book, chapter\);\s*chapterTask\.catch\(\(\): void => \{\}\);\s*\}/, 'cache-miss fallback has the same in-flight protection');
  assert.doesNotMatch(missSlice, /\bawait chapterTask\b/, 'ensure is awaited while the chapter task is still in flight');
  assert.ok(read.indexOf('await chapterTask') > ensureAt, 'traditional conversion setup and chapter IO finish together');
  assert.match(read, /if \(list\.length\) \{ playerChapterCache\.put\(cacheKey, snapshot\.version, list\); \}/, 'only a complete non-empty result is cached');
  assert.ok(read.indexOf('replaceText(') > paragraphsAt && read.indexOf('toPlayerSentences(') > read.indexOf('replaceText('), 'cached value is the fully replaced/displayed sentence list');

  const keySource = between(player, 'private chapterCacheKey(chapter: number): string {', '@Builder listeningPanel()');
  for (const part of ['this.book.id', 'this.book.fingerprint', 'this.book.parserVersion', 'chapter', 'info ? info.start : -1', 'info ? info.end : -1', "info ? info.title : ''", 'this.readerTraditional']) {
    assert.ok(keySource.includes(part), `chapter cache key must include ${part}`);
  }
});
