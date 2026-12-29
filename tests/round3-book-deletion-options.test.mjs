import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import {stripTypeScriptTypes} from 'node:module';
import {batchDeleteCopy} from '../entry/src/main/ets/service/ShelfBatch.ts';
const index=readFileSync(new URL('../entry/src/main/ets/pages/Index.ets',import.meta.url),'utf8');
function section(a,b){const i=index.indexOf(a),j=index.indexOf(b,i+1);assert.ok(i>=0&&j>i,a);return index.slice(i,j);}
test('R3 two independent choices have the precise requested labels, independent local removal and reading data options',()=>{
 for(const local of [false,true])for(const reading of [false,true]){
  const copy=batchDeleteCopy(1,0,local,reading);
  assert.equal(copy.checkbox,'同时删除本地文件');assert.equal(copy.readingCheckbox,'同时删除阅读进度、书签和笔记');
  assert.equal(copy.localOption,true);assert.equal(copy.readingOption,true);
  assert.doesNotMatch(copy.message+' '+copy.note,/仅从书架移除，原文件仍保留在设备上。/);
  assert.equal(copy.confirm,'删除');
 }
 const folders=batchDeleteCopy(0,2,true,true);assert.equal(folders.localOption,false);assert.equal(folders.readingOption,true);assert.equal(batchDeleteCopy(0,2,false,true,0).readingOption,false);assert.equal(folders.confirm,'删除');
 const panel=section('  @Builder deletePanel(', '  @Builder dissolvePanel(');
 assert.match(panel,/id\('batchDeleteLocal'\)[^\n]*this\.deleteLocal = !this\.deleteLocal/);
 assert.match(panel,/id\('batchDeleteReadingData'\)[^\n]*this\.deleteReadingData = !this\.deleteReadingData/);
 assert.match(panel,/this\.deleteCopy\(\)\.readingCheckbox/);
 assert.doesNotMatch(panel,/仅默认移除书架记录，原文件保留/);
});
function harness({localOk=true}={}){
 const events=[],books=[{id:'a',folderUri:''},{id:'b',folderUri:''}],folder={id:'f',folderUri:'fixture-root'};
 const c={Library:{deleteLocalBookFile:async b=>{events.push(['unlink',b.id]);return localOk},remove:async(...args)=>events.push(['remove',args[0].id,...args.slice(1)]),removeRealFolder:async(b,reading)=>{events.push(['remove-folder',b.id,reading]);return [];},books:async()=>[]},groupFolderIdFromUri:()=>'',deleteResultMessage:()=>'',batchDeleteCopy};
 const code=section('  private openDeleteSheet(', '  private async forgetGroups(');
 vm.runInNewContext(stripTypeScriptTypes('class H{'+code+'};globalThis.H=H;'),c);
 const p=new c.H();Object.assign(p,{selected:['a','b','f'],selectedBookRows:()=>books,selectedFolderBooks:()=>[folder],busy:false,deleteBusy:false,deleteLocal:true,deleteReadingData:true,deleteSheet:false,managing:true,deleteBookTargets:[],deleteFolderTargets:[],deleteSingleTarget:false,stopSync:async()=>{},forgetGroups:async()=>{},publishDeletedBook(){},filter(){},activeGroup:'',reload:async()=>true,toast(){}});
 return {p,events,books,folder};
}
test('R3 batch confirms each combination independently; real folder removal receives only reading erase, targets are frozen',async()=>{
 for(const local of [false,true])for(const reading of [false,true]){
  const {p,events}=harness();p.openDeleteSheet();assert.equal(p.deleteLocal,false);assert.equal(p.deleteReadingData,false);
  p.deleteLocal=local;p.deleteReadingData=reading;p.selected=[];await p.confirmDelete();
  assert.deepEqual(events,[['remove-folder','f',reading],...(local?[['unlink','a']]:[]),['remove','a',reading],...(local?[['unlink','b']]:[]),['remove','b',reading]]);
 }
});
test('R3 single-book route uses same panel, does not reset unrelated selection; failed local delete does not clear anything',async()=>{
 const {p,events,books}=harness();p.selected=['b'];p.openDeleteSheet(books[0]);assert.equal(p.deleteBookTargets.length,1);assert.equal(p.deleteFolderTargets.length,0);
 p.deleteReadingData=true;await p.confirmDelete();assert.deepEqual(events,[['remove','a',true]]);assert.deepEqual(Array.from(p.selected),['b']);
 const failed=harness({localOk:false});failed.p.selected=[];failed.p.openDeleteSheet(failed.books[0]);failed.p.deleteLocal=true;failed.p.deleteReadingData=true;await failed.p.confirmDelete();
 assert.deepEqual(failed.events,[['unlink','a']]);assert.equal(failed.p.deleteSheet,false);
 const context=section('  private async remove(book: Book)', '  private toggle(book: Book)');
 assert.match(context,/this\.openDeleteSheet\(book\)/);assert.doesNotMatch(context,/showDialog|Library\.remove/);
});