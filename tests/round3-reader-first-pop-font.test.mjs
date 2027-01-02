import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const read=p=>readFileSync(new URL('../entry/src/main/ets/'+p,import.meta.url),'utf8');
const r=read('pages/Reader.ets');
test('only first primary overlay mount rises; direct switch swaps its contents without repeat rising',()=>{
 const slot=r.slice(r.indexOf("id('readerPrimaryPanelSlot')"),r.indexOf('Blank().height(READER_FOOTER_CARD_GAP)',r.indexOf("id('readerPrimaryPanelSlot')")));
 assert.match(slot,/\.transition\(toolbarRiseTransition\(\)\)/);
 const children=r.slice(r.indexOf("id('readerPrimaryPanelMask')"),r.indexOf("id('readerPrimaryPanelSlot')"));
 assert.doesNotMatch(children,/toolbarRiseTransition\(\)/);
 assert.equal((children.match(/TransitionEffect\.OPACITY/g)||[]).length,4);
});
test('only local cards translate on visibility; fixed reading viewport and lower card stay independent',()=>{
 const progress=r.slice(r.indexOf("id('readerProgressControls')"),r.indexOf('Blank().height(READER_FOOTER_CARD_GAP)'));
 const action=r.slice(r.indexOf("id('readerBottomControls')"),r.indexOf("id('readerBottomControlsFrame')"));
 assert.match(progress,/\.translate\(\{ y: this.controls \|\| this.readerPrimaryPanelActive\(\) \? 0 : READER_TOOLBAR_OFFSET \}\)/);
 assert.match(action,/\.translate\(\{ y: this.controls \|\| this.readerPrimaryPanelActive\(\) \? 0 : READER_TOOLBAR_OFFSET \}\)/);
 assert.match(r,/id\('readerBottomControlsFrame'\).*height\(this.readerControlsContentHeight\(\)\)/);
 assert.match(r,/\.height\(this.readerStableContentHeight\(\)\)\.width\(this\.readerStableContentWidth\(\)\)\.translate\(\{ y: this.pullOffset \}\)/);
});
test('system font first and installed fonts use all width with no checkmark and separate accessible removal',()=>{
 const store=read('service/ReaderFontStore.ets');
 assert.match(store,/private static listDownloaded[\s\S]*?const options: ReaderFontOption\[\] = \[SystemFontCatalog.systemOption\(\)\]/);
 const list=r.slice(r.indexOf('ForEach(this.fontOptions'),r.indexOf("id('readingStylePanel')"));
 assert.doesNotMatch(list,/name: 'check'/);
 assert.match(list,/if \(option.downloadable && option.installed === false\) \{\s*Row\(\)/);
 assert.doesNotMatch(list,/readerFontRemove_/);
 assert.match(list,/LongPressGesture[\s\S]*?option.downloadable && option.installed !== false[\s\S]*?this.removeReaderFont\(option\)/);
 assert.match(list,/backgroundColor\(this.isFontOptionSelected\(option\) \? this.tv\(\).accentSoft/);
});

test('progress card is permanently mounted beneath the primary panel slot with continuous opaque surface and independent content fade, no remount',()=>{
 const frame=r.slice(r.indexOf("id('readerPrimaryPanelMask')"),r.indexOf("id('readerBottomControlsFrame')"));
 assert.match(frame,/Stack\(\{ alignContent: Alignment.Bottom \}\)/);
 const progress=frame.slice(frame.indexOf("id('readerProgressControls')"),frame.indexOf("if (this.readerPrimaryPanelActive())"));
 assert.ok(progress.length>0);
 assert.match(progress,/\.opacity\(this.controls \|\| this.readerPrimaryPanelActive\(\) \? 1 : 0\)/);
 assert.match(frame.slice(frame.indexOf("id('readerNext')"),frame.indexOf("id('readerProgressControls')")),/\.opacity\(this.controls && !this.readerPrimaryPanelActive\(\) \? 1 : 0\)/);
 assert.doesNotMatch(progress,/\.transition\(/);
 assert.match(progress,/\.hitTestBehavior\(this.controls && !this.readerPrimaryPanelActive\(\) \? HitTestMode.Transparent : HitTestMode.None\)/);
});

test('first system row and existing header use identical requested system font name',()=>{
 assert.match(r,/Text\(this\.fontOptionLabel\(option\)\)/);
 assert.match(read('service/FontCatalog.ets'),/key: 'system', label: '\u7cfb\u7edf\u5b57\u4f53'/u);
 assert.match(r,/private fontLabel\(\): string \{[\s\S]*?return family \? SystemFontCatalog.labelFor\(family, this.fontOptions\) : appUiText\('系统字体', this.appUiLanguage\)/);
});
