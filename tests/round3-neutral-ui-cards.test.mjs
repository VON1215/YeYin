import test from 'node:test';
import assert from 'node:assert/strict';
import {APP_UI_THEME_KEY,APP_THEME_KEYS,appThemeFor,themeContrast,themeLuminance} from '../entry/src/main/ets/model/AppTheme.ts';
const neutralSpan=hex=>Math.max(...[1,3,5].map(i=>parseInt(hex.slice(i,i+2),16)))-Math.min(...[1,3,5].map(i=>parseInt(hex.slice(i,i+2),16)));
test('Default white application theme uses Huawei-like gray canvas and white raised cards',()=>{
  const theme=appThemeFor(APP_UI_THEME_KEY);
  assert.equal(theme.bg,'#f1f3f5');
  assert.equal(theme.surface,'#ffffff');
  assert.equal(theme.surfaceAlt,'#f1f3f5');
  assert.equal(theme.field,'#f1f3f5');
  assert.equal(theme.border,'#e5e5ea');
  for(const color of ['surface','surfaceAlt','field','border']) assert.ok(neutralSpan(theme[color])<=5,color);
  assert.ok(themeLuminance(theme.surface)>themeLuminance(theme.field));
  assert.ok(themeLuminance(theme.surface)>themeLuminance(theme.surfaceAlt));assert.ok(themeLuminance(theme.surface)>themeLuminance(theme.bg));
  assert.ok(themeContrast(theme.surface,theme.bg)>=1.10,'visible but soft page/card difference');
});
test('Every semantic ink stays legible; brand foreground/fill is absent from ordinary surface tokens',()=>{
  const t=appThemeFor(APP_UI_THEME_KEY);
  for(const surface of ['bg','surface','surfaceAlt','field','accentSoft','dangerSoft']) {
    for(const ink of ['text','muted','icon','accent','dangerText']) assert.ok(themeContrast(t[ink],t[surface])>=4.5,ink+' on '+surface);
  }
  assert.ok(themeContrast(t.onPrimary,t.primary)>=4.5); assert.ok(themeContrast(t.onPrimary,t.danger)>=4.5);
  assert.ok(themeContrast(t.statusInk,t.bg)>=4.5); assert.equal(neutralSpan(t.text),0);assert.equal(neutralSpan(t.muted),0);
  assert.notEqual(t.accent,t.icon); assert.notEqual(t.primary,t.surface); assert.ok(neutralSpan(t.accentSoft)>0);
});
test('UI palette is a non-persisted singleton outside the historical reading catalogue and its custom LRU',()=>{
  assert.ok(!APP_THEME_KEYS.includes(APP_UI_THEME_KEY)); assert.equal(APP_THEME_KEYS.length,17);
  const reading=appThemeFor('white'),ui=appThemeFor(APP_UI_THEME_KEY);
  assert.equal(reading.key,'white'); assert.equal(reading.bg,'#ffffff');
  assert.equal(reading.surface,'#f2f5f9'); assert.equal(reading.surfaceAlt,'#e8edf4'); assert.equal(reading.field,'#f8f9fc'); assert.equal(reading.border,'#d8e1ec');
  assert.equal(appThemeFor('paper').bg,'#f4f2ec');
  for(let i=0;i<80;i++) appThemeFor('custom:#'+(0x120000+i).toString(16));
  assert.equal(appThemeFor(APP_UI_THEME_KEY),ui,'custom cache churn does not rebuild global card tokens');
  assert.deepEqual(appThemeFor('white'),reading,'reader white stays unchanged after UI isolation');
});
