import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { appThemeFor, appIconColor, themeContrast, APP_UI_THEME_KEY, APP_UI_DARK_THEME_KEY } from '../entry/src/main/ets/model/AppTheme.ts';
const read = path => readFileSync(new URL('../entry/src/main/ets/' + path, import.meta.url), 'utf8');
const part = (s,a,b) => s.slice(s.indexOf(a),s.indexOf(b,s.indexOf(a)+a.length));
const player=read('pages/Player.ets');
const panel=read('components/ListeningPanel.ets');
const legacy=read('pages/Listening.ets');
test('player icon controls use neutral surface with neutral chapter bars and accent playback glyph',()=>{
 const controls=part(player,'@Builder voiceTrailing()','build()');
 assert.doesNotMatch(controls,/\.backgroundColor\(this\.tv\(\)\.(?:accentSoft|field|primary)\)/);
 assert.doesNotMatch(controls,/light: true/);
 assert.match(controls,/name: this\.playing \? 'pause' : 'play', iconSize: 24, tone: this\.playing \? 'accent' : 'normal'/);
 for(const name of ['previous','next']) {
  assert.match(controls,new RegExp("AppIcon\\(\\{ themeKey: this.themeKey, name: 'player-chapter-"+name+"', iconSize: PLAYER_CHAPTER_ICON_SIZE \\}\\)"));
  for(const suffix of ['', '-light']) {
    const svg=readFileSync(new URL('../entry/src/main/resources/rawfile/icons/player-chapter-'+name+suffix+'.svg',import.meta.url),'utf8');
    assert.match(svg,/<rect[^>]*width="2" height="12"[^>]*fill="#[0-9a-f]{6}"/);
  }
 }
 for(const theme of [APP_UI_THEME_KEY,APP_UI_DARK_THEME_KEY]) { const t=appThemeFor(theme); assert.equal(appIconColor(t,'normal',false),t.icon);assert.ok(themeContrast(t.icon,t.surface)>=3);assert.ok(themeContrast(appIconColor(t,'accent',false),t.surface)>=3); }
 assert.match(controls,/\.id\('playerToggle'\)[^\n]*\.height\(48\)\.width\(72\)/);
 for(const id of ['playerPrevious','playerNext','playerPreviousChapter','playerNextChapter']) assert.match(controls,new RegExp("\\.id\\('"+id+"'\\)[^\\n]*\\.height\\(PLAYER_ROUND_CONTROL_SIZE\\)\\.width\\(PLAYER_ROUND_CONTROL_SIZE\\)"));
 assert.doesNotMatch(player,/name: 'headphones'[^\n]*\.backgroundColor\(this\.tv\(\)\.accentSoft\)/);
});
for(const [name,source,end] of [['panel',panel,'@Builder highlightRow()'],['legacy',legacy,'build()']]){
 test(name+' preview icons stay transparent and indicate active preview through glyph tone',()=>{
  const section=part(source,'@Builder previewButton(',end);
  const preview=part(source,'@Builder previewButton(',name==='panel'?'@Builder panelHeader(':'@Builder voicePicker()');
  assert.match(preview,/tone: this\.previewId === owner && this\.previewPlaying \? 'accent' : 'normal'/);
  assert.doesNotMatch(preview,/light: this\.previewId/);
  assert.doesNotMatch(preview,/\.backgroundColor\(this\.previewId/);
  if(name==='panel'){assert.match(preview,/\.width\(44\)\s*\.height\(compact \? 24 : 44\)/);assert.match(preview,/\.responseRegion\(\{ x: 0, y: 0, width: 44, height: compact \? 24 : 44 \}\)/);}else assert.match(preview,/\.width\(44\)\s*\.height\(44\)/);
  for(const line of section.split('\n').filter(l=>l.includes('AppIcon({')&&(l.includes("name: 'x'")||l.includes("name: 'chevron-left'")))) {
    // Legacy header may also contain a separate text-button fill; the icon wrapper cannot.
    assert.doesNotMatch(line.slice(line.indexOf("AppIcon({")),/\.backgroundColor\(this\.tv\(\)\.field\)/);
  }
 });
}
test('color swatches, avatar colors and textual CTA emphasis remain intact',()=>{
 for(const page of [panel,legacy]){
  assert.match(page,/\.backgroundColor\(color\)/);
  assert.match(page,/\.backgroundColor\(role\.gender\.includes/);
  assert.match(page,/\.backgroundColor\(this\.tv\(\)\.primary\)\.fontColor\(this\.tv\(\)\.onPrimary\)/);
 }
});
