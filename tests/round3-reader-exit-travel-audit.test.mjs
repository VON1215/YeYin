import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
const read=p=>fs.readFileSync(new URL('../entry/src/main/ets/'+p,import.meta.url),'utf8').replace(/\r\n/g,'\n');
const reader=read('pages/Reader.ets'),motion=read('components/SettingsMotion.ets'),listen=read('components/ListeningPanel.ets'),comic=read('components/ComicFixedPageView.ets'),pdf=read('components/PdfFixedPageView.ets');
function between(s,a,b){const start=s.indexOf(a);assert.ok(start>=0,a);const end=s.indexOf(b,start+a.length);assert.ok(end>start,b);return s.slice(start,end);}
test('reader primary sheets use a conditional slot, one scrim and opacity-to-zero exit rather than a fixed-distance-only retreat',()=>{
 const slot=between(reader,'if (this.readerPrimaryPanelActive()) {\n          Column() {',"Blank().height(READER_FOOTER_CARD_GAP)");
 for(const fn of ['catalog()','stylePanel()','listeningPanel(this.listeningPanelGeneration)','morePanel()'])assert.ok(slot.includes('this.'+fn),fn);
 assert.equal((slot.match(/\.transition\(TransitionEffect.OPACITY.animation/g)||[]).length,4);
 assert.match(slot,/readerPrimaryPanelSlot[\s\S]*?\.transition\(toolbarRiseTransition\(\)\)/);
 const rise=between(motion,'export function toolbarRiseTransition()','export function menuRevealTransition()');
 assert.match(rise,/TransitionEffect.translate\(\{ y: READER_TOOLBAR_OFFSET \}\).combine\(TransitionEffect.OPACITY\)/);
 assert.match(reader,/if \(this.showSearch\) \{[\s\S]*?readerSearchScrim[\s\S]*?else if \(this.readerPrimaryPanelActive\(\)\) \{[\s\S]*?readerWindowScrim/);
});
test('persistent bottom and top controls fade to zero and lose hit-testing regardless of their fixed local bobbing distance',()=>{
 const top=between(reader,".id('readerTopToolbar')",'// Primary controls are sibling overlays');
 assert.match(top,/\.opacity\(this.controls \? 1 : 0\)/);assert.match(top,/\.enabled\(this.controls\).*HitTestMode.None/);
 const foot=between(reader,".id('readerBottomControls')",'if (this.speaking && !this.controls');
 assert.match(foot,/\.opacity\(this.controls \|\| this.readerPrimaryPanelActive\(\) \? 1 : 0\)/);
 assert.match(foot,/\.enabled\(this.controls \|\| this.readerPrimaryPanelActive\(\)\).*HitTestMode.None/);
 assert.match(foot,/readerBottomControlsFrame[\s\S]*?backgroundColor\(Color.Transparent\)/);
});
test('search and in-card transitions fade; editable sheets remain native rather than fixed translations',()=>{
 const search=between(reader,".id('readerSearchOverlay')",".id('readerChromeSafeFrame')");
 assert.match(search,/\.transition\(menuRevealTransition\(\)\)/); assert.match(between(motion,'export function menuRevealTransition()','export function menuBackdropTransition()'),/TransitionEffect.OPACITY.animation/);
 const section=between(motion,'export function settingsSectionTransition()','export function settingsDialogTransition()');
 assert.match(section,/TransitionEffect.OPACITY.animation/);
 for(const fn of ['voiceView()','roleEditor()','colorView()','listView()'])assert.match(listen,new RegExp('this\\.'+fn.replace(/[()]/g,'\\$&')+' [\\s\\S]{0,120}settingsSectionTransition'));
 for(const name of ['showReplace','showNote'])assert.match(reader,new RegExp('bindSheet\\(\\$\\$this\\.'+name+'[^\n]+mode: SheetMode.EMBEDDED'));
});
test('comic drag prompt is conditionally removed at reveal zero and transparent at its endpoint; comic and PDF bottom toolbars fade',()=>{
 assert.match(comic,/if\(this.nextTitle&&\(this.reveal>0\|\|this.switching\)\)/);
 assert.match(comic,/comicNextPrompt[\s\S]{0,400}opacity\(this.reveal\).translate/);
 assert.match(comic,/if\(!commit\)\{this.reveal=0;this.dragArmed=false;return;\}/);
 for(const src of [comic,pdf])assert.match(src,/\.position\(\{left:'2%',bottom:this.bottomInset\+8\}\).transition\(TransitionEffect.OPACITY\)/);
});
