import test from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs';
const read=p=>fs.readFileSync('entry/src/main/ets/'+p+'.ets','utf8');
const p=read('pages/Player');
test('latest user restores exactly prior static audio-lines glyph in upper-right Player role button',()=>{
 const section=p.slice(p.indexOf('@Builder voiceTrailing()'),p.indexOf('@Builder controls()'));
 assert.match(section,/Stack\(\{ alignContent: Alignment.Center \}\) \{ AppIcon\(\{ themeKey: this.themeKey, name: 'audio-lines', iconSize: PLAYER_SENTENCE_ICON_SIZE \}\) \}\.width\(PLAYER_ROUND_CONTENT_SIZE\)\.height\(PLAYER_ROUND_CONTENT_SIZE\)/);
 assert.doesNotMatch(section,/SymbolGlyph|symbolEffect|effectStrategy|roleMotionActive|animateTo|setInterval|this.playing/);
 assert.match(section,/id\('playerVoiceRoles'\)\.width\(PLAYER_ROUND_CONTROL_SIZE\)\.height\(PLAYER_ROUND_CONTROL_SIZE\)[^\n]*\.backgroundColor\(this.tv\(\)\.surface\)[^\n]*\.accessibilityText\([^\n]*\.onClick\(\(\) => \{ this.openVoiceRoles\(\); \}\)/);
 assert.doesNotMatch(p,/player-waveform|PulseSymbolEffect|roleMotionActive/);
 assert.doesNotMatch(read('components/SystemIconSymbols'),/player-waveform/);
 assert.doesNotMatch(read('components/AppIcon'),/PulseSymbolEffect/);
});
