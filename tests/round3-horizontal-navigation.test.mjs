import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const source = name => readFileSync(new URL('../entry/src/main/ets/pages/'+name+'.ets', import.meta.url),'utf8');
const settings = source('Settings');
// Golden native motion: ordinary Router paths remain unchanged; the single
// real Settings→Rules stage now uses approved native Navigation push/pop.
test('ordinary Router routes inherit golden native motion and preserve original paths', () => {
  for (const name of ['Index','Reader','Settings','ReplacementRules','AnalysisSettings','VoiceManager','CastLibrary','DataStorage','WebDavSettings','ReadingRecords','Player','Listening','About']) {
    assert.equal((source(name).match(/PageTransition(?:Enter|Exit)\(/g)||[]).length,['Reader','Player'].includes(name)?1:0,name);
  }
  assert.match(settings,/id\('globalRulesExpand'\)/);
  assert.match(settings,/this\.onOpen\('ReplacementRules', settingsIslandParams\(\)\)/);
  assert.match(settings,/this\.rulesPath\.pushPath\(\{ name, param: params \}\)/);
  assert.match(settings,/this\.rulesPath\.pop\(\)/);
  assert.match(source('ReplacementRules'),/getRouter\(\)\.back\(\)/);
  assert.match(source('Index'),/this\.route\.push\('Settings'\)/);
  assert.match(source('Index'),/this\.stack\.pushDestination\(\{name:name,param:entry\}\)/);
  assert.match(source('Reader'),/this\.route\.push\('Settings', \{ section: 'reader' \}\)/);
  for(const section of ['account','appearance','language','multiRole','shelf','voices']){
    assert.match(settings,new RegExp("this\\.onOpen\\('Settings', settingsIslandParams\\('"+section+"'\\)\\)"));
  }
  assert.match(source('About'),/this\.onOpen\(\{ section, licenseId, uiLanguage: this\.uiLanguage \} as AboutParams\)/);
  assert.match(source('About'),/pushUrl\(\{ url: 'pages\/About', params \}\)/);
  assert.doesNotMatch(source('Reader'),/\.bindSheet\(\$\$this.showSearch/); assert.match(source('Reader'),/id\('readerSearchOverlay'\)/);
  assert.match(source('Reader'),/\.bindSheet\(\$\$this.showReplace/);
});
test('optional multi-role metadata cannot block the first settings frame and native language writes are deduplicated',()=>{
  const load=settings.match(/private async load\(\): Promise<void> \{([\s\S]+?)\n  \}/)[1];
  assert.match(load,/this\.ready = true;[\s\S]+?if \(this\.section === 'multiRole'\)/);
  assert.match(settings,/if \(lastSettingsNativeLanguage === preferred\) \{ return; \}/);
  assert.match(settings,/lastSettingsNativeLanguage = preferred;/);
});
test('returning to Settings does not discard the rendered page during refreshed reads', () => {
  const load = settings.match(/private async load\(\): Promise<void> \{([\s\S]+?)\n  \}/)[1];
  assert.doesNotMatch(load,/this\.ready\s*=\s*false/);
  assert.match(settings,/private settingsUsable\(\)[^\n]+!this\.loading/);
});
test('two anchored native Menu menus share centered, selected-only rounded, accessible selections', () => {
  const modifier = settings.slice(settings.indexOf('@Builder centeredSelectLabel('),settings.indexOf('@Builder pageMotionMenu('));
  assert.equal((settings.match(/\.bindMenu\(this\.(pageMotionMenu|screenTimeoutMenu), \{ placement: Placement.BottomRight \}\)/g)||[]).length,2);
  assert.match(modifier,/\.textAlign\(TextAlign.Center\)/);
  assert.match(modifier,/\.borderRadius\(selected \? 8 : 0\)/);
  assert.match(modifier,/\.constraintSize\(\{ minHeight: 44 \}\)/);
  assert.match(modifier,/\.onChange\(\(checked: boolean\) => \{ if \(checked && this\.settingsUsable\(\) && !this\.settingsSaving\(\)\) \{ action\(index\); \} \}\)/);
  assert.match(modifier,/\.selected\(selected\)\.selectIcon\(false\)\.enabled\(this\.settingsUsable\(\) && !this\.settingsSaving\(\)\)/);
});
