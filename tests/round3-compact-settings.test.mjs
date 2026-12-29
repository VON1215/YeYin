import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const src=p=>readFileSync(new URL('../entry/src/main/ets/'+p,import.meta.url),'utf8');
const settings=src('pages/Settings.ets'),voice=src('pages/VoiceManager.ets'),cast=src('pages/CastLibrary.ets');
const line=(s,token)=>s.split(/\r?\n/).find(x=>x.includes(token))||'';
test('R3 compact: default glyph smaller than nominal 24vp, not the surrounding target',()=>{
  const icon=src('components/AppIcon.ets');
  assert.match(icon,/@Prop iconSize: number = 22;/);
  assert.match(icon,/\.width\(this\.iconSize\)\.height\(this\.iconSize\)/);
});
test('R3 compact: settings uses 36vp decorative badges and 56vp+ full-row targets',()=>{
  const row=settings.slice(settings.indexOf('@Builder row('),settings.indexOf('@Builder previewBook('));
  assert.match(row,/iconSize: 20, themeKey: this\.themeKey \}\) \}\.width\(36\)\.height\(36\)/);
  assert.match(row,/\.padding\(\{ left: 12, right: 12, top: 10, bottom: 10 \}\)\.width\('100%'\)\.constraintSize\(\{ minHeight: 56 \}\)/);
  const language=line(settings,"id('appLanguageEntry')");
  assert.match(language,/minHeight: 56/);
  assert.match(settings,/this\.shelfModePreview\(mode\.id\) \}\.width\('100%'\)\.height\(SHELF_MODE_PREVIEW_HEIGHT\)/);
  assert.match(settings,/id\('languageOption_' \+ option\.key\)\.width\('100%'\)\.padding\(\{ left: 12, right: 12, top: 10, bottom: 10 \}\)\.constraintSize\(\{ minHeight: 56 \}\)/);
  assert.match(line(settings,"id('shelfStyleConfirm')"),/\.height\(48\)/);
  assert.match(line(settings,"id('languageConfirm')"),/\.height\(48\)/);
});
test('R3 compact: voice action visuals shrink but 44vp hit targets and semantic states survive',()=>{
  assert.match(voice,/const VOICE_CARD_RADIUS: number = 14;/);
  assert.match(voice,/const VOICE_CARD_GAP: number = 8;/);
  assert.match(line(voice,"id('voiceSettings_'"),/iconSize: 16[\s\S]*?\.width\(44\)\.height\(44\)/);
  assert.match(line(voice,"id('voiceRemove_'"),/iconSize: 16[\s\S]*?\.width\(44\)\.height\(44\)/);
  assert.match(line(voice,"id('voicePreview_'"),/iconSize: 16[\s\S]*?\.width\(44\)\.height\(44\)[\s\S]*?\.width\(44\)\.height\(44\)/);
  assert.match(line(voice,"id('voiceEnabled_'"),/\.margin\(0\)\.width\(32\)\.height\(20\)\.responseRegion\(\{ x: -6, y: -12, width: 44, height: 44 \}\)/);
  assert.match(line(voice,"id('voiceEditAge_'"),/\.height\(36\)[\s\S]*?minWidth: 44[\s\S]*?responseRegion\(\{ x: 0, y: -4, width: '100%', height: 44 \}\)/);
  assert.match(line(voice,"id('voiceEditSave')"),/\.width\(44\)\.height\(44\)/);
  for(const id of ['voiceSelectAll','voiceBatchEnable','voiceBatchDisable','voiceBatchRemove']){
    const button=line(voice,"id('"+id+"')");
    assert.match(button,/\.height\(36\)[\s\S]*?minWidth: 44[\s\S]*?responseRegion\(\{ x: 0, y: -4, width: '100%', height: 44 \}\)/,id);
  }
});
test('R3 compact: cast rows use 34vp decoration and retain >=44vp open/remove actions',()=>{
  assert.match(line(cast,"id('castSettingsCard')"),/\.padding\(12\)/);
  const book=line(cast,"name: 'book-open'");
  assert.match(book,/iconSize: 19[\s\S]*?\.width\(34\)\.height\(38\)/);
  assert.match(line(cast,'.onClick(() => this.open(item))'),/minHeight: 48/);
  assert.match(line(cast,"id('castDelete_'"),/iconSize: 16[\s\S]*?\.width\(44\)\.height\(44\)/);
  assert.match(line(cast,"id('castModelRetry')"),/\.height\(44\)\.constraintSize\(\{ minWidth: 44 \}\)/);
});
