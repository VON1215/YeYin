import * as formats from '../entry/src/main/ets/model/BookFormats.ts';
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import vm from 'node:vm';
import {stripTypeScriptTypes} from 'node:module';
import * as txt from '../entry/src/main/ets/service/TxtStructure.ts';
import * as metadata from '../entry/src/main/ets/service/TxtMetadata.ts';
import * as titles from '../entry/src/main/ets/model/BookFilenameTitle.ts';
import {groupedTxtTocEntries} from '../entry/src/main/ets/model/EpubToc.ts';
const source=readFileSync(new URL('../entry/src/main/ets/service/BookParsing.ets',import.meta.url),'utf8');
const piece=(start,end)=>source.slice(source.indexOf(start),source.indexOf(end)).replaceAll('export function','function').replaceAll('export async function','async function');
const scanner=piece('class TxtHeadInfo','function epubPackagePath(')+piece('export async function indexBook(','// ---- Rich EPUB reading')+piece('export function scanFolder(','export function sourceInfo(');
const le=s=>Buffer.from(s,'utf16le');
const be=s=>Buffer.from(le(s)).swap16();
const sha=b=>createHash('sha256').update(b).digest('hex');
function harness(bytes, files=[]){
 class Book { chapters=[]; }
 class Chapter { title='';start=0;end=0; }
 const ctx={...formats,...txt,...metadata,...titles,Book,Chapter,groupedTxtTocEntries,bytes,
  fs:{OpenMode:{READ_ONLY:0},openSync:()=>({fd:1,path:'/fictional'}),closeSync(){},statSync:()=>({size:bytes.length,mtime:1}),listFileSync:(_,options)=>files.slice(0,options.listNum||files.length)},
  decode:(b,e)=>new TextDecoder(e).decode(b),readBytes:(_,a,n)=>bytes.subarray(a,a+n),contentId:async()=>sha(bytes)};
 vm.createContext(ctx);vm.runInContext(stripTypeScriptTypes(scanner),ctx);return ctx;
}
const sample='Author: ink-fox\r\n\u7b2c\u4e00\u7ae0\r\n\u4e00\u0a41\u410a\ud83d\ude80\u7ec8\r\n\u7b2c\u4e8c\u7ae0\n\u539f\u521b\u6b63\u6587';
for(const [name,encoder,bom] of [['utf-16le',le,[255,254]],['utf-16be',be,[254,255]]]){
 test('production indexing, original identity, metadata and exact chapter byte ranges: '+name,async()=>{
  const bytes=Buffer.concat([Buffer.from(bom),encoder(sample)]);const ctx=harness(bytes);const b=await ctx.indexBook('/fictional','fixture.txt','/cache');
  assert.equal(b.id,sha(bytes));assert.equal(b.encoding,name);assert.equal(b.author,'ink-fox');
  assert.equal(b.chapters[1].start,2+encoder(sample.slice(0,sample.indexOf('\u7b2c\u4e00\u7ae0'))).length);
  assert.equal(b.chapters[2].start,2+encoder(sample.slice(0,sample.indexOf('\u7b2c\u4e8c\u7ae0'))).length);
  assert.deepEqual(Array.from(ctx.loadChapter(b,1)),['\u7b2c\u4e00\u7ae0','\u4e00\u0a41\u410a\ud83d\ude80\u7ec8']);
  assert.deepEqual(Array.from(ctx.loadChapter(b,2)),['\u7b2c\u4e8c\u7ae0','\u539f\u521b\u6b63\u6587']);
 });
 test('BOM-less clearly identifiable UTF16 + long line crossing the 64KiB block: '+name,async()=>{
  const value='Author: ink-fox\n'+ '\u4e00\u0a41\u410a\ud83d\ude80'.repeat(8000)+'\r\n\u7b2c\u4e8c\u7ae0\nbody';
  const bytes=encoder(value);const ctx=harness(bytes);const b=await ctx.indexBook('/fictional','fixture.txt','/cache');
  assert.equal(b.encoding,name);assert.equal(b.chapters.length,2);assert.equal(b.chapters[1].start,encoder(value.slice(0,value.indexOf('\u7b2c\u4e8c\u7ae0'))).length);
  assert.deepEqual(Array.from(ctx.loadChapter(b,1)),['\u7b2c\u4e8c\u7ae0','body']);
 });
 test('anchor line mapping ignores a 0x0a byte inside non-LF code units: '+name,()=>{
  const text='\u0a41\u410a\r\nsecond\nthird';const bytes=encoder(text);const anchor=txt.txtAnchorLine(bytes,text,2,1,undefined,name);
  assert.equal(anchor.byteOffset,encoder('\u0a41\u410a\r\nsecond\n').length);
  assert.deepEqual({...txt.txtAnchorAtLine(bytes,text,anchor.byteOffset,anchor,undefined,name)},{paragraph:2,character:1});
 });
}
test('UTF8 BOM and short GB18030 are still readable; malformed UTF16 is not indexed',async()=>{
 const utf8=Buffer.concat([Buffer.from([239,187,191]),Buffer.from(sample)]);let ctx=harness(utf8);let b=await ctx.indexBook('/fictional','fixture.txt','/cache');assert.equal(b.encoding,'utf-8');assert.equal(b.chapters[0].start,3);
 ctx=harness(Buffer.from([0xd6,0xd0]));b=await ctx.indexBook('/fictional','fixture.txt','/cache');assert.equal(b.encoding,'gb18030');assert.deepEqual(Array.from(ctx.loadChapter(b,0)),['\u4e2d']);
 for(const malformed of [[255,254,1],[254,255],[255,254,0,0,65,0,0,0]])await assert.rejects(harness(Buffer.from(malformed)).indexBook('/fictional','fixture.txt','/cache'));
});
test('folder scan does not silently truncate at 2000 non-books or lose uppercase suffixes',()=>{
 const files=Array.from({length:2005},(_,i)=>'/noise'+i+'.jpg').concat(['/group/last.TXT','/group/end.EPUB']);const ctx=harness(Buffer.from('x'),files);
 assert.deepEqual(Array.from(ctx.scanFolder('/fictional')),['/fictional/group/last.TXT','/fictional/group/end.EPUB']);
});

