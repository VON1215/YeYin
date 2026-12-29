import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {stripTypeScriptTypes} from 'node:module';
import vm from 'node:vm';
import {groupFolderIdFromUri,removeFromGroups,groupBookIds,groupFolderUri} from '../entry/src/main/ets/service/BookGroups.ts';
const i=readFileSync(new URL('../entry/src/main/ets/pages/Index.ets',import.meta.url),'utf8');
const region=(a,b)=>{const s=i.indexOf(a),e=i.indexOf(b,s+a.length);assert.ok(s>=0&&e>s,a);return i.slice(s,e)};
const book=id=>({id,title:id,folderUri:'',author:'',format:'txt',chapters:[],lastRead:0});
const f=(id,uri,members)=>({...book(id),folderUri:uri,bookCount:members.length,folderPreview:members.slice(0,4)});
function harness(scope){
 let visible=[],marks=0,filters=0;const a=book('a'),b=book('b'),c=book('c'),real=f('folder:r','r',[a,b]),virt=f('group:g',groupFolderUri('g'),[a,b]);
 // The actual group uri helper determines the fixture spelling.
 const groupUri='group://g';
 const groups=[{id:'g',name:'Fixture',bookIds:['a','b']}];
 const ctx={Book:class{},groupFolderIdFromUri,removeFromGroups,groupBookIds,groupFolderUri};
 const methods=region('  private deletedFolderCard(', '  private async confirmDelete(')+region('  private async reload(', '  private refreshReadingTotal(');
 vm.runInNewContext(stripTypeScriptTypes('class H{'+methods+'};globalThis.H=H;'),ctx);
 const h=new ctx.H();
 const current=scope==='real'?[a,b]:scope==='virtual'?[a,b]:[a,b,c,real];
 const root={books:[a,c,real,virt],recent:[a,b,c],groupMembers:[a,b],groups,folderEntries:new Map([['r',[a,b]]]),folderSorts:new Map([['r','title']]),sort:'title'};
 Object.assign(h,{reloadGeneration:5,activeRoot:scope==='real'?'r':'',activeGroup:scope==='virtual'?'g':'',books:scope==='virtual'?root.books:current,groupBooks:scope==='virtual'?current:[],recent:[a,b,c],rootRecent:[a,b,c],rootRecentLatest:new Map([[a.id,a],[b.id,b],[c.id,c]]),selected:['a','b'],groups,rootSnapshot:root,
  markRootRefresh(){marks++},sortedPreviewBooks:rows=>rows.slice(),filter(){filters++;visible=this.activeGroup?this.groupBooks:this.books}});
 return {h,a,b,c,root,real,visible:()=>visible,marks:()=>marks,filters:()=>filters};
}
test('R3 direct confirmed deletion immediately prunes root, active real folder, active virtual folder and all cached rows',()=>{
 for(const scope of ['root','real','virtual']){
  const {h,a,root,visible,marks,filters}=harness(scope);const generation=h.reloadGeneration;
  h.publishDeletedBook(a);
  assert.equal(h.reloadGeneration,generation+1,'invalidate old asynchronous reload');
  assert.equal(marks(),1);assert.equal(filters(),1);
  assert.ok(!visible().some(row=>row.id==='a'));
  assert.deepEqual(Array.from(h.selected),['b']);assert.ok(h.recent.every(row=>row.id!=='a'));assert.ok(h.rootRecent.every(row=>row.id!=='a'));
  assert.ok(root.books.every(row=>row.id!=='a'));assert.ok(root.recent.every(row=>row.id!=='a'));assert.ok(root.groupMembers.every(row=>row.id!=='a'));
  assert.deepEqual(Array.from(root.folderEntries.get('r'),x=>x.id),['b']);
  const card=root.books.find(x=>x.folderUri==='r');assert.equal(card.bookCount,1);assert.deepEqual(Array.from(card.folderPreview,x=>x.id),['b']);
 }
});
test('R3 deleting the last real folder member immediately publishes an empty active folder without removing its card',()=>{
 const {h,a,b,root,visible}=harness('real');
 h.publishDeletedBook(a);h.publishDeletedBook(b);
 assert.equal(h.activeRoot,'r');assert.equal(visible().length,0);assert.equal(root.books.find(x=>x.folderUri==='r').bookCount,0);
});
test('R3 confirmation publishes each successful item before prefs/readback, closes before direct-only reload, and never publishes failures',async()=>{
 const code=region('  private async confirmDelete(', '  private async forgetGroups(');
 let finishReload;const events=[];
 const ctx={Library:{deleteLocalBookFile:async b=>b.id!=='failed',remove:async()=>{}},deleteResultMessage:()=>'',groupFolderIdFromUri:()=>''};
 vm.runInNewContext(stripTypeScriptTypes('class H{'+code+'};globalThis.H=H;'),ctx);
 const h=new ctx.H();Object.assign(h,{deleteBusy:false,busy:false,deleteBookTargets:[book('a'),book('failed'),book('b')],deleteFolderTargets:[],deleteLocal:true,deleteReadingData:true,deleteSingleTarget:false,deleteSheet:true,activeGroup:'',groups:[],selected:['a','failed','b'],managing:true,
  publishDeletedBook:b=>events.push('publish:'+b.id),forgetGroups:async()=>events.push('prefs'),filter(){},reload(){events.push('reload');return new Promise(r=>finishReload=r)},toast(){}});
 const confirming=h.confirmDelete();const closed=await Promise.race([confirming.then(()=>true),new Promise(r=>setTimeout(()=>r(false),40))]);if(finishReload)finishReload(true);await confirming;assert.equal(closed,true);assert.equal(h.deleteSheet,false);assert.deepEqual(events,['publish:a','publish:b','prefs','reload']);assert.deepEqual(Array.from(h.selected),['failed']);
});

