import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import {stripTypeScriptTypes} from 'node:module';
const src=fs.readFileSync(new URL('../entry/src/main/ets/pages/VoiceManager.ets',import.meta.url),'utf8');
function method(name){let a=src.indexOf('  private '+name+'(');if(a<0)a=src.indexOf('  private async '+name+'(');assert.ok(a>=0,name);const r=/\n  (?:private |@Builder |build\()/g;r.lastIndex=a+4;return src.slice(a,r.exec(src).index).replace(/^  private /,'  ');}
test('ordinary voice cards use the native short leftward reveal and click-only deletion, with no static remove control',()=>{
 assert.match(src,/private scroller: ListScroller = new ListScroller\(\)/);
 assert.match(src,/if \(!this\.batch && !this\.sorting\) \{\s*ListItem\(\) \{ this\.voiceCard\(voice\) \}[\s\S]*?\.swipeAction\(\{ end: \(\) => \{ this\.voiceDeleteAction\(voice\); \}, edgeEffect: SwipeEdgeEffect\.Spring, onOffsetChange: \(offset: number\) => this\.trackVoiceSwipe\(voice\.id, offset\) \}\)[\s\S]*?\} else \{/);
 assert.doesNotMatch(src,/actionAreaDistance|onEnterActionArea|onExitActionArea|voiceSwipeArmedId|clearVoiceSwipeArm/);
 const card=src.slice(src.indexOf('@Builder voiceCard('),src.indexOf('@Builder voiceDeleteAction('));assert.doesNotMatch(card,/voiceRemove_|this\.remove\(/);for(const id of ['voiceSettings_','voiceEnabled_','voicePreview_','voiceReorder_'])assert.ok(card.includes(id));
 const action=src.slice(src.indexOf('@Builder voiceDeleteAction('),src.indexOf('  build() {'));assert.match(action,/Button\(\{ type: ButtonType.Circle \}\)[\s\S]*?AppIcon\(\{ name: 'trash-2', iconSize: 20, themeKey: this.themeKey \}\)[\s\S]*?id\('voiceRemove_' \+ voice\.id\)\.width\(44\)\.height\(44\)[\s\S]*?\.backgroundColor\(this.tv\(\).dark \? this.tv\(\).surfaceAlt : this.tv\(\).surface\)[\s\S]*?this\.requestSwipeRemove\(voice\.id\)/);
 assert.match(action,/\.width\(this.themeKey === APP_UI_THEME_KEY \? 72 : 64\)\.height\(this\.voiceSwipeHeight\(voice\.id\)\)\.clip\(true\)/);assert.doesNotMatch(action,/Button\('|\bText\(|dangerSoft|dangerText/);
});
test('swipe button resolves live voice and route to existing confirmation, blocked in unsafe modes',async()=>{
 const calls=[];const ctx={};vm.runInNewContext(stripTypeScriptTypes('class P{'+['canSwipeRemove','requestSwipeRemove'].map(method).join('\n')+'};globalThis.P=P;'),ctx);
 const current={id:'one',hidden:false};const p=Object.assign(new ctx.P(),{pageShown:true,voices:[current],scroller:{closeAllSwipeActions(){calls.push('close')}},async remove(v){calls.push(v)}});
 for(const flag of ['batch','sorting','catalogPending','catalogPartial','batchBusy','orderBusy','removing','httpConsentBusy']){p[flag]=true;assert.equal(p.canSwipeRemove(),false);await p.requestSwipeRemove('one');p[flag]=false;}
 await p.requestSwipeRemove('unknown');assert.deepEqual(calls,[]);await p.requestSwipeRemove('one');assert.deepEqual(calls,['close',current]);
 current.hidden=true;await p.requestSwipeRemove('one');assert.equal(calls.length,2);
 const remove=method('remove');assert.match(remove,/showDialog/);assert.match(remove,/if \(result\.index !== 1\) \{ return; \}/);assert.match(remove,/requestLocalModelRemoval\(voice\.model\)/);
});

test('native spring reveal uses measured row height and centers the round action',()=>{
 assert.match(src,/\.onAreaChange\(\(_old: Area, area: Area\) => this.measureVoiceSwipeHeight\(voice\.id, Number\(area.height\)\)\)/);

 const ctx={};vm.runInNewContext(stripTypeScriptTypes('class P{'+['voiceSwipeHeight','measureVoiceSwipeHeight'].map(method).join('\n')+'};globalThis.P=P;'),ctx);const p=Object.assign(new ctx.P(),{voiceSwipeHeights:new Map()});
 assert.equal(p.voiceSwipeHeight('a'),48);p.measureVoiceSwipeHeight('a',79);assert.equal(p.voiceSwipeHeight('a'),79);p.measureVoiceSwipeHeight('a',NaN);assert.equal(p.voiceSwipeHeight('a'),79);assert.equal(p.voiceSwipeHeight('b'),48);

});