import {shelfShadowAlpha} from '../assets/generate-recent-shelf-shadow.mjs';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import {stripTypeScriptTypes} from 'node:module';
import * as shelf from '../entry/src/main/ets/service/ShelfModes.ts';
import * as rhythm from '../entry/src/main/ets/service/ShelfRhythm.ts';
import {recentShelfLayout,recentShelfBoardWidth} from '../entry/src/main/ets/service/RecentShelf.ts';
const index=readFileSync(new URL('../entry/src/main/ets/pages/Index.ets',import.meta.url),'utf8');
const library=readFileSync(new URL('../entry/src/main/ets/service/Library.ets',import.meta.url),'utf8');
test('R3 reference shelf geometry: three columns near 24% width and matching 5.4% margins/9% gaps',()=>{
 for(const w of [320,360,393,430]){
   for(const mode of ['classic','simple']){
     const gutter=shelf.shelfGridGutter(mode,w), gap=shelf.shelfGridGap(mode,w);
     const cover=rhythm.shelfGridCardWidth(w,3,gutter,gap);
     assert.ok(Math.abs(gutter/w-.054)<.003);assert.ok(Math.abs(gap/w-.09)<.003);
     assert.ok(Math.abs(cover/w-.24)<.004);
     assert.ok(shelf.shelfGridRowGap(mode,w)>=20);
   }
 }
 assert.equal(shelf.shelfGridColumns('compact'),'1fr 1fr 1fr 1fr');
 assert.equal(shelf.shelfGridGap('compact',393),14);assert.equal(shelf.shelfGridGutter('compact',393),20);assert.equal(shelf.shelfGridRowGap('compact',393),16);
 assert.match(index,/shelfGridGap\(this\.shelfType, this\.shelfPageWidth\(folderPage\)\)/);
 assert.match(index,/shelfGridGutter\(this\.shelfType, this\.shelfPageWidth\(folderPage\)\)/);
 assert.match(index,/return folderPage && this\.folderContentWidth > 0 \? this\.folderContentWidth : this\.shelfWidth/);
 assert.match(index,/const width = Number\(area\.width\);[\s\S]{0,250}this\.shelfWidth = width/);
 assert.equal(shelf.shelfTitleFrameHeight('classic'),40);assert.equal(shelf.shelfTitleFrameHeight('compact'),34);
});
test('R3 recent shelf white physical board and subtle shadow preserve stacked cover geometry',()=>{
 assert.equal(typeof rhythm.shelfBoardStyle,'function');
 const light=rhythm.shelfBoardStyle(false),dark=rhythm.shelfBoardStyle(true);
 assert.equal(light.fill,'#FFFFFF');assert.notEqual(dark.fill,light.fill);
 assert.ok(light.radius<=8&&light.offsetY<=6);assert.equal(rhythm.SHELF_RECENT_BOARD_HEIGHT,8);
 assert.equal(recentShelfLayout(4,360)[0].width,81 * .73 / .69);
 assert.equal(rhythm.SHELF_RECENT_STACK_EXTRA,8);
 assert.match(index,/id\('recentShelfBoard'\)/);
 assert.match(index,/this\.recentPlacement\(this\.recentIndex\(book\.id\)\)\.width\)[^\n]*y: -this\.recentBoardHeight\(\)/);
 assert.match(index,/this\.recentPlacement\(this\.recentIndex\(book\.id\)\)\.z/);
});
test('R3 cumulative reading duration queries only saved milliseconds across all book rows',async()=>{
 const start=library.indexOf('  static async totalReadingMs()');
 assert.ok(start>=0);
 const end=library.indexOf('\n  static async ',start+3);
 const calls=[];let queueResolve;const pending=new Promise(r=>queueResolve=r);
 const context={console};vm.runInNewContext(stripTypeScriptTypes('class Library{'+library.slice(start,end)+'};globalThis.Library=Library;'),context);
 const L=context.Library;
 L.progressQueue=pending;
 L.activeAccountReading=()=>undefined; L.resumeAccountReadingScope=async()=>{};
 L.db=()=>({querySql:async(sql)=>{calls.push(sql);return{goToFirstRow:()=>true,getLong:()=>3725000,close:()=>calls.push('close')}}});
 const result=L.totalReadingMs();await Promise.resolve();assert.deepEqual(calls,[]);
 queueResolve();assert.equal(await result,3725000);assert.match(calls[0],/SUM\(COALESCE\(read_ms,0\)\)/);
 assert.doesNotMatch(calls[0],/metadata|title|visible|WHERE/i);assert.equal(calls.at(-1),'close');
 assert.match(index,/Library\.totalReadingMs\(\)/);
 assert.match(index,/shelfReadingHours\(this\.totalReadingMs, this\.shelfUiLanguage\)/);
 assert.match(index,/id\('shelfTotalReadingTime'\)/);
 assert.doesNotMatch(index,/让阅读回到文字本身|this\.showingFolder\(\) \? this\.rootTitle : '书架'/);
 const reload=index.slice(index.indexOf('  private async reload('),index.indexOf('  private shelfCoverPriority('));
 assert.ok(reload.indexOf('this.shelfLoaded = true')<reload.indexOf('this.refreshReadingTotal('),'aggregate starts only after publication');
});

