import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,existsSync} from 'node:fs';
import {appThemeFor,themeContrast,APP_UI_THEME_KEY} from '../entry/src/main/ets/model/AppTheme.ts';
const read = p => readFileSync(new URL('../entry/src/main/ets/'+p,import.meta.url),'utf8');
const panel=read('components/ListeningPanel.ets'),legacy=read('pages/Listening.ets');
const roleCard=(source,start,end)=>source.slice(source.indexOf(start),source.indexOf(end,source.indexOf(start)+1));

test('highlight card discards only the saving hint while retaining direct color-selection behavior',()=>{
 const card=panel.slice(panel.indexOf('@Builder highlightRow()'),panel.indexOf('@Builder roleRow('));
 assert.doesNotMatch(card,/\u70b9\u6309\u8272\u5757\u7acb\u5373\u4fdd\u5b58/);
 assert.match(card,/\.onClick\(\(\) => this\.chooseHighlightColor\(color\)\)/);
 assert.match(card,/\.id\('speechHighlightSwatch_' \+ index\)/);
 assert.match(card,/\.id\('speechHighlightColor'\)/);
 assert.match(panel,/Library\.setSetting\('speechHighlight', color\)/);
});
test('role card ink is the single readable near-black UI text token, including avatar letters',()=>{
 for(const source of [panel,legacy]){
  const card=source===panel?roleCard(source,'@Builder roleRow(','@Builder listView('):roleCard(source,'ForEach(this.cast.roles','}, (role: Role) =>');
  const textLines=card.match(/\.fontColor\(this\.tv\(\)\.\w+\)/g)||[];
  assert.equal(textLines.length,source===panel?6:5);
  for(const line of textLines) assert.match(line,/\.fontColor\(this\.tv\(\)\.text\)/);
  assert.doesNotMatch(card,/\.fontColor\(this\.tv\(\)\.(muted|accent)\)/);
  assert.match(card,/\.backgroundColor\(role\.gender\.includes/);
 }
 const tokens=appThemeFor(APP_UI_THEME_KEY);const ink=tokens.text;
 for(const bg of [tokens.surface,'#ffffff','#f2e5e9','#e6edde']) assert.ok(themeContrast(ink,bg)>=4.5,ink+' on '+bg);
});
test('only avatar backing and actual audition glyph indicate color state; superseded role ink helper is removed',()=>{
 for(const source of [panel,legacy]){
  assert.doesNotMatch(source,/listeningRoleNameInk/);
  assert.match(source,/tone: this\.previewId === owner && this\.previewPlaying \? 'accent' : 'normal'/);
  assert.match(source,/\.backgroundColor\(role\.gender\.includes/);
 }
 assert.equal(existsSync(new URL('../entry/src/main/ets/model/ListeningRoleColor.ts',import.meta.url)),false);
});