test('R3 actual in-flight reload captured before deletion is rejected by the real generation check',async()=>{
 const {h,a,root}=harness('root');let release;
 h.foreground=true;h.sortScope=()=>'';h.sortChanges={revision:()=>0};
 h.collectShelf=()=>new Promise(resolve=>release=resolve);
 const stale=h.reload();
 const staleSnapshot={books:[a],recent:[a]};
 h.publishDeletedBook(a);
 release(staleSnapshot);assert.equal(await stale,false);
 assert.equal(h.rootSnapshot,root);assert.ok(h.rootSnapshot.books.every(row=>row.id!=='a'));
});
test('R3 empty virtual group removes its root card and membership cache, while active content is already empty before close',()=>{
 const {h,a,b,root,visible}=harness('virtual');h.publishDeletedBook(a);h.publishDeletedBook(b);
 assert.equal(visible().length,0);
 assert.equal(h.activeGroup,'g','preserve current layer until coherent root return');
 assert.ok(root.books.every(row=>!groupFolderIdFromUri(row.folderUri)));assert.equal(root.groups.length,0);assert.equal(root.groupMembers.length,0);
});
test('R3 one successful delete batch prunes cached members and recalculates each affected folder once',()=>{
 const {h,a,b,root,visible,marks,filters}=harness('real');let sorts=0;
 h.sortedPreviewBooks=rows=>{sorts++;return rows.slice();};
 h.publishDeletedBooks([a,b]);assert.equal(visible().length,0);assert.equal(marks(),1);assert.equal(filters(),1);
 assert.equal(sorts,1);assert.equal(root.books.find(x=>x.folderUri==='r').bookCount,0);
 assert.equal(root.groups.length,0);assert.equal(root.groupMembers.length,0);assert.deepEqual(Array.from(root.folderEntries.get('r')),[]);
});
test('R3 many committed deletes coalesce first immediate then bounded batches; exact failures never disappear',async()=>{
 const code=region('  private async confirmDelete(', '  private async forgetGroups(');
 const committed=new Set(),published=[],batches=[],books=Array.from({length:50},(_,i)=>book(String(i))),fail='19';
 const ctx={Date:{now:()=>100},Library:{remove:async b=>{if(b.id===fail)throw Error('failed');committed.add(b.id);}},ReadingDataOrganizationV2:{removedBooks:async ids=>{assert.equal(published.length,49);assert.deepEqual(Array.from(ids),published)}},deleteResultMessage:()=>'',groupFolderIdFromUri:()=>''};
 vm.runInNewContext(stripTypeScriptTypes('class H{'+code+'};globalThis.H=H;'),ctx);
 const h=new ctx.H();Object.assign(h,{deleteBusy:false,busy:false,deleteBookTargets:books,deleteFolderTargets:[],deleteLocal:false,deleteReadingData:false,deleteSingleTarget:false,deleteSheet:true,activeGroup:'',groups:[],selected:books.map(x=>x.id),managing:true,
  publishDeletedBook(b){this.publishDeletedBooks([b])},publishDeletedBooks(rows){batches.push(rows.length);for(const b of rows){assert.ok(committed.has(b.id));published.push(b.id);}},forgetGroups:async()=>{},filter(){},reload:async()=>true,toast(){}});
 await h.confirmDelete();assert.deepEqual(batches,[1,16,16,16]);assert.equal(published.includes(fail),false);assert.deepEqual(Array.from(h.selected),[fail]);assert.equal(h.deleteSheet,false);
});
