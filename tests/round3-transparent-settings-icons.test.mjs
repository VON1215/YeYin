import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const src=p=>readFileSync(new URL('../entry/src/main/ets/'+p,import.meta.url),'utf8');
const s=src('pages/Settings.ets'), v=src('pages/VoiceManager.ets'), c=src('pages/CastLibrary.ets');
const line=(body,token)=>body.split(/\r?\n/).find(x=>x.includes(token))||'';
const iconRow=(body,start,end)=>body.slice(body.indexOf(start),body.indexOf(end,body.indexOf(start)));
test('Pure Settings glyph containers keep their spacing but no colored or gray plate',()=>{
  for (const row of [line(s,'name: icon, iconSize: 20'),line(s,'name: icon, iconSize: 18'),line(s,"name: 'type', iconSize: 20"),line(s,"name: 'trash-2', iconSize: 16")]) {
    assert.ok(row); assert.match(row,/\.backgroundColor\(Color\.Transparent\)/); assert.doesNotMatch(row,/\.backgroundColor\(this\.tv\(\)\.(accentSoft|field)\)/);
  }
  // The former standalone About glyph was removed when About became a native
  // page. The personal Settings row now uses the tested generic transparent
  // glyph; its new child rows use unplated chevrons with natural press feedback.
  assert.match(s,/this.row\('book-open', '关于',[^\n]*showAbout\(\)/);
  const about=src('pages/About.ets');
  for (const id of ['aboutPrivacyDataEntry','aboutLicensesEntry']) {
    const at=about.indexOf(".id('"+id+"')");assert.ok(at>=0,id);
    const row=about.slice(about.lastIndexOf('Row({ space: 12 })',at),about.indexOf('.onClick(',at));
    assert.match(row,/AppIcon\(\{ name: 'chevron-right', iconSize: 16/);
    assert.match(row,/constraintSize\(\{ minHeight: 56 \}\)/);
    assert.match(row,/normal: \{ .backgroundColor\(Color.Transparent\) \}, pressed: \{ .backgroundColor\(this.tv\(\).surfaceAlt\)/);
    assert.doesNotMatch(row,/backgroundColor\(this.tv\(\).(?:accentSoft|field)\)/);
  }
});
test('Language radio check stays unfilled; shelf selection uses full card tint/border without check; confirm buttons remain',()=>{
  for(const key of ['this.languageDraft === option.id']) {
    // Match the dedicated glyph container, not the encompassing preview/card surface.
    const start=s.indexOf('Row() { if ('+key), end=s.indexOf('\n',s.indexOf('.border({',start));
    const block=s.slice(start,end); assert.match(block,/tone: 'accent'/); assert.doesNotMatch(block,/light: true/); assert.match(block,/backgroundColor\(Color\.Transparent\)/); assert.match(block,/\.border\(/);
  }
  const shelf=iconRow(s,'@Builder shelfModeCard(','@Builder shelfStylePicker(');
  assert.match(shelf,/Text\(this.t\(mode.label\)\)[^\n]*textAlign\(TextAlign.Center\)/);
  assert.match(shelf,/backgroundColor\(this.shelfDraft === mode.id \? this.tv\(\)\.accentSoft : this.selectionCardSurface\(\)\)/);
  assert.match(shelf,/border\(\{ width: 1, color: this.shelfDraft === mode.id \? this.tv\(\)\.accent : this.tv\(\)\.border \}\)/);
  assert.doesNotMatch(shelf,/AppIcon\(|name: 'check'|light: true/);
  assert.match(shelf,/accessibilitySelected\(this.shelfDraft === mode.id\)/);
  assert.match(shelf,/onClick\(\(\) => \{ this.shelfDraft = mode.id; \}\)/);
  assert.match(line(s,"id('shelfStyleConfirm')"),/backgroundColor\(this.tv\(\)\.primary\)/);
  assert.match(line(s,"id('languageConfirm')"),/backgroundColor\(this\.tv\(\)\.primary\)/);
});
test('Voice toolbar, save, reorder and preview glyphs keep unfilled 44vp targets and active accent',()=>{
  for(const id of ['voiceBatchActions','voiceManagerMenu','voiceEditSave','voiceMoveUp_','voiceMoveDown_','voicePreview_']) {
    const row=line(v,"id('"+id); assert.ok(row,id);
    const button=row.slice(row.indexOf('Button({ type: ButtonType.Circle })'));
    const plate=button.slice(0,button.indexOf(".id('"+id));
    if(id==='voicePreview_')assert.match(plate,/Stack\(\) \{ AppIcon/);else assert.match(plate,/backgroundColor\(Color\.Transparent\)/,id);
    assert.doesNotMatch(plate,/\.backgroundColor\((?!Color\.Transparent\))/ ,id);
    assert.match(button,/\.width\(44\)\.height\(44\)/,id);
  }
  assert.match(line(v,"id('voiceBatchActions')"),/tone: this\.batch \|\| this\.sorting \? 'accent' : 'normal'/);
  assert.match(line(v,"id('voicePreview_'"),/tone: this\.previewId === voice\.id && this\.previewPlaying \? 'accent' : 'normal'/);
});
test('Cast book glyph plate transparent, row and delete retain target; AppIcon has no internal background',()=>{
  assert.match(line(c,"name: 'book-open'"),/\.width\(34\)\.height\(38\)[\s\S]*backgroundColor\(Color\.Transparent\)/);
  assert.match(line(c,"id('castDelete_'"),/tone: this.tv\(\).dark \? 'danger' : 'normal'[\s\S]*\.width\(44\)\.height\(44\)\.backgroundColor\(this.tv\(\).dark \? Color.Transparent : this.tv\(\).surface\)/);
  assert.doesNotMatch(src('components/AppIcon.ets'),/\.backgroundColor\(/);
});
