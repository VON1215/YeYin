import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {PdfPageNavigation} from '../entry/src/main/ets/model/PdfBookModel.ts';
test('saved native page is not overwritten by initial page zero or duplicate callbacks',()=>{
 const n=new PdfPageNavigation();n.restore(74);
 assert.equal(n.accept(0,100),false);assert.equal(n.accept(74,100),true);assert.equal(n.accept(74,100),false);assert.equal(n.accept(0,100),false);n.settleRestore(74);
 assert.equal(n.request(74,74),false);assert.equal(n.request(88,74),true);assert.equal(n.request(88,74),false);
 assert.equal(n.request(91,74),true);assert.equal(n.accept(88,100),false);assert.equal(n.accept(91,100),true);
 n.request(77,91);n.manual();assert.equal(n.accept(92,100),true);
});
test('PDF view uses one native document with init page, only corrects actual mismatch and async source checks',()=>{
 const view=readFileSync(new URL('../entry/src/main/ets/components/PdfFixedPageView.ets',import.meta.url),'utf8');
 assert.match(view,/PdfSourceLease\.openAsync/);assert.match(view,/loadDocument\(source.path, '', initial\)/);
 assert.match(view,/if\(controller\.getPageIndex\(\)!==initial\)\{controller\.goToPage\(initial\);\}/);
 assert.match(view,/this\.navigation\.accept\(index,this\.count\)/);
 assert.match(view,/await lease\.source\?\.checkSourceAsync/);
 assert.match(view,/serial!==this\.jumpGeneration/);
});
test('PDF import native synchronous load/outline/cover on one LongTask; export one session, no comic changes',()=>{
 const read=p=>readFileSync(new URL('../entry/src/main/ets/service/'+p,import.meta.url),'utf8');
 const tasks=read('BookTasks.ets'),svc=read('PdfBookService.ets'),ex=read('BookExport.ets');
 assert.match(tasks,/new taskpool\.LongTask\(workerPdfIndex/);assert.match(tasks,/importMetadataFits\(JSON.stringify\(book\)\)/);
 assert.match(svc,/cover\(uri,sourceId,fingerprint,coverRoot,active,lease\)/);assert.match(svc,/opened \|\| await PdfDocumentLease\.open/);
 assert.match(ex,/pdf=await PdfTextReadSession\.open/);assert.match(ex,/pdf\?\[pdf\.pageText\(index,guard\)\]/);
 assert.doesNotMatch(ex,/PdfBookService\.readPageText/);
});
import {stripTypeScriptTypes} from 'node:module';
import vm from 'node:vm';
import {pdfPageCountValid,pdfPageIndex} from '../entry/src/main/ets/model/PdfBookModel.ts';
test('actual native view startup and rapid seek: correct initial page has zero redundant jumps, mismatch corrected once',async()=>{
 const view=readFileSync(new URL('../entry/src/main/ets/components/PdfFixedPageView.ets',import.meta.url),'utf8');
 const code=view.slice(view.indexOf('  private active('),view.indexOf('  private search()'));
 for(const mismatch of [false,true]){
  let current=0,loads=0,spacing=0,sourceChecks=0;const jumps=[],published=[];let cb;
  const controller={registerPageCountChangedListener(){},registerPageChangedListener(fn){cb=fn},registerActionClickListener(){},
    async loadDocument(_path,_password,initial){loads++;current=mismatch?0:initial;cb(0);return 0},
    getPageCount:()=>100,getPageIndex:()=>current,isPageContinuous:()=>true,setPageSpacing(){spacing++},
    goToPage(target){jumps.push(target);current=target;cb(target);cb(target);}};
  const lease={controller,loading:false,retired:false,release(){this.retired=true}};
  const source={path:'/fictional.pdf',async checkSourceAsync(){sourceChecks++;}};
  const c={PdfSourceLease:{openAsync:async()=>source},pdfService:{ParseResult:{PARSE_SUCCESS:0}},pdfPageCountValid,pdfPageIndex,setTimeout};
  vm.runInNewContext(stripTypeScriptTypes('class H{'+code+'};globalThis.H=H;'),c);
  const h=new c.H();Object.assign(h,{lease,generation:1,loaded:false,closing:false,stillCurrent:()=>true,sourceUri:'fictional',sourceId:'fictional',fingerprint:'fingerprint',initialPage:74,pageCountHint:100,navigation:new PdfPageNavigation(),jumpGeneration:0,onPageChanged:p=>published.push(p),onError:()=>assert.fail('unexpected error')});
  await h.load();assert.equal(loads,1);assert.equal(spacing,1);assert.deepEqual(jumps,mismatch?[74]:[]);assert.deepEqual(published,[74]);
  const before=jumps.length;await h.jump(74);assert.equal(jumps.length,before);
  await Promise.all([h.jump(88),h.jump(91),h.jump(91)]);
  assert.deepEqual(jumps.slice(before),[91]);assert.deepEqual(published,[74,91]);assert(sourceChecks>=2);
 }
});
