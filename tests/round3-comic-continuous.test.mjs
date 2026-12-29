import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import {stripTypeScriptTypes} from 'node:module';
import {compareNaturalTitle} from '../entry/src/main/ets/service/ShelfSort.ts';
import * as group from '../entry/src/main/ets/service/BookGroups.ts';
const source=p=>fs.readFileSync(new URL('../entry/src/main/ets/'+p,import.meta.url),'utf8');
const clean=s=>s.replace(/^import\s+[^;]+;\s*/gm,'').replace(/^export\s+/gm,'').replace(/^@Concurrent\s*/gm,'');
const ctx=vm.createContext({compareNaturalTitle});
vm.runInContext(stripTypeScriptTypes(clean(source('model/ComicContinuous.ts')))+';globalThis.api={ComicNextDrag,NEXT_DRAG_DISTANCE,NEXT_HOLD_MS,nextComicInFolder,comicWindowContains,comicPageHeight,fixedBookNeighbors,sameFixedBookKind,comicVisibleExtras,COMIC_VISIBLE_EXTRA_CAP,orderedFixedBooks,fixedBookNeighborsLinear}',ctx);
const {ComicNextDrag,NEXT_HOLD_MS,nextComicInFolder,comicWindowContains,comicPageHeight,fixedBookNeighbors,sameFixedBookKind,comicVisibleExtras,COMIC_VISIBLE_EXTRA_CAP,orderedFixedBooks,fixedBookNeighborsLinear}=ctx.api;
test('next comic natural title order: 1→2 and 9→10, no equality/current missing/last',()=>{
 const order=['10','2','1','9','3'].map(title=>({title,id:title,format:'cbz'}));
 const cmp=(a,b)=>new Intl.Collator('zh-CN',{numeric:true,sensitivity:'base'}).compare(a,b);
 assert.equal(nextComicInFolder(order,'1',cmp).id,'2');assert.equal(nextComicInFolder(order,'9',cmp).id,'10');
 assert.equal(nextComicInFolder(order,'10',cmp),undefined);assert.equal(nextComicInFolder(order,'absent',cmp),undefined);
 assert.equal(nextComicInFolder([{id:'1',title:'1',format:'cbz'},{id:'2',title:'2',format:'txt'},{id:'3',title:'3',format:'zip'}],'1',cmp).id,'3');
 assert.equal(nextComicInFolder([{id:'b',title:'1',format:'zip'},{id:'a',title:'１',format:'cbz'}],'a',cmp).id,'b');
});
test('fixed book previous/next uses same-folder format family and natural title order both directions',()=>{
 const rows=[{id:'a',title:'1',format:'zip'},{id:'b',title:'2',format:'cbz'},{id:'c',title:'10',format:'zip'},
   {id:'d',title:'1.5',format:'pdf'},{id:'e',title:'3',format:'pdf'},{id:'f',title:'11',format:'pdf'},{id:'g',title:'2.5',format:'epub'}];
 const cmp=(a,b)=>a.localeCompare(b,'zh-CN',{numeric:true});
 assert.equal(fixedBookNeighbors(rows,'b','cbz',cmp).previous.id,'a');
 assert.equal(fixedBookNeighbors(rows,'b','cbz',cmp).next.id,'c');
 assert.equal(fixedBookNeighbors(rows,'a','zip',cmp).previous,undefined);
 assert.equal(fixedBookNeighbors(rows,'c','zip',cmp).next,undefined);
 assert.equal(fixedBookNeighbors(rows,'e','pdf',cmp).previous.id,'d');
 assert.equal(fixedBookNeighbors(rows,'e','pdf',cmp).next.id,'f');
 assert.equal(fixedBookNeighbors(rows,'e','cbz',cmp).next,undefined);
 assert.equal(fixedBookNeighbors(rows,'g','epub',cmp).next,undefined);
});
test('end crossing preserves exact finger distance and required hold; release commits once only',()=>{
 const g=new ComicNextDrag();g.begin(0,false,true);
 assert.equal(g.update(-300,true,true,0),0,'arriving at end is not overscroll');
 assert.equal(g.tick(true,true,1000),0,'even waiting at end alone does not arm');
 assert(g.update(-400,true,true,1050)>0);
 assert.equal(g.armed(),false);assert.equal(g.tick(true,true,1050+NEXT_HOLD_MS),1);assert.equal(g.armed(),true);
 assert(g.release(true,true,1600));assert.equal(g.release(true,true,1601),false);
});
test('downward motion, leaving the end, hidden host, cancellation and quick short swipe do not commit',()=>{
 for(const action of ['reverse','leave','hide','cancel','quick','short']){
  const g=new ComicNextDrag();g.begin(0,true,true);g.update(action==='short'?-20:-90,true,true,100);
  if(action!=='quick')g.tick(true,true,100+NEXT_HOLD_MS);
  if(action==='reverse')g.update(-80,true,true,600);
  if(action==='leave')g.update(-90,false,true,600);
  if(action==='hide')g.tick(true,false,600);
  if(action==='cancel')g.cancel();
  assert.equal(g.release(action!=='leave',action!=='hide',action==='quick'?120:800),false,action);
 }
 const g=new ComicNextDrag();g.begin(0,true,false);g.update(-100,true,true,100);assert.equal(g.release(true,true,1000),false);
});
test('20,000 page list decode window is 5 pages max, placeholder does not expand all rows',()=>{
 const count=20000;for(const center of [0,100,5000,19999]){
  assert(Array.from({length:count},(_,i)=>i).filter(i=>comicWindowContains(i,center,count)).length<=5);
 }
 assert(comicPageHeight(0,720,0)>=240);assert.equal(comicPageHeight(360,720,2),720);assert.equal(comicPageHeight(360,720,0.15),54);assert(comicPageHeight(360,720,10000)<=8640);
});
test('exact-height visible short strips stay painted without expanding ordinary page cache or exceeding viewport-height/count budget',()=>{
 const width=360,height=720,count=20000;
 const extras=comicVisibleExtras(0,23,12,count,width,height,()=>30/width);
 assert.equal(extras.length,19);assert(extras.every(i=>i>=0&&i<24&&Math.abs(i-12)>2));
 assert.equal(comicVisibleExtras(0,23,12,count,width,height,()=>2).length,0);
 const tiny=comicVisibleExtras(0,500,250,count,width,height,()=>1/width);
 assert(tiny.length<=COMIC_VISIBLE_EXTRA_CAP);assert(tiny.every(i=>Math.abs(i-250)<=64));
 const budgeted=comicVisibleExtras(0,40,20,count,width,height,()=>100/width);
 assert(budgeted.length*100<=height*1.5);
 const unknown=comicVisibleExtras(0,12,6,count,width,height,()=>0);
 assert(unknown.length<=1);assert(unknown.every(i=>i===0||i===12));
});
test('actual global decode queue serializes rapid scrolling, drops stale requests before worker, releases late result',async()=>{
 const component=source('components/ComicFixedPageView.ets');
 const snippet=component.slice(component.indexOf('class ComicDecodeRequest'),component.indexOf('class ComicAspectCache'));
 const calls=[],gate=[],released=[];let active=0,max=0;
 const c=vm.createContext({ComicZipEntry:class{},ComicPageTasks:{async load(uri){calls.push(uri);max=Math.max(max,++active);await new Promise(r=>gate.push(r));active--;return {release:async()=>released.push(uri)};}}});
 vm.runInContext(stripTypeScriptTypes(snippet)+';globalThis.Q=ComicVisibleDecodeQueue;',c);
 let oldActive=true,staleActive=true;
 const first=c.Q.load('one','fp',1,{},100,100,()=>oldActive);await new Promise(r=>setImmediate(r));
 const stale=c.Q.load('stale','fp',1,{},100,100,()=>staleActive);
 oldActive=false;staleActive=false;
 const latest=c.Q.load('last','fp',1,{},100,100,()=>true);
 assert.equal(await stale,undefined);gate.shift()();await new Promise(r=>setImmediate(r));
 assert.equal(await first,undefined);assert.deepEqual(released,['one']);assert.deepEqual(calls,['one','last']);
 gate.shift()();assert(await latest);assert.equal(max,1);
});
test('folder lookup resolves explicit actual member, refuses ambiguous recent and never falls into sibling folder',async()=>{
 const a={id:'a',title:'1',format:'zip'},b={id:'b',title:'2',format:'cbz'},c={id:'c',title:'1.5',format:'zip'},p1={id:'p1',title:'1',format:'pdf'},p2={id:'p2',title:'2',format:'pdf'};
 let groups=[],links=['folder-A'];
 const cxt=vm.createContext({...group,nextComicInFolder,orderedFixedBooks,fixedBookNeighborsLinear,sameFixedBookKind, intl:{Collator:Intl.Collator},Library:{
   async setting(){return JSON.stringify(groups);},async roots(){return ['folder-A','folder-B'];},
   db(){return {async querySql(_sql,args){assert.deepEqual(Array.from(args),['a']);let i=-1;return {goToNextRow:()=>++i<links.length,getString:()=>links[i],close(){}};}};},
   async fixedNavigationRows(scope,ids,format){return (scope?(scope==='folder-A'?[b,a,p2,p1]:[c]):[a,b,c,p1,p2].filter(row=>ids.includes(row.id))).filter(row=>sameFixedBookKind(row.format,format));},
   async shelfVisibleBooksByIds(ids){return [a,b,c,p1,p2].filter(row=>ids.includes(row.id));}
 }});
 vm.runInContext(stripTypeScriptTypes(clean(source('service/ComicNextBook.ets')))+';globalThis.Service=ComicNextBook;',cxt);
 const s=cxt.Service;
 assert.equal(await s.scope('a','folder-A'),'folder-A');assert.equal(await s.scope('a','folder-B'),'');
 assert.equal(await s.scope('a',''),'folder-A');assert.equal((await s.next('folder-A','a')).id,'b');
 assert.equal(await s.next('folder-B','a'),undefined);
 assert.equal((await s.neighbors('folder-A','p1','pdf')).next.id,'p2');
 assert.equal((await s.neighbors('folder-A','p2','pdf')).previous.id,'p1');
 assert.equal((await s.neighbors('folder-B','p1','pdf')).next,undefined);
 assert.equal((await s.neighbors('folder-A','p1','cbz')).next,undefined);assert.equal(await s.next('folder-A','b'),undefined);
 groups=[{id:'g',name:'Local group',bookIds:['a','b']}];assert.equal(await s.scope('a',''),'');
 assert.equal(await s.scope('a','group:g'),'group:g');assert.equal((await s.next('group:g','a')).id,'b');
});
test('native UI uses lazy continuous list, exact end + physical finger state; parent revalidates membership and epoch before in-place navigation',()=>{
 const view=source('components/ComicFixedPageView.ets'),reader=source('pages/FixedReader.ets'),route=source('navigation/AppRoutePort.ts');
 assert.match(view,/List\(\{scroller:this.scroller,initialIndex:this.initialPage/);assert.match(view,/LazyForEach\(this.source/);
 assert.match(view,/\.cachedCount\(2,true\)/);assert.match(view,/\.onTouch\(\(event:TouchEvent\)=>this.onListTouch\(event\)\)/);assert.match(view,/scroller.isAtEnd\(\)/);
 assert.match(view,/const edge=this.atEnd\(\),allowed=this.eligible\(\)/);assert.match(view,/this.drag.release\(edge,allowed,now\)/);assert.match(view,/TouchType.Cancel/);
 assert.match(reader,/const confirmed=await this.verifyFixedTarget\(scope,id,format,expected,direction\)/);
 assert.match(reader,/this.epoch===visit/);assert.match(reader,/this.book.id!==callerId/);
 assert.match(reader,/ForEach\(\[this.book\]/);assert.match(route,/comicFolderScope/);
});
test('actual fixed reader switch is single-flight and rechecks book membership after preparation; stale view cannot commit',async()=>{
 const r=source('pages/FixedReader.ets');
 const method=r.slice(r.indexOf('  private clearAdjacent('),r.indexOf('  private leave(')).replace(/private /g,'');
 const a={id:'first',format:'zip'},b={id:'next',format:'cbz',chapters:[{}],chapter:0},c={id:'other',format:'zip'};
 let calls=0, prepares=0, pauses=0, switched=0, confirmed=b, prepareGate;
 const Library={current:a,async prepare(id){assert.equal(id,'next');prepares++;await new Promise(z=>prepareGate=z);return b;}};
 const cxt=vm.createContext({Library,ComicNextBook:{async neighbor(){calls++;return calls%2===1?b:confirmed;}},sameFixedBookKind,isComicFormat:f=>f==='zip'||f==='cbz',Curve:{FastOutSlowIn:1}});
 vm.runInContext(stripTypeScriptTypes('class R{'+method+'};globalThis.R=R'),cxt);
 function make(){const h=new cxt.R();Object.assign(h,{book:a,folderScope:'folder-A',nextId:'next',nextTitle:'Next',bookEpoch:1,epoch:1,
   hasPage:true,accountReady:true,loadedPage:10,advancePending:false,visible:()=>true,pause(){pauses++;},start(){},pageChanged(){},
   cancelBarSample(){},scheduleBarSample(){},safeInitialPage:()=>0,onFixedVisibility(){},resolveAdjacent(){switched++;},getUIContext:()=>({animateTo:(_o,cb)=>cb(),getPromptAction:()=>({showToast(){}})})});return h;}
 let h=make();const first=h.openNext('first');await new Promise(z=>setImmediate(z));assert.equal(await h.openNext('first'),false);assert.equal(prepares,1);
 confirmed=c;prepareGate();assert.equal(await first,false);assert.equal(h.book,a);assert.equal(Library.current,a);
 confirmed=b;h=make();const stale=h.openNext('first');await new Promise(z=>setImmediate(z));h.epoch++;prepareGate();assert.equal(await stale,false);assert.equal(h.book,a);
 h=make();const success=h.openNext('first');await new Promise(z=>setImmediate(z));prepareGate();assert.equal(await success,true);assert.equal(h.book,b);assert.equal(Library.current,b);assert.equal(switched,1);assert.equal(await h.openNext('first'),false);assert.equal(pauses,3);
});
test('actual manual PDF navigation checks direction, scope and exact format; cannot trigger automatic switching or stale preparation',async()=>{
 const r=source('pages/FixedReader.ets');
 const method=r.slice(r.indexOf('  private clearAdjacent('),r.indexOf('  private leave(')).replace(/private /g,'');
 const a={id:'p2',format:'pdf',chapter:5},b={id:'p1',format:'pdf',chapter:2,chapters:[{}, {}, {}]},wrong={...b,format:'cbz'};
 let candidate=b,prepared=b,confirmed=b,calls=0,prepares=0,pauses=0,resumed=[],directions=[];
 const Library={current:a,async prepare(id){assert.equal(id,'p1');prepares++;return prepared;}};
 const cxt=vm.createContext({Library,ComicNextBook:{async neighbor(scope,id,format,direction){
   assert.equal(scope,'folder-A');assert.equal(id,'p2');assert.equal(format,'pdf');directions.push(direction);return ++calls%2?candidate:confirmed;
 }},sameFixedBookKind,isComicFormat:f=>f==='zip'||f==='cbz',Curve:{FastOutSlowIn:1}});
 vm.runInContext(stripTypeScriptTypes('class R{'+method+'};globalThis.R=R'),cxt);
 const make=()=>Object.assign(new cxt.R(),{book:a,folderScope:'folder-A',nextId:'p3',previousId:'p1',bookEpoch:1,epoch:1,
   advancePending:false,hasPage:true,loadedPage:5,visible:()=>true,pause(){pauses++;},start(){},pageChanged(i){resumed.push(i);},
   cancelBarSample(){},scheduleBarSample(){},safeInitialPage:b=>b.chapter,onFixedVisibility(){},resolveAdjacent(){},getUIContext:()=>({animateTo:(_o,cb)=>cb(),getPromptAction:()=>({showToast(){}})})});
 let h=make();assert.equal(await h.openNext('p2'),false);assert.equal(await h.openAdjacent('p2',0),false);assert.equal(prepares,0);
 candidate=wrong;assert.equal(await h.openAdjacent('p2',-1),false);assert.equal(prepares,0);assert.equal(h.book,a);
 calls=0;candidate=b;confirmed=wrong;h=make();assert.equal(await h.openAdjacent('p2',-1),false);assert.equal(h.book,a);
 calls=0;confirmed=b;prepared=wrong;h=make();assert.equal(await h.openAdjacent('p2',-1),false);assert.equal(h.book,a);
 calls=0;prepared=b;h=make();assert.equal(await h.openAdjacent('p2',-1),true);assert.equal(h.book,b);assert.equal(Library.current,b);
 assert.equal(h.initialOrdinal,2);assert.equal(a.chapter,5);assert.deepEqual(directions,Array(directions.length).fill(-1));
 assert.equal(pauses,3);assert.deepEqual(resumed,[5,5,5]);
 assert.match(r,/if\(!this.visible\(\)\|\|!this.accountReady\|\|this.advancePending\)return/);
 assert.match(r,/ForEach\(\[this.book\],\(current:Book\)=>\{\s*PdfFixedPageView/);
 assert.match(source('pages/Index.ets'),/scope&&\(book.format==='cbz'\|\|book.format==='zip'\|\|book.format==='pdf'\)\?\{comicFolderScope:scope\}/);
});
test('fixed-page content is edge-to-edge in full-window and measured fallback, only controls get safe insets',()=>{
 const s=source('pages/FixedReader.ets');
 const comic=source('components/ComicFixedPageView.ets'),pdf=source('components/PdfFixedPageView.ets');
 const body=s.slice(s.indexOf('  private paletteActive()'),s.indexOf('  private onFixedVisibility()')).replace(/private /g,'');
 let top=0,bottom=-1;const calls=[];
 const Library={style:{hideReadingStatusBar:true}};
 const WindowStyle={cachedStatusTopInset:()=>top,cachedStatusBottomInset:()=>bottom,apply:(...args)=>calls.push(args)};
 const c=vm.createContext({WindowStyle,Library});
 vm.runInContext(stripTypeScriptTypes('class R{'+body+'};globalThis.R=R;'),c);
 const v=new c.R();Object.assign(v,{book:{id:'comic'},ready:true,hostVisible:true,appActive:true,disposed:false,leaving:false,route:{active:()=>true},
   error:'',fixedChrome:false,fixedComic:true,fixedTopInset:0,fixedBottomInset:0,fixedInsetsReady:false,scheduleBarSample(){},getUIContext:()=>({px2vp:x=>x/3})});
 v.measureFixedInsets();assert.equal(v.fixedInsetsReady,false);v.applyFixedWindow();
 assert.deepEqual(calls.at(-1),['#111111','#FFFFFF','#00000000','#FFFFFF',true,'#111111']);
 top=90;bottom=42;v.measureFixedInsets();assert.deepEqual([v.fixedTopInset,v.fixedBottomInset,v.fixedInsetsReady],[30,14,true]);v.applyFixedWindow();
 assert.deepEqual(calls.at(-1),['#00000000','#FFFFFF','#00000000','#FFFFFF',false,'#111111']);
 v.onChromeChanged('comic',true);assert.equal(calls.at(-1)[4],true);
 top=0;bottom=-1;v.measureFixedInsets();assert.deepEqual([v.fixedTopInset,v.fixedBottomInset],[30,14]);
 v.onChromeChanged('comic',false);assert.equal(calls.at(-1)[4],false); // body geometry stays fixed
 v.fixedComic=false;v.applyFixedWindow();assert.deepEqual(calls.at(-1),['#00000000','#000000','#00000000','#000000',false,'#FFFFFF']);
 Library.style.hideReadingStatusBar=false;v.applyFixedWindow();assert.equal(calls.at(-1)[4],true);
 const count=calls.length;v.hostVisible=false;v.onChromeChanged('comic',true);v.applyFixedWindow();assert.equal(calls.length,count);
 v.hostVisible=true;v.onChromeChanged('stale-book',true);assert.equal(calls.length,count);
 assert.doesNotMatch(s,/padding\(\{top:this.fixedTopInset,bottom:this.fixedBottomInset\}\)/);
 assert.doesNotMatch(s,/#DD111111|#EEFFFFFF|Row\(\)\.width\('100%'\)\.height\(this.fixedTopInset\)/);
 assert.match(s,/\.ignoreLayoutSafeArea\(!WindowStyle.fullWindowLayout\(\)&&this.fixedInsetsReady/);
 assert.match(s,/\.background\(this.fixedBackground\(\),\{ignoresLayoutSafeAreaEdges/);
 assert.match(s,/this.measureFixedInsets\(\);this.ready=true/);
 assert.match(comic,/position\(\{left:0,top:this.topInset\}\)/);assert.match(comic,/position\(\{left:'2%',bottom:this.bottomInset\+8\}\)/);assert.match(pdf,/position\(\{left:0,top:this.topInset\}\)/);assert.match(pdf,/position\(\{left:'2%',bottom:this.bottomInset\+8\}\)/);
 assert.match(comic,/this.onChromeChanged\(this.chrome\)/);assert.match(pdf,/this.onChromeChanged\(this.chrome\)/);
});
test('both fixed-page modes use compact hidden overlay controls, no large prev/next buttons, PDF is natively vertically continuous',()=>{
 const comic=source('components/ComicFixedPageView.ets'),pdf=source('components/PdfFixedPageView.ets');
 for(const view of [comic,pdf]){
  assert.match(view,/@State chrome:boolean=false/);assert.match(view,/Slider\(/);assert.match(view,/trackThickness\(2\)/);
  assert.match(view,/centeredBack:true/);assert.match(view,/width\(40\).height\(40\)/);
  assert.match(view,/appThemeFor\(this.appUiThemeKey\)/);assert.match(view,/height\(34\).*borderRadius\(17\)/);
  assert.match(view,/selectedColor\(this.tv\(\).accent\).trackColor\(this.tv\(\).border\).blockColor\(this.tv\(\).accent\)/);
  assert.match(view,/fontSize\(12\).backgroundColor\(Color.Transparent\).fontColor\(this.tv\(\).text\)/);
  assert.doesNotMatch(view,/#DD292929|#55333333|#EE242424/);
  assert.doesNotMatch(view,/Button\('(?:上一页|下一页)'\)/);
 }
 assert.match(pdf,/isContinuous:true/);assert.match(pdf,/setPageContinuous\(true\)/);assert.match(pdf,/setPageSpacing\(0,0\)/);assert.match(pdf,/if\(controller\.getPageIndex\(\)!==initial\)\{controller\.goToPage\(initial\);\}/);
 assert.doesNotMatch(pdf,/id\('pdf(?:Search|Outline)Toggle'\)|TextInput\(/);
 for(const [view,prefix] of [[comic,'comic'],[pdf,'pdf']]){
  assert.match(view,new RegExp("id\\('"+prefix+"PreviousBook'\\)"));
  assert.match(view,new RegExp("id\\('"+prefix+"NextBook'\\)"));
  assert.match(view,/onOpenAdjacent\(-1\)/);assert.match(view,/onOpenAdjacent\(1\)/);
  assert.match(view,/enabled\(this.previousAvailable&&!this.navigationBusy\)/);
  assert.match(view,/enabled\(this.nextAvailable&&!this.navigationBusy\)/);
 }
 assert.match(comic,/if\(this.chrome&&this.reveal===0&&!this.switching\)/);
 assert.match(comic,/position\(\{left:0,bottom:0\}\)/);
 assert.match(comic,/textAlign\(TextAlign.Center\)/);
 assert.match(pdf,/parallelGesture\(GestureGroup\(GestureMode.Exclusive/);assert.match(comic,/TapGesture\(\{count:1,fingers:1\}\)\.onAction\(\(event:GestureEvent\)=>this.toggleListChrome\(event\)\)/);assert.doesNotMatch(comic,/event\.[xy].*layout(?:Width|Height)\/3/);
 assert.match(comic,/if\(this.nextTitle&&\(this.reveal>0\|\|this.switching\)\)/);assert.match(comic,/opacity\(this.reveal\).translate/);
});