import {ReadingSessionGate} from '../entry/src/main/ets/service/ReadingSessionGate.ts';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {stripTypeScriptTypes} from 'node:module';
import vm from 'node:vm';
const read=p=>readFileSync(new URL('../entry/src/main/ets/'+p,import.meta.url),'utf8');
const feed=read('service/RecentReadFeed.ets').replace(/^import[^\r\n]*\r?\n/gm,'').replaceAll('export ','');
function model(){const context={Book:class{constructor(){this.chapters=[];this.folderUri='';}},shelfChapterCount:b=>b.shelfChapterCount??b.chapters?.length??0};vm.runInNewContext(stripTypeScriptTypes(feed+';globalThis.F=RecentReadFeed;globalThis.P=RecentReadProjection;'),context);return context;}
const b=(id,time)=>({id,title:'Book '+id,format:'cbz',fingerprint:'fp'+id,parserVersion:1,cover:'cache/'+id,cache:'cache',chapters:[{text:'private synthetic chapter'}],lastRead:time,chapter:1,paragraph:2,character:3});
test('pending actual local read projects a new recent card immediately, stable same book, reject restores previous order and no full chapter data',()=>{
 const c=model(),p=new c.P();p.setBase([b('a',10),b('b',8)],p.revision());const off=c.F.subscribe(e=>p.apply(e));
 const next=c.F.capture(b('c',20),1,2,3,20);assert.deepEqual(Array.from(next.book.chapters),[]);c.F.send(next,'pending');assert.deepEqual(Array.from(p.rows(),x=>x.id),['c','a','b']);
 c.F.send(next,'reject');assert.deepEqual(Array.from(p.rows(),x=>x.id),['a','b']);
 const second=c.F.capture(b('c',21),2,0,0,21);c.F.send(second,'pending');c.F.send(second,'commit');
 const third=c.F.capture(b('c',22),3,0,0,22);c.F.send(third,'pending');assert.equal(p.rows()[0].chapter,3);c.F.send(second,'reject');assert.equal(p.rows()[0].chapter,3);
 const rev=p.revision();p.setBase([b('a',10)],rev-1);assert.equal(p.rows()[0].id,'c');c.F.send(third,'commit');p.remove('c');assert.deepEqual(Array.from(p.rows(),x=>x.id),['a','b']);off();
});
test('actual Library progress sends ordinary pending before DB wait; shadow no-movement emits nothing; failed write rejects',async()=>{
 const c=model(),src=read('service/Library.ets'),start=src.indexOf('  static async progress(book:'),end=src.indexOf('  static async addReadingTime(',start);
 const events=[];c.F.subscribe(e=>events.push(e.kind));let release;const gate=new Promise(r=>release=r);let fail=false;
 Object.assign(c,{readingSessionGate:new ReadingSessionGate(),RecentReadFeed:c.F,ProgressSyncRecord:class{},validateProgressSyncRecord:x=>x,progressSyncIdValid:()=>false,relationalStore:{TransactionType:{IMMEDIATE:1}},db:{async createTransaction(){return {async querySql(){return {goToFirstRow:()=>true,close(){}}},async execute(){if(fail)throw Error('db')},async commit(){},async rollback(){}}}},gate});
 vm.runInNewContext(stripTypeScriptTypes('class Library{static progressQueue=Promise.resolve();static portableResetTimes=new Map();static restoredAccountPositions=new WeakMap();static resumeAccountReadingScope(){return gate;}static localAccountScope(book){return Library.restoredAccountPositions.has(book)?"account":"";}static db(){return db;}'+src.slice(start,end)+'};globalThis.L=Library;'),c);
 const ordinary=b('a',20),task=c.L.progress(ordinary,50);assert.deepEqual(events,['pending']);release();await task;assert.deepEqual(events,['pending','commit']);
 const shadow=b('b',25);c.L.restoredAccountPositions.set(shadow,{shadowOnly:true,record:{chapter:1,paragraph:2,character:3}});await c.L.progress(shadow,50);assert.deepEqual(events,['pending','commit']);
 fail=true;await assert.rejects(c.L.progress(b('c',30),50));assert.deepEqual(events,['pending','commit','pending','reject']);
});
test('retained root recent projection only changes visual array on real new/order changes; unknown/deleted require verification',async()=>{
 const c=model(),src=read('pages/Index.ets'),a=src.indexOf('  private recentIdentity('),z=src.indexOf('  private prepareRootBacking(',a),vis=src.slice(src.indexOf('  private shelfVisualKey('),src.indexOf('  private shelfProgressText('));
 const checks=[],pending=[];c.Library={shelfVisibleBooksByIds:ids=>{checks.push(ids);return new Promise(r=>pending.push(r));}};
 vm.runInNewContext(stripTypeScriptTypes('class H{'+vis+src.slice(a,z)+'};globalThis.H=H;'),c);
 const old=b('a',10),newer=b('b',20),projection=new c.P();projection.setBase([old],0);const byId=new Map([['a',old],['b',newer]]);
 const source={getById:id=>byId.get(id)};let warm=0,warmActive;
 const h=Object.assign(new c.H(),{recentProjection:projection,recentUnknown:new Map(),recentInvalidated:new Map(),recentChecks:new Map(),recentCheckSequence:0,recentCoverGeneration:0,rootRecent:[old],rootRecentLatest:new Map([['a',old]]),recent:[old],rootSnapshot:{recent:[old],groupMembers:[],folderEntries:new Map()},rootSource:source,activeSource:()=>source,foreground:false,appActive:true,disposed:false,prepareCoverFrames(_r,_w,_f,active){warm++;warmActive=active;}});
 const event=(book,sequence,kind)=>({book,sequence,kind});
 h.onRecentRead(event(newer,1,'pending'));assert.deepEqual(Array.from(h.rootRecent,x=>x.id),['b','a']);assert.equal(warm,1);assert.equal(warmActive(),true);const stable=h.rootRecent,stableRecent=h.recent;
 h.onRecentRead(event({...newer,lastRead:21,chapter:7},2,'pending'));assert.equal(h.rootRecent,stable);assert.equal(h.recent,stableRecent);assert.equal(h.rootRecentLatest.get('b').chapter,7);assert.equal(h.rootSnapshot.recent[0].chapter,7);assert.equal(warm,1);assert.equal(warmActive(),true);
 h.onRecentRead(event(b('x',50),3,'pending'));assert.equal(checks.length,0);h.onRecentRead(event(b('x',50),3,'commit'));assert.equal(checks.length,1);h.onRecentRead(event({id:'x'},4,'remove'));pending[0]([b('x',50)]);await Promise.resolve();assert.equal(h.rootRecent.some(x=>x.id==='x'),false);
 h.onRecentRead(event({id:'b'},5,'remove'));h.onRecentRead(event(newer,2,'commit'));assert.deepEqual(Array.from(h.rootRecent,x=>x.id),['a']);
});
