import test from 'node:test';
import assert from 'node:assert/strict';
import { readUiContractSource as readFileSync } from './ui-contract-source.mjs';
import vm from 'node:vm';
import {stripTypeScriptTypes} from 'node:module';
const read=p=>readFileSync(new URL('../entry/src/main/ets/'+p,import.meta.url),'utf8');
const panel=read('components/ListeningPanel.ets'), legacy=read('pages/Listening.ets'), player=read('pages/Player.ets'), cast=read('pages/CastLibrary.ets');
const part=(s,a,b)=>s.slice(s.indexOf(a),s.indexOf(b,s.indexOf(a)+a.length));
test('ordinary listening cards and action cards use the same neutral surface, form fields still use field token',()=>{
 for(const id of ['listeningAnalyze','listeningManageVoices']){
  const at=panel.indexOf(".id('"+id+"')");
  const block=panel.slice(at,panel.indexOf('.onClick(',at));
  assert.match(block,/\.backgroundColor\(this\.roleCardSurface\(\)\)/);
 }
 const role=part(panel,'@Builder roleRow(','@Builder listView(');
 assert.match(role,/\.backgroundColor\(this\.roleCardSurface\(\)\)/);
 assert.match(panel,/\.id\('speechHighlights'\)[^\n]*\.backgroundColor\(this\.roleCardSurface\(\)\)/);
 assert.match(panel,/\.id\('listeningVoiceSearch'\)[\s\S]*?\.backgroundColor\(this\.tv\(\)\.field\)/);
 assert.match(panel,/\.id\('listeningRoleSave'\)[^\n]*\.backgroundColor\(this\.tv\(\)\.primary\)/);
});
test('voice cards use neutral surface until selected; custom category badge not always accent',()=>{
 const card=part(panel,'@Builder voiceRow(','@Builder voiceView(');
 assert.match(card,/\.backgroundColor\(this\.selectedVoice === voice\.id \? this\.tv\(\)\.accentSoft : this\.nestedCardSurface\(\)\)/);
 const label=card.split('\n').find(l=>l.includes('fontSize(11)'));
 assert.match(label,/\.fontColor\(this\.tv\(\)\.muted\)\.backgroundColor\(this\.tv\(\)\.surfaceAlt\)/);
 const picker=part(legacy,'@Builder voicePicker()','build()');
 assert.match(picker,/\.backgroundColor\(this\.selectedVoice === voice\.id \? this\.tv\(\)\.accentSoft : this\.sheetCardSurface\(\)\)/);
 assert.match(picker,/\.padding\(16\)\.width\('100%'\)\.height\('100%'\)\.backgroundColor\(this\.sheetSurface\(\)\)/);
 assert.match(legacy,/\.bindSheet\(\$\$this\.voiceSheet[^\n]*backgroundColor: this\.sheetSurface\(\)/);
});
test('ordinary related player and cast library cards use neutral surface, active playback retains accent',()=>{
 assert.match(player,/statusLabel: this\.noBook \? '' : appUiText\(this\.statusView\(\), this.appUiLanguage\), statusActive: this\.playing/);assert.match(read('components/PageHeader.ets'),/\.id\('playerStatus'\)[^\n]*\.backgroundColor\(this\.statusActive \? this\.tv\(\)\.accentSoft : this\.tv\(\)\.surface\)/);
 assert.match(cast,/\.id\('castSettingsCard'\)[^\n]*\.backgroundColor\(this\.tv\(\)\.surface\)/);
 assert.match(cast,/\.id\('castEmptyAction'\)[^\n]*\.backgroundColor\(this\.tv\(\)\.surface\)\.fontColor\(this\.tv\(\)\.text\)/);
 assert.match(legacy,/Text\('\u6717\u8bfb\u9ad8\u4eae'\)[^\n]*\.fontColor\(this\.tv\(\)\.text\)/);
});

test('opening CastLibrary never enables a previously disabled cast preference or refreshes active narration config',async()=>{
 const start=cast.indexOf('  private async load(): Promise<void>');
 const finish=cast.indexOf('  private async open(',start);
 assert.ok(start>=0&&finish>start);
 const source='class CastLibrary {'+cast.slice(start,finish)+'} globalThis.page=new CastLibrary();';
 let enabled='false',writes=0,refreshes=0;
 const context={Library:{async setting(key,fallback){return key==='castEnabled'?enabled:fallback;},async setSetting(key,value){writes++;if(key==='castEnabled')enabled=value;}},
 AnalysisClient:{async profiles(){return[];}},Speech:{refreshVoiceConfig(){refreshes++;}}};
 vm.runInNewContext(stripTypeScriptTypes(source),context);
 await context.page.load();
 assert.equal(enabled,'false');assert.equal(writes,0);assert.equal(refreshes,0);assert.equal(context.page.loading,false);
});
