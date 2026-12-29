import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import {stripTypeScriptTypes} from 'node:module';
import * as group from '../entry/src/main/ets/service/BookGroups.ts';
import {compareNaturalTitle} from '../entry/src/main/ets/service/ShelfSort.ts';
const source=p=>fs.readFileSync(new URL('../entry/src/main/ets/'+p,import.meta.url),'utf8');
const clean=s=>s.replace(/^import\s+[^;]+;\s*/gm,'').replace(/^export\s+/gm,'').replace(/^@Concurrent\s*/gm,'');
const modelCtx=vm.createContext({compareNaturalTitle});
vm.runInContext(stripTypeScriptTypes(clean(source('model/ComicContinuous.ts')))+';globalThis.model={orderedFixedBooks,fixedBookNeighborsLinear,sameFixedBookKind,comicDirectoryWidth,comicDirectoryHeight}',modelCtx);
const {orderedFixedBooks,fixedBookNeighborsLinear,sameFixedBookKind,comicDirectoryWidth,comicDirectoryHeight}=modelCtx.model;
test('native popup layout is bounded and compact for small counts; large list remains viewport-limited',()=>{
 assert.equal(comicDirectoryHeight(3,800,30,14),148);
 assert.equal(comicDirectoryHeight(20000,800,30,14),480);
 assert(comicDirectoryHeight(20000,200,30,14)<=56);
 assert(comicDirectoryWidth(360)>360*.7&&comicDirectoryWidth(360)<360*.85);
 assert.equal(comicDirectoryWidth(1000),420);
});
test('actual scoped catalogue exposes only same-folder ZIP/CBZ in natural order; direct target validates fresh membership and format',async()=>{
 const a={id:'a',title:'1',format:'zip'},b={id:'b',title:'2',format:'cbz'},c={id:'c',title:'10',format:'zip'},
   pdf={id:'p',title:'3',format:'pdf'},other={id:'o',title:'4',format:'zip'};
 let rows=[c,pdf,b,a],groups=[{id:'g',name:'Group',bookIds:['a','b','c','p']}];
 const ctx=vm.createContext({...group,orderedFixedBooks,fixedBookNeighborsLinear,sameFixedBookKind,intl:{Collator:Intl.Collator},Library:{
   async roots(){return ['folder-A','folder-B'];},async setting(){return JSON.stringify(groups);},
   async fixedNavigationRows(scope,ids,format){return (scope?(scope==='folder-A'?rows:[other]):rows.filter(row=>ids.includes(row.id))).filter(row=>sameFixedBookKind(row.format,format));},
   db(){return {async querySql(){let i=-1;return {goToNextRow:()=>++i<1,getString:()=> 'folder-A',close(){}};}};}
 }});
 vm.runInContext(stripTypeScriptTypes(clean(source('service/ComicNextBook.ets')))+';globalThis.S=ComicNextBook;',ctx);
 const s=ctx.S;
 const pair=await s.neighbors('folder-A','a','zip');assert.deepEqual(Array.from(pair.catalogue),[]);assert.deepEqual(Array.from(await s.catalogue('folder-A','a','zip',()=>true),x=>x.id),['a','b','c']);
 assert.equal(pair.next.id,'b');assert.equal(pair.previous,undefined);
 assert.equal((await s.neighbors('folder-A','p','pdf')).catalogue.length,0);
 assert.equal((await s.target('folder-A','a','zip','c')).id,'c');assert.equal((await s.target('folder-A','c','zip','a')).id,'a');
 for(const id of ['p','o','a','missing'])assert.equal(await s.target('folder-A','a','zip',id),undefined);
 assert.equal(await s.target('folder-B','a','zip','o'),undefined);
 assert.equal(await s.target('folder-A','p','pdf','a'),undefined);
 assert.equal((await s.target('group:g','a','zip','c')).id,'c');
 groups=[{id:'g',name:'Group',bookIds:['a','b','p']}];
 assert.equal(await s.target('group:g','a','zip','c'),undefined);
 rows=[b,pdf,a];assert.equal(await s.target('folder-A','a','zip','c'),undefined);
});
test('actual reader absolute catalogue navigation rejects stale/cross-format targets, current-row closes without prepare, both directions keep source identity',async()=>{
 const reader=source('pages/FixedReader.ets');
 const methods=reader.slice(reader.indexOf('  private clearAdjacent('),reader.indexOf('  private leave(')).replace(/private /g,'');
 const one={id:'1',title:'1',format:'zip',chapter:1,chapters:[{},{}]},ten={id:'10',title:'10',format:'cbz',chapter:3,chapters:[{},{},{},{}]},bad={...ten,format:'pdf'};
 let target=ten,confirmed=ten,prepared=ten,calls=0,prepares=0;
 const Library={current:one,async prepare(id){prepares++;assert.equal(id,prepared.id);return prepared;}};
 const ctx=vm.createContext({Library,ComicNextBook:{async target(scope,id,format,expected){
   assert.equal(scope,'folder-A');assert.equal(expected,(calls%2?confirmed:target)?.id||'10');return (++calls%2)?target:confirmed;
 },async neighbor(){throw Error('unexpected adjacent route');}},isComicFormat:f=>f==='zip'||f==='cbz',sameFixedBookKind,Curve:{FastOutSlowIn:1}});
 vm.runInContext(stripTypeScriptTypes('class R{'+methods+'};globalThis.R=R;'),ctx);
 function make(book){return Object.assign(new ctx.R(),{book,comicCatalogue:[one,ten],comicDirectoryOpen:true,fixedChrome:true,
   disposed:false,folderScope:'folder-A',bookEpoch:1,epoch:1,advancePending:false,hasPage:true,loadedPage:book.chapter,visible:()=>true,
   cancelBarSample(){},scheduleBarSample(){},pause(){},start(){},pageChanged(){},safeInitialPage:x=>x.chapter,onFixedVisibility(){},resolveAdjacent(){},
   getUIContext:()=>({animateTo:(_o,cb)=>cb(),getPromptAction:()=>({showToast(){}})})});}
 let r=make(one);assert.equal(await r.openDirectory('1','1'),true);assert.equal(r.comicDirectoryOpen,false);assert.equal(prepares,0);
 assert.equal(await r.openDirectory('1','10'),false,'closed menu cannot navigate');
 r=make(one);assert.equal(await r.openDirectory('wrong','10'),false);assert.equal(await r.openDirectory('1','other'),false);assert.equal(prepares,0);
 r=make(one);target=ten;confirmed=bad;prepared=ten;calls=0;assert.equal(await r.openDirectory('1','10'),false);assert.equal(r.book,one);
 r=make(one);confirmed=ten;calls=0;assert.equal(await r.openDirectory('1','10'),true);assert.equal(r.book,ten);assert.equal(r.initialOrdinal,3);
 r=make(ten);target=one;confirmed=one;prepared=one;calls=0;assert.equal(await r.openDirectory('10','1'),true);assert.equal(r.book,one);assert.equal(r.initialOrdinal,1);
 assert.match(reader,/if\(this.comicDirectoryOpen\)\{this.setComicDirectory\(this.book.id,false\);return true;\}/);
});
test('comic has anchored native book catalogue; PDF has separate in-document page directory',()=>{
 const comic=source('components/ComicFixedPageView.ets'),pdf=source('components/PdfFixedPageView.ets');
 assert.match(comic,/AppIcon\(\{name:'menu',iconSize:18,themeKey:this.appUiThemeKey\}\)[\s\S]*?id\('comicDirectoryToggle'\)/);
 assert.match(source('pages/Index.ets'),/AppIcon\(\{ name: 'menu',[^}]+\}\) \}\.id\('shelfMenu'\)/);assert.match(comic,/bindPopup\(this.directoryOpen/);
 assert.match(comic,/placement:Placement.BottomRight/);assert.match(comic,/showInSubWindow:false,focusable:true/);
 assert.match(comic,/transition:menuRevealTransition\(\)/);assert.match(comic,/LazyForEach\(this.directorySource/);
 assert.match(comic,/scrollToIndex\(index,false,ScrollAlign.CENTER\)/);assert.match(comic,/accessibilitySelected\(row.id===this.book.id\)/);
 assert.match(pdf,/bindPopup\(this.directoryOpen/);assert.doesNotMatch(pdf,/comicDirectoryToggle|ComicBookOrderEntry|onOpenDirectory/);assert.match(comic,/!this.directoryOpen&&this.zoom<=1&&!!this.nextTitle/);
});
