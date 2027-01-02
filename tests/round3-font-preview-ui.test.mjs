import { test } from 'node:test';
import assert from 'node:assert/strict';
import { statSync } from 'node:fs';
import { readUiContractSource as readFileSync } from './ui-contract-source.mjs';
import * as typography from '../entry/src/main/ets/model/ReaderTypography.ts';

const reader=readFileSync(new URL('../entry/src/main/ets/pages/Reader.ets',import.meta.url),'utf8');
const assets=['neo_zhisong','neo_xihei','wenkai','zhuque_fangsong','zhenkai'];

test('R3 font previews use compact fixed sample width and enough current label space',()=>{
 assert.equal(typography.READER_FONT_PREVIEW_SAMPLE,'山河一页');
 assert.equal(typography.READER_FONT_PREVIEW_READY_SIZE,20);
 assert.ok(typography.READER_FONT_PREVIEW_STILL_WIDTH<typography.READER_FONT_PREVIEW_SLOT_WIDTH);
 assert.ok(typography.readerFontPreviewSlotWidth(false,44)>=4*typography.READER_FONT_PREVIEW_READY_SIZE);
 const content=320-20-2*typography.READER_STYLE_GRID_GUTTER;
 const width=content-typography.readerStyleSwatchLabelWidth(content)-2*typography.readerStyleButtonWidth(content)-3*typography.READER_STYLE_GAP;
 assert.ok(width>=108);
 assert.ok(typography.READER_FONT_CURRENT_TRADITIONAL_WIDTH>=44);
 assert.ok(typography.READER_FONT_CURRENT_PICKER_WIDTH>=44);
});
test('R3 font UI binds current rendered font, shows actual installed preview and fixed download icon',()=>{
 const name=reader.slice(reader.indexOf(".id('readingFontName')"),reader.indexOf(".id('readingTraditional')"));
 assert.match(name,/\.fontFamily\(this\.renderFontFamily\(\)\)/);
 assert.match(name,/\.layoutWeight\(1\)/);
 assert.match(name,/\.maxLines\(1\)/);assert.match(name,/\.textAlign\(TextAlign\.Center\)/);
 assert.doesNotMatch(name,/TextOverflow\.Ellipsis/);
 const list=reader.slice(reader.indexOf('ForEach(this.fontOptions'),reader.indexOf(".id('readingStylePanel')"));
 assert.doesNotMatch(list,/下载后预览/);
 assert.match(list,/\(option\.installed === false \|\| option\.registered === false\) && this\.hasStaticFontPreview\(option\.key\)/);
 assert.match(list,/Image\(this\.staticFontPreview\(option\.key\)\)/);
 assert.match(list,/option\.registered === false && !option\.downloadable \? '启用后显示字形/);
 assert.match(list,/this\.isFontOptionSelected\(option\)/);
 assert.match(list,/Text\(option.key === 'system' \? appUiText\(READER_FONT_PREVIEW_SAMPLE, this.appUiLanguage\) : READER_FONT_PREVIEW_SAMPLE\)[\s\S]{0,260}\.fontFamily\(this\.fontPreviewFamily\(option\)\)/);
 assert.match(list,/AppIcon\(\{ name: 'download', iconSize: 16, tone: 'accent' \}\)/);
 assert.match(list,/\.id\('readerFontDownload_' \+ option\.key\)\.width\(30\)\.height\(30\)/);
 assert.match(list,/\.responseRegion\(\{ x: -7, y: -7, width: READER_OVERLAY_TOUCH, height: READER_OVERLAY_TOUCH \}\)/);
 assert.match(list,/\.id\('readerFontAction_' \+ option\.key\)\.width\(READER_OVERLAY_TOUCH\)\.height\(READER_OVERLAY_TOUCH\)/);
 assert.match(reader,/private fontPreviewFamily\(option: ReaderFontOption\): string \{ return SystemFontCatalog\.renderFamily\(option\.installed === false \|\| option\.registered === false \? '' : option\.family\); \}/);
});
test('R3 approved original glyph samples are tiny PNGs with both theme variants',()=>{
 let total=0;
 for(const key of assets)for(const suffix of ['', '_light']){
   const url=new URL('../entry/src/main/resources/base/media/reader_font_preview_'+key+suffix+'.png',import.meta.url);
   const bytes=readFileSync(url);
   assert.equal(bytes.subarray(0,8).toString('hex'),'89504e470d0a1a0a');
   assert.ok(bytes.length>300&&bytes.length<20000);
   total+=statSync(url).size;
 }
 assert.ok(total<100000);
});

import vm from 'node:vm';
import { stripTypeScriptTypes } from 'node:module';

test('R3 active font label always reports the actual renderer before an unavailable preference',()=>{
 const fontCatalog=readFileSync(new URL('../entry/src/main/ets/service/FontCatalog.ets',import.meta.url),'utf8')
   .replace(/^import .*;\r?\n/gm,'').replace(/^export /gm,'');
 const context={};
 vm.runInNewContext(stripTypeScriptTypes(fontCatalog+'\nglobalThis.catalog=SystemFontCatalog;'),context);
 const catalog=context.catalog;
 const getMethod=(name,next)=>{
   const start=reader.indexOf('  private '+name+'(');
   const end=reader.indexOf('  private '+next+'(',start);
   assert.ok(start>=0&&end>start);
   const mapped=reader.slice(start,end).trim().replace(/^private \w+\(([^)]*)\): (?:string|boolean)/,'function($1)');
   return vm.runInNewContext(stripTypeScriptTypes('('+mapped+')'),{SystemFontCatalog:catalog,appUiText:v=>v});
 };
 const activeFontAvailable=getMethod('activeFontAvailable','renderFontFamily');
 const label=getMethod('fontLabel','fontOptionLabel');
 const isFontOptionSelected=getMethod('isFontOptionSelected','fontPreviewFamily');
 const renderer=getMethod('renderFontFamily','blockFontSize');
 const system=catalog.systemOption();
 assert.equal(system.label,'系统字体');
 assert.equal(system.family,'');
 assert.equal(system.detail,'HarmonyOS Sans');
 assert.notEqual(system.downloadable,true);
 const unavailable={key:'wenkai',family:'JYReadWenKai',label:'霞鹜文楷',downloadable:true,installed:false,detail:''};
 const active={...unavailable,installed:true};
 const unreadied={...active,registered:false};
 const imported={key:'external',family:'JYExtFont1',label:'自定义字体',detail:''};
 const saved={activeFontAvailable,fontFamily:unavailable.family,fontOptions:[system,unavailable,imported]};
 assert.equal(label.call(saved),'系统字体');
 assert.equal(renderer.call(saved),'HarmonyOS Sans');
 assert.equal(saved.fontFamily,'JYReadWenKai','fallback must not erase the saved preference');
 assert.equal(isFontOptionSelected.call(saved,system),true);assert.equal(isFontOptionSelected.call(saved,unavailable),false);
 const ready={activeFontAvailable,fontFamily:active.family,fontOptions:[system,active,imported]};
 assert.equal(label.call(ready),'霞鹜文楷');assert.equal(renderer.call(ready),'JYReadWenKai');
 assert.equal(isFontOptionSelected.call(ready,active),true);assert.equal(isFontOptionSelected.call(ready,system),false);
 const notLoaded={activeFontAvailable,fontFamily:unreadied.family,fontOptions:[system,unreadied]};
 assert.equal(label.call(notLoaded),'系统字体');assert.equal(renderer.call(notLoaded),'HarmonyOS Sans');
 assert.equal(isFontOptionSelected.call(notLoaded,system),true);assert.equal(isFontOptionSelected.call(notLoaded,unreadied),false);
 const defaultStyle={activeFontAvailable,fontFamily:'',fontOptions:[system,active,imported]};
 assert.equal(label.call(defaultStyle),'系统字体');assert.equal(renderer.call(defaultStyle),'HarmonyOS Sans');
 const importStyle={activeFontAvailable,fontFamily:imported.family,fontOptions:[system,active,imported]};
 assert.equal(label.call(importStyle),'自定义字体');assert.equal(renderer.call(importStyle),'JYExtFont1');
 const missing={activeFontAvailable,fontFamily:'JYExtFont999',fontOptions:[system,active]};
 assert.equal(label.call(missing),'系统字体');assert.equal(renderer.call(missing),'HarmonyOS Sans');
 assert.equal(missing.fontFamily,'JYExtFont999');
});

test('R3 explicit download never activates the font already saved but unavailable on this page',()=>{
 const start=reader.indexOf('private async downloadReaderFont('),end=reader.indexOf('private async removeReaderFont(',start);
 assert.ok(start>=0&&end>start);
 const download=reader.slice(start,end);
 assert.match(download,/ReaderFontStore\.downloadFont\(/);
 assert.doesNotMatch(download,/restoreSelected|repaginate\(|this\.fontFamily\s*=/);
 const chooseStart=reader.indexOf('private async chooseFont('),chooseEnd=reader.indexOf('private removeBackgroundFile(',chooseStart);
 const choose=reader.slice(chooseStart,chooseEnd);
 assert.match(choose,/family === this\.fontFamily && this\.activeFontAvailable\(family\)/);
 assert.match(choose,/this\.fontFamily = family/);
});