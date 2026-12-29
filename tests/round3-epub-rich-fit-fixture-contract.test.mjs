import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
const fixture=readFileSync(new URL('../entry/src/ohosTest/resources/rawfile/r3-epub-rich-fit.epub',import.meta.url));
const src=readFileSync(new URL('../entry/src/ohosTest/ets/test/Round3UiFixture.test.ets',import.meta.url),'utf8');
test('rich fit test-only fixture exact digest and collision checks, no title-based lookup',()=>{
 const id=createHash('sha256').update(fixture).digest('hex');
 assert.match(src,new RegExp("RICH_FIT_ID: string = '"+id+"'"));
 const prepare=src.slice(src.indexOf("it('prepareRichFit'"),src.indexOf("it('cleanupRichFit'"));
 assert.ok(prepare.indexOf('collisions.goToFirstRow')<prepare.indexOf('Library.import(path)'));
 assert.match(prepare,/BookTasks\.identity\(path\) !== RICH_FIT_ID/);
 assert.match(prepare,/imagesPlain\.length\)\.assertEqual\(0\)/);
 assert.match(prepare,/images\.extras\.length\)\.assertEqual\(3\)/);
 assert.match(prepare,/firstPlain/);assert.match(prepare,/position <= previous/);
 assert.doesNotMatch(prepare,/SELECT.*(?:title|metadata)/i);
});
test('rich fit cleanup requires ownership marker, exact file digest and source id/path; nothing broad',()=>{
 const c=src.slice(src.indexOf("it('cleanupRichFit'"),src.indexOf("it('cleanupOriginalBooks'"));
 assert.match(c,/fs\.readTextSync\(marker\) !== RICH_FIT_ID/);
 assert.match(c,/BookTasks\.identity\(path\) !== RICH_FIT_ID/);
 assert.match(c,/sources\.getString\(0\) !== path \|\| sources\.getString\(1\) !== RICH_FIT_ID/);
 assert.match(c,/book\.cache !== cache/);
 assert.match(c,/cacheStat\.isSymbolicLink\(\)/);
 assert.match(c,/DELETE FROM books WHERE id=\?/);
 assert.match(c,/DELETE FROM sources WHERE book_id=\? AND uri=\?/);
 assert.doesNotMatch(c,/DELETE FROM (?:books|sources|marks|notes)'/);
 assert.match(c,/fs\.rmdirSync\(cache\)/);
});
