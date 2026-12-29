import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {stripTypeScriptTypes} from 'node:module';
import vm from 'node:vm';
import {PdfDirectoryRows,PDF_MAX_PAGES,PDF_MAX_OUTLINE_ENTRIES,PDF_OUTLINE_VERSION} from '../entry/src/main/ets/model/PdfBookModel.ts';
test('plain 50,000-page PDF creates virtual rows only and jumps exact zero-based page',()=>{
 const d=new PdfDirectoryRows();d.configure(PDF_MAX_PAGES,[]);
 assert.equal(d.count(),50000);assert.equal(d.currentRow(49999),49999);
 assert.deepEqual([d.row(49999).title,d.row(49999).page],['第 50000 页',49999]);
 assert.equal(d.target(d.row(239)),239);assert.equal(d.target(d.row(50000)),-1);
 assert.equal(d.currentRow(-1),-1);assert.equal(d.currentRow(50000),-1);
});
test('outline hierarchy, multiple roots, duplicate destinations and invalid metadata',()=>{
 const d=new PdfDirectoryRows();d.configure(50,[{title:'Root A',pageIndex:10,depth:0},{title:'Nested',pageIndex:12,depth:2},{title:'same target',pageIndex:12,depth:1},
 {title:'Root B',pageIndex:25,depth:0},{title:'Earlier inserted',pageIndex:5,depth:0},{title:'Invalid',pageIndex:100,depth:0}]);
 assert.equal(d.count(),5);assert.equal(d.row(1).depth,2);assert.notEqual(d.row(1).key,d.row(2).key);assert.equal(d.target(d.row(2)),12);
 assert.equal(d.currentRow(0),-1);assert.equal(d.currentRow(6),4);assert.equal(d.currentRow(12),1);assert.equal(d.currentRow(49),3);
 const stale=d.row(2);d.configure(50,[]);assert.equal(d.target(stale),-1);
 const entries=Array.from({length:PDF_MAX_OUTLINE_ENTRIES+1},(_,i)=>({title:'Outline '+i,pageIndex:1,depth:0}));
 d.configure(50,entries);assert.equal(d.count(),PDF_MAX_OUTLINE_ENTRIES);
});
test('PDF matches ZIP menu and popup, lazy list, same native seek and parent back interception',()=>{
 const view=readFileSync(new URL('../entry/src/main/ets/components/PdfFixedPageView.ets',import.meta.url),'utf8');
 const parent=readFileSync(new URL('../entry/src/main/ets/pages/FixedReader.ets',import.meta.url),'utf8');
 assert.match(view,/AppIcon\(\{name:'menu',iconSize:18/);assert.match(view,/id\('pdfDirectoryToggle'\)\.width\(40\)\.height\(40\)/);
 assert.match(view,/bindPopup\(this.directoryOpen/);assert.match(view,/placement:Placement.BottomRight/);
 assert.match(view,/LazyForEach\(this.directorySource/);assert.match(view,/\.cachedCount\(2\)/);
 assert.match(parent,/if\(this.pdfDirectoryOpen\)\{this.setPdfDirectory\(this.book.id,false\);return true;\}/);
 assert.match(parent,/this.comicDirectoryOpen\|\|this.pdfDirectoryOpen/);
 const select=view.slice(view.indexOf('  private selectDirectory('),view.indexOf('  @Builder directoryPopup'));
 const ctx={};vm.runInNewContext(stripTypeScriptTypes('class H{'+select+'};globalThis.H=H;'),ctx);
 const model=new PdfDirectoryRows();model.configure(50,[{title:'Section',pageIndex:19,depth:0}]);
 const result=[],h=new ctx.H();Object.assign(h,{directoryOpen:true,loaded:true,navigationBusy:false,count:50,directorySource:model,
 onDirectoryOpen:x=>result.push(x),jump:x=>result.push(x)});
 h.selectDirectory(model.row(0));assert.deepEqual(result,[false,19]);h.selectDirectory(model.row(5));assert.deepEqual(result,[false,19]);
 h.navigationBusy=true;h.selectDirectory(model.row(0));assert.deepEqual(result,[false,19]);
});
test('old PDF directory refresh is lazy background work, not re-index or page anchor migration',async()=>{
 const view=readFileSync(new URL('../entry/src/main/ets/components/PdfFixedPageView.ets',import.meta.url),'utf8');
 const book=readFileSync(new URL('../entry/src/main/ets/model/BookFormats.ts',import.meta.url),'utf8');
 const tasks=readFileSync(new URL('../entry/src/main/ets/service/BookTasks.ets',import.meta.url),'utf8');
 assert.match(book,/FIXED_PDF_PARSER_VERSION: number = 102/);assert.match(tasks,/new taskpool.LongTask\(workerPdfOutline/);
 const code=view.slice(view.indexOf('  private async refreshLegacyOutline('),view.indexOf('  private selectDirectory('));
 let calls=0,updates=0,alive=true,resolve;
 const c={PDF_OUTLINE_VERSION,BookTasks:{pdfOutline:()=>{calls++;return new Promise(r=>{resolve=r;})}}};
 vm.runInNewContext(stripTypeScriptTypes('class H{'+code+'};globalThis.H=H;'),c);
 const h=new c.H();Object.assign(h,{outlineVersion:0,outlineRefreshed:false,outlinePending:false,lease:{retired:false},generation:1,loaded:true,directoryOpen:true,active:()=>alive,onDirectoryVisibility:()=>updates++});
 const wait=h.refreshLegacyOutline();await h.refreshLegacyOutline();assert.equal(calls,1);
 resolve([{title:'Native outline',pageIndex:3,depth:0}]);await wait;assert.equal(updates,1);assert.equal(h.outlineRefreshed,true);
 await h.refreshLegacyOutline();assert.equal(calls,1);
 h.outlineRefreshed=false;const late=h.refreshLegacyOutline();alive=false;resolve([]);await late;assert.equal(updates,1);assert.equal(h.outlineRefreshed,false);
});
