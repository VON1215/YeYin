import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {performance} from 'node:perf_hooks';
import {inspectImportSelections,persistImportSelections,IMPORT_SELECTION_LANES,IMPORT_PERMISSION_BATCH,ShelfImportSource} from '../entry/src/main/ets/service/ShelfImport.ts';
const formats=['txt','epub','pdf','mobi','azw3','cbz','zip'];
const make=(uri,dir=false)=>Object.assign(new ShelfImportSource(),{uri,directory:dir});
const delay=ms=>new Promise(r=>setTimeout(r,ms));
test('mixed 1011 choices are checked with max four active read-only probes, in exact original order, all formats and independent failures',async t=>{
 const inputs=Array.from({length:1011},(_,i)=>'fixture-'+i+'.'+formats[i%formats.length]);
 let active=0,peak=0,closed=0,started=0;
 const probe=async(uri)=>{started++;active++;peak=Math.max(peak,active);try{await Promise.resolve();if(uri.startsWith('fixture-3.'))throw Error('denied');if(uri.startsWith('fixture-7.'))return undefined;return make(uri,uri.startsWith('fixture-25.'));}finally{active--;closed++;}};
 const first=performance.now();const serial=[];let failures=0;for(const input of inputs){try{const p=await probe(input);if(p)serial.push(p);else failures++;}catch(_){failures++;}}
 const elapsedSerial=performance.now()-first;active=0;peak=0;closed=0;started=0;
 const start=performance.now(),parallel=await inspectImportSelections(inputs,probe,()=>true),elapsedParallel=performance.now()-start;
 assert.equal(peak,IMPORT_SELECTION_LANES);assert.equal(started,1011);assert.equal(closed,1011);assert.equal(parallel.failed,failures);assert.deepEqual(parallel.sources,serial);
 t.diagnostic('synthetic microtask probe shape; serial '+elapsedSerial.toFixed(1)+'ms vs bounded four-lane '+elapsedParallel.toFixed(1)+'ms; not a device benchmark');
});
test('cancel/dispose during mixed probe launches no next handle and drains existing four',async()=>{
 let active=true,started=0,closed=0;
 const p=inspectImportSelections(Array.from({length:100},(_,i)=>String(i)),async uri=>{started++;await delay(2);active=false;closed++;return make(uri);},()=>active);
 const result=await p;assert.equal(started,4);assert.equal(closed,4);assert.deepEqual(result.sources,[]);
});
test('64-policy explicit batch persistence reduces native calls; exceptions retry independently and cancellation stops new fallback work',async()=>{
 const selected=Array.from({length:1011},(_,i)=>'file:'+i);let batchCalls=0,singleCalls=0,all=[];
 for(let i=0;i<selected.length;i+=IMPORT_PERMISSION_BATCH){all.push(...await persistImportSelections(selected.slice(i,i+IMPORT_PERMISSION_BATCH),async uris=>{batchCalls++;assert(uris.length<=64);},async()=>{singleCalls++;return true;},()=>true));}
 assert.equal(batchCalls,16);assert.equal(singleCalls,0);assert.equal(all.length,1011);assert(all.every(Boolean));
 const uris=selected.slice(0,4),seen=[];
 const partial=await persistImportSelections(uris,async()=>{throw Error('partial SDK result')},async uri=>{seen.push(uri);return uri!==uris[1];},()=>true);
 assert.deepEqual(partial,[true,false,true,true]);assert.deepEqual(seen,uris);
 let active=true;const stopped=await persistImportSelections(uris,async()=>{throw Error('partial')},async()=>{active=false;return true;},()=>active);
 assert.deepEqual(stopped,[]);assert.deepEqual(await persistImportSelections(selected,async()=>assert.fail('oversized'),async()=>false,()=>true),[]);
});
test('UI only submits confirmed picker exact URI grants, all SHA workers use proven buffer and DB writer stays serialized',()=>{
 const src=f=>readFileSync(new URL('../entry/src/main/ets/'+f,import.meta.url),'utf8');
 const index=src('pages/Index.ets'),library=src('service/Library.ets'),tasks=src('service/BookTasks.ets'),parsing=src('service/BookParsing.ets');
 const picker=index.slice(index.indexOf('  private async pick()'),index.indexOf('  private requestImportCancel'));
 const confirm=index.slice(index.indexOf('  private async confirmImportSelection()'),index.indexOf('  private async importPlan('));
 assert.match(picker,/inspectImportSelections\(uris/);assert.match(picker,/finally\{await fs.close\(file\);\}/);
 assert.match(confirm,/if\(this.cancelled\|\|this.disposed\)\{break;\}/);assert.match(confirm,/Library.persistSelectedSources\(chunk.map/);
 assert.match(library,/fileShare.PolicyInfo\[\]/);assert.match(library,/fileShare.OperationMode.READ_MODE/);assert.match(tasks,/bookIdentity\(uri,format,true,/);
 assert.match(parsing,/const buffer=new ArrayBuffer\(Math.min\(size,LARGE_IDENTITY_BLOCK\)\)/);
 assert.match(library,/await Library.writeRebuilt\(book, old, true,!automatic\)/);
 assert.match(index,/await Library.import\(entry.uri, false, entry.sourceRoot,control,hint/);
});
