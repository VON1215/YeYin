import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const read=p=>readFileSync(new URL('../entry/src/main/ets/'+p,import.meta.url),'utf8');
const player=read('pages/Player.ets'), panel=read('components/ListeningPanel.ets'), legacy=read('pages/Listening.ets'), consent=read('components/SpeechConsentCard.ets');
test('three audio surfaces subscribe to independent resolved app appearance without changing book theme or geometry',()=>{
 for(const page of [player,panel,legacy]){
  assert.match(page,/@StorageProp\('appUiResolvedThemeKey'\)[^\n]*themeKey: string = APP_UI_THEME_KEY/);
  assert.match(page,/appThemeFor\(this\.themeKey\)/);
  assert.doesNotMatch(page,/Library\.style\.theme\s*=/);
  assert.doesNotMatch(page,/private readonly themeKey: string = APP_UI_THEME_KEY/);
 }
 assert.match(player,/this\.readerFontSize = s\.fontSize/);
 assert.match(player,/this\.readerLineSpacing = s\.lineSpacing/);
 assert.match(player,/this\.readerFontFamily = s\.fontFamily/);
});
test('live appearance watcher only refreshes visible window chrome, preserves audio/typography state',()=>{
 assert.match(player,/@Watch\('applyAppearanceWindow'\)/);
 const method=player.slice(player.indexOf('private applyAppearanceWindow()'),player.indexOf('private syncReaderTypography()'));
 assert.match(method,/if \(!this\.appAppearanceVisible\)/);
 assert.match(method,/WindowStyle\.apply/);
 assert.doesNotMatch(method,/Speech\.|initialize\(|syncReaderTypography\(|Library\.style/);
 assert.match(player,/private hidePage\(\): void \{[\s\S]*?this\.appAppearanceVisible = false;/);
 assert.match(legacy,/@StorageProp\('appUiResolvedThemeKey'\) @Watch\('sheetStyle'\)/);
});
test('role card text follows app token and avatar backing adapts in dark; picker/header icons inherit app appearance',()=>{
 for(const page of [panel,legacy]){
  assert.match(page,/Text\(\(role.name === '旁白' \? appUiText\('旁白', this.appUiLanguage\) : role.name\)\.substring\(0, 1\)\)[\s\S]*?\.fontColor\(this\.tv\(\)\.text\)[^}]*?\.backgroundColor\(role\.gender\.includes\([^\n]*this\.tv\(\)\.dark/);
  assert.match(page,/SpeechConsentCard\(\{ message: this\.consentMessage, themeKey: this\.themeKey/);
 }
 assert.match(consent,/appThemeFor\(this\.themeKey\)/);
 assert.match(consent,/id\('speechConsentCancel'\)[^\n]*fontColor\(this\.tv\(\)\.text\)\.backgroundColor\(this\.tv\(\)\.field\)/);
 assert.match(consent,/id\('speechConsentAllow'\)[^\n]*fontColor\(this\.tv\(\)\.onPrimary\)\.backgroundColor\(this\.tv\(\)\.primary\)/);
 for(const page of [player,legacy])assert.match(page,/PageHeader\(\{ themeKey: this\.themeKey,/);
 assert.match(legacy,/ColorWheel\(\{ themeKey: this\.themeKey,/);
 for(const page of [player,legacy])for(const line of page.split('\n').filter(l=>l.includes('AppIcon({'))) assert.match(line,/AppIcon\(\{ themeKey: this\.themeKey,/);
});

test('dark and light actual theme tokens contrast against semantic avatars and active swatch ring',async()=>{
 const {appThemeFor,APP_UI_THEME_KEY,APP_UI_DARK_THEME_KEY,themeContrast,ensureThemeContrast} = await import('../entry/src/main/ets/model/AppTheme.ts');
 for(const key of [APP_UI_THEME_KEY,APP_UI_DARK_THEME_KEY]){
  const t=appThemeFor(key);assert.ok(themeContrast(t.text,t.field)>=4.5);assert.ok(themeContrast(t.onPrimary,t.primary)>=4.5);
  for(const bg of t.dark?['#472c38','#303d2d']:['#f2e5e9','#e6edde']) assert.ok(themeContrast(t.text,bg)>=4.5);
  for(const color of ['#dce6c9','#f4dfad','#d5e6f3','#efd6e0']) assert.ok(themeContrast(ensureThemeContrast(t.primary,color,3.1),color)>=3);
 }
 assert.match(panel,/color: ensureThemeContrast\(this\.tv\(\)\.primary, color, 3\.1\)/);
});
