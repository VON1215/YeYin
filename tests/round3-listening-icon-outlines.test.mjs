import test from 'node:test';
import assert from 'node:assert/strict';
import { readUiContractSource as readFileSync } from './ui-contract-source.mjs';
const read=p=>readFileSync(new URL('../entry/src/main/ets/'+p,import.meta.url),'utf8');
const player=read('pages/Player.ets'), panel=read('components/ListeningPanel.ets'), legacy=read('pages/Listening.ets');
const part=(s,a,b)=>s.slice(s.indexOf(a),s.indexOf(b,s.indexOf(a)+a.length));
test('independent player icons use neutral fill without an outline but preserve touch geometry and playback tone',()=>{
 const controls=part(player,'@Builder voiceTrailing()','build()');
 assert.doesNotMatch(controls,/\.border\(|\.borderRadius\(18\)/);
 assert.match(controls,/\.height\(36\)\.width\(56\)/);
 assert.match(controls,/\.id\('playerToggle'\)[^\n]*\.height\(48\)\.width\(72\)[^\n]*\.backgroundColor\(this\.tv\(\)\.surface\)/);
 assert.match(player,/const PLAYER_ROUND_CONTROL_SIZE: number = 46;/);
 assert.equal((controls.match(/\.height\(PLAYER_ROUND_CONTROL_SIZE\)\.width\(PLAYER_ROUND_CONTROL_SIZE\)/g)||[]).length,4);
 assert.doesNotMatch(controls,/\.backgroundColor\(this\.tv\(\)\.(?:primary|accentSoft|field)\)/);
 assert.match(controls,/tone: this\.playing \? 'accent' : 'normal'/);
 for(const line of player.split('\n').filter(line=>line.includes("name: 'headphones'"))) assert.doesNotMatch(line,/\.border\(/);
});
test('both listening routes remove audition/navigation outline while keeping real active glyph accent',()=>{
 for(const [source,end] of [[panel,'@Builder highlightRow()'],[legacy,'build()']]){
  const controls=part(source,'@Builder previewButton(',end);
  assert.doesNotMatch(controls,/\.border\(|\.borderRadius\(18\)/);
  assert.match(controls,source===panel?/\.width\(36\)\.height\(compact \? 24 : 36\)/:/\.width\(36\)\.height\(36\)/);
  if(source===panel){assert.match(controls,/\.width\(44\)\s*\.height\(compact \? 24 : 44\)/);assert.match(controls,/\.responseRegion\(\{ x: 0, y: 0, width: 44, height: compact \? 24 : 44 \}\)/);}else assert.match(controls,/\.width\(44\)\s*\.height\(44\)/);
  assert.match(controls,/tone: this\.previewId === owner && this\.previewPlaying \? 'accent' : 'normal'/);
  assert.doesNotMatch(controls,/\.backgroundColor\(this\.previewId/);
 }
});
test('no shared outline dependency remains and black role text and selected highlight ring persist',()=>{
 for(const s of [player,panel,legacy])assert.doesNotMatch(s,/iconControlOutline|iconOutline\(/);
 const role=part(panel,'@Builder roleRow(','@Builder listView(');
 for(const line of role.split('\n').filter(line=>line.includes('Text(')&&line.includes('.fontColor('))) assert.match(line,/\.fontColor\(this\.tv\(\)\.text\)/);
 const highlight=part(panel,'@Builder highlightRow()','@Builder roleRow(');
 assert.match(highlight,/\.border\(\{ width: this\.highlightColor === color \? 2 : 0, color: ensureThemeContrast\(this\.tv\(\)\.primary, color, 3\.1\) \}\)/);
});

test('朗读高亮 selected swatches keep contrast-checked rings, real tap and selected accessibility without a check glyph',()=>{
 const main=part(panel,'@Builder highlightRow()','@Builder roleRow(');
 const compatibility=part(legacy,"Text('朗读高亮')","id('legacySpeechHighlights')");
 for(const source of [main,compatibility]){
   assert.doesNotMatch(source,/✓|name: 'check'/);
   assert.match(source,/\.backgroundColor\(color\)/);
   assert.match(source,/\.border\(\{ width: this\.highlightColor === color \? 2 : 0, color: ensureThemeContrast\(this\.tv\(\)\.primary, color, 3\.1\) \}\)/);
   assert.match(source,/\.width\(44\)\s*\.height\(44\)/);
   assert.match(source,/this\.highlightColor === color \? '，已选中' : ''/);
   assert.match(source,/\.onClick\(/);
 }
});