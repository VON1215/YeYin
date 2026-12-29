import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
const fixture=readFileSync(new URL('../entry/src/ohosTest/resources/rawfile/r3-single-image-original.epub',import.meta.url));
const source=readFileSync(new URL('../entry/src/ohosTest/ets/test/Round3UiFixture.test.ets',import.meta.url),'utf8');
const id='aeebc2c54f1834d09f0de1be26a6b02b57b79b72885835c24bba053a479f5564';
const prepare=source.slice(source.indexOf("it('prepareSingletonImage'"),source.indexOf("it('cleanupRichFit'"));
test('singleton fixture is exact original, with three real PNG dimensions and three distinct spine documents',()=>{
 assert.equal(fixture.length,49388);
 assert.equal(createHash('sha256').update(fixture).digest('hex'),id);
 const entries=new Map();for(let offset=0;fixture.readUInt32LE(offset)===0x04034b50;){
  assert.equal(fixture.readUInt16LE(offset+8),0);
  const size=fixture.readUInt32LE(offset+18),nameLength=fixture.readUInt16LE(offset+26),extraLength=fixture.readUInt16LE(offset+28);
  const start=offset+30+nameLength+extraLength,name=fixture.subarray(offset+30,offset+30+nameLength).toString('utf8');
  entries.set(name,fixture.subarray(start,start+size));offset=start+size;
 }
 assert.match(entries.get('OEBPS/package.opf').toString(),/<spine><itemref idref="p"\/><itemref idref="l"\/><itemref idref="m"\/><\/spine>/);
 for(const [name,w,h] of [['portrait',600,1200],['landscape',1600,900],['mixed',480,600]]){
  const png=entries.get('OEBPS/'+name+'.png');assert.equal(png.readUInt32BE(16),w);assert.equal(png.readUInt32BE(20),h);
  const html=entries.get('OEBPS/'+name+'.xhtml').toString();assert.equal((html.match(/<img /g)||[]).length,1);
  assert.equal((html.match(/<p>/g)||[]).length,name==='mixed'?2:0);
 }
});
test('native fixture refuses takeover, authenticates exact synthetic file, then imports via actual production API',()=>{
 assert.ok(prepare.includes(id));assert.match(prepare,/r3-single-image-original-owned\.marker/);
 assert.match(prepare,/fs\.accessSync\(path\) \|\| fs\.accessSync\(marker\) \|\| fs\.accessSync\(cache\)/);
 assert.match(prepare,/pending_reading_data_v2 WHERE entity_key LIKE \?/);
 assert.match(prepare,/reading_data_revision_journal WHERE entity_key LIKE \?/);
 assert.ok(prepare.indexOf('collisions.goToFirstRow')<prepare.indexOf('Library.import(path)'));
 assert.ok(prepare.indexOf('BookTasks.identity(path) !== id')<prepare.indexOf('writeRichFitNew(marker'));
 assert.ok(prepare.indexOf('writeRichFitNew(marker')<prepare.indexOf('Library.import(path)'));
 assert.match(prepare,/BookTasks\.chapterRich\(book, index\)/);
 assert.match(prepare,/BookTasks\.chapter\(book, index\)/);
 assert.match(prepare,/plain\.length\)\.assertEqual\(0\)/);
 assert.match(prepare,/mixedPlain/);
 assert.doesNotMatch(prepare,/DELETE FROM|Library\.remove\(/);
});