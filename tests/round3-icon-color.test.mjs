import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as theme from '../entry/src/main/ets/model/AppTheme.ts';
const src=p=>readFileSync(new URL('../entry/src/main/ets/'+p,import.meta.url),'utf8');
const normal='#1a1c1f';
test('R3-15 latest: named light themes share a neutral line icon rather than inheriting Brand',()=>{
  for(const key of theme.APP_THEME_KEYS){
    const t=theme.appThemeFor(key);
    assert.equal(t.icon,t.dark?'#ffffff':normal,key);
    if(!t.dark)assert.notEqual(t.icon,t.accent,key+' ordinary icons not accent');
  }
});
test('R3-15 latest: normal icons retain contrast with arbitrary custom backgrounds and common surfaces',()=>{
  for(let r=0;r<=255;r+=51)for(let g=0;g<=255;g+=51)for(let b=0;b<=255;b+=51){
    const key='custom:#'+[r,g,b].map(x=>x.toString(16).padStart(2,'0')).join('');
    const t=theme.appThemeFor(key);
    for(const surface of ['bg','surface','surfaceAlt','field','accentSoft']){
      assert.ok(theme.themeContrast(t.icon,t[surface])>=4.5,key+' icon on '+surface+' actual '+t.icon);
    }
    const channels=[1,3,5].map(i=>parseInt(t.icon.slice(i,i+2),16));
    assert.ok(Math.max(...channels)-Math.min(...channels)<=5,key+' neutral glyph');
  }
});
test('R3-15 latest: explicit Brand, destructive and on-fill icon roles are distinct from normal',()=>{
  assert.equal(typeof theme.appIconColor,'function');
  for(const key of theme.APP_THEME_KEYS){
    const t=theme.appThemeFor(key);
    assert.equal(theme.appIconColor(t),t.icon);
    assert.equal(theme.appIconColor(t,'unknown'),t.icon);
    assert.equal(theme.appIconColor(t,'accent'),t.accent);
    assert.equal(theme.appIconColor(t,'danger'),t.dangerText);
    assert.equal(theme.appIconColor(t,'danger',true),t.onPrimary,'solid fill reverses for contrast');
    assert.ok(theme.themeContrast(theme.appIconColor(t,'accent'),t.accentSoft)>=4.5);
    assert.ok(theme.themeContrast(theme.appIconColor(t,'danger'),t.surface)>=4.5);
    assert.ok(theme.themeContrast(theme.appIconColor(t,'normal',true),t.primary)>=4.5);
  }
  const paper=theme.appThemeFor('paper');
  assert.notEqual(theme.appIconColor(paper,'accent'),paper.icon);
  assert.notEqual(theme.appIconColor(paper,'danger'),paper.icon);
});
test('R3-15 latest: AppIcon callers opt into semantic accent, not all icon names',()=>{
  const icon=src('components/AppIcon.ets');
  assert.match(icon,/@Prop tone:\s*string\s*=\s*'normal'/);
  assert.match(icon,/appIconColor\(token, this\.tone, this\.light\)/);
  assert.match(icon,/iconTintMatrix\(this\.themeGlyph\(\), this\.lightAsset\(\)\)/);
  const reader=src('pages/Reader.ets'),shelf=src('pages/Index.ets');
  assert.match(reader,/AppIcon\(\{ name: this\.sessionPlaying[\s\S]{0,180}tone: this\.sessionActive \? 'accent' : 'normal'/);
  assert.match(shelf,/AppIcon\(\{ name: 'headphones',[\s\S]{0,80}tone: 'accent'/);assert.match(shelf,/AppIcon\(\{ name: 'book-open',[\s\S]{0,80}tone: 'normal'/);
  assert.match(reader,/AppIcon\(\{ name: 'bookmark', iconSize: 18, light: this\.hasImageBackground\(\), themeKey: this\.themeKey \}\)/);
  assert.match(reader,/AppIcon\(\{ name: 'bookmark-page', iconSize: 20, light: this\.hasImageBackground\(\), tone: 'accent', themeKey: this\.themeKey \}\)/);
  assert.match(reader,/LongPressGesture[\s\S]*?this\.removeReaderFont\(option\)/);
  assert.match(reader,/backgroundColor\(this.isFontOptionSelected\(option\) \? this.tv\(\).accentSoft/);
  assert.match(reader,/readerPresetSelected\(index, this\.lineSpacing, this\.paragraphSpacing\) \? this\.tv\(\)\.accent : this\.tv\(\)\.icon/);
  const swatch=reader.slice(reader.indexOf('@Builder themeChip('),reader.indexOf('private textureSource('));
  assert.match(swatch,/width: this.themeSelected\(theme\) \? 2 : 0.5, color: this.themeSelected\(theme\) \? this.tv\(\).accent : this.tv\(\).border/);
  assert.doesNotMatch(swatch,/✓|name: 'check'/);
  const listening=src('components/ListeningPanel.ets');const highlight=listening.slice(listening.indexOf('@Builder highlightRow()'),listening.indexOf('@Builder roleRow('));
  assert.match(highlight,/ensureThemeContrast\(this\.tv\(\)\.primary, color, 3\.1\)/,'highlight ring adapts to swatch without changing highlight colour');
  assert.doesNotMatch(highlight,/✓|name: 'check'/);
});
