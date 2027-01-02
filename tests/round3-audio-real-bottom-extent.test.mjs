import test from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs';import vm from 'node:vm';import {stripTypeScriptTypes} from 'node:module';
const read=p=>fs.readFileSync('entry/src/main/ets/pages/'+p+'.ets','utf8');
for(const page of ['Listening','VoiceManager'])test(page+' extends to the measured bottom and keeps controls outside the gesture area',async()=>{
 const src=read(page);
 assert.match(src,/@State navigationInset: number = -1/);
 assert.match(src,/this.pageShown = true; this.updateNavigationInset\(\)/);
 assert.match(src,/WindowStyle.settled\(\).then\(\(\)=>\{if\(this.pageShown\)\{this.updateNavigationInset\(\);\}\}\)/);
 if(page==='VoiceManager'){
   assert.match(src,/\.height\(this.navigationInset >= 0 \? LayoutPolicy.matchParent : '100%'\)/);
   assert.match(src,/\.ignoreLayoutSafeArea\(this.navigationInset >= 0 \? \[LayoutSafeAreaType.SYSTEM\] : \[\], this.navigationInset >= 0 \? \[LayoutSafeAreaEdge.BOTTOM\] : \[\]\)/);
 }else{
 assert.match(src,/\.height\(WindowStyle.fullWindowLayout\(\) \? '100%' : \(this.navigationInset >= 0 \? LayoutPolicy.matchParent : '100%'\)\)/);
 assert.match(src,/\.ignoreLayoutSafeArea\(!WindowStyle.fullWindowLayout\(\) && this.navigationInset >= 0 \? \[LayoutSafeAreaType.SYSTEM\] : \[\], !WindowStyle.fullWindowLayout\(\) && this.navigationInset >= 0 \? \[LayoutSafeAreaEdge.BOTTOM\] : \[\]\)/);
 }
 assert.match(src,/\.backgroundColor\(this.tv\(\).bg\)\s*\.background\(this.tv\(\).bg, \{ ignoresLayoutSafeAreaEdges: \[LayoutSafeAreaEdge.TOP, LayoutSafeAreaEdge.BOTTOM\] \}\)/);
 if(page==='VoiceManager'){
   assert.match(src,/\.padding\(\{ top: \(WindowStyle.fullWindowLayout\(\) \? this.getUIContext\(\).px2vp\(WindowStyle.cachedStatusTopInset\(\)\) : 0\), bottom: this.consentMessage \? this.bottomInset\(\) : 0 \}\)/);
   assert.match(src,/\.id\('voiceCardsList'\)[^\n]*\.layoutWeight\(1\)[^\n]*\.padding\(\{ left: VOICE_PAGE_GUTTER, right: VOICE_PAGE_GUTTER \}\)\s*\.contentEndOffset\(24 \+ this.bottomInset\(\)\)/);
   assert.doesNotMatch(src,/\.height\(this.bottomInset\(\)\)/,'the scrolling list owns its bottom offset');
 }else{
   assert.equal((src.match(/\.padding\(\{ top: \(WindowStyle.fullWindowLayout\(\) \? this.getUIContext\(\).px2vp\(WindowStyle.cachedStatusTopInset\(\)\) : 0\), bottom: this.bottomInset\(\) \}\)/g)||[]).length,1);
   assert.match(src,/\.height\(this.bottomInset\(\)\)\.backgroundColor\(this.tv\(\).bg\)/);
 }
 let inset=-1;const a=src.indexOf('private bottomInset()'),b=src.indexOf('private sheetStyle(',a);const context={WindowStyle:{cachedStatusBottomInset:()=>inset,settled:()=>Promise.resolve()}};
 vm.runInNewContext(stripTypeScriptTypes('class Q{'+src.slice(a,b)+'};globalThis.q=new Q();'),context);const q=context.q;Object.assign(q,{navigationInset:-1,pageShown:true,getUIContext:()=>({px2vp:n=>n/3})});q.updateNavigationInset();assert.equal(q.bottomInset(),0);assert.equal(q.navigationInset,-1);
 inset=84;await q.refreshNavigationInset();assert.equal(q.bottomInset(),28);q.pageShown=false;inset=90;await q.refreshNavigationInset();assert.equal(q.bottomInset(),28);
});
test('VoiceManager compacts name/description spacing and total card without shrinking action cells or truncating description',()=>{
 const src=read('VoiceManager');const section=src.slice(src.indexOf('@Builder voiceCard('),src.indexOf('@Builder voiceDeleteAction('));
 assert.match(section,/Text\(this.cardVoice\(voice\).name\)[^\n]*\.maxLines\(2\)[^\n]*\.lineHeight\(20\)/);assert.match(section,/\.layoutWeight\(1\)\.constraintSize\(\{ minHeight: 44 \}\)\.justifyContent\(FlexAlign.Center\)/);
 assert.match(section,/Text\(voiceSubtitle\(this.cardVoice\(voice\), \(source: string\): string => appUiText\(source, this.appUiLanguage\)\)\).id\('voiceSubtitle_' \+ voice.id\)\.fontSize\(12\)[^\n]*\.lineHeight\(17\)/);
 assert.doesNotMatch(section.split('\n').find(l=>l.includes('Text(voiceSubtitle(this.cardVoice(voice),')),/maxLines|Ellipsis|\.height\(/);
 assert.match(section,/\.padding\(\{ left: 4, right: 4, top: 2, bottom: 2 \}\)\.width\('100%'\)\.alignItems\(VerticalAlign.Center\)/);assert.doesNotMatch(section,/minHeight: 60/);
 for(const id of ['voiceSettings_','voicePreview_'])assert.match(section,new RegExp("id\\('"+id+"'[^\\n]*\\.width\\(44\\)\\.height\\(44\\)"));
 assert.match(section,/id\('voiceEnabled_'[^\n]*responseRegion\(\{ x: -6, y: -12, width: 44, height: 44 \}\)/);
});
