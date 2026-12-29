import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const src=p=>readFileSync(new URL('../entry/src/main/ets/pages/'+p+'.ets',import.meta.url),'utf8');
const settings=src('Settings'),voice=src('VoiceManager'),cast=src('CastLibrary');
const line=(s,t)=>s.split(/\r?\n/).find(l=>l.includes(t))||'';
test('Secondary Settings plugin commands are neutral until native button press; main CTA stays primary',()=>{
  const actions=line(settings,'Button(action.label)');
  assert.match(actions,/backgroundColor\(Color\.Transparent\)\.fontColor\(this\.tv\(\)\.text\)/);
  assert.match(actions,/responseRegion\(\{ x: 0, y: -6, width: '100%', height: 44 \}\)/);
  for(const id of ['shelfStyleConfirm','languageConfirm']) assert.match(line(settings,"id('"+id+"')"),/backgroundColor\(this\.tv\(\)\.primary\)/);
});
test('Voice batch commands are neutral except actual select-all state or destructive ink',()=>{
  assert.match(line(voice,"id('voiceSelectAll')"),/backgroundColor\(this\.allVisibleVoicesSelected\(\) \? this\.tv\(\)\.accentSoft : Color\.Transparent\)/);
  for(const id of ['voiceBatchEnable','voiceBatchDisable','voiceEmptyClearSearch']){
    const row=line(voice,"id('"+id+"')"); assert.match(row,/backgroundColor\(Color\.Transparent\)/); assert.match(row,/fontColor\(this\.tv\(\)\.text\)/);
  }
  assert.match(line(voice,"id('voiceBatchRemove')"),/backgroundColor\(Color\.Transparent\)\.fontColor\(this\.tv\(\)\.dangerText\)/);
  assert.match(line(voice,"id('voiceEditSave')"),/AppIcon\(\{ name: 'check', iconSize: 22, tone: 'accent' \}\).*\.backgroundColor\(Color\.Transparent\)/);
});
test('Custom choices distinguish normal, selected and momentary pressed feedback without changing hit areas',()=>{
  const shelf=settings.slice(settings.indexOf('@Builder shelfModeCard('),settings.indexOf('@Builder shelfStylePicker('));
  const start=settings.indexOf("id('languageOption_'"), end=settings.indexOf('.onClick',start);
  const language=settings.slice(start,end);
  for(const card of [shelf,language]){
    assert.match(card,/stateStyles\(\{\s*normal:\s*\{\s*\.backgroundColor\(/);
    assert.match(card,/pressed:\s*\{\s*\.backgroundColor\(this\.tv\(\)\.accentSoft\)/);
  }
  const age=line(voice,"id('voiceEditAge_'");
  assert.match(age,/backgroundColor\(this\.editAges\.includes\(age\) \? this\.tv\(\)\.accentSoft : Color\.Transparent\)/);
  assert.match(age,/stateStyles\(\{/); assert.match(age,/pressed:\s*\{\s*\.backgroundColor\('#19000000'\)/);
  assert.match(age,/responseRegion\(\{ x: 0, y: -4, width: '100%', height: 44 \}\)/);
});
test('Cast ordinary retry and empty-state navigation are neutral; actual blocking retry remains primary',()=>{
  const retry=line(cast,"id('castModelRetry')");assert.match(retry,/backgroundColor\(Color\.Transparent\)\.fontColor\(this\.tv\(\)\.text\)/);
  assert.match(line(cast,"id('castRetry')"),/backgroundColor\(this\.tv\(\)\.primary\)/);
  assert.match(line(cast,"id('castEmptyAction')"),/backgroundColor\(this\.tv\(\)\.surface\)\.fontColor\(this\.tv\(\)\.text\)/);
});
