import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import * as theme from '../entry/src/main/ets/model/AppTheme.ts';
const src=p=>readFileSync(new URL('../entry/src/main/ets/'+p,import.meta.url),'utf8');
const line=(s,t)=>s.split(/\r?\n/).find(l=>l.includes(t))||'';
const pages=['Index','Settings','VoiceManager','CastLibrary','AnalysisSettings','ReplacementRules','ReadingRecords'];
test('Latest 14:32 decision removes optional action frames and their dedicated outline token while preserving the UI palette',()=>{
  assert.equal(theme.iconControlOutline,undefined);
  const palette=theme.appThemeFor(theme.APP_UI_THEME_KEY);assert.equal(palette.bg,'#f1f3f5');assert.equal(palette.surface,'#ffffff');assert.equal(palette.border,'#e5e5ea');
  const icon=src('components/AppIcon.ets');assert.doesNotMatch(icon,/frameSize|frameOutline|iconControlOutline|\.border\(|\.backgroundColor\(/);
  assert.match(icon,/\.width\(this\.iconSize\)\.height\(this\.iconSize\)/);
  assert.match(icon,/appIconColor\(token, this\.tone, this\.light\)/);
});
test('Shelf and default shared back remain transparent; continue-reading dock has the requested capsule exception with enlarged touch target',()=>{
  const index=src('pages/Index.ets'),header=src('components/PageHeader.ets');
  assert.doesNotMatch(header,/frameSize|iconControlOutline/);
  assert.match(header,/@Prop backSurface: boolean = false/);assert.match(line(header,"id('pageBack')"),/\.width\(this\.backSurface \? this\.backSurfaceSize : 44\)\.height\(this\.backSurface \? this\.backSurfaceSize : 44\)\.padding\(0\)\.accessibilityText\(this\.backLabel\)\.backgroundColor\(this\.backSurface \? this\.tv\(\)\.surface : Color\.Transparent\)/);
  assert.match(line(header,"id('pageBack')"),/centeredBack: this\.backSurface/);
  assert.match(src('pages/Player.ets'),/PageHeader\(\{[^\n]*backSurface: true/);
  assert.doesNotMatch(index,/frameSize|iconControlOutline/);
  for(const id of ['shelfBack','shelfSearch','shelfMenu','folderSort']){
    const row=line(index,"id('"+id+"')");assert.match(row,/\.width\(SHELF_CONTROL_SIZE\)\.height\(SHELF_CONTROL_SIZE\)\.backgroundColor\(Color\.Transparent\)/,id);
  }
  const dock=index.slice(index.indexOf('@Builder readingDock()'),index.indexOf('@Builder miniCover('));
  assert.match(dock,/\.backgroundColor\(this\.tv\(\)\.surface\)\.border\(\{ width: 0\.5, color: this\.tv\(\)\.border \}\)/);
  assert.match(dock,/\.width\(SHELF_DOCK_CIRCLE_SIZE\)\.height\(SHELF_DOCK_CIRCLE_SIZE\)/);assert.match(dock,/\.padding\(0\)\.backgroundColor\(Color\.Transparent\)/);
  assert.match(src('service/ShelfRhythm.ts'),/SHELF_DOCK_CIRCLE_SIZE: number = 60/);
  assert.match(dock,/name: 'headphones',[\s\S]{0,80}tone: 'accent'/);assert.match(dock,/name: 'book-open',[\s\S]{0,80}tone: 'normal'/);
});
test('All affected application pages have no dedicated icon frame, and ordinary independent actions retain transparent 44vp targets',()=>{
  for(const page of pages){const body=src('pages/'+page+'.ets');assert.doesNotMatch(body,/frameSize|iconControlOutline/,page);}
  const voice=src('pages/VoiceManager.ets'),settings=src('pages/Settings.ets'),cast=src('pages/CastLibrary.ets');
  for(const id of ['voiceBatchActions','voiceManagerMenu','voiceEditSave','voiceMoveUp_','voiceMoveDown_','voicePreview_','voiceSettings_']){
    const row=line(voice,"id('"+id);assert.match(row,/\.width\(44\)\.height\(44\)/,id);assert.match(row,/\.backgroundColor\(Color\.Transparent\)/,id);
  }
  assert.match(line(voice,"id('voicePreview_'"),/tone: this\.previewId === voice\.id && this\.previewPlaying \? 'accent' : 'normal'/);
  assert.match(line(settings,"name: 'trash-2'"),/\.width\(44\)\.height\(44\)/);
  assert.match(line(cast,"id('castDelete_'"),/tone: this\.tv\(\)\.dark \? 'danger' : 'normal'[\s\S]*\.width\(44\)\.height\(44\)\.backgroundColor\(this\.tv\(\)\.dark \? Color.Transparent : this\.tv\(\)\.surface\)/);
});
test('True selection indicators and later reading-record changes remain intact',()=>{
  const settings=src('pages/Settings.ets'),index=src('pages/Index.ets'),records=src('pages/ReadingRecords.ets');
  const shelf=settings.slice(settings.indexOf('@Builder shelfModeCard('),settings.indexOf('@Builder shelfStylePicker('));
  assert.match(shelf,/backgroundColor\(this\.shelfDraft === mode.id \? this.tv\(\)\.accentSoft : this.selectionCardSurface\(\)\)/);
  assert.match(shelf,/border\(\{ width: 1, color: this.shelfDraft === mode.id \? this.tv\(\)\.accent : this.tv\(\)\.border \}\)/);
  assert.match(shelf,/accessibilitySelected\(this.shelfDraft === mode.id\)/);
  assert.doesNotMatch(shelf,/name: 'check'/);
  assert.match(shelf,/onClick\(\(\) => \{ this.shelfDraft = mode.id; \}\)/);
  assert.match(settings,/this\.languageDraft === option\.id \? this\.tv\(\)\.accent : this\.tv\(\)\.muted/);
  assert.match(index,/\.id\('shelfSelectMark_' \+ book\.id\)/);
  assert.match(records,/\.id\('readingRecordDetailEmpty'\)/);assert.match(records,/\.id\('readingRecordDetailsClose'\)/);
  assert.match(records,/\.id\('readingRecordDelete_' \+ index \+ '_' \+ itemIndex\)/);
});
