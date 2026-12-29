import {READER_PRIMARY_PANEL_SCRIM} from '../entry/src/main/ets/model/ReaderPanelLayout.ts';
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { APP_THEME_KEYS, APP_UI_THEME_KEY, appThemeFor, ensureThemeContrast, scrimOver, themeContrast } from '../entry/src/main/ets/model/AppTheme.ts';
import { READER_IMAGE_INK, READER_IMAGE_WINDOW_BG, readerThemeColor } from '../entry/src/main/ets/model/ReaderTheme.ts';

const reader=readFileSync(new URL('../entry/src/main/ets/pages/Reader.ets',import.meta.url),'utf8');
const style=readFileSync(new URL('../entry/src/main/ets/service/WindowStyle.ets',import.meta.url),'utf8');
function method(name,next){
  const start=reader.indexOf('  private '+name+'('), end=reader.indexOf(next,start);
  assert.ok(start>=0&&end>start,'actual Reader method not found: '+name);
  let block=reader.slice(start,end).trim();
  block=block.replace(/^private\s+\w+\(([^)]*)\):\s*\w+\s*\{/,'function($1) {')
    .replace(/:\s*(?:string|boolean)\b/g,'');
  return block;
}
const statusArea=method('readerStatusAreaBackground','  private pageTopColor(');
const topColor=method('pageTopColor','  private pageTopInk(');
const topInk=method('pageTopInk','  private applyWindowStyle(');
const barStyle=method('applyWindowStyle','  private onHostVisibleChanged(');
function bars(theme,controls,photo=false,overlay='none',visible=true){
  // Execute actual Reader methods. Only native WindowStyle write and UI
  // state are stubbed; palette/contrast code is the production model.
  const calls=[];
  const WindowStyle={apply:(...args)=>calls.push(args)};
  const ctx={ controls, hideReadingStatusBar:true, readerStatusLayoutReady:true, readerStatusInset:24, appActive:true, pageVisible:visible, drawer:overlay==='directory',
    showSearch:overlay==='search', showListening:overlay==='listening',
    showStyle:overlay==='style', showNote:overlay==='note',
    showReplace:overlay==='replace', showMore:overlay==='more',
    hasImageBackground:()=>photo, bg:()=>readerThemeColor(theme),
    readingTv:()=>appThemeFor(theme), tv:()=>appThemeFor(APP_UI_THEME_KEY), surface:()=>appThemeFor(APP_UI_THEME_KEY).surface, fg:()=>appThemeFor(APP_UI_THEME_KEY).text };
  const build=body=>Function('WindowStyle','READER_IMAGE_WINDOW_BG','READER_IMAGE_INK','ensureThemeContrast','scrimOver','READER_PRIMARY_PANEL_SCRIM','return ('+body+')')(WindowStyle,READER_IMAGE_WINDOW_BG,READER_IMAGE_INK,ensureThemeContrast,scrimOver,READER_PRIMARY_PANEL_SCRIM);
  ctx.readerStatusAreaBackground=build(statusArea); ctx.pageTopColor=build(topColor); ctx.pageTopInk=build(topInk);
  build(barStyle).call(ctx);
  return calls;
}
const themes=[...APP_THEME_KEYS,'custom:#14344f','custom:#888888','custom:#663366','custom:#fff'];
test('R3-14 clarification: show/hide floating toolbar never replaces page-background system-bar colour',()=>{
  for(const key of themes)for(const photo of [false,true]){
    const base=photo?READER_IMAGE_WINDOW_BG:readerThemeColor(key);
    const hidden=bars(key,false,photo),shown=bars(key,true,photo);
    assert.equal(shown.length,1,key);
    assert.deepEqual(shown[0].slice(0,4),hidden[0].slice(0,4),key+' photo='+photo+' toolbar must not tint system navigation'); assert.equal(shown[0][4],true); assert.equal(hidden[0][4],false);
    assert.equal(shown[0][0],'#00000000',key+' transparent status');
    assert.ok(themeContrast(shown[0][1],base)>=4.5,key+' status ink readable');
    assert.equal(shown[0][2],'#00000000',key+' navigation');
    assert.ok(themeContrast(shown[0][3],base)>=4.5,key+' navigation ink readable');
  }
});
test('R3-14 clarification: actual modal scrim consistently shades primary page and both system bands',()=>{
  for(const key of themes)for(const photo of [false,true]){
    const base=photo?READER_IMAGE_WINDOW_BG:readerThemeColor(key);
    for(const overlay of ['directory','search','listening','style','note','replace','more']){
      const mask=overlay==='search'?'#66000000':['directory','listening','style','more'].includes(overlay)?'#33000000':'#00000000';
      const result=bars(key,true,photo,overlay)[0];
      assert.equal(result[0],'#00000000',key+' '+overlay+' stable status');
      assert.ok(themeContrast(result[1],scrimOver(base,mask))>=4.5,key+' '+overlay+' status ink');
      assert.equal(result[2],'#00000000',key+' '+overlay+' navigation');
      assert.ok(themeContrast(result[3],scrimOver(base,overlay==='search'?'#00000000':mask))>=4.5,key+' '+overlay+' contrast');
    }
  }
  assert.deepEqual(bars('paper',true,false,'none',false),[]);
});
test('R3-14 clarification: bottom card owns its surface; its outer padded frame is transparent',()=>{
  const start=reader.indexOf(".id('readerBottomControls')"),end=reader.indexOf("if (this.speaking && !this.controls",start);
  assert.ok(start>=0&&end>start);
  const block=reader.slice(start,end);
  assert.match(block,/\.borderRadius\(18\)\.backgroundColor\(this\.surface\(\)\)/,'floating card has its own all-corner radius and surface');
  assert.match(block,/\.id\('readerBottomControlsFrame'\)\.width\(this\.readerStableContentWidth\(\)\)\.height\(this\.readerControlsContentHeight\(\)\)\.padding\(\{ bottom: READER_FOOTER_BOTTOM_INSET \}\)\.backgroundColor\(Color\.Transparent\)/,'surrounding inset reveals actual paper/texture/photo');
  assert.match(block,/\.hitTestBehavior\(HitTestMode\.Transparent\)/);
  assert.match(reader,/\.id\('readerProgressControls'\)[\s\S]{0,300}?\.borderRadius\(this.readerPrimaryPanelActive\(\) \? READER_FLOATING_SHEET_RADIUS : 18\)\.backgroundColor\(this\.surface\(\)\)/);
  assert.match(reader,/\.id\('readerFooterFrame'\)\.opacity\(0\.5\)\.height\(READER_FOOTER_BASE_HEIGHT \+ this\.footerMargin\)/,'page footer remains in original reading layout');
  assert.match(reader,/\.id\('readerContent'\)[\s\S]*?\.backgroundColor\(this\.contentBg\(\)\)/,'reader text keeps original surface logic');
  assert.match(style,/properties\.navigationBarColor = wanted\.navigation/,'native strip still uses requested navigation colour');
  assert.match(style,/const backing = wanted\.windowBackground \?\? wanted\.navigation/,'native whole-window backing can stay independent');
});
