import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {stripTypeScriptTypes} from 'node:module';
import vm from 'node:vm';
import {parseReadingBackup} from '../entry/src/main/ets/model/ReadingBackup.ts';
import {parseProgressSync} from '../entry/src/main/ets/model/ProgressSync.ts';
const A='a'.repeat(64),rev={writer:'',counter:0,time:0};
const archive=(extra={})=>({format:'yueting-reading-data',version:2,books:[],groups:[],memberships:[],rules:[],globalRulesEnabled:[],preferences:[],...extra});
const books=archive({books:[{id:A,parserVersion:4,marks:[],notes:[],metadata:{title:'Unread original',author:'',format:'txt',importOrder:1,visible:true,revision:rev}}]});
const group=archive({groups:[{id:'group-a',name:'Original group',revision:rev,deleted:false}],memberships:[{bookId:A,groupId:'group-a',position:0,revision:rev,deleted:false}]});
const rules=archive({rules:[{bookId:'',from:'old',to:'new',position:0,revision:rev,deleted:false}]});
const prefs=archive({preferences:[{key:'fontSize',value:24,revision:rev}]});
function harness({failPreview='',failRestore='',onRestore,localConflicts=0}={}){
 const events=[];const domain=(name,snapshot)=>({domain:name,async snapshot(){events.push('snapshot:'+name);return snapshot},async preview(a,guard){assert.ok(guard());assert.equal(a.books.length,0);events.push('preview:'+name);if(failPreview===name)throw Error('fixture');return 1},async restore(a,guard){assert.ok(guard());events.push('restore:'+name);if(failRestore===name)throw Error('fixture');onRestore?.(name);return 1},async previewLocal(a,g){return {changes:await this.preview(a,g),conflicts:localConflicts}},async restoreLocal(a,g){return {changes:await this.restore(a,g),conflicts:localConflicts}}});
 const adapters=[domain('organization',group),domain('rules',rules),domain('preferences',prefs)];
 const ctx={taskpool:{Task:class{constructor(fn,...args){this.fn=fn;this.args=args}},async execute(t){return t.fn(...t.args)}},parseReadingBackup,parseProgressSync,ReadingDataArchiveStore:{async snapshotBooks(){events.push('snapshot:books');return books},async previewBooks(a,guard,_complete,localImport){assert.ok(guard());assert.equal(a.groups.length,0);events.push('preview:books');return{books:a.books.length,conflicts:localImport?localConflicts:0}},async restoreBooks(a,guard,_complete,localImport){assert.ok(guard());assert.equal(a.rules.length,0);events.push('restore:books');if(failRestore==='books')throw Error('fixture');onRestore?.('books');return{matched:a.books.length,conflicts:localImport?localConflicts:0}}}};
 const clean=p=>readFileSync(new URL('../entry/src/main/ets/'+p,import.meta.url),'utf8').replace(/^import[\s\S]*?;\s*/gm,'').replace(/export /g,'');
 vm.createContext(ctx);vm.runInContext(stripTypeScriptTypes(clean('model/ReadingDataArchive.ts')+'\n'+clean('model/ReadingDataValidationTypes.ts')+'\n'+clean('service/ReadingDataValidationTasks.ets').replace(/^@Concurrent\s*$/gm,'')+'\n'+clean('service/ReadingDataArchiveService.ets'))+';globalThis.Service=ReadingDataArchiveService;',ctx);
 return{service:ctx.Service,adapters,events,input:archive({...books,...group,...rules,...prefs,books:books.books,groups:group.groups,memberships:group.memberships,rules:rules.rules,preferences:prefs.preferences})};
}
test('full snapshot requires exactly all three supplemental adapters; no fallback claiming partial export, no path-bearing fields',async()=>{
 const h=harness();await assert.rejects(h.service.snapshot(h.adapters.slice(0,2)));assert.equal(h.events.length,0);
 const all=await h.service.snapshot(h.adapters);assert.equal(all.books.length,1);assert.equal(all.groups.length,1);assert.equal(all.rules.length,1);assert.equal(all.preferences.length,1);
 assert.deepEqual(h.events,['snapshot:books','snapshot:organization','snapshot:rules','snapshot:preferences']);
 const bad=harness();bad.adapters[0].snapshot=async()=>books;await assert.rejects(bad.service.snapshot(bad.adapters),/domain/);
});
test('preview all selected domains before any write, failure prevents all writes; preferences separate opt-in',async()=>{
 const h=harness({failPreview:'rules'});await assert.rejects(h.service.restore(h.input,h.adapters,true,()=>true));assert.ok(!h.events.some(e=>e.startsWith('restore:')));
 const good=harness();const result=await good.service.restore(good.input,good.adapters,false,()=>true);
 assert.deepEqual(good.events,['preview:organization','preview:rules','restore:books','restore:organization','restore:rules']);
 assert.equal(result.complete,true);assert.equal(result.preferencesStatus,'preserved');assert.equal(result.booksStatus,'applied');
});
test('partial domain failure and cancellation after book commit reported precisely; no further domain mutation or false full success',async()=>{
 const h=harness({failRestore:'rules'});const result=await h.service.restore(h.input,h.adapters,true,()=>true);
 assert.equal(result.complete,false);assert.equal(result.booksStatus,'applied');assert.equal(result.organizationStatus,'applied');assert.equal(result.rulesStatus,'failed');assert.equal(result.preferencesStatus,'canceled');assert.ok(!h.events.includes('restore:preferences'));
 let active=true;const canceled=harness({onRestore:name=>{if(name==='books')active=false}});const partial=await canceled.service.restore(canceled.input,canceled.adapters,true,()=>active);
 assert.equal(partial.booksStatus,'applied');assert.equal(partial.organizationStatus,'canceled');assert.equal(partial.complete,false);assert.ok(!canceled.events.includes('restore:organization'));
});
test('empty supplemental domain never invokes an adapter as accidental replacement/delete',async()=>{
 const h=harness();const result=await h.service.restore(books,h.adapters,true,()=>true);
 assert.deepEqual(h.events,['restore:books']);assert.equal(result.organizationStatus,'empty');assert.equal(result.complete,true);
});

