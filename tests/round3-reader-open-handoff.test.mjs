import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { stripTypeScriptTypes } from 'node:module';
const get=p=>readFileSync(new URL('../entry/src/main/ets/'+p,import.meta.url),'utf8');
function section(s,a,b){const i=s.indexOf(a),j=s.indexOf(b,i+1);assert.ok(i>=0&&j>i,a);return s.slice(i,j);}
const library=get('service/Library.ets'),index=get('pages/Index.ets');
function handoff(){
 let now=1,calls=[],timers=new Map(),next=1;
 const methods=section(library,'  static beginReaderOpen(', '  static async prepare(');
 const fields=section(library,'  private static readerOpenSerial','  static context:');
 const c={appUiText:v=>v,Date:{now:()=>now},setTimeout(fn){const id=next++;timers.set(id,fn);return id},clearTimeout(id){timers.delete(id)},prepare(id){let resolve,reject;const task=new Promise((y,n)=>{resolve=y;reject=n});calls.push({id,task,resolve,reject});return task}};
 vm.runInNewContext(stripTypeScriptTypes('class Library{'+fields+methods+'static prepare(id){return prepare(id)}}globalThis.Library=Library;'),c);
 return {L:c.Library,calls,expire:(ms=>{now+=ms;for(const fn of [...timers.values()])fn()})};
}
test('R3 clicked book starts source preparation once before route, consumes exactly once, then new open validates again',async()=>{
 const {L,calls}=handoff();const a=L.beginReaderOpen('a');assert.equal(calls.length,1);
 assert.equal(L.beginReaderOpen('a'),a);assert.equal(calls.length,1);
 const task=L.consumeReaderOpen('a');assert.equal(task,calls[0].task);calls[0].resolve('fixture a');assert.equal(await task,'fixture a');
 const again=L.consumeReaderOpen('a');assert.equal(calls.length,2);assert.equal(again,calls[1].task);calls[1].resolve('fresh');assert.equal(await again,'fresh');
});
test('R3 direct entry, expired, cancelled, rapid switch and rejected preparation cannot consume old or foreign book',async()=>{
 const {L,calls,expire}=handoff();const a=L.beginReaderOpen('a'),b=L.beginReaderOpen('b');L.cancelReaderOpen(a);
 const btask=L.consumeReaderOpen('b');assert.equal(btask,calls.at(-1).task);assert.equal(calls.at(-1).id,'b');calls.at(-1).resolve('b');await btask;
 const old=L.beginReaderOpen('a');expire(60_000);const fresh=L.consumeReaderOpen('a');assert.notEqual(fresh,calls.at(-2).task);calls.at(-1).resolve('fresh');await fresh;
 const cancelled=L.beginReaderOpen('a');L.cancelReaderOpen(cancelled);const direct=L.consumeReaderOpen('a');assert.equal(direct,calls.at(-1).task);calls.at(-1).resolve('direct');await direct;
 L.beginReaderOpen('c');calls.at(-1).reject(new Error('source unavailable'));await assert.rejects(L.consumeReaderOpen('c'),/source unavailable/);
 L.beginReaderOpen('a');const different=L.consumeReaderOpen('z');assert.equal(calls.at(-1).id,'z');calls.at(-1).resolve('z');await different;
});
test('R3 Index only begins clicked non-folder book, blocks duplicate taps and unwinds failed routes before retry',async()=>{
 const events=[];const autoUpdates=[];let reject;const c={appUiText:v=>v,Library:{current:{id:'previous'},beginReaderOpen(id){events.push('begin:'+id);return 3},cancelReaderOpen(token){events.push('cancel:'+token)}},pushUrl(){events.push('route');return new Promise((_,no)=>{reject=no})}};
 const methods=section(index,'  private open(book: Book): void {','  private openRecent(): void {');
 vm.runInNewContext(stripTypeScriptTypes('class H{'+methods+'}globalThis.H=H;'),c);
 const h=new c.H();Object.assign(h,{foreground:true,latestShelfBook:b=>b,openingReader:false,folderMotion:'idle',queryController:{stopEditing(){}},route:{active:()=>true,push:c.pushUrl},openFolderWithMotion:b=>events.push('folder:'+b.id),toast:()=>events.push('toast'),updateAutoSyncVisibility(){autoUpdates.push(this.openingReader)}});
 h.open({id:'folder',folderUri:'fixture'});h.open({id:'a'});h.open({id:'b'});assert.deepEqual(events,['folder:folder','begin:a','route']);assert.equal(c.Library.current.id,'a');reject(new Error('route failed'));await Promise.resolve();await Promise.resolve();
 assert.deepEqual(events,['folder:folder','begin:a','route','cancel:3','toast']);assert.equal(h.openingReader,false);assert.equal(c.Library.current.id,'previous');assert.deepEqual(autoUpdates,[true,false]);
 h.open({id:'b'});assert.equal(c.Library.current.id,'b');assert.equal(events.at(-1),'route');
 assert.match(index,/current\(\) && this\.foreground && !this\.openingReader/);
});