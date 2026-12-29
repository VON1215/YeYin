import {model,semantics} from './reading-data-preferences-test-model.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFileSync } from 'node:fs';
import { stripTypeScriptTypes } from 'node:module';
import { BackupPortableSettings, ReadingBackup, parseBackupPortableSettings, parseReadingBackup } from '../entry/src/main/ets/model/ReadingBackup.ts';
import { normalizePageMotion } from '../entry/src/main/ets/model/PageTurn.ts';
import { normalizeScreenTimeout } from '../entry/src/main/ets/model/ScreenTimeout.ts';
import { normalizeShelfMode } from '../entry/src/main/ets/service/ShelfModes.ts';

test('portable settings are optional for older archives, strictly validated and allowlisted',()=>{
 const old=new ReadingBackup(); assert.equal(parseReadingBackup(JSON.stringify(old)).settings,undefined);
 const input=new BackupPortableSettings(); input.shelfType='compact';input.letterSpacing=1.5;input.apiKey='synthetic-key';input.endpoint='https://example.invalid';input.backgroundImage='/private/path';input.appLanguage='en';
 old.settings=input;
 const result=parseReadingBackup(JSON.stringify(old)).settings;
 assert.equal(result.shelfType,'compact');assert.equal(result.letterSpacing,1.5);
 for(const name of ['apiKey','endpoint','backgroundImage','appLanguage']) assert.equal(result[name],undefined);
 for(const change of [s=>s.fontSize=100,s=>s.hideReadingStatusBar='false',s=>s.screenTimeout=1234,s=>s.animation='unknown',s=>s.horizontalMargin=-20,s=>s.shelfType='bad']) {
   const s=new BackupPortableSettings();change(s);assert.throws(()=>parseBackupPortableSettings(s));
 }
});

const src=readFileSync(new URL('../entry/src/main/ets/service/Library.ets',import.meta.url),'utf8');
const extract=(start,end)=>{const a=src.indexOf(start),b=src.indexOf(end,a);assert.ok(a>=0&&b>a);return src.slice(a,b).trim().replace(/^static async \w+\(/,'async function(');};
class PortablePreferenceWrite { constructor(key,value){this.key=key;this.value=value} }
class PortablePreferencePrevious { constructor(key,had,value){Object.assign(this,{key,had,value})} }
function harness(){
 const values=new Map([['shelfType','classic'],['mixAudio','false'],['apiKey','fixture secret'],['backgroundImage','fixture path'],['fontSize',22]]);
 const style=Object.assign(new BackupPortableSettings(),{fontSize:22,animation:'none',theme:'paper',fontFamily:'privateFont',backgroundImage:'fixture path'});
 let flushFail=false,putFail='';
 const pref={async get(k,f){return values.has(k)?values.get(k):f},async has(k){return values.has(k)},async put(k,v){if(k===putFail){putFail='';throw Error('write fault')}values.set(k,v)},async delete(k){values.delete(k)},async flush(){if(flushFail){flushFail=false;throw Error('flush fault')}}};
 const Library={settingsPreferenceQueue:Promise.resolve(),pref,style,db(){return {}}};
 const ctx={...model,...semantics,ShelfRevision:{markPresentation(){}},ReadingDataRevisionJournal:{async reserveRevision(){return {writer:"aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",counter:1,time:1001}}},Library,BackupPortableSettings,parseBackupPortableSettings,normalizePageMotion,normalizeScreenTimeout,normalizeShelfMode,PortablePreferenceWrite,PortablePreferencePrevious,READER_EDGE_LAYOUT_REVISION:2};
 const commit=extract('private static async commitPreferenceBatch(','  static async restorePortablePreferencesV2(').replace(/^private static async \w+\(/,'async function(');
 Library.commitPreferenceBatch=vm.runInNewContext(stripTypeScriptTypes('('+commit+')'),ctx);
 const snapshot=vm.runInNewContext(stripTypeScriptTypes('('+extract('static async snapshotPortableSettings(','  /** Confirmed portable settings')+')'),ctx);
 const restore=vm.runInNewContext(stripTypeScriptTypes('('+extract('static async restorePortableSettings(','  private static async loadReadingStatusBar(')+')'),ctx);
 return {values,style,snapshot,restore,failFlush(){flushFail=true},failPut(k){putFail=k}};
}
test('actual portable preference service commits validated values and updates only portable in-memory fields',async()=>{
 const h=harness(), next=new BackupPortableSettings();next.shelfType='compact';next.fontSize=29;next.hideReadingStatusBar=false;next.mixAudio=true;
 await h.restore(next);
 assert.equal(h.values.get('fontSize'),29);assert.equal(h.values.get('hideReadingStatusBar'),false);assert.equal(h.values.get('mixAudio'),'true');
 assert.equal(h.style.fontSize,29);assert.equal(h.style.hideReadingStatusBar,false);
 assert.equal(h.values.get('apiKey'),'fixture secret');assert.equal(h.values.get('backgroundImage'),'fixture path');
 assert.equal(h.style.theme,'paper');assert.equal(h.style.fontFamily,'privateFont');assert.equal(h.style.backgroundImage,'fixture path');
 const snap=await h.snapshot();assert.equal(snap.shelfType,'compact');assert.equal(snap.fontSize,29);assert.equal(snap.mixAudio,true);assert.equal(snap.backgroundImage,undefined);
});
test('actual batch restores previous preferences and never publishes style on write or flush failure',async()=>{
 for(const fault of ['flush','put']){
   const h=harness();const original=Array.from(h.values.entries()).sort(); const next=new BackupPortableSettings();next.fontSize=31;next.shelfType='compact';
   if(fault==='flush')h.failFlush();else h.failPut('fontSize');
   await assert.rejects(h.restore(next)); assert.deepEqual(Array.from(h.values.entries()).sort(),original);assert.equal(h.style.fontSize,22);
   await h.restore(next);assert.equal(h.style.fontSize,31);
 }
});
