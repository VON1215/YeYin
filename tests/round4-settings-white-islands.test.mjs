import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import {stripTypeScriptTypes} from 'node:module';
import {appThemeFor,APP_UI_THEME_KEY,APP_UI_DARK_THEME_KEY,themeContrast} from '../entry/src/main/ets/model/AppTheme.ts';
const read=name=>fs.readFileSync(new URL('../entry/src/main/ets/pages/'+name+'.ets',import.meta.url),'utf8');
test('the seven settings islands inherit the shared palette, canvas, and distinct card/field semantics',()=>{
 const names=['VoiceManager','Settings','About','AnalysisSettings','CastLibrary','WebDavSettings','DataStorage'];
 for(const name of names){
  const src=read(name);
  assert.match(src,/private tv\(\)[^\n]*\{ return appThemeFor\(this.themeKey\); \}/,name);
  assert.match(src,/backgroundColor\(this\.tv\(\)\.bg\)/,name);
  assert.match(src,/backgroundColor\(this\.tv\(\)\.surface\)/,name);
  assert.doesNotMatch(src,/backgroundColor\((?:Color\.White|['"]#(?:fff|ffffff)['"])\)/i,name);
 }
 for(const name of ['VoiceManager','AnalysisSettings','WebDavSettings']){
  const src=read(name);
  assert.match(src,/TextInput\([^\n]*backgroundColor\(this\.tv\(\)\.field\)/,name);
 }
 const voice=read('VoiceManager');assert.match(voice,/\.bindSheet\(\$\$this\.editVisible[^\n]*backgroundColor: this\.tv\(\)\.surface/);
 assert.match(voice,/\.bindSheet\(\$\$this\.removalVisible[^\n]*backgroundColor: this\.tv\(\)\.surface/);assert.match(voice,/WindowStyle.apply\('#00000000', t.statusInk, '#00000000', t.statusInk, true, t.bg, !open\)/);
});
test('appearance, language and shelf style cards use white outer surfaces in light mode without changing dark or selection signaling',()=>{
 const s=read('Settings');const a=s.indexOf('  private selectionCardSurface(');assert.ok(a>=0);const b=s.indexOf('\n  private ',a+4);const fn=s.slice(a,b).replace('  private ','');
 const ctx={};vm.runInNewContext(stripTypeScriptTypes('class P{'+fn+'};globalThis.P=P'),ctx);const p=new ctx.P();
 for(const key of [APP_UI_THEME_KEY,APP_UI_DARK_THEME_KEY]){const t=appThemeFor(key);p.tv=()=>t;assert.equal(p.selectionCardSurface(),t.dark?t.surfaceAlt:t.surface);assert.ok(themeContrast(t.text,p.selectionCardSurface())>=4.5);}
 assert.match(s,/this.shelfDraft === mode.id \? this.tv\(\).accentSoft : this.selectionCardSurface\(\)/);
 assert.match(s,/this.appearanceMode === mode \? this.tv\(\).surface : this.selectionCardSurface\(\)/);
 assert.match(s,/this.languageDraft === option.id \? this.tv\(\).surface : this.selectionCardSurface\(\)/);
 assert.match(s,/color: this.appearanceMode === mode \? this.tv\(\).accent : this.tv\(\).border/);
 assert.match(s,/color: this.languageDraft === option.id \? this.tv\(\).primary : this.tv\(\).border/);
});

test('plugin, pending catalog, and character archive card-only delete buttons use round white light mode controls and retain dark danger styling',()=>{
 for(const name of ['Settings','CastLibrary']){
  const s=read(name);const line=s.split('\n').find(x=>x.includes("name: 'trash-2'"));assert.ok(line,name);
  assert.match(line,/Button\(\{ type: ButtonType.Circle \}\)/);
  assert.match(line,/tone: this.tv\(\).dark \? 'danger' : 'normal'/);
  assert.match(line,/\.width\(44\)\.height\(44\)[^\n]*?\.backgroundColor\(this.tv\(\).dark \? Color.Transparent : this.tv\(\).surface\)/);assert.match(line,/\.border\(\{ width: this.tv\(\).dark \? 0 : 0.5, color: this.tv\(\).border \}\)/);
 }
  const pending=read('Settings').split('\n').find(x=>x.includes('this.removePendingVoiceCatalog(doc.source)'));assert.match(pending,/tone:this.tv\(\).dark \? 'danger' : 'normal'/);assert.match(pending,/\.width\(44\)\.height\(44\)[^\n]*?\.backgroundColor\(this.tv\(\).dark \? Color.Transparent : this.tv\(\).surface\)/);assert.match(pending,/\.border\(\{ width: this.tv\(\).dark \? 0 : 0.5, color: this.tv\(\).border \}\)/);
 assert.match(read('Settings'),/this.removePlugin\(record\)/);assert.match(read('CastLibrary'),/showDialog\(/);
});