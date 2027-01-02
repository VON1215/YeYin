import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
import {stripTypeScriptTypes} from 'node:module';
import * as palette from '../entry/src/main/ets/model/ReaderTheme.ts';
import {appThemeFor,themeContrast,ensureThemeContrast} from '../entry/src/main/ets/model/AppTheme.ts';
const reader=readFileSync(new URL('../entry/src/main/ets/pages/Reader.ets',import.meta.url),'utf8');
const listening=readFileSync(new URL('../entry/src/main/ets/components/ListeningPanel.ets',import.meta.url),'utf8');
function method(src,name) { const a=src.indexOf('  private '+name+'('),b=src.indexOf('\n  private ',a+1);assert.ok(a>=0,name);return src.slice(a,b).split('\n  @Builder')[0].trim(); }
test('app dark masks every saved reader paper including legacy colors, texture and custom, and restores them exactly in light mode',()=>{
 assert.equal(palette.readerThemeForAppearance('paper',false),'paper');
 assert.equal(palette.readerThemeForAppearance('paper',true),'night');
 for(const key of [...palette.READER_PURE_THEMES,...palette.READER_TEXTURE_THEMES,'custom:#ffffff','custom:#123456']){assert.equal(palette.readerThemeForAppearance(key,true),'night');assert.equal(palette.readerThemeForAppearance(key,false),key==='night'?'paper':key);}
});
test('Reader reactive app change updates effective paper and ink together without saving or reflowing',()=>{
 const ctx={appThemeFor,ensureThemeContrast,...palette};
 const methods=['tv','readingTv','bg','themeColor','bodyFg','pageDark','hasTexture','hasImageBackground','contentBg','refreshReaderAppearance'];
 vm.createContext(ctx);vm.runInContext(stripTypeScriptTypes('class Reader{'+methods.map(n=>method(reader,n)).join('\n')+'};globalThis.Reader=Reader;'),ctx);
 const r=new ctx.Reader(); const windows=[];
 Object.assign(r,{theme:'paper',themeKey:'paper',appUiThemeKey:'app-ui-white',backgroundImageFile:'',applyWindowStyle:()=>windows.push([r.bg(),r.bodyFg(),r.pageDark()]),page:9});
 r.appUiThemeKey='app-ui-dark';r.refreshReaderAppearance();assert.equal(r.theme,'paper');assert.equal(r.themeKey,'night');assert.equal(r.page,9);assert.deepEqual(windows.at(-1),[palette.readerThemeColor('night'),palette.readerThemePalette('night').fg,true]);assert.ok(themeContrast(r.bodyFg(),r.bg())>=4.5);
 r.appUiThemeKey='app-ui-white';r.refreshReaderAppearance();assert.equal(r.theme,'paper');assert.equal(r.themeKey,'paper');assert.deepEqual(windows.at(-1),[palette.readerThemeColor('paper'),palette.readerThemePalette('paper').fg,false]);
 for(const key of ['white','green','texture-linen','custom:#fff','custom:#123456']){
 r.theme=key;r.appUiThemeKey='app-ui-dark';r.refreshReaderAppearance();assert.equal(r.theme,key);assert.equal(r.themeKey,'night');assert.equal(r.bg(),palette.readerThemeColor('night'));assert.equal(r.bodyFg(),palette.readerThemePalette('night').fg);assert.equal(r.hasTexture(),false);assert.equal(r.contentBg(),r.bg());
 r.appUiThemeKey='app-ui-white';r.refreshReaderAppearance();assert.equal(r.themeKey,key);assert.equal(r.bg(),palette.readerThemeColor(key));assert.equal(r.hasTexture(),key==='texture-linen');
 }
 r.backgroundImageFile='reader-bg-test.jpg';r.appUiThemeKey='app-ui-dark';r.refreshReaderAppearance();assert.equal(r.hasImageBackground(),false);assert.equal(r.bodyFg(),palette.readerThemePalette('night').fg);assert.equal(r.contentBg(),r.bg());assert.equal(r.pageDark(),true);assert.equal(r.backgroundImageFile,'reader-bg-test.jpg');
 r.appUiThemeKey='app-ui-white';r.refreshReaderAppearance();assert.equal(r.hasImageBackground(),true);assert.equal(r.bodyFg(),palette.READER_IMAGE_INK);assert.equal(r.contentBg(),'#00000000');assert.equal(r.backgroundImageFile,'reader-bg-test.jpg');
 assert.match(reader,/@StorageProp\('appUiResolvedThemeKey'\)\s*@Watch\('refreshReaderAppearance'\)/);assert.match(reader,/this\.themeKey = readerThemeForAppearance\(s\.theme, this\.tv\(\)\.dark\)/);assert.match(reader,/this\.themeKey = readerThemeForAppearance\(Library\.style\.theme, this\.tv\(\)\.dark\)/);assert.match(reader,/this\.themeKey = readerThemeForAppearance\(next, this\.tv\(\)\.dark\)/);
});
test('floating ListeningPanel host uses the reader surface; only the role list adopts gray and white layers; Player remains unchanged',()=>{
 const host=reader.slice(reader.indexOf('@Builder listeningPanel('),reader.indexOf('@Builder notePanel('));
 assert.match(host,/ListeningPanel\(\{\s*floatingCard: true,/);assert.match(host,/\.backgroundColor\(this\.surface\(\)\)\.borderRadius\(READER_FLOATING_SHEET_RADIUS\)/);
 const ctx={appThemeFor};vm.createContext(ctx);vm.runInContext(stripTypeScriptTypes('class P{'+['tv','panelSurface','nestedCardSurface','roleListSurface','roleCardSurface'].map(n=>method(listening,n)).join('\n')+'};globalThis.P=P;'),ctx);
 const p=new ctx.P();for(const key of ['app-ui-white','app-ui-dark']){p.themeKey=key;const t=appThemeFor(key);p.floatingCard=true;assert.equal(p.panelSurface(),t.surface);assert.equal(p.nestedCardSurface(),t.surfaceAlt);p.floatingCard=false;assert.equal(p.panelSurface(),t.dark?t.bg:t.surface);assert.equal(p.nestedCardSurface(),t.dark?t.surface:t.surfaceAlt);assert.equal(p.roleListSurface(),t.dark?t.surface:t.bg);assert.equal(p.roleCardSurface(),t.dark?t.surfaceAlt:t.surface);}
 assert.equal([...listening.matchAll(/\.backgroundColor\(this\.panelSurface\(\)\)/g)].length,5);assert.equal([...listening.matchAll(/\.backgroundColor\(this\.roleListSurface\(\)\)/g)].length,1);assert.doesNotMatch(listening,/\.backgroundColor\(this\.tv\(\)\.bg\)/);assert.match(listening.slice(listening.indexOf('@Builder aliasView()'),listening.indexOf('@Builder roleEditor()')),/\.backgroundColor\(this\.panelSurface\(\)\)/);
});

test('dark rich text presentation adjusts unreadable explicit ink without modifying book runs or speech highlights',async()=>{
 const epub=await import('../entry/src/main/ets/model/EpubRichText.ts');
 const ctx={...epub,ensureThemeContrast,speechHighlightBackground:color=>color};
 vm.createContext(ctx);vm.runInContext(stripTypeScriptTypes('class Reader{'+['blockTextColor','richSpans'].map(n=>method(reader,n)).join('\n')+'};globalThis.Reader=Reader;'),ctx);
 const r=new ctx.Reader(); const run=new epub.EpubRichRun();Object.assign(run,{start:2,end:4,color:'#000000',background:'#fefefe',fontScale:1,bold:true,href:'#anchor'});
 const block={rich:true,richColor:'#000000',text:'abcdef',start:0,end:6,richFontScale:1,richBold:false,richItalic:false,richUnderline:false,richStrike:false,runs:[run]};
 Object.assign(r,{themeKey:'night',pageFontSize:18,highlightColor:'#dce6c9',bg:()=>palette.readerThemeColor('night'),bodyFg:()=>palette.readerThemePalette('night').fg,richRunViews:runs=>runs,highlight:()=>true,highlightBegin:()=>4,highlightEnd:()=>6,highlightInk:()=> '#222222'});
 const spans=r.richSpans(block);assert.equal(spans.map(s=>s.text).join(''),block.text);assert.ok(themeContrast(r.blockTextColor(block),r.bg())>=4.5);assert.ok(themeContrast(spans[0].color,r.bg())>=4.5);assert.equal(spans[1].color,'#000000');assert.equal(spans[1].background,'#fefefe');assert.equal(spans[1].href,'#anchor');assert.equal(spans[2].color,'#222222');assert.equal(spans[2].background,'#dce6c9');assert.equal(run.color,'#000000');assert.equal(block.richColor,'#000000');
 r.themeKey='paper';assert.equal(r.richSpans(block)[0].color,'#000000');assert.equal(r.blockTextColor(block),'#000000');
});

test('global dark does not seed a custom editor with the temporary night color or overwrite an unchanged saved palette',async()=>{
 const {normalizeReaderHex}=await import('../entry/src/main/ets/model/HsvColorLayout.ts');
 const ctx={...palette,normalizeReaderHex};vm.createContext(ctx);
 vm.runInContext(stripTypeScriptTypes('class Reader{'+['openCustomBackground','applyCustomBackground'].map(n=>method(reader,n)).join('\n')+'};globalThis.Reader=Reader;'),ctx);
 const r=new ctx.Reader();let paints=[];Object.assign(r,{theme:'green',themeKey:'night',customBgColor:'#222823',clearImageBackground:()=>false,paintTheme:(theme,photo)=>paints.push([theme,photo]),requestReaderAppearance:mode=>assert.equal(mode,'light')});
 r.openCustomBackground();assert.equal(r.customBgColor,palette.readerThemeColor('green'));assert.equal(r.styleSection,4);
 r.applyCustomBackground(r.customBgColor);assert.deepEqual(paints,[]);assert.equal(r.theme,'green');
 r.applyCustomBackground('#abc');assert.deepEqual(paints,[['custom:#aabbcc',false]]);
});

test('reader swatches use one shared app appearance switch and preserve the saved light paper',async()=>{
 const calls=[];let clearedPhotos=0;const ctx={...palette,appThemeFor,AppAppearance:{async setMode(_ctx,mode){calls.push(mode);r.appUiThemeKey=mode==='dark'?'app-ui-dark':'app-ui-white';r.appAppearanceMode=mode;r.refreshReaderAppearance();}}};
 vm.createContext(ctx);vm.runInContext(stripTypeScriptTypes('class Reader{'+['tv','refreshReaderAppearance','themeSelected','customThemeSelected','hasImageBackground','chooseTheme','requestReaderAppearance'].map(n=>method(reader,n)).join('\n')+'\n};globalThis.Reader=Reader;'),ctx);
 const r=new ctx.Reader();Object.assign(r,{theme:'green',themeKey:'green',appUiThemeKey:'app-ui-white',appAppearanceMode:'system',appearanceRequestTarget:'',appearanceRequestId:0,appearanceSwitchTail:Promise.resolve(),themeSaveTail:Promise.resolve(),backgroundImageFile:'reader-bg-test.jpg',clearImageBackground:()=>{clearedPhotos++;r.backgroundImageFile='';return true},validTheme:()=>true,context:()=>({}),paintTheme(next){this.theme=next;this.themeKey=palette.readerThemeForAppearance(next,this.tv().dark)},applyWindowStyle(){},saveThemePreference(){},toast:assert.fail});
 r.chooseTheme('night');await new Promise(setImmediate);assert.deepEqual(calls,['dark']);assert.equal(r.theme,'green');assert.equal(r.themeKey,'night');assert.equal(r.themeSelected('night'),true);assert.equal(r.themeSelected('green'),false);assert.equal(r.backgroundImageFile,'reader-bg-test.jpg');assert.equal(clearedPhotos,0);
 r.chooseTheme('sand');await new Promise(setImmediate);assert.deepEqual(calls,['dark','light']);assert.equal(r.theme,'sand');assert.equal(r.themeKey,'sand');assert.equal(r.themeSelected('sand'),true);
 r.appAppearanceMode='system';r.chooseTheme('blue');await new Promise(setImmediate);assert.deepEqual(calls,['dark','light']);assert.equal(r.theme,'blue');assert.equal(r.themeKey,'blue');
 r.chooseTheme('night');r.chooseTheme('mint');await new Promise(setImmediate);assert.deepEqual(calls,['dark','light','dark','light']);assert.equal(r.theme,'mint');assert.equal(r.themeKey,'mint');
});
