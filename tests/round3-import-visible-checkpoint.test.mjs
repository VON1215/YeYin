import { shelfImportResultText, shelfImportProgressText } from '../entry/src/main/ets/service/AppLanguage.ts';
import test from 'node:test';import assert from 'node:assert/strict';import {readFileSync} from 'node:fs';import vm from 'node:vm';import {stripTypeScriptTypes} from 'node:module';
import {REIMPORT_BATCH_SIZE,REIMPORT_PROOF_MS,ShelfImportControl,ShelfImportLookahead} from '../entry/src/main/ets/service/ShelfImport.ts';
import * as groups from '../entry/src/main/ets/service/BookGroups.ts';
import * as formats from '../entry/src/main/ets/model/BookFormats.ts';
const src=readFileSync(new URL('../entry/src/main/ets/pages/Index.ets',import.meta.url),'utf8');
const method=(a,b)=>src.slice(src.indexOf(a),src.indexOf(b,src.indexOf(a)+a.length));
function fixture({virtual=false,readFirst=false,failGroup=false}={}){
 let h,now=10000,hashes=0,attached=0,groupWrites=0,openCount=0;const committed=[],links=[],snapshots=[],events=[];
 const ctx={shelfImportResultText,shelfImportProgressText,appUiText:v=>v,...groups,...formats,REIMPORT_BATCH_SIZE,REIMPORT_PROOF_MS,ShelfImportControl,ShelfImportLookahead,Date:{now:()=>now},setTimeout:f=>{f();return 1;},console:{info(){},warn(){}},
 Library:{fileName:x=>x,async prefetchBookIdentity(_u,_r,c){hashes++;return new Promise(resolve=>{c.bind(()=>{hashes--;resolve(undefined)});queueMicrotask(()=>{if(!c.canceled()){hashes--;c.unbind();resolve(undefined);}})})},
 async import(uri,_a,_r,c,_hint,onReady){c.check();events.push('write:'+uri);committed.push(uri);now+=100;onReady();return{id:uri,format:'txt',folderUri:''}},async root(){},async link(_r,id){links.push(id)},beginReaderOpen(){assert.equal(hashes,0);assert.equal(attached,committed.length);events.push('beginReader');return 1;},cancelReaderOpen(){}},
 ReadingDataOrganizationV2:{async saveGroups(){if(failGroup)throw Error('fixture transaction failure');groupWrites++;},async attachVisible(){attached=committed.length;events.push('attach:'+attached)}}};
 const code=method('  private async importPlan(','  private async importFiles(')+method('  private requestImportCancel()','  private async confirmImportSelection(')+method('  private open(book: Book)','  private openRecent()');
 vm.createContext(ctx);vm.runInContext(stripTypeScriptTypes('class H{'+code+'};globalThis.H=H;'),ctx);h=new ctx.H();
 Object.assign(h,{busy:false,latestShelfBook:b=>b,foreground:true,disposed:false,folderMotion:'idle',managing:false,openingReader:false,route:{active:()=>true,push:async()=>{openCount++;h.foreground=false;events.push('reader');}},queryController:{stopEditing(){}},updateAutoSyncVisibility(){},activeGroup:'',activeRoot:'',groups:[],cancelled:false,toast(){},async saveGroups(){groupWrites++;return true;},async reload(_mark,checkpoint){snapshots.push([committed.length,checkpoint===true]);if(virtual&&checkpoint) assert.ok(groupWrites>0);if(!virtual&&checkpoint) assert.equal(links.length,committed.length);if(readFirst&&checkpoint&&snapshots.length===1){h.open({id:committed[0],format:'txt',folderUri:''});}return true}});
 const run=n=>h.importPlan(Array.from({length:n},(_,i)=>({uri:`fixture${i}.txt`,sourceRoot:virtual?'':'root',folderName:virtual?'Folder':''})),true);
 return {h,run,committed,links,snapshots,events,stats:()=>({hashes,attached,groupWrites,openCount})};
}
async function spin(until){for(let i=0;i<1000&&!until();i++)await Promise.resolve();assert.ok(until(),'state did not settle');}
test('actual import checkpoints publish first committed book and each 32 further books, never before durable association',async()=>{
 const f=fixture();await f.run(70);assert.deepEqual(f.snapshots,[[1,true],[33,true],[65,true],[70,false]]);assert.equal(f.links.length,70);assert.equal(f.stats().attached,70);
 const v=fixture({virtual:true});await v.run(70);assert.deepEqual(v.snapshots,[[1,true],[33,true],[65,true],[70,false]]);assert.equal(v.stats().groupWrites,4);
});
test('real import loop pauses before Reader, drains the next hash and organization commit, resumes only on visibility return',async()=>{
 const f=fixture({readFirst:true});const run=f.run(4);await spin(()=>f.stats().openCount===1);
 assert.equal(f.committed.length,1);assert.equal(f.stats().hashes,0);assert.equal(f.h.busy,true);assert.equal(f.h.importPausedForReader,true);assert.equal(f.stats().attached,1);
 await Promise.resolve();assert.equal(f.committed.length,1);
 f.h.foreground=true;f.h.openingReader=false;f.h.importResume();await run;
 assert.equal(f.committed.length,4);assert.equal(f.stats().hashes,0);assert.equal(f.h.busy,false);assert.equal(f.events.filter(x=>x==='reader').length,1);assert.equal(f.stats().attached,4);
});
test('cancel while paused retains already committed entries, no final duplicate organization write or remaining files',async()=>{
 const f=fixture({readFirst:true});const run=f.run(4);await spin(()=>f.stats().openCount===1);f.h.requestImportCancel();await run;
 assert.equal(f.committed.length,1);assert.equal(f.stats().attached,1);assert.deepEqual(f.events.filter(x=>x.startsWith('attach:')),['attach:1']);assert.equal(f.h.busy,false);
});
test('failed virtual group persistence never publishes an optimistic intermediate folder',async()=>{
 const f=fixture({virtual:true,failGroup:true});await f.run(3);assert.deepEqual(f.snapshots,[[3,false]]);assert.equal(f.stats().openCount,0);
});

test('failed Reader route releases the pause and resumes remaining committed imports without a stuck busy state',async()=>{
 const f=fixture({readFirst:true});f.h.route.push=async()=>{throw Error('fixture route failed')};await f.run(5);
 assert.equal(f.committed.length,5);assert.equal(f.h.busy,false);assert.equal(f.h.importPausedForReader,false);assert.equal(f.h.importResume,undefined);assert.equal(f.stats().hashes,0);
});
