import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {appThemeFor,APP_UI_THEME_KEY,APP_UI_DARK_THEME_KEY,themeContrast} from '../entry/src/main/ets/model/AppTheme.ts';
const read=name=>readFileSync(new URL('../entry/src/main/ets/pages/'+name+'.ets',import.meta.url),'utf8');
test('all six Player controls use same semantic surface as reader Search, keeping round/capsule hierarchy',()=>{
 const player=read('Player'),reader=read('Reader');
 assert.match(reader,/id\('readerSearch'\)[^\n]*\.backgroundColor\(this\.surface\(\)\)/);
 assert.match(reader,/private surface\(\): string \{ return this\.tv\(\)\.surface; \}/);
 const block=player.slice(player.indexOf('@Builder voiceTrailing()'),player.indexOf('  build()'));
 for(const id of ['playerVoiceRoles','playerPreviousChapter','playerPrevious','playerNext','playerNextChapter','playerToggle']){
  const line=block.split('\n').find(l=>l.includes(`id('${id}')`));
  assert.ok(line,id);assert.match(line,/\.backgroundColor\(this\.tv\(\)\.surface\)/);
  assert.match(line,/\.onClick\(/);assert.match(line,/\.accessibilityText\(/);
  if(id==='playerToggle')assert.match(line,/\.type\(ButtonType\.Capsule\)\.height\(48\)\.width\(72\)/);
  else if(id==='playerVoiceRoles')assert.match(block,/Button\(\{ type: ButtonType\.Circle \}\) \{[\s\S]*?\.id\('playerVoiceRoles'\)\.width\(PLAYER_ROUND_CONTROL_SIZE\)\.height\(PLAYER_ROUND_CONTROL_SIZE\)/);
  else assert.match(line,/\.type\(ButtonType\.Circle\)\.height\(PLAYER_ROUND_CONTROL_SIZE\)\.width\(PLAYER_ROUND_CONTROL_SIZE\)/);
 }
 assert.match(block,/\.id\('playerControls'\)\.width\('100%'\)\.height\(48\)\.justifyContent\(FlexAlign\.SpaceBetween\)/);
 assert.match(block,/tone: this\.playing \? 'accent' : 'normal'/);
 assert.doesNotMatch(block,/\.border\(/);
 for(const key of [APP_UI_THEME_KEY,APP_UI_DARK_THEME_KEY]){
  const t=appThemeFor(key);assert.ok(themeContrast(t.icon,t.surface)>=3);assert.ok(themeContrast(t.accent,t.surface)>=3);
 }
});

test('Player alone opts into round 46vp back with same neutral surface, ordinary headers stay unchanged',()=>{
 const player=read('Player'),header=readFileSync(new URL('../entry/src/main/ets/components/PageHeader.ets',import.meta.url),'utf8');
 assert.match(header,/@Prop backSurface: boolean = false/);
 assert.match(header,/Button\(\{ type: ButtonType\.Circle \}\)[^\n]*\.id\('pageBack'\)\.width\(this\.backSurface \? this\.backSurfaceSize : 44\)\.height\(this\.backSurface \? this\.backSurfaceSize : 44\)[^\n]*\.backgroundColor\(this\.backSurface \? this\.tv\(\)\.surface : Color\.Transparent\)[^\n]*\.onClick\(\(\) => this\.onBack\(\)\)/);
 assert.match(player,/PageHeader\(\{ themeKey: this\.themeKey, backSurface: true,[^\n]*this\.route\.back\(\)/);assert.match(player,/if \(!this.fromShelfListening\) \{ this.popPlayerRoute\(\); return; \}/);
 for(const name of ['Listening','VoiceManager','Settings','ReadingRecords'])assert.doesNotMatch(read(name),/backSurface: true/);
});