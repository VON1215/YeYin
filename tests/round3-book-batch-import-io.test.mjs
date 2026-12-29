import {largeIdentityChunk,LARGE_IDENTITY_BLOCK} from '../entry/src/main/ets/service/ShelfImport.ts';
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
const piece=(start,end)=>{let a=source.indexOf(start),b=source.indexOf(end,a+1);assert.ok(a>=0&&b>a);return source.slice(a,b).replaceAll('export function','function').replaceAll('export async function','async function');};
const code=piece('class TxtHeadInfo','function epubPackagePath(')+piece('async function contentId(','// ---- Rich EPUB reading')+piece('export function scanFolder(','/** Reconstruct and verify a cached EPUB');
const digest=bytes=>createHash('sha256').update(bytes).digest('hex');
function harness(bytes,files=[],failNativeFilter=false){
  class Book{chapters=[];fingerprint='';}
  class Chapter{title='';start=0;end=0;}
  const io={reads:[],opens:0,closes:0,stats:0,updates:0,listed:[],mtime:1,changeAfterRead:false,shortRead:false,workerBuffers:new Set()};
  const ctx={largeIdentityChunk,LARGE_IDENTITY_BLOCK,...formats,...txt,...metadata,...titles,Book,Chapter,groupedTxtTocEntries,
    fs:{OpenMode:{READ_ONLY:0},openSync:()=>{io.opens++;return {fd:1,path:'/fixture'};},closeSync(){io.closes++;},statSync(){io.stats++;return {size:bytes.length,mtime:io.mtime};},
      async read(_fd,buffer,o){io.workerBuffers.add(buffer);io.reads.push([o.offset,o.length]);const chunk=bytes.subarray(o.offset,o.offset+o.length-(io.shortRead?1:0));new Uint8Array(buffer).set(chunk);if(io.changeAfterRead)io.mtime++;return chunk.length;},
      listFileSync(_,options){if(options.filter&&failNativeFilter)throw Error('provider filter unsupported');const returned=options.filter?files.filter(name=>options.filter.suffix.some(ext=>name.endsWith(ext))):files;
        io.listed.push({returned:returned.length,options});return returned.slice(0,options.listNum||returned.length);}},
    readBytes:(_,a,n)=>{io.reads.push([a,n]);const result=bytes.subarray(a,a+n-(io.shortRead?1:0));if(io.changeAfterRead)io.mtime++;return result;},
    decode:(b,e)=>new TextDecoder(e).decode(b),
    cryptoFramework:{createMd(){const h=createHash('sha256');return {async update({data}){io.updates++;h.update(data);},async digest(){return {data:h.digest()};},updateSync({data}){io.updates++;h.update(data);},digestSync(){return {data:h.digest()};}};}}
  };
  vm.createContext(ctx);vm.runInContext(stripTypeScriptTypes(code),ctx);return {ctx,io};
}
function encodeBody(text,enc){if(enc==='utf-16le')return Buffer.concat([Buffer.from([255,254]),Buffer.from(text,'utf16le')]);if(enc==='utf-16be')return Buffer.concat([Buffer.from([254,255]),Buffer.from(text,'utf16le').swap16()]);return Buffer.from(text);}
const text='Author: ink-fox\r\n第一章 起始\r\n'+('Original body, 纸页与星辰。\r\n'.repeat(8000))+'第二章 结束\n终点';
test('one first chapter block also provides exact title and author bytes, preserving 190 book indexes and encodings',async()=>{
 let scanned=0,metadataReadCount=0;
 for(let i=0;i<190;i++){
  const enc=['utf-8','utf-16le','utf-16be'][i%3],bytes=encodeBody(text+'\n'+i,enc),{ctx,io}=harness(bytes);
  const id=digest(bytes),book=await ctx.indexBook('/fixture','fiction.txt','/cache',id);
  assert.equal(book.id,id);assert.equal(book.encoding,enc);assert.equal(book.author,'ink-fox');assert.equal(io.updates,0);
  assert.equal(book.chapters[1].title,'第一章 起始');
  const start=enc==='utf-8'?0:2;
  assert.deepEqual(io.reads.slice(0,2),[[0,4096],[start,65536]]);
  const redundant=io.reads.slice(2).filter(([at,len])=>at===start&&(len===4096||len===32768));
  assert.equal(redundant.length,0);metadataReadCount+=io.reads.slice(0,2).length;
  const decodedEnd=new TextDecoder(enc).decode(bytes.subarray(book.chapters.at(-1).start,book.chapters.at(-1).end));assert.match(decodedEnd,/第二章 结束/);
  scanned++;
 }
 assert.equal(scanned,190);assert.equal(metadataReadCount,380);
});
test('SHA256 uses bounded 1MiB streaming blocks with the same exact bytes, rejects source changed during hash',async()=>{
 const bytes=Buffer.alloc(5*1024*1024+137,23);let h=harness(bytes);
 assert.equal(await h.ctx.bookIdentity('/fixture','txt'),digest(bytes));assert.equal(h.io.updates,6);assert.equal(h.io.opens,1);assert.equal(h.io.closes,1);
 assert.deepEqual(h.io.reads.map(x=>x[1]),[1048576,1048576,1048576,1048576,1048576,137]);
 h=harness(bytes);h.io.changeAfterRead=true;await assert.rejects(h.ctx.bookIdentity('/fixture','txt'));assert.equal(h.io.closes,1);
 h=harness(bytes);h.io.shortRead=true;await assert.rejects(h.ctx.bookIdentity('/fixture','txt'));assert.equal(h.io.closes,1);
});
test('TXT chapter loads through one verified descriptor, closing it on all exceptions',async()=>{
 const bytes=Buffer.from('Chapter 1\nOriginal sample.'),{ctx,io}=harness(bytes); const b=await ctx.indexBook('/fixture','fixture.txt','/cache',digest(bytes));
 b.fingerprint=bytes.length+':1';io.opens=0;io.closes=0;io.stats=0;io.reads=[];
 assert.deepEqual(Array.from(ctx.loadChapter(b,0)),['Chapter 1','Original sample.']);assert.equal(io.opens,1);assert.equal(io.closes,1);assert.equal(io.stats,2);assert.equal(io.reads.length,1);
 io.changeAfterRead=true;assert.throws(()=>ctx.loadChapter(b,0));assert.equal(io.opens,2);assert.equal(io.closes,2);
 io.changeAfterRead=false;io.mtime=1;io.shortRead=true;assert.throws(()=>ctx.loadChapter(b,0));assert.equal(io.opens,3);assert.equal(io.closes,3);
 io.shortRead=false;io.mtime=9;const priorReads=io.reads.length;assert.throws(()=>ctx.loadChapter(b,0));assert.equal(io.reads.length,priorReads);assert.equal(io.closes,4);
});
test('native recursive suffix filter keeps all supported case variants and 190 books from mixed 5190 entries; provider fallback is identical',()=>{
 const variants=['.txt','.txT','.tXt','.tXT','.Txt','.TxT','.TXt','.TXT','.epub','.epuB','.epUb','.epUB','.ePub','.ePuB','.ePUb','.ePUB','.Epub','.EpuB','.EpUb','.EpUB','.EPub','.EPuB','.EPUb','.EPUB'];
 const books=Array.from({length:190},(_,i)=>'/group/sub/item '+i+variants[i%variants.length]);
 const files=Array.from({length:5000},(_,i)=>'/noise/file'+i+'.jpg').concat(books);
 const fast=harness(Buffer.from('x'),files),fallback=harness(Buffer.from('x'),files,true);
 const uri='file://docs/storage/folder';const actual=Array.from(fast.ctx.scanFolder(uri)),slow=Array.from(fallback.ctx.scanFolder(uri));
 assert.deepEqual(actual,slow);assert.equal(actual.length,190);assert.match(actual.at(-1),/item%20189\./);
 const filter=fast.io.listed[0];assert.equal(filter.returned,190);assert.equal(filter.options.listNum,0);assert.equal(filter.options.recursion,true);
 assert.deepEqual(Array.from(filter.options.filter.suffix).sort(),formats.BOOK_EXTENSIONS.flatMap(ext=>Array.from({length:2**ext.length},(_,mask)=>'.'+Array.from(ext).map((c,i)=>mask&(1<<i)?c.toUpperCase():c).join(''))).sort());assert.equal(fallback.io.listed[0].returned,5190);
});

test('all seven format identity workers use exact SHA with one reusable 4MiB buffer, bound checks and cancellation',async()=>{
 const bytes=Buffer.alloc(9*1024*1024+137,23),expected=digest(bytes);
 for(const format of formats.BOOK_EXTENSIONS){
   const h=harness(bytes);assert.equal(await h.ctx.bookIdentity('/fixture',format,true),expected);
   assert.equal(h.io.workerBuffers.size,1);assert.equal(h.io.updates,3);assert.equal(h.io.closes,1);
   assert.deepEqual(h.io.reads.map(x=>x[1]),[4*1024*1024,4*1024*1024,1024*1024+137]);
 }
 let h=harness(bytes);h.io.changeAfterRead=true;await assert.rejects(h.ctx.bookIdentity('/fixture','txt',true));assert.equal(h.io.closes,1);
 h=harness(bytes);h.io.shortRead=true;await assert.rejects(h.ctx.bookIdentity('/fixture','epub',true));assert.equal(h.io.closes,1);
 h=harness(bytes);await assert.rejects(h.ctx.bookIdentity('/fixture','pdf',true,()=>h.io.updates<1));assert.equal(h.io.updates,1);assert.equal(h.io.closes,1);
});