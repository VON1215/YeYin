import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {readingDataFileKind} from '../entry/src/main/ets/model/ReadingDataFileKind.ts';
const read=p=>readFileSync(new URL('../entry/src/main/ets/'+p,import.meta.url),'utf8');
const bytes=text=>new TextEncoder().encode(text);
test('file routing is based on exact content magic, never filename or guessed SQLite',()=>{
 for(const payload of ['SQLite format 3\0','SQLite format 3\0\u0001\u0002'])assert.equal(readingDataFileKind(bytes(payload)),'sqlite');
 for(const payload of ['{"format":"yueting-reading-data"}',' \r\n\t{"version":4}','\uFEFF\n{}'])assert.equal(readingDataFileKind(bytes(payload)),'json');
 for(const payload of ['SQLite format 3','SQLite format 3x','[{}]','png','', '\u0000{"version":4}'])assert.equal(readingDataFileKind(bytes(payload)),'invalid');
 // A long JSON whitespace prefix is only a candidate: the strict JSON codec
 // still must parse the full bounded contents before any merge.
 assert.equal(readingDataFileKind(bytes(' '.repeat(4096))),'json');
});
test('selected-file magic is read from bounded read-only source, checked again for mutation and wiped',()=>{
 const service=read('service/LocalReadingDataFileV4.ets');
 const a=service.indexOf('static async detectFileKind('),b=service.indexOf('static async readFile(',a);
 assert.ok(a>=0&&b>a);
 const m=service.slice(a,b);
 assert.match(m,/fs\.open\(uri,\s*fs\.OpenMode\.READ_ONLY\)/);
 assert.match(m,/Math\.min\(4096,\s*before\.size\)/);
 assert.match(m,/before\.size\s*!==\s*after\.size/);
 assert.match(m,/readingDataFileKind\(bytes\)/);
 assert.match(m,/finally\s*\{[^}]*bytes\.fill\(0\)[^}]*fs\.close\(file\)/);
 assert.doesNotMatch(m,/WRITE_ONLY|CREATE|\.endsWith|\.json|\.db/);
});
import vm from 'node:vm';
import {stripTypeScriptTypes} from 'node:module';
test('actual selected-file detector handles short reads, closes input and rejects mutation without trusting extension',async()=>{
 const file=read('service/LocalReadingDataFileV4.ets');
 const start=file.indexOf('  static async detectFileKind('),end=file.indexOf('  static async readFile(',start);
 async function detect(data,mutated=false){
   let off=0,statCalls=0,closed=0,maxRead=0;
   const ctx={readingDataFileKind,fs:{OpenMode:{READ_ONLY:1},open:async(uri,mode)=>{assert.equal(uri,'renamed.unrelated');assert.equal(mode,1);return{fd:3}},stat:async()=>({size:data.length,mtime:mutated&&++statCalls>1?2:1}),read:async(_fd,buffer)=>{maxRead=Math.max(maxRead,buffer.byteLength);const n=Math.min(5,buffer.byteLength,data.length-off);new Uint8Array(buffer).set(data.slice(off,off+n));off+=n;return n},close:async()=>{closed++}}};
   vm.createContext(ctx);vm.runInContext(stripTypeScriptTypes('class F{'+file.slice(start,end)+'};globalThis.F=F;'),ctx);
   if(mutated){await assert.rejects(ctx.F.detectFileKind('renamed.unrelated'),/changed/);}else{return [await ctx.F.detectFileKind('renamed.unrelated'),maxRead,closed];}
   assert.equal(closed,1);
 }
 assert.deepEqual(await detect(bytes('SQLite format 3\0'+ '0'.repeat(5000))),['sqlite',4096,1]);
 assert.deepEqual(await detect(bytes(' {"format":"yueting-reading-data"}')),['json',34,1]);
 await detect(bytes('{"version":4}'),true);
 assert.deepEqual(await detect(bytes('')),['invalid',0,1]);
});