test('R3 Duokan reference ledge fits the actual centered recent covers with separate downward shadow and responsive clearance',()=>{
 for(const width of [320,360,393,430]){
   const height=rhythm.recentShelfBoardHeight(width), shadow=rhythm.recentShelfShadowHeight(width),gap=rhythm.recentShelfBottomPadding(width);
   assert.ok(height>=4&&height<=8);assert.ok(shadow>height);
   assert.ok(Math.abs((shadow+gap)/width-.152)<.004);
   assert.ok(Math.abs(recentShelfLayout(4,width)[0].width/width-(81*.73/.69)/360)<.003);
 }
 const part=index.slice(index.indexOf('@Builder recentShelf()'),index.indexOf('  private shelfPageWidth('));
 assert.match(part,/id\('recentShelfBoard'\)\.width\(this\.recentBoardWidth\(\)\)\.height\(this\.recentBoardHeight\(\)\)\.backgroundColor\(this\.recentBoard\(\)\.fill\)/);
 assert.match(part,/id\('recentShelfShadow'\)\s*\.width\(this\.recentBoardWidth\(\)\)\.height\(recentShelfShadowHeight\(this\.recentWidth\)\)/);
 assert.match(part,/Image\(\$r\('app.media.recent_shelf_shadow'\)\)\.id\('recentShelfShadow'\)/);
 assert.match(part,/linearGradient\(\{ angle: 180/);
 assert.ok(part.indexOf("id('recentShelfBoard')")<part.indexOf("id('recentShelfShadow')"));
 assert.doesNotMatch(part.split('\n').find(l=>l.includes("id('recentShelfBoard')")),/borderRadius|\.shadow\(/);
 assert.match(part,/y: -this\.recentBoardHeight\(\)/);
});
test('R3 classic root cover-to-cover pitch matches the measured 506px on 951px reference without changing folders/other modes',()=>{
 for(const width of [320,360,393,430]){
   assert.equal(shelf.shelfTitleLineHeight('classic',true),18);
   assert.equal(shelf.shelfTitleFrameHeight('classic',true),36);
   const cover=(width-2*shelf.shelfGridGutter('classic',width)-2*shelf.shelfGridGap('classic',width))/3;
   const pitch=cover/.69+shelf.shelfGridTitleGap('classic')+shelf.shelfTitleFrameHeight('classic',true)+shelf.shelfGridRowGap('classic',width,true);
   assert.ok(Math.abs(pitch/width-(1198-692)/951)<.014);
   assert.equal(shelf.shelfTitleFrameHeight('classic',false),40);
   for(const mode of ['simple','compact','list'])assert.equal(shelf.shelfGridRowGap(mode,width,true),shelf.shelfGridRowGap(mode,width,false));
 }
 assert.match(index,/shelfGridRowGap\(this\.shelfType, this\.shelfPageWidth\(folderPage\), !folderPage, folderPage\)/);
 assert.match(index,/shelfTitleFrameHeight\(this\.shelfType, !folderPage \|\| this\.shelfType === 'classic'\)/);
});


test('R3 ledge retains the reference four-book width regardless of count and keeps edge margins',()=>{
 for(const width of [320,360,393,430]){
   for(const count of [1,2,3,4,5]){
    const rows=recentShelfLayout(count,width);
    const footprint=Math.max(...rows.map(p=>p.x+p.width/2))-Math.min(...rows.map(p=>p.x-p.width/2));
    const board=recentShelfBoardWidth(count,width);
    assert.ok(board>footprint, 'board extends past books');
    assert.equal(board,recentShelfBoardWidth(4,width));
    assert.equal(rows[0].width,recentShelfLayout(4,width)[0].width);
    assert.ok(Math.abs(Math.min(...rows.map(p=>p.x-p.width/2))+Math.max(...rows.map(p=>p.x+p.width/2)))<.001);
    assert.ok(board<=width-width*.1, 'visible margins');
    if(count===4){assert.ok((board-footprint)/2>=11&&(board-footprint)/2<=17);}
    if(count===1)assert.ok(board>=width*.32,'small shelf stays balanced');
   }
 }
 assert.equal(recentShelfBoardWidth(0,360),recentShelfBoardWidth(4,360));
});
test('R3 ledge shadow narrows progressively on both sides as it fades downward',()=>{
 for(const dark of [false,true]){
   const opacity=rhythm.shelfBoardStyle(dark).shadowOpacity;
   assert.ok(shelfShadowAlpha(0,0)*opacity>=(dark?.35:.34));assert.equal(shelfShadowAlpha(0,1),0);
   for(let y=0;y<.95;y+=.05){
     assert.ok(shelfShadowAlpha(0,y)>shelfShadowAlpha(0,y+.05));
     assert.equal(shelfShadowAlpha(-1,y),0);assert.equal(shelfShadowAlpha(1,y),0);
     assert.equal(shelfShadowAlpha(.5,y),shelfShadowAlpha(-.5,y));
   }
   // The tail stays broadly rectangular: most of the width fades vertically, only edges taper gently.
   for(const y of [.6,.8,.9,.98]){
     const center=shelfShadowAlpha(0,y);
     assert.ok(shelfShadowAlpha(.7,y)/center>.95);
     assert.ok(shelfShadowAlpha(.8,y)/center>.65);
     assert.ok(shelfShadowAlpha(.86,y)/center>.15);
   }
   assert.equal(shelfShadowAlpha(.92,.98),0);
 }
 assert.match(index,/objectFit\(ImageFit.Fill\)\.opacity\(this.recentBoard\(\).shadowOpacity\)/);
});
