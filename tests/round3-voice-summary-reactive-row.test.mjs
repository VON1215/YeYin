import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
const source=fs.readFileSync(new URL('../entry/src/main/ets/pages/Settings.ets',import.meta.url),'utf8');
test('voice management count remains bound to live Settings state, not a captured by-value @Builder subtitle',()=>{
 const section=source.slice(source.indexOf('@Builder multiRoleSettingsPanel()'),source.indexOf('@Builder pluginManager()'));
 assert.match(section,/Text\(this\.voiceSummary\(\)\).*\.id\('multiRoleVoiceCount'\)/);
 assert.doesNotMatch(section,/this\.row\('audio-lines'[^\n]*this\.voiceSummary\(\)/);
 assert.match(section,/\.id\('multiRoleVoiceManager'\)[^\n]*\.onClick\(/);
});
