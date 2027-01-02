import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
const read=p=>fs.readFileSync('entry/src/main/ets/'+p,'utf8').replace(/\r\n/g,'\n');
const reader=read('pages/Reader.ets'),shelf=read('pages/Index.ets'),about=read('pages/About.ets'),settings=read('pages/Settings.ets'),voices=read('pages/VoiceManager.ets'),listening=read('components/ListeningPanel.ets');
const idLine=(s,id)=>s.split('\n').find(l=>l.includes("id('"+id));
test('reader four footer controls keep 52vp equal hit cells with pill-shaped accent feedback and original action',()=>{
 for(const [id,panel] of [['readerCatalog','directory'],['readerStyle','style'],['readerListen','listening'],['readerMore','more']]){
  const line=idLine(reader,id);assert.match(line,/\.height\(READER_FOOTER_ACTION_HEIGHT\)\.justifyContent\(FlexAlign.Center\)\.layoutWeight\(1\)/);
  assert.match(line,/\.borderRadius\(READER_FOOTER_ACTION_HEIGHT \/ 2\)\.stateStyles\(\{ normal: \{ \.backgroundColor\(Color.Transparent\) \}, pressed: \{ \.backgroundColor\(this.tv\(\).accentSoft\) \} \}\)/);
  assert.ok(line.includes(`this.switchReaderPrimaryPanel('${panel}')`));assert.doesNotMatch(line,/\.clip\(|\.padding\(|\.margin\(/);
 }
});
test('reader directory tabs and leaves and font chooser round only press surface, leaving full-width navigation and font gesture',()=>{
 assert.match(idLine(reader,'directoryTab_'),/\.height\(64\).*\.layoutWeight\(1\).*\.borderRadius\(32\)\.stateStyles\(.*\.onClick\(\(\) => this.tabs.changeIndex\(index, true\)\)/);
 const leaf=reader.slice(reader.indexOf('@Builder tocLeafRow('),reader.indexOf('@Builder directoryDetailState('));assert.match(leaf,/\.width\('100%'\)\.borderRadius\(12\)\.stateStyles/);assert.match(leaf,/this.navigateChapter\(entry.chapter, entry.paragraph, entry.character\)/);
 const font=reader.slice(reader.indexOf(".accessibilityText(this.fontOptionLabel(option) + '，' + this.fontOptionDetail(option)"),reader.indexOf('// Only pending downloads reserve'));
 assert.match(font,/\.borderRadius\(12\)\s*\.stateStyles\(.*option.installed === false \? Color.Transparent : this.tv\(\).accentSoft/);assert.match(font,/\.priorityGesture\(LongPressGesture/);
});
test('similar shelf and about action surfaces use rounded accent feedback without altering card geometry',()=>{
 for(const id of ['groupChoice_','groupCreateCard'])assert.match(idLine(shelf,id),/\.width\('100%'\)\.alignItems\(HorizontalAlign.Start\)\.borderRadius\(12\)\.stateStyles/);
 for(const id of ['aboutPrivacyDataEntry','aboutLicensesEntry']){const fragment=about.slice(about.indexOf("id('"+id),about.indexOf("id('"+id)+550);assert.match(fragment,/\.constraintSize\(\{ minHeight: 56 \}\).*\n\s*\.borderRadius\(12\)\.accessibilityRole/);assert.match(fragment,/\.stateStyles\(\{ normal: \{ \.backgroundColor\(Color.Transparent\)/);}
});
test('existing rounded style cards and voice age tags apply radius after border; compact audition remains rounded with nonoverlapping touch',()=>{
 for(const id of ['shelfModeCard_','languageOption_']){const start=settings.indexOf("id('"+id);const section=settings.slice(start,settings.indexOf('.stateStyles(',start));assert.match(section,/\.border\([^\n]+\)\.borderRadius\((?:14|16)\)/);}
 assert.match(idLine(voices,'voiceEditAge_'),/\.border\(.*\)\.borderRadius\(18\)\.stateStyles/);
 const preview=listening.slice(listening.indexOf('@Builder previewButton('),listening.indexOf('@Builder panelHeader('));assert.match(preview,/\.height\(compact \? 24 : 44\)\s*\.borderRadius\(compact \? 12 : 22\)\s*\.responseRegion\(\{ x: 0, y: 0, width: 44, height: compact \? 24 : 44 \}\)/);assert.match(preview,/\.onClick\(/);
});
