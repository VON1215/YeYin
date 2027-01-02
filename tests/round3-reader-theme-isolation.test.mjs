import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as theme from '../entry/src/main/ets/model/AppTheme.ts';
const src=p=>readFileSync(new URL('../entry/src/main/ets/'+p,import.meta.url),'utf8');
const pages=['Index','Settings','Player','Listening','AnalysisSettings','CastLibrary','ReadingRecords','ReplacementRules','VoiceManager'];
test('Latest design: application pages resolve independent app light/dark, never saved reading colors',()=>{
  assert.equal(theme.APP_UI_THEME_KEY,'app-ui-white');
  assert.ok(!theme.APP_THEME_KEYS.includes(theme.APP_UI_THEME_KEY));
  const t=theme.appThemeFor(theme.APP_UI_THEME_KEY);
  assert.equal(t.bg,'#f1f3f5'); assert.equal(t.surface,'#ffffff'); assert.equal(t.dark,false);
  assert.ok(!theme.APP_THEME_KEYS.includes(theme.APP_UI_DARK_THEME_KEY));
  assert.equal(theme.appThemeFor(theme.APP_UI_DARK_THEME_KEY).dark,true);
  assert.ok(theme.themeContrast(t.statusInk,t.bg)>=4.5);
  for(const page of pages){const body=src('pages/'+page+'.ets');
    assert.match(body,/@StorageProp\('appUiResolvedThemeKey'\)/,page);
    assert.match(body,/themeKey: string = APP_UI_THEME_KEY/,page);
    assert.doesNotMatch(body,/this\.themeKey\s*=\s*Library\.style\.theme/,page);
    assert.doesNotMatch(body,/@Storage(?:Link|Prop)\('appThemeKey'\)/,page);
  }
});
test('Reader retains saved colour, scoped readable chrome and atomic transition',()=>{
  const reader=src('pages/Reader.ets');
  assert.match(reader,/@State themeKey: string = APP_THEME_DEFAULT/);
  assert.match(reader,/this\.themeKey = readerThemeForAppearance\(s\.theme, this\.tv\(\)\.dark\)/);
  assert.match(reader,/this\.themeKey = readerThemeForAppearance\(Library\.style\.theme, this\.tv\(\)\.dark\)/);
  assert.match(reader,/this\.themeKey = readerThemeForAppearance\(next, this\.tv\(\)\.dark\)/);
  assert.match(reader,/Library\.style\.theme = next/);
  assert.match(reader,/this\.saveThemePreference\(\)/);
  for (const key of ['night','texture-fiber','custom:#222222','custom:#ffdbff']) {
    const t=theme.appThemeFor(key); assert.ok(theme.themeContrast(t.icon,t.bg)>=4.5);
  }
  assert.match(reader,/@StorageProp\('appUiResolvedThemeKey'\).*appUiThemeKey: string = APP_UI_THEME_KEY/);
  assert.match(reader,/private tv\(\): AppThemeTokens \{ return appThemeFor\(this.appUiThemeKey\); \}/);
  assert.match(reader,/private readingTv\(\): AppThemeTokens \{ return appThemeFor\(this\.themeKey\); \}/);
  assert.match(reader,/ensureThemeContrast\(this\.readingTv\(\)\.text, top, 4.5\)/);
  assert.match(reader,/ensureThemeContrast\(this\.readingTv\(\)\.dark[^;]+this\.bg\(\), 4.5\)/);
});
test('Reusable controls resolve app palette; only direct-on-page icons receive scoped reading palette',()=>{
  for (const name of ['AppIcon','ColorWheel','HsvColorPicker','ListeningPanel','PageHeader']) {
    const body=src('components/'+name+'.ets');
    assert.match(body,/@StorageProp\('appUiResolvedThemeKey'\)/,name);
    if (name !== 'ListeningPanel') assert.match(body,/@Prop themeKey: string = APP_UI_THEME_KEY/,name);
    assert.doesNotMatch(body,/@Storage(?:Link|Prop)\('appThemeKey'\)|this\.themeKey\s*=\s*Library\.style\.theme/,name);
  }
  for (const file of ['components/ColorWheel.ets','components/ListeningPanel.ets','components/PageHeader.ets']) {
    const body=src(file); for (const match of body.matchAll(/AppIcon\(\{([^}]*?)\}\)/g)) {
      assert.match(match[1],/themeKey: this\.themeKey/,file+': '+match[1]);
    }
  }
  const reader=src('pages/Reader.ets');
  for(const match of reader.matchAll(/AppIcon\(\{([^}]*?)\}\)/g)){
    if(match[1].includes("name: 'bookmark'") || match[1].includes("name: 'bookmark-page'")) assert.match(match[1],/themeKey: this\.themeKey/);
    else assert.doesNotMatch(match[1],/themeKey: this\.themeKey/);
  }
  assert.doesNotMatch(reader,/(ListeningPanel|HsvColorPicker)\(\{\s*themeKey: this\.themeKey/);
  assert.match(src('components/ListeningPanel.ets'),/ColorWheel\(\{\s*themeKey: this\.themeKey,/);
  assert.match(src('components/ColorWheel.ets'),/HsvColorPicker\(\{\s*themeKey: this\.themeKey,/);
});