test('confirmed local backup reads source once at preview and once in fresh restore; a book failure blocks every other domain',async()=>{
 const h=harness(); await h.service.preview(h.input,h.adapters,true); await h.service.restore(h.input,h.adapters,true);
 assert.equal(h.events.filter(e=>e==='preview:books').length,1);
 assert.equal(h.events.filter(e=>e==='restore:books').length,1);
 const fail=harness({failRestore:'books'}); const result=await fail.service.restore(fail.input,fail.adapters,true);
 assert.equal(result.complete,false);assert.equal(result.booksStatus,'failed');
 assert.ok(!fail.events.some(e=>e.startsWith('restore:')&&e!=='restore:books'));
});

test('explicit local domain reconciliation accounts for conflict records and completes independent writes; technical failure stays fatal and classified',async()=>{
 const h=harness({localConflicts:2});const preview=await h.service.preview(h.input,h.adapters,true,()=>true,false,true);
 assert.equal(preview.books.conflicts,2);assert.equal(preview.organizationConflicts,2);assert.equal(preview.ruleConflicts,2);assert.equal(preview.preferenceConflicts,2);
 const result=await h.service.restore(h.input,h.adapters,true,()=>true,false,true);assert.equal(result.complete,true);assert.equal(result.books.conflicts,2);assert.equal(result.preferenceConflicts,2);
 const strict=await h.service.preview(h.input,h.adapters,true);assert.equal(strict.preferenceConflicts,0);
 const bad=harness({failPreview:'rules'});await assert.rejects(bad.service.restore(bad.input,bad.adapters,true,()=>true,false,true),/local-preview-rules/);assert.ok(!bad.events.some(e=>e.startsWith('restore:')));
});