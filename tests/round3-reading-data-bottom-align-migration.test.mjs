import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {stripTypeScriptTypes} from 'node:module';
import vm from 'node:vm';
import {model,semantics} from './reading-data-preferences-test-model.mjs';
import {READER_BOTTOM_ALIGN_REVISION,resolveReaderBottomAlignPreference} from '../entry/src/main/ets/model/ReaderBottomAlign.ts';

const library=readFileSync(new URL('../entry/src/main/ets/service/Library.ets',import.meta.url),'utf8');
const marker='readerBottomAlignRevision',journalKey=semantics.READING_DATA_PREFERENCES_JOURNAL;
const rev=(counter,time=1000+counter)=>({writer:'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',counter,time});
const row=(key,value,counter)=>semantics.preferenceRow(key,value,rev(counter));
const archive=(...rows)=>Object.assign(new model.ReadingDataArchive(),{preferences:rows});
const plain=x=>JSON.parse(JSON.stringify(x));
function harness(values){
 const items=new Map(Object.entries(values)),events=[];let count=0,fail=false;
 const pref={async has(k){return items.has(k)},async get(k,d){return items.has(k)?items.get(k):d},async put(k,v){events.push(['put',k]);items.set(k,v)},async delete(k){events.push(['delete',k]);items.delete(k)},async flush(){events.push(['flush']);if(fail){fail=false;throw Error('fixture flush failure')}}};
 const fakeDb={name:'initialized db'};
 const Journal={async observeRevision(db,r){assert.equal(db,fakeDb);count=Math.max(count,r.counter);events.push(['observe',r.counter]);},async reserveRevision(db,min){assert.equal(db,fakeDb);events.push(['reserve',min]);return rev(++count,Math.max(1000+count,min));}};
 const ctx={...model,...semantics,READER_BOTTOM_ALIGN_REVISION,resolveReaderBottomAlignPreference,ReadingDataRevisionJournal:Journal};
 const start=library.indexOf('  private static async migrateReaderBottomAlignPreference(');
 assert.ok(start>=0,'production startup migration helper');
 const end=library.indexOf('\n  private static async loadBasicReadingStyle',start);assert.ok(end>start);
 const classes=library.slice(library.indexOf('class PortablePreferenceWrite'),library.indexOf('export class Library'));
 vm.createContext(ctx);vm.runInContext(stripTypeScriptTypes(classes+'\nclass Library { static style={}; '+library.slice(start,end)+' }\nglobalThis.L=Library;'),ctx);
 const run=()=>ctx.L.migrateReaderBottomAlignPreference(pref,fakeDb);
 return{items,events,run,style:ctx.L.style,failNext:()=>fail=true};
}
test('startup reconciles prior false raw+journal and already-divergent true raw/false journal, preserves unrelated preferences and is idempotent',async()=>{
 for(const raw of [false,true]){
  const old=archive(row('bottomAlign',false,15),row('fontSize',28,7),row('lineSpacing',12,9));
  const h=harness({bottomAlign:raw,[marker]:2,[journalKey]:JSON.stringify(old),fontSize:28,lineSpacing:12});
  await h.run();
  assert.equal(h.items.get('bottomAlign'),true);assert.equal(h.items.get(marker),2);assert.equal(h.style.bottomAlign,true);
  const restored=semantics.parsePreferenceJournal(h.items.get(journalKey)),next=semantics.preferenceBaseline('bottomAlign',true,restored);
  assert.equal(next.value,true);assert.ok(next.revision.time>old.preferences[0].revision.time);assert.ok(next.revision.counter>15);
  for(const key of ['fontSize','lineSpacing'])assert.deepEqual(plain(restored.preferences.find(x=>x.key===key)),plain(old.preferences.find(x=>x.key===key)));
  assert.equal(h.items.get('fontSize'),28);assert.equal(h.items.get('lineSpacing'),12);
  assert.equal(h.events.filter(x=>x[0]==='flush').length,1);
  const before=h.events.length;await h.run();assert.equal(h.events.length,before,'no second migration/write/revision on restart');
 }
});
test('startup migration creates no preference journal for existing unversioned baseline and does not repair unrelated inconsistent values',async()=>{
 const fresh=harness({bottomAlign:false,[marker]:1});await fresh.run();assert.equal(fresh.items.get('bottomAlign'),true);assert.equal(fresh.items.get(marker),2);assert.equal(fresh.items.has(journalKey),false);
 const old=archive(row('bottomAlign',false,2),row('fontSize',29,8)),h=harness({bottomAlign:true,[marker]:2,[journalKey]:JSON.stringify(old),fontSize:22});
 await h.run();const j=semantics.parsePreferenceJournal(h.items.get(journalKey));assert.throws(()=>semantics.preferenceBaseline('fontSize',22,j),/no longer matches/);assert.equal(h.items.get('fontSize'),22);
});
test('failed startup migration restores raw value, marker and prior journal together, then retries without data loss',async()=>{
 const old=archive(row('bottomAlign',false,15),row('fontSize',28,7));const values={bottomAlign:false,[marker]:1,[journalKey]:JSON.stringify(old),fontSize:28};
 const h=harness(values);h.failNext();await assert.rejects(h.run(),/migration.*saved|preferences not saved/i);assert.deepEqual(Object.fromEntries(h.items),values);
 await h.run();assert.equal(h.items.get('bottomAlign'),true);assert.equal(semantics.parsePreferenceJournal(h.items.get(journalKey)).preferences.find(x=>x.key==='bottomAlign').value,true);
});
test('initialization calls this single-key migration before exposing the database store',()=>{
 assert.match(library,/await Library\.migrateReaderBottomAlignPreference\(Library\.pref,db\);\s*Library\.store = db/);
});