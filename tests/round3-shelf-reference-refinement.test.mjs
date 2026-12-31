import test from 'node:test';
import {shelfShadowAlpha,renderShelfShadow} from '../assets/generate-recent-shelf-shadow.mjs';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as rhythm from '../entry/src/main/ets/service/ShelfRhythm.ts';
import * as recent from '../entry/src/main/ets/service/RecentShelf.ts';
import * as modes from '../entry/src/main/ets/service/ShelfModes.ts';
import * as reading from '../entry/src/main/ets/service/ReadingTime.ts';
const source=fs.readFileSync('entry/src/main/ets/pages/Index.ets','utf8');
test('reference shelf vertical landmarks scale with the supplied 951px figure',()=>{
 for(const w of [320,360,393,430]){
  const status=100*w/951,header=rhythm.SHELF_CONTROL_SIZE+2*rhythm.SHELF_READING_HEADER_PADDING_Y;
  const cover=recent.recentShelfCoverFrameWidth(4,w)/recent.RECENT_SHELF_COVER_ASPECT,board=rhythm.recentShelfBoardHeight(w);
  const boardBottom=status+header+rhythm.SHELF_RECENT_PADDING_TOP+cover+rhythm.SHELF_RECENT_STACK_EXTRA;
  const first=boardBottom+rhythm.recentShelfShadowHeight(w)+rhythm.recentShelfBottomPadding(w);
  const gridWidth=(w-2*modes.shelfGridGutter('classic',w)-2*modes.shelfGridGap('classic',w))/3;
  const pitch=gridWidth/.69+modes.shelfGridTitleGap('classic')+modes.shelfTitleFrameHeight('classic',true)+modes.shelfGridRowGap('classic',w,true);
  assert.ok(Math.abs((first-status)/w-(692-100)/951)<.045,w+' first row');
  assert.ok(Math.abs(pitch/w-(1198-692)/951)<.014,w+' row pitch');
  if(w===360){assert.ok(Math.abs(boardBottom-548*w/951)<2);assert.ok(Math.abs(boardBottom-board-531*w/951)<2);assert.ok(Math.abs(first-692*w/951)<2);}
 }
 assert.equal(recent.recentShelfLayout(4,360)[0].width,81 * .73 / .69);
 assert.equal(rhythm.SHELF_RECENT_STACK_EXTRA,8);
 assert.match(source,/SHELF_READING_HEADER_PADDING_Y/);
});
test('one upper blue-gray gradient clears to ordinary app canvas before the grid, with no broad shelf board',()=>{
 const t=rhythm.shelfBoardStyle(false);assert.equal(t.fill,'#FFFFFF');assert.notEqual(t.backdrop,'#FFFFFF');
 assert.notEqual(rhythm.shelfBoardStyle(true).backdrop,t.backdrop);
 assert.ok(Math.abs(rhythm.recentShelfBackdropHeight(360)-(304*360/951-44))<.1);
 assert.match(source,/private shelfHeaderBackground\([\s\S]+?return this.shelfStatusTop\(\);/);
 assert.match(source,/recentShelfBackdropPath\(this.recentWidth, this.getUIContext\(\).vp2px\(1\)\)/);
 const p=recent.recentShelfLayout(4,360);const footprint=Math.max(...p.map(x=>x.x+x.width/2))-Math.min(...p.map(x=>x.x-x.width/2));
 assert.ok(recent.recentShelfBoardWidth(4,360)>footprint);assert.ok(recent.recentShelfBoardWidth(4,360)<360*.9);
});
test('reading header always expresses actual hours, without rounding upward or fabricated unknown time',()=>{
 assert.equal(reading.shelfReadingHours(0,'zh-Hans'),'阅读 0 小时');
 assert.equal(reading.shelfReadingHours(1800000,'zh-Hant'),'閱讀 0.5 小時');
 assert.equal(reading.shelfReadingHours(60000,'en'),'Read 0.01 hours');
 assert.equal(reading.shelfReadingHours(-1,'zh-Hans'),'阅读 — 小时');
 assert.match(source,/shelfReadingHours\(this.totalReadingMs, this.shelfUiLanguage\)/);
 const label=source.slice(source.indexOf('Text() {',source.indexOf("id('folderTitle')")),source.indexOf("id('shelfSearch')",source.indexOf("id('folderTitle')")));
 assert.match(label,/Span\(shelfReadingHoursParts\(this.totalReadingMs, this.shelfUiLanguage\).prefix\)\.fontSize\(14\)/);
 assert.match(label,/Span\(shelfReadingHoursParts\(this.totalReadingMs, this.shelfUiLanguage\).amount\)\.fontSize\(20\)\.fontWeight\(FontWeight.Medium\)/);
 assert.match(label,/Span\(shelfReadingHoursParts\(this.totalReadingMs, this.shelfUiLanguage\).suffix\)\.fontSize\(14\)/);
 assert.match(label,/accessibilityText\(shelfReadingHours\(this.totalReadingMs, this.shelfUiLanguage\) \+ \(this\.huaweiShelfSyncLabel\(\) \? '，' \+ this\.huaweiShelfSyncLabel\(\) : ''\)\)/);
 assert.match(label,/height\(SHELF_CONTROL_SIZE\)/);
 assert.deepEqual(reading.shelfReadingHoursParts(0,'zh-Hans'),{prefix:'阅读',amount:'0',suffix:'小时'});
 assert.deepEqual(reading.shelfReadingHoursParts(1800000,'zh-Hant'),{prefix:'閱讀',amount:'0.5',suffix:'小時'});
 assert.deepEqual(reading.shelfReadingHoursParts(3600000,'en'),{prefix:'Read ',amount:'1',suffix:' hour'});
 assert.deepEqual(reading.shelfReadingHoursParts(60000,'en'),{prefix:'Read ',amount:'0.01',suffix:' hours'});
 assert.equal(reading.shelfReadingHoursParts(-1,'zh-Hans').amount,'—');
});
test('curved backdrop has matching top with approximately 33px central sag and visibly tinted soft lower edge, never clips books',()=>{
 for(const w of [320,360,393,430])for(const density of [1,2,3.5]){
  const h=rhythm.recentShelfBackdropHeight(w)*density,path=rhythm.recentShelfBackdropPath(w,density);
  const values=path.match(/M0 0 L([\d.]+) 0 L[\d.]+ ([\d.]+) Q[\d.]+ ([\d.]+) 0 [\d.]+ Z/);
  assert.ok(values,w);assert.ok(Math.abs(Number(values[1])-w*density)<.001);const edge=Number(values[2]),control=Number(values[3]);
  assert.ok(Math.abs((edge+control)/2-h)<.001);
  assert.ok(Math.abs((h-edge)/(w*density)-33/951)<.005);
  const region=source.slice(source.indexOf("id('recentShelfBackdrop')"),source.indexOf("id('recentShelfBoard')"));
  assert.match(region,/\.position\(\{ x: 0, y: 0 \}\)/);
  assert.match(region,/\.clipShape\(new PathShape\(\{ commands: recentShelfBackdropPath\(this.recentWidth, this.getUIContext\(\).vp2px\(1\)\) \}\)\)/);
  assert.match(region,/\.hitTestBehavior\(HitTestMode.None\)/);
  assert.match(region,/backdropEdge, 1/);
 }
 const t=rhythm.shelfBoardStyle(false);assert.notEqual(t.backdropEdge,'#FFFFFF');assert.notEqual(t.backdropEdge,t.backdrop);
});
test('reference ledge shade has realistic ~39vp center depth and taper without moving first cover',()=>{
 const h=rhythm.recentShelfShadowHeight(360),pad=rhythm.recentShelfBottomPadding(360);
 assert.ok(Math.abs(h-39)<=1);assert.equal(h+pad,55);
 const opacity=rhythm.shelfBoardStyle(false).shadowOpacity;
 const shade=y=>Math.round(255*(1-opacity*shelfShadowAlpha(0,y)));
 for(const [y,min,max] of [[.05,157,177],[.31,185,210],[.6,215,238],[.9,241,255]])assert.ok(shade(y)>=min&&shade(y)<=max,shade(y));
 assert.equal(shade(1),255);
 assert.ok(Math.abs(shelfShadowAlpha(0,.05)-shelfShadowAlpha(.6,.05))<.005);
 assert.ok(Math.abs(shelfShadowAlpha(.92,.1)-shelfShadowAlpha(.921,.1))<.005);
 assert.deepEqual(fs.readFileSync('entry/src/main/resources/base/media/recent_shelf_shadow.png'),renderShelfShadow());
 assert.match(source,/Image\(\$r\('app.media.recent_shelf_shadow'\)\)\.id\('recentShelfShadow'\)/);
 assert.match(source,/objectFit\(ImageFit.Fill\)\.opacity\(this.recentBoard\(\).shadowOpacity\)/);
});

test('four recent covers match reference width, asymmetric height, seamless touching edges and unchanged vertical hierarchy',()=>{
 assert.equal(recent.RECENT_SHELF_LIMIT,4);assert.equal(recent.RECENT_SHELF_COVER_ASPECT,.73);
 for(const w of [240,320,360,393,430,800]){
  const rows=recent.recentShelfLayout(4,w), sorted=[...rows].sort((a,b)=>a.x-b.x);
  assert.equal(recent.recentShelfLayout(5,w).length,4);assert.equal(recent.recentShelfLayout(20,w).length,4);
  const left=sorted[0].x-sorted[0].width/2,right=sorted.at(-1).x+sorted.at(-1).width/2;
  const unit=rows[0].width,footprint=right-left,board=recent.recentShelfBoardWidth(4,w);
  assert.ok(Math.abs(left+right)<.001);
  assert.deepEqual(sorted.map(p=>Math.round(100*p.width/unit)),[84,100,84,69]);
  assert.equal(recent.recentShelfCoverFrameWidth(4,w),recent.recentShelfCoverFrameWidth(1,w));
  assert.ok(Math.abs(unit/.73-Math.min(120,Math.round(w*81/360))/.69)<.001);
  if(w<=430){assert.ok(footprint/w>=.78&&footprint/w<=.81,String(w));assert.ok(Math.abs(board/w-.877)<.001);}
  for(let i=1;i<sorted.length;i++){
   const a=sorted[i-1],b=sorted[i],gap=b.x-a.x-(a.width+b.width)/2;
   assert.ok(gap>=-.8&&gap<=-.001,'seamless with sub-vp overlap '+w+' '+gap);
  }
  assert.ok(board>footprint&&board<w*.9);
  const originalUnit=Math.min(Math.min(120,Math.round(w*81/360))/.69*.73,Math.max(1,w*.81)/3.379);
  const originalBoard=Math.min(w*.877,originalUnit*3.379+2*Math.max(8,Math.min(24,w*.05)));
  assert.ok(Math.abs(board-originalBoard)<.001,'board unchanged');
  for(const count of [0,1,2,3,4,5]){
   assert.equal(recent.recentShelfBoardWidth(count,w),board);
   assert.equal(recent.recentShelfCoverFrameWidth(count,w),unit);
  }
 }
 assert.match(source,/this.rootRecent.slice\(0, RECENT_SHELF_LIMIT\)/);
 assert.match(source,/this.cover\(book, false, false, RECENT_SHELF_COVER_ASPECT\)/);
 assert.match(source,/this.cover\(book, folderPage, true, 0.69\)/);
 assert.match(source,/height\(recentShelfCoverFrameWidth\(this.rootRecent.length, this.recentWidth\) \/ RECENT_SHELF_COVER_ASPECT/);
 assert.ok(Math.abs(recent.recentShelfBoardWidth(4,360)-315.72)<.01);
});

test('recent side shadow falls only on lower adjacent cover inner edges, never alters layout or grid',()=>{
 assert.equal(recent.recentShelfSideShadeSide(0),'none');
 assert.equal(recent.recentShelfSideShadeSide(1),'right');
 assert.equal(recent.recentShelfSideShadeSide(2),'left');
 assert.equal(recent.recentShelfSideShadeSide(3),'left');
 const covers=recent.recentShelfLayout(4,360);
 assert.deepEqual(covers.slice().sort((a,b)=>a.x-b.x).map(x=>covers.indexOf(x)+1),[2,1,3,4]);
 assert.deepEqual(covers.map(x=>x.z),[10,9,8,7]);
 assert.equal(recent.recentShelfSideShadeSide(0),'none');
 for(const w of [240,320,360,393,430,800])for(const p of recent.recentShelfLayout(4,w)){
  const shade=recent.recentShelfSideShadeWidth(p.width);
  assert.ok(shade>=4&&shade<=10&&shade/p.width<=.14);
  if(p.width>=48)assert.ok(shade>=Math.min(9,p.width*.10));
 }
 const builder=source.slice(source.indexOf('@Builder recentShelf()'),source.indexOf('private shelfPageWidth('));
 assert.match(builder,/if \(recentShelfSideShadeSide\(this\.recentIndex\(book\.id\)\) !== 'none'\)/);
 assert.match(builder,/Alignment.End : Alignment.Start/);
 assert.match(builder,/GradientDirection.Left : GradientDirection.Right/);
 assert.match(builder,/\['#00000000', 1\]/);
 assert.match(builder,/this\.tv\(\)\.dark \? '#72000000' : '#62000000', 0/);
 assert.match(builder,/this\.tv\(\)\.dark \? '#48000000' : '#38000000', 0\.22/);
 assert.match(builder,/this\.tv\(\)\.dark \? '#1A000000' : '#14000000', 0\.55/);
 assert.match(builder,/id\('recentBookSideShade_' \+ book.id\)\.width\(recentShelfSideShadeWidth\(this.recentPlacement\(this\.recentIndex\(book\.id\)\).width\)\)/);
 assert.match(builder,/linearGradient\(\{ direction:[\s\S]*?\['#00000000', 1\][\s\S]*?hitTestBehavior\(HitTestMode.None\)\.accessibilityLevel\('no'\)/);
 assert.match(builder,/height\(this.recentPlacement\(this\.recentIndex\(book\.id\)\).width \/ RECENT_SHELF_COVER_ASPECT\)\.borderRadius\(RECENT_SHELF_COVER_RADIUS\)\.clip\(true\)/);
 assert.equal(recent.RECENT_SHELF_COVER_RADIUS,2);
 assert.match(source,/id\('bookCover_' \+ book.id\)[^\n]*borderRadius\(!selectable \? RECENT_SHELF_COVER_RADIUS : \(isDefaultTxtCover\(book.format, book.cover, book.folderUri\) \? 2 : 6\)\)\.clip\(true\)/);
 assert.equal((source.match(/this\.cover\(book, false, false,/g)||[]).length,1);
 assert.doesNotMatch(source.slice(source.indexOf('@Builder cover('),source.indexOf('@Builder listBook(')),/recentBookSideShade/);
});
