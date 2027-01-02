import vm from 'node:vm';
import {stripTypeScriptTypes} from 'node:module';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const i=readFileSync(new URL('../entry/src/main/ets/pages/Index.ets',import.meta.url),'utf8');
const region=(a,b)=>{const s=i.indexOf(a),e=i.indexOf(b,s+a.length);assert.ok(s>=0&&e>s);return i.slice(s,e)};
test('R3 folder: root layer and its data/scrollers are retained independently from folder overlay',()=>{
 assert.match(i,/private rootSource: ShelfSource = new ShelfSource\(\)/);
 assert.match(i,/private folderSource: ShelfSource = new ShelfSource\(\)/);
 assert.match(i,/private folderGridScroller: Scroller = new Scroller\(\)/);
 assert.match(i,/private folderListScroller: Scroller = new Scroller\(\)/);
 const root=i.slice(i.indexOf('  build() {'));
 assert.match(root,/this\.shelfPage\(false\)/);
 assert.match(root,/if \(this\.showingFolder\(\)\)[\s\S]*this\.folderOverlay\(\)/);
 assert.match(root,/accessibilityLevel\(this\.showingFolder\(\)[^\n]*no-hide-descendants/);
 assert.doesNotMatch(root,/\.scale\(\{ x: this\.shelfMotionScale|\.opacity\(this\.shelfMotionOpacity/);
 assert.match(i,/LazyForEach\(folderPage \? this\.folderSource : this\.rootSource/);
 assert.match(i,/Grid\(folderPage \? this\.folderGridScroller : this\.gridScroller\)/);
});
test('R3 folder: exact-cover anchored shell with fixed target content, not shared root transform',()=>{
 assert.match(i,/id\('bookCover_' \+ book\.id\)[\s\S]{0,400}rememberFolderArea\(book\.id/);
 assert.match(i,/shelfFolderOverlayPlan\(/);
 const overlay=region('  @Builder folderOverlay()','  build()');
 assert.match(overlay,/this\.shelfPage\(true\)/);
 assert.match(overlay,/width\(this\.folderContentWidth/);
 assert.match(overlay,/height\(this\.folderContentHeight/);
 assert.match(overlay,/\.clip\(true\)/);
 assert.match(overlay,/\.opacity\(this\.folderContentOpacity\)/);
 assert.match(overlay,/\.position\(\{ x: 0, y: 0 \}\)\.translate\(\{ x: this\.folderFrameX, y: this\.folderFrameY \+ this\.folderPullOffset \}\)/);
 assert.match(i,/onFinish: finish/);
 assert.doesNotMatch(region('  private async runShelfSwap(', '  private clearGroupReturnSearch('),/shelfMotionScale|shelfMotionX/);
});
test('R3 folder: unchanged root never reloads data source or re-scrolls; changed data restored under cover before exit',()=>{
 assert.match(i,/private replacePageSource\(/);
 const select=region('  private replacePageSource(', '  private filter(');
 assert.match(select,/return !visualSame/);
 assert.match(select,/source\.replaceSnapshot\(books,!visualSame\)/);
 const close=region('  private async closeFolderWithMotion(', '  private incomingChanged(');
 assert.match(close,/if \(changed\)[\s\S]*restoreRootScroll\(/);
 assert.ok(close.indexOf('restoreRootScroll(')<close.indexOf('runShelfSwap('));
 assert.doesNotMatch(region('  private restoreRootScroll(', '  private async loadShelfSnapshot('),/setTimeout\(|120\)/);
 assert.match(close,/rootNeedsRefresh/);
 assert.match(i,/this\.folderSource : this\.rootSource/);
});
test('R3 folder: compact actual lifetime reading time keeps the shared value, root search and selected entry',()=>{
 assert.match(i,/Span\(shelfReadingHoursParts\(this.totalReadingMs, this.shelfUiLanguage\).amount\)\.fontSize\(20\)/);
 assert.match(i,/shelfReadingHours\(this\.totalReadingMs, this\.shelfUiLanguage\)/);
 assert.match(i,/private pageSearching\(/);
 assert.match(i,/this\.groupReturnSearching/);
 assert.match(i,/folderSort/);
 assert.match(i,/shelfBatchGroup/);
});

test('R3 folder: a background scan that changes data after close refreshes root; no change causes no rebind; closing defers',async()=>{
 const source=region('  private async scanQuietly(', '  private async syncFolder(');
 function harness({changed=true,activeRoot='',phase='idle'}={}){
   let queries=0,refreshes=0,marks=0;
   const c={console:{warn(){},info(){}},ShelfImportControl:class{canceled(){return false}},uniqueImportPlan:x=>x,importBookPlan:(uri,root)=>({uri,sourceRoot:root}),REIMPORT_PROOF_MS:2000,REIMPORT_BATCH_SIZE:64,Library:{shelfBooks:async()=>{queries++;return queries===1?['old']:changed?['old','new']:['old'];},activate:async()=>{},import:async()=>({id:'fixture'}),link:async()=>{}},BookTasks:{folder:async()=>['fixture.txt']}};
   vm.runInNewContext(stripTypeScriptTypes('class H{'+source+'};globalThis.H=H;'),c);
   const h=new c.H();
   Object.assign(h,{activeRoot,activeGroup:'',folderMotion:phase,foreground:true,cancelled:false,stoppedRoots:new Set(),syncControls:new Map(),folderSignature:x=>x.join('|'),showingFolder(){return Boolean(this.activeRoot||this.activeGroup)},markRootRefresh(){marks++},reload:async()=>{refreshes++}});
   return {run:()=>h.scanQuietly('fixture'),refreshes:()=>refreshes,marks:()=>marks};
 }
 const closed=harness({});await closed.run();assert.equal(closed.marks(),1);assert.equal(closed.refreshes(),1);
 const closing=harness({phase:'closing'});await closing.run();assert.equal(closing.marks(),1);assert.equal(closing.refreshes(),0);
 const unchanged=harness({changed:false});await unchanged.run();assert.equal(unchanged.marks(),0);assert.equal(unchanged.refreshes(),0);
 const active=harness({activeRoot:'fixture'});await active.run();assert.equal(active.marks(),1);assert.equal(active.refreshes(),1);
 assert.match(i,/rootRefreshRevision/);
 assert.match(region('  private async closeFolderWithMotion(', '  private incomingChanged('),/rootNeedsRefresh[\s\S]*this\.reconcileClosedRoot\(request\)/);
 assert.match(region('  private async reconcileClosedRoot(', '  private async closeFolderWithMotion('),/tryReaderShelfDelta[\s\S]*this\.reload\(\)/);
});

test('R3 actual page source filtering: open-folder then unchanged return preserves root list identity and does not reload',()=>{
 const methods=region('  private activeSource()', '  private sortLabel()');
 const c={shelfChapterCount:b=>b.shelfChapterCount??b.chapters.length};vm.runInNewContext(stripTypeScriptTypes('class H{'+methods+'};globalThis.H=H;'),c);
 class Source {
   rows=[];writes=0;
   totalCount(){return this.rows.length}
   getData(i){return this.rows[i]}
   replaceSnapshot(books,notify){if(notify){this.writes++;}if(notify||this.rows.length!==books.length||this.rows.some((b,i)=>b!==books[i])){this.rows=books;}}
 }
 const book=(id)=>({id,title:'Fixture '+id,author:'',format:'txt',chapter:0,chapters:[{}],lastRead:0,bookCount:0,fingerprint:'fixture',cover:'',folderUri:'',folderPreview:[],uri:'fixture/'+id,sourceRoot:''});
 const root=[book('a'),book('b')],folder=[book('c'),book('d')],h=new c.H();
 Object.assign(h,{rootSource:new Source(),folderSource:new Source(),rootProgressRows:new Map(),folderProgressRows:new Map(),rootDecorationKey:'',folderDecorationKey:'',shelfType:'classic',managing:false,selected:[],recent:[],rootRecent:[],rootBookCount:0,
  warmCalls:0,warmFolderCoverRange(){this.warmCalls++},inFolder:false,showingFolder(){return this.inFolder},currentBooks(){return this.inFolder?folder:root},visibleBooks(){return this.currentBooks()},sortedPreviewBooks(books){return books.slice()},sortMode:'title'});
 assert.equal(h.filter(),true);const originalRows=h.rootSource.rows;
 h.inFolder=true;assert.equal(h.filter(),true);assert.equal(h.rootSource.writes,1);assert.equal(h.folderSource.writes,1);assert.equal(h.warmCalls,1);
 h.managing=true;h.selected=['c']; assert.equal(h.filter(),false);assert.equal(h.folderSource.writes,1);assert.equal(h.rootSource.writes,1);assert.equal(h.warmCalls,1);
 h.managing=false;h.selected=[];h.inFolder=false;assert.equal(h.filter(),false);
 assert.equal(h.rootSource.rows,originalRows);assert.equal(h.rootSource.writes,1);
 root.push(book('e'));assert.equal(h.filter(),true);assert.equal(h.rootSource.writes,2);
});
test('R3 actual shell transition keeps root layout fixed and applies folder/return state exactly once',async()=>{
 const code=region('  private async runShelfSwap(', '  private clearGroupReturnSearch()');
 const c={};vm.runInNewContext(stripTypeScriptTypes("const Curve={EaseOut:1};class H{"+code+"};globalThis.H=H;"),c);
 const events=[],h=new c.H(),root={layout:'fixed',offset:164};
 const plan={source:{x:24,y:500,width:86,height:124},target:{x:14.4,y:70,width:331.2,height:560},sourceRadius:6,targetRadius:16,useSource:true,durationMs:200,contentFadeMs:80,contentDelayMs:100};
 Object.assign(h,{folderMotionRequest:1,overlayPlan:()=>plan,waitForFolderFrame:async()=>{},setFolderFrame:(rect)=>events.push(['set',rect.width]),getUIContext:()=>({animateTo:(_,fn)=>fn()}),animateFolderFrame:async(_,rect)=>events.push(['animate',rect.width]),resetShelfMotion:()=>events.push(['reset'])});
 assert.equal(await h.runShelfSwap(1,'folder',()=>events.push(['open'])),true);
 assert.equal(await h.runShelfSwap(1,'shelf',()=>events.push(['close'])),true);
 assert.deepEqual(events,[['set',86],['open'],['animate',331.2],['reset'],['animate',86],['close'],['reset']]);
 assert.deepEqual(root,{layout:'fixed',offset:164});
});

test('R3 folder sync stop marks root, awaits only an actual in-flight job, and tolerates a rejected scan',async()=>{
 const code=region('  private async stopSync(', '  private open(book: Book)');
 assert.match(code,/const pending = this\.syncJobs\.get\(root\)/);
 assert.match(code,/if \(pending\) \{[\s\S]*await pending/);
 const c={};vm.runInNewContext(stripTypeScriptTypes('class H{'+code+'};globalThis.H=H;'),c);
 const h=new c.H();Object.assign(h,{stoppedRoots:new Set(),syncJobs:new Map(),syncControls:new Map()});await h.stopSync('none');assert.equal(h.stoppedRoots.has('none'),true);
 let finish,canceled=0;h.syncControls.set('running',{cancel(){canceled++}});h.syncJobs.set('running',new Promise(r=>finish=r));let settled=false;const task=h.stopSync('running').then(()=>settled=true);await Promise.resolve();assert.equal(settled,false);assert.equal(canceled,1);finish();await task;assert.equal(settled,true);
 h.syncJobs.set('rejected',Promise.reject(new Error('fixture scan')));await h.stopSync('rejected');assert.equal(h.stoppedRoots.has('rejected'),true);
});
