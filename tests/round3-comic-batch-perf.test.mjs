import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { ShelfImportControl, ShelfImportLookahead, importHashHintMatches, importMetadataFits, IMPORT_METADATA_MAX_BYTES, LARGE_IDENTITY_BLOCK, largeIdentityChunk, uniqueImportPlan, importBookPlan } from '../entry/src/main/ets/service/ShelfImport.ts';
test('strict safe RDB UTF8 byte budget counts supplementary characters and accepts boundary only',()=>{
 const m=IMPORT_METADATA_MAX_BYTES;
 assert(importMetadataFits('a'.repeat(m)));assert(!importMetadataFits('a'.repeat(m+1)));
 assert(importMetadataFits('画'.repeat(Math.floor(m/3))));assert(!importMetadataFits('画'.repeat(Math.floor(m/3)+1)));
 assert(importMetadataFits('😀'.repeat(Math.floor(m/4))));assert(!importMetadataFits('😀'.repeat(Math.floor(m/4)+1)));
});
test('many huge archive plans use bounded 4MiB chunks and retain all unique URIs',()=>{
 const plan=uniqueImportPlan(Array.from({length:400},(_,i)=>importBookPlan('file:///漫画/'+(i%200)+'.zip')));
 assert.equal(plan.length,200);
 let totalSize=0,maxChunk=0,blocks=0;
 for(let i=0;i<plan.length;i++){
   const size=(2+i%7)*1024**3+13;
   for(let at=0;at<size;){const len=largeIdentityChunk(size,at);assert(len>0&&len<=LARGE_IDENTITY_BLOCK);maxChunk=Math.max(maxChunk,len);at+=len;totalSize+=len;blocks++;}
 }
 assert.equal(maxChunk,4*1024*1024);assert(totalSize>900*1024**3);assert(blocks>200000);
});
test('reused block hashing covers exact unpadded last bytes and matches one-shot SHA256',()=>{
 const bytes=Buffer.alloc(11*1024*1024+13);for(let i=0;i<bytes.length;i++){bytes[i]=i%251;}
 const old=createHash('sha256');for(let off=0;off<bytes.length;off+=1048576){old.update(bytes.subarray(off,Math.min(bytes.length,off+1048576)));}
 const block=Buffer.alloc(LARGE_IDENTITY_BLOCK),fresh=createHash('sha256');let offset=0;
 while(offset<bytes.length){const n=largeIdentityChunk(bytes.length,offset);bytes.copy(block,0,offset,offset+n);fresh.update(block.subarray(0,n));offset+=n;}
 assert.equal(old.digest('hex'),fresh.digest('hex'));
});
test('cancel only the in-flight task; no late identity progress; next task is never allowed',()=>{
 let canceled=0,seen=[];
 const control=new ShelfImportControl(p=>seen.push(p));
 control.bind(()=>canceled++);control.report(1,4);control.cancel();control.report(3,4);control.unbind();
 assert.equal(canceled,1);assert.deepEqual(seen,[25]);assert.throws(()=>control.check());
});
test('single sequential writer, early worker RDB guard and exact bounded digest path are retained',()=>{
 const base='../entry/src/main/ets/';
 const read=p=>readFileSync(new URL(base+p,import.meta.url),'utf8');
 const parsing=read('service/BookParsing.ets'),tasks=read('service/BookTasks.ets'),library=read('service/Library.ets'),comic=read('service/ComicBook.ets'),index=read('pages/Index.ets');
 assert.match(parsing,/md\.updateSync\(\{data:length===bytes.length\?bytes:bytes.subarray\(0,length\)\}\)/);
 assert.match(tasks,/!taskpool\.Task\.isCanceled\(\)/);assert.match(tasks,/taskpool.cancel\(task\)/);
 assert.match(comic,/importMetadataFits\(JSON.stringify\(book\)\)/);
 assert.match(library,/importMetadataFits\(JSON.stringify\(book\)\)/);
 assert.match(index,/for \(let i = 0; i < plan\.length && !this\.cancelled; i\+\+\)/);
 assert.match(index,/await Library\.import\(entry.uri, false, entry.sourceRoot,control,hint,\(\):void=>\{if\(!nextMaySkip\)\{scheduleNext\(i\);\}\}\)/);
});
