import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const read = path => readFileSync(new URL('../entry/src/main/ets/' + path, import.meta.url), 'utf8');
const player=read('pages/Player.ets'), panel=read('components/ListeningPanel.ets'), legacy=read('pages/Listening.ets');
test('inactive playback and secondary controls are neutral, actual playback uses accent',()=>{
 assert.match(player,/name: this\.playing \? 'pause' : 'play', iconSize: 24, tone: this\.playing \? 'accent' : 'normal'/);
 assert.match(player,/\.id\('playerToggle'\)[^\n]*\.height\(48\)\.width\(72\)[^\n]*\.backgroundColor\(this\.tv\(\)\.surface\)/);
 assert.match(player,/\.id\('playerInlineRetry'\)[^\n]*\.backgroundColor\(this\.tv\(\)\.field\)\.fontColor\(this\.tv\(\)\.text\)/);
});
test('ordinary analysis and management buttons do not look selected by default',()=>{
 for(const id of ['listeningAnalyze','listeningManageVoices']){
  const at=panel.indexOf(".id('"+id+"')");
  const block=panel.slice(at,panel.indexOf('.onClick(',at));
  assert.match(block,/\.backgroundColor\(this\.nestedCardSurface\(\)\)/);
  assert.doesNotMatch(block,/\.backgroundColor\(this\.tv\(\)\.accentSoft\)/);
 }
 for(const fragment of legacy.split('\n').filter(line=>line.includes('Button(this.analyzing ?')||line.includes("url: 'pages/Settings'")&&line.includes('Button('))){
  assert.match(fragment,/\.backgroundColor\(this\.tv\(\)\.surface\)\.fontColor\(this\.tv\(\)\.text\)/);
 }
});
test('real selected voice and active audition retain feedback; primary CTA is unchanged',()=>{
 for(const page of [panel,legacy]){
  assert.match(page,/tone: this\.previewId === owner && this\.previewPlaying \? 'accent' : 'normal'/);
  assert.match(page,/this\.selectedVoice === voice\.id \? this\.tv\(\)\.accent : this\.tv\(\)\.icon/);
  assert.match(page,/\.backgroundColor\(this\.tv\(\)\.primary\)\.fontColor\(this\.tv\(\)\.onPrimary\)/);
 }
 assert.match(panel,/\.backgroundColor\(this\.selectedVoice === voice\.id \? this\.tv\(\)\.accentSoft : this\.nestedCardSurface\(\)\)/);
});
