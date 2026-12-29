import * as mobiFormats from '../entry/src/main/ets/model/BookFormats.ts';
import {MOBI_PARSER_VERSION,MOBI_TOC_VERSION} from '../entry/src/main/ets/model/MobiBookModel.ts';
const formatHelpers={...mobiFormats,MOBI_PARSER_VERSION,MOBI_TOC_VERSION};
import {test} from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs';import vm from 'node:vm';import {stripTypeScriptTypes} from 'node:module';
const source=fs.readFileSync(new URL('../entry/src/main/ets/pages/Reader.ets',import.meta.url),'utf8');
const start=source.indexOf('  private async prepare(): Promise<void>');const end=source.indexOf('\n  private ',start+8);
assert.ok(start>=0&&end>start);
function pending(){let finish;const promise=new Promise(resolve=>finish=resolve);return{promise,finish}}
function fixture(){const calls=[];const fonts=pending(),book=pending(),listen=pending(),rules=pending(),toc=pending(),marks=pending(),notes=pending();const selected={id:'original',chapters:[{title:'one'}]};
const Library={current:selected,consumeReaderOpen:()=>{calls.push('book');return book.promise;},setting:()=>{calls.push('toc');return toc.promise;},marks:()=>{calls.push('marks');return marks.promise;},notes:()=>{calls.push('notes');return notes.promise;}};
const ctx={Library,decodeCollapsedToc:(value)=>value,console:{info(){}}};vm.runInNewContext(stripTypeScriptTypes('class Reader{'+source.slice(start,end)+readerMethod('applyReaderSpeechReturn()')+'};globalThis.Reader=Reader;'),Object.assign(ctx,formatHelpers));const reader=new ctx.Reader();
Object.assign(reader,{book:{id:''},generation:0,readerSpeechAnchor:undefined,bodyHeight:640,pageVisible:true,prepared:false,loading:true,prepareReaderFonts:()=>{calls.push('fonts');return fonts.promise;},syncSpeechState:()=>calls.push('speech'),loadListeningRecord:()=>{calls.push('listen');return listen.promise;},loadReplacements:()=>{calls.push('rules');return rules.promise;},currentTocEntries:()=>[],refreshToc:()=>calls.push('refresh'),syncReadingClock:()=>calls.push('clock'),repaginate:async()=>calls.push('paginate'),openPendingListen:()=>calls.push('open-listen')});
return {reader,Library,fonts,book,listen,rules,toc,marks,notes,selected,calls};}
async function flush(){for(let i=0;i<15;i++)await Promise.resolve();}
test('latest Reader starts independent book and selected font tasks concurrently, and only rules gate actual first layout',async()=>{
 const h=fixture();const run=h.reader.prepare();await flush();assert.ok(h.calls.includes('book')&&h.calls.includes('fonts'));assert.equal(h.reader.prepared,false); h.book.finish(h.selected);await flush();assert.equal(h.calls.includes('paginate'),false);h.fonts.finish();await flush();
 assert.ok(h.calls.includes('rules'));assert.equal(h.reader.prepared,false);for(const name of ['listen','toc','marks','notes','refresh'])assert.ok(!h.calls.includes(name),name);h.rules.finish();await run;assert.equal(h.reader.prepared,true);assert.ok(h.calls.includes('paginate'));for(const name of ['listen','toc','marks','notes','refresh'])assert.ok(!h.calls.includes(name),name);
});
test('R3-1 reader preparing an older selection cannot overwrite a newly selected book',async()=>{
 const h=fixture();const run=h.reader.prepare();await flush();h.Library.current={id:'different'};h.book.finish(h.selected);h.fonts.finish();await flush();assert.equal(h.Library.current.id,'different');assert.equal(h.reader.prepared,false);await run;
});
test('initial Reader paints selected book title on normal canvas, with no dedicated loading page and actual readable endpoint',()=>{
 assert.doesNotMatch(source,/if \(this.loading && !this.blocks.length\)/);
 assert.doesNotMatch(source,/Text\('正在排版'\)/);
 assert.match(source,/this.book.title = (?:selected|preview).title/);
 assert.match(source,/else if \(this.error\)|if \(this.error\)/);
 assert.match(source,/this.blocks = selected.blocks;[\s\S]*?this.markReadReady\(\)/);
 assert.match(source,/R3READREADY/);
 assert.match(source,/ReaderFontStore.restoreSelected\(/);
});
function readerMethod(name){const from=source.indexOf('  private '+name);assert.ok(from>=0,name);const to=source.indexOf('\n  private ',from+3);return source.slice(from,to);}
test('actual first page logs one anonymous readiness endpoint, then asynchronously requests metadata; disposed reader does not start it',()=>{
 const calls=[],timers=[],logs=[];
 const ctx={console:{info:value=>logs.push(value)},setTimeout:f=>{timers.push(f);return 1;},Date:{now:()=>140}};
 vm.createContext(Object.assign(ctx,formatHelpers));vm.runInContext(stripTypeScriptTypes('class Reader{'+readerMethod('markReadReady()')+'};globalThis.Reader=Reader;'),ctx);
 const r=new ctx.Reader();Object.assign(r,{readReadyRecorded:false,readStartedAt:100,pageVisible:true,readerDisposed:false,sourceAndFontsMs:12,readRulesMs:3,book:{id:'original-fixture',format:'txt'},blocks:[],currentEntry:{diskRestored:false,measureCalls:9},page:0,partialTargetParagraph:0,partialTargetCharacter:0,partialTargetPage:-1,openPendingListen(){calls.push('listen-panel')},sessionActive:false,loadReaderPreferences(){calls.push('preferences')},updateMarked(){calls.push('mark-anchors')},async loadListeningRecord(){calls.push('listen-record')}});
 r.markReadReady();assert.deepEqual(logs,[]);r.blocks=[{}];r.markReadReady();r.markReadReady();assert.equal(logs.length,1);assert.match(logs[0],/R3READREADY elapsedMs=40.*cacheHit=0 measureCalls=9 selectedPage=1 resume=0/);assert.ok(!logs[0].includes('original-fixture'));assert.deepEqual(calls,['listen-panel']);assert.equal(timers.length,1);timers[0]();assert.deepEqual(calls,['listen-panel','preferences','mark-anchors']);
 r.readReadyRecorded=false;r.markReadReady();r.readerDisposed=true;timers[1]();assert.deepEqual(calls,['listen-panel','preferences','mark-anchors','listen-panel']);
});
test('each reader detail is on-demand, deduplicated, retryable and cannot commit stale results',async()=>{
 const calls=[],requests=[];let rejectNext=false;
 const Library={setting:()=>new Promise(resolve=>{calls.push('toc');requests.push(resolve)}),marks:()=>rejectNext?Promise.reject(Error('fixture')):new Promise(resolve=>{calls.push('marks');requests.push(resolve)}),notes:()=>new Promise(resolve=>{calls.push('notes');requests.push(resolve)})};
 const ctx={Library,decodeCollapsedToc:v=>v,ReadingDataTocV3:{load:async(_id,_parser,_toc,legacy)=>legacy}};
 vm.createContext(Object.assign(ctx,formatHelpers));vm.runInContext(stripTypeScriptTypes('class Reader{'+readerMethod('ensureReaderDetails(')+'\n'+readerMethod('async loadReaderDetails(')+'};globalThis.Reader=Reader;'),ctx);
 const r=new ctx.Reader();Object.assign(r,{readerDisposed:false,prepared:true,book:{id:'original'},detailsReady:[false,false,false],detailsLoading:[false,false,false],detailsError:['','',''],detailsTasks:new Map(),currentTocEntries:()=>[],refreshToc:()=>calls.push('refresh'),updateMarked:()=>calls.push('marked'),publishMarks(marks){this.marks=marks},publishNotes(notes){this.notes=notes}});
 const a=r.ensureReaderDetails(0),b=r.ensureReaderDetails(0);assert.equal(a,b);assert.equal(r.detailsLoading[0],true);assert.deepEqual(calls,['toc']);requests[0]('[]');assert.equal(await a,true);assert.deepEqual(Array.from(r.detailsReady),[true,false,false]);assert.deepEqual(calls,['toc','refresh']);
 rejectNext=true;assert.equal(await r.ensureReaderDetails(1),false);assert.ok(r.detailsError[1]);assert.equal(r.detailsLoading[1],false);
 rejectNext=false;const latest=r.ensureReaderDetails(1);requests[1]([{id:'m'}]);assert.equal(await latest,true);assert.deepEqual(calls,['toc','refresh','marks','marked']);assert.deepEqual(Array.from(r.detailsReady),[true,true,false]);
 const note=r.ensureReaderDetails(2);r.readerDisposed=true;requests[2]([{id:'n'}]);assert.equal(await note,false);assert.equal(r.detailsReady[2],false);
});
test('font catalog is metadata only and choosing is the sole targeted native registration path',()=>{
 assert.match(readerMethod('async prepareFontCatalog()'),/ReaderFontStore.listOptions\(/);
 assert.doesNotMatch(readerMethod('async prepareFontCatalog()'),/restore(?:Downloaded|Imported|Selected)/);
 assert.match(readerMethod('async chooseFont('),/await ReaderFontStore.restoreSelected[\s\S]*?request !== this.fontChoiceGeneration[\s\S]*?option.registered !== false[\s\S]*?this.fontFamily = family[\s\S]*?this.repaginate\(/);
});test('ordinary ready reader never preloads offscreen tab bodies or font catalog, explicit entrypoints remain immediate',()=>{
 assert.doesNotMatch(source,/prewarmReaderDetails/);
 assert.doesNotMatch(readerMethod('markReadReady()'),/ensureReaderDetails|prepareFontCatalog/);
 assert.match(readerMethod('markReadReady()'),/if \(this.sessionActive \|\| this.showListening\) \{ this.loadListeningRecord/);
 assert.match(readerMethod('switchReaderPrimaryPanel('),/this.ensureReaderDetails\(tab\)/);
 assert.match(source,/this.styleSection = 3; this.prepareFontCatalog\(\)/);
 assert.match(source,/LazyForEach\(this.markSource/);
 assert.match(source,/LazyForEach\(this.noteSource/);
});
test('current page bookmark flag loads numeric chapter anchors only (no quote or note bodies)',()=>{
 const lib=fs.readFileSync(new URL('../entry/src/main/ets/service/Library.ets',import.meta.url),'utf8');
 const begin=lib.indexOf('static async markAnchors('),end=lib.indexOf('static async marks(',begin);assert.ok(begin>0&&end>begin);
 const body=lib.slice(begin,end);assert.match(body,/SELECT paragraph,character FROM marks WHERE book_id=\? AND chapter=\?/);assert.doesNotMatch(body,/quote|FROM notes/);
 assert.match(readerMethod('updateMarked()'),/markAnchorPending.has\(chapter\)[\s\S]*?Library.markAnchors\(bookId, chapter\)/);
});

test('Reader generation change while required replacements are pending rejects stale first layout',async()=>{
 const h=fixture();const run=h.reader.prepare();await flush();
 assert.ok(h.calls.includes('book')&&h.calls.includes('fonts'));
 h.book.finish(h.selected);h.fonts.finish();await flush();assert.ok(h.calls.includes('rules'));
 h.reader.generation++;h.rules.finish();await run;
 assert.equal(h.reader.prepared,false);assert.ok(!h.calls.includes('paginate'));
});
test('book annotation source publishes exact rows after initial query, delete and empty state',()=>{
 const context={};vm.createContext(context);vm.runInContext(stripTypeScriptTypes('class Reader{'+readerMethod('publishMarks(')+'\n'+readerMethod('publishNotes(')+'};globalThis.Reader=Reader;'),context);
 const r=new context.Reader(),events=[];r.markSource={replace(rows){events.push(['marks',rows])}};r.noteSource={replace(rows){events.push(['notes',rows])}};
 const marks=Array.from({length:4000},(_,id)=>({id,chapter:1,paragraph:id,character:0,quote:'fixture'}));
 const notes=[{id:4,chapter:2,text:'fixture'}];r.publishMarks(marks);r.publishNotes(notes);
 assert.equal(r.marks,marks);assert.equal(r.notes,notes);assert.equal(events.length,2);assert.equal(events[0][1].length,4000);
 const after=marks.slice(1);r.publishMarks(after);r.publishNotes([]);assert.equal(r.marks,after);assert.equal(events[2][1].length,3999);assert.deepEqual(events[3][1],[]);
});
