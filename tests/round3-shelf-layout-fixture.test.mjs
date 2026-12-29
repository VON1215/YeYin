import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {createHash} from 'node:crypto';
const fixture=fs.readFileSync(new URL('../entry/src/ohosTest/ets/test/Round3ShelfLayoutFixture.test.ets',import.meta.url),'utf8');
const manifest=JSON.parse(fs.readFileSync(new URL('./fixtures/r3-shelf-layout-fixture.json',import.meta.url),'utf8'));
test('shelf synthetic fixture exact content IDs and distinct group cardinalities',()=>{
 const rows=[...fixture.matchAll(/\{ title: ("(?:\\.|[^"\\])*"), id: ("[0-9a-f]{64}"), text: ("(?:\\.|[^"\\])*") \} as ShelfFixtureBook/g)].map(m=>({title:JSON.parse(m[1]),id:JSON.parse(m[2]),text:JSON.parse(m[3])}));
 assert.equal(rows.length,17);assert.equal(new Set(rows.map(r=>r.title)).size,17);
 assert.ok(rows.every(r=>createHash('sha256').update(r.text,'utf8').digest('hex')===r.id));
 assert.equal(new Set(rows.map(r=>r.id)).size,17);assert.deepEqual(rows.map(r=>r.id),manifest.all);assert.deepEqual(manifest.recent,manifest.all.slice(0,5).reverse());assert.equal(manifest.groups.length,3);
 assert.match(fixture,/FIXTURE_BOOKS.slice\(5,9\)/);assert.match(fixture,/FIXTURE_BOOKS.slice\(9,13\)/);assert.match(fixture,/FIXTURE_BOOKS.slice\(13,17\)/);
 assert.match(fixture,/Library.import\(path\)/);assert.match(fixture,/Library.progress\(book, 1000 \+ i\*1500\)/);
});
test('test-only fixture and device tool enforce exact IDs, ownership and loopback',()=>{
 const ui=fs.readFileSync(new URL('./round3-shelf-layout-device.ps1',import.meta.url),'utf8');
 assert.match(fixture,/WHERE visible=1 AND id<>\?/);assert.match(fixture,/Fixture identity collision/);assert.match(fixture,/BookTasks.identity\(path\) !== spec.id/);assert.match(fixture,/isSymbolicLink\(\)/);
 assert.match(fixture,/DELETE FROM sources WHERE book_id=\? AND uri=\?/);assert.match(fixture,/DELETE FROM books WHERE id=\?/);assert.doesNotMatch(fixture,/DELETE FROM books\s*['"]/);
 assert.match(ui,/Only the isolated local Round3 simulator is permitted/);assert.match(ui,/Unexpected book on shelf; refuse capture/);assert.match(ui,/recent.Count -ne 4/);
});
