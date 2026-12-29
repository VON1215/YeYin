import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {stripTypeScriptTypes} from 'node:module';
import vm from 'node:vm';

const index=readFileSync(new URL('../entry/src/main/ets/pages/Index.ets',import.meta.url),'utf8');
test('shelf search has its own spring reveal and smooth exit without changing recent shelf or input geometry',()=>{
 const transition=index.slice(index.indexOf('function shelfSearchTransition('),index.indexOf('interface ShelfScrollAnchor'));
 assert.match(index,/import\s*\{[^}]*\bcurves\b[^}]*\}\s*from '@kit.ArkUI'/);
 assert.match(transition,/TransitionEffect\.asymmetric\(/);
 assert.match(transition,/TransitionEffect\.translate\(\{ y: -12 \}\)/);
 assert.match(transition,/TransitionEffect\.scale\(\{ x: 0\.98, y: 0\.92, centerY: '0%' \}\)/);
 assert.match(transition,/curves\.springMotion\(0\.30, 0\.80, 0\.05\)/);
 assert.match(transition,/Curve\.FastOutSlowIn/);
 const search=index.slice(index.indexOf('if (this.pageSearching(folderPage)) {'),index.indexOf('if (this.pageBusy(folderPage) || this.pageStatus(folderPage))'));
 assert.match(search,/id\('shelfQuery'\)\.layoutWeight\(1\)\.height\(SHELF_CONTROL_SIZE\)/);
 assert.match(search,/\.transition\(shelfSearchTransition\(\)\)/);
 assert.match(search,/}, 180\)/);
 const recent=index.slice(index.indexOf('@Builder recentShelf()'),index.indexOf('private shelfPageWidth('));
 assert.match(recent,/\.transition\(shelfRevealTransition\(-1\)\)/);
});
test('search toggles atomically using interruptible spring, preserving timeout, query clear and keyboard behavior',()=>{
 const start=index.indexOf('  private changeSearch(open: boolean)');
 const end=index.indexOf('  private endManage()',start);
 const calls=[];
 const context={curves:{springMotion:(...args)=>({args})},clearTimeout:(id)=>calls.push(['cancel',id])};
 vm.runInNewContext(stripTypeScriptTypes('class Shelf{'+index.slice(start,end)+'};globalThis.Shelf=Shelf;'),context);
 const shelf=new context.Shelf();
 shelf.searchTimer=12;
 shelf.queryController={stopEditing:()=>calls.push(['keyboard'])};
 shelf.filter=()=>calls.push(['filter',shelf.searching,shelf.query]);
 shelf.getUIContext=()=>({animateTo:(options,action)=>{calls.push(['animate',...options.curve.args]);action();}});
 shelf.query='fixture';
 shelf.changeSearch(true);
 assert.equal(shelf.searching,true);assert.equal(shelf.query,'fixture');
 assert.deepEqual(calls,[['cancel',12],['animate',.30,.88,.05]]);
 shelf.searchTimer=23;
 shelf.changeSearch(false);
 assert.equal(shelf.searching,false);assert.equal(shelf.searchTimer,-1);assert.equal(shelf.query,'');
 assert.deepEqual(calls.slice(2),[['cancel',23],['keyboard'],['animate',.30,.88,.05],['filter',false,'']]);
 shelf.changeSearch(true);
 assert.equal(shelf.searching,true);assert.equal(shelf.query,'');
});

test('only root header color snaps to an opaque endpoint, while layout padding and search remain spring-animated',()=>{
 const start=index.indexOf("id('shelfTotalReadingTime')"),end=index.indexOf("id('shelfBatchCancel')",start),header=index.slice(start,end);
 assert.match(header,/\.backgroundColor\(this.shelfHeaderBackground\(folderPage\)\)\.animation\(\{ duration: 0 \}\)\s*\.padding\(/);
 const a=index.indexOf('  private shelfHeaderBackground('),b=index.indexOf('\n  private ',a+3);
 assert.ok(a>=0);
 const c={Color:{Transparent:'#00000000'},shelfModeShowsRecent:mode=>mode==='classic'};
 vm.runInNewContext(stripTypeScriptTypes('class Shelf{'+index.slice(a,b)+'};globalThis.Shelf=Shelf;'),c);
 const h=new c.Shelf();
 for(const dark of [false,true]){
  const bg=dark?'#121212':'#FFFFFF',backdrop=dark?'#202A33':'#E8EFF5';
  h.tv=()=>({bg,dark});h.shelfStatusTop=()=>h.shelfType==='classic'?backdrop:bg;h.shelfType='classic';h.pageSearching=()=>false;
  assert.equal(h.shelfHeaderBackground(false),backdrop);assert.equal(h.shelfHeaderBackground(true),c.Color.Transparent);
  h.pageSearching=()=>true;assert.equal(h.shelfHeaderBackground(false),backdrop);
  h.pageSearching=()=>false;h.shelfType='list';assert.equal(h.shelfHeaderBackground(false),bg);
 }
});