import {analyzeTxt,resolveTxtAnchor} from '../scripts/duokan-txt-anchor.mjs';
const migrationSource=readFileSync(new URL('../entry/src/main/ets/model/DuokanMigration.ts',import.meta.url),'utf8').replace(/^import[^\n]*\n/gm,'').replace(/^export\s+/gm,'');
const migration=vm.runInNewContext(stripTypeScriptTypes(migrationSource)+'\n({duokanResolveTxt,duokanTxtReadingPosition,duokanNormalized})',{paragraphSlices:txt.paragraphSlices});
for(const [name,encoder,bom] of [['utf-16le',le,[255,254]],['utf-16be',be,[254,255]]]){
 test('production migration accepts only exact UTF16 character and chapter anchors: '+name,()=>{
  const unique='\u539f\u521b\ud83d\ude80\u6b63\u6587';const text='\u7b2c\u4e00\u7ae0\r\n'+unique+'\r\n\u7b2c\u4e8c\u7ae0\nbody';
  const bytes=Buffer.concat([Buffer.from(bom),encoder(text)]);const a=analyzeTxt(bytes);assert.equal(a.encoding,name);assert.equal(a.bom,2);
  const c=a.chapters[0],offset=2+encoder(text.slice(0,text.indexOf(unique))).length,finish=offset+encoder(unique).length;
  const decode=b=>new TextDecoder(name,{fatal:true}).decode(b),range=(start,end)=>[{byte_offset:start},{byte_offset:end}];
  const exact=migration.duokanResolveTxt(bytes,a.text,c,0,range(offset,finish),unique,'COMMENT',decode,a.bom,a.normalized);
  assert.deepEqual({...exact.anchor},{chapter:0,paragraph:1,character:0});
  const bookmark=migration.duokanResolveTxt(bytes,a.text,c,0,range(offset,offset),unique,'BOOKMARK',decode,a.bom,a.normalized);
  assert.deepEqual({...bookmark.anchor},{chapter:0,paragraph:1,character:0});
  assert.deepEqual({...migration.duokanTxtReadingPosition(bytes,c,0,offset,a.bom,decode).anchor},{chapter:0,paragraph:1,character:0});
  assert.equal(migration.duokanResolveTxt(bytes,a.text,c,0,range(offset+1,finish),unique,'COMMENT',decode,a.bom,a.normalized).anchor,undefined);
  assert.equal(migration.duokanTxtReadingPosition(bytes,c,0,offset+5,a.bom,decode).anchor,undefined);
  assert.equal(migration.duokanTxtReadingPosition(bytes,c,0,offset+6,a.bom,decode).anchor,undefined,'split surrogate must fail closed');
  assert.equal(migration.duokanResolveTxt(bytes,a.text,c,0,range(offset,finish),'mismatch','COMMENT',decode,a.bom,a.normalized).anchor,undefined);
  assert.equal(migration.duokanResolveTxt(bytes,a.text,c,0,range(offset,finish),unique,'COMMENT',decode,a.bom,a.normalized).reason,'');
  assert.equal(resolveTxtAnchor(a,range(offset,finish),unique,'COMMENT').anchor.character,0);
 });
 test('no BOM Chinese lines have unambiguous aligned LF evidence: '+name,async()=>{
  const text='\u7b2c\u4e00\u7ae0\n\u4e00'.repeat(10)+'\n\u7b2c\u4e8c\u7ae0\n\u539f\u4e00\u521b';const bytes=encoder(text);const b=await harness(bytes).indexBook('/fictional','fixture.txt','/cache');assert.equal(b.encoding,name);
 });
}

test('ambiguous NUL-containing BOM-less input is not silently imported as garbled text',async()=>{
 const binary=Buffer.from([65,0,0,0,66,0,0,0,67,0,0,0,10,0,0,0]);
 await assert.rejects(harness(binary).indexBook('/fictional','fixture.txt','/cache'));
 assert.equal((await harness(Buffer.from('single ASCII line')).indexBook('/fictional','fixture.txt','/cache')).encoding,'utf-8');
});
