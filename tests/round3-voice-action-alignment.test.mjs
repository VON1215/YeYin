import test from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs';
const source=fs.readFileSync('entry/src/main/ets/pages/VoiceManager.ets','utf8').replace(/\r\n/g,'\n'),panel=fs.readFileSync('entry/src/main/ets/components/ListeningPanel.ets','utf8').replace(/\r\n/g,'\n');
test('voice card uses native intrinsic row center for four 44vp actions and compact wrapping title/description',()=>{
 const section=source.slice(source.indexOf("Column({ space: 1 })",source.indexOf('List({ scroller: this.scroller, space: VOICE_CARD_GAP })')),source.indexOf('}.id(\'voiceRow_\''));
 assert.match(section,/Column\(\{ space: 1 \}\) \{[\s\S]*?Text\(this.cardVoice\(voice\).name\)[^\n]*\.maxLines\(2\)[^\n]*\.lineHeight\(20\)[\s\S]*?Text\(voiceSubtitle\(this.cardVoice\(voice\)\)\)[^\n]*\.lineHeight\(17\)[\s\S]*?\}\.layoutWeight\(1\)\.constraintSize\(\{ minHeight: 44 \}\)\.justifyContent\(FlexAlign.Center\)[^\n]*\.onClick\(/);
 const description=section.split('\n').find(l=>l.includes('Text(voiceSubtitle(this.cardVoice(voice)))'));assert.doesNotMatch(description,/maxLines|Ellipsis|\.height\(/);
 assert.match(section,/\}\.layoutWeight\(1\)[^\n]*\n\s*if \(!this.batch && !this.sorting\) \{\s*Row\(\{ space: 0 \}\)/);
 for(const id of ['voiceSettings_','voicePreview_','voiceRemove_'])assert.match(section,new RegExp("id\\('"+id+"'[^\\n]*\\.width\\(44\\)\\.height\\(44\\)[^\\n]*\\.onClick\\("));
 assert.match(section,/id\('voiceEnabled_'[^\n]*\.selectedColor\(this\.tv\(\)\.accent\)\.margin\(0\)\.width\(32\)\.height\(20\)\.responseRegion\(\{ x: -6, y: -12, width: 44, height: 44 \}\)\.onClick\(\(\) => \{ const current=this\.cardVoice\(voice\);this\.setEnabled\(current,!current\.enabled\); \}\) \}\.width\(44\)\.height\(44\)\.justifyContent\(FlexAlign\.Center\)\.alignItems\(VerticalAlign\.Center\)/);
 assert.match(section,/\.id\('voiceActions_' \+ voice.id\)\.alignItems\(VerticalAlign.Center\)/);
 assert.match(section,/\.padding\(\{ left: 4, right: 4, top: 2, bottom: 2 \}\)\.width\('100%'\)\.alignItems\(VerticalAlign.Center\)/);
 assert.doesNotMatch(section,/minHeight: (?:60|64|76)|VOICE_ACTION_TOP_INSET|\.translate\(|\.offset\(/);
});
test('role card uses full text width for compact leading name, centered voice/demographics and leading detail row and independent audition',()=>{
 const section=panel.slice(panel.indexOf('@Builder roleRow('),panel.indexOf('@Builder listView('));
 const heading=section.slice(section.indexOf("id('roleName_"),section.indexOf("id('roleHeading_"));
 const detail=section.slice(section.indexOf("id('roleHeading_"),section.indexOf("id('roleDetail_"));
 assert.match(section,/Column\(\{ space: 1 \}\)/);
 assert.match(heading,/id\('roleName_'[\s\S]*?textAlign\(TextAlign.Start\)[\s\S]*?minWidth: 44[\s\S]*?layoutWeight\(2\)\.justifyContent\(FlexAlign.Start\)/);
 assert.match(heading,/id\('roleVoiceName_'[\s\S]*?textAlign\(TextAlign.Center\)\.layoutWeight\(5\)/);
 assert.match(heading,/id\('roleDemographics_'[\s\S]*?textAlign\(TextAlign.Center\)\.layoutWeight\(2\)/);
 assert.doesNotMatch(heading,/\.maxLines|Ellipsis|\.width\(66\)/);
 assert.match(detail,/id\('roleVoiceFeature_'[\s\S]*?lineHeight\(17\)\.textAlign\(TextAlign.Start\)\.layoutWeight\(1\)[\s\S]*?id\('roleSpeedMeta_'[\s\S]*?\.width\(38\)\.textAlign\(TextAlign.Center\)[\s\S]*?this.previewButton\(role.voice, role.speed, 'role:' \+ role.name, true\)/);
 assert.doesNotMatch(detail,/roleDemographics_/);
 assert.match(section,/\.id\('roleDetail_'[^\n]*\.width\('100%'\)[^\n]*alignItems\(VerticalAlign.Center\)[^\n]*\n\s*\}\.layoutWeight\(1\)\.justifyContent\(FlexAlign.Center\)\.alignItems\(HorizontalAlign.Start\)\n/);
 assert.match(section,/id\('roleRow_' \+ index\)\.width\('100%'\)\.alignItems\(VerticalAlign.Center\)/);
 assert.doesNotMatch(section,/minHeight: 76|\.height\(76\)|\.clip\(true\)/);
});
test('compact role audition excludes the heading; demographics and outer card share the same edit identity',()=>{
 const role=panel.slice(panel.indexOf('@Builder roleRow('),panel.indexOf('@Builder listView('));
 const preview=panel.slice(panel.indexOf('@Builder previewButton('),panel.indexOf('@Builder panelHeader('));
 assert.match(preview,/compact: boolean/);
 assert.match(preview,/\.width\(44\)\s*\.height\(compact \? 24 : 44\)/);
 assert.match(preview,/\.responseRegion\(\{ x: 0, y: 0, width: 44, height: compact \? 24 : 44 \}\)/);
 assert.doesNotMatch(role,/roleHeaderReserved_/);
 const heading=role.slice(role.indexOf("id('roleName_"),role.indexOf("id('roleHeading_"));
 assert.match(heading,/roleName_[\s\S]*?minWidth: 44[\s\S]*?layoutWeight\(2\)\.justifyContent\(FlexAlign.Start\)/);
 assert.match(heading,/roleVoiceName_[\s\S]*?layoutWeight\(5\)/);
 assert.match(heading,/onClick\(\(\) => this.startEdit\(role.name, false\)\)/);assert.match(role,/\.onClick\(\(\) => this.startEdit\(role.name, false\)\)/);
 assert.match(preview,/hitTestBehavior\(compact \? HitTestMode.BLOCK_HIERARCHY : HitTestMode.Default\)/);
 const demographics=heading.slice(heading.indexOf("id('roleDemographics_"));
 assert.match(demographics,/minWidth: 44[\s\S]*?layoutWeight\(2\)\.hitTestBehavior\(HitTestMode.BLOCK_HIERARCHY\)/);
 assert.match(demographics,/onClick\(\(\) => this.startEdit\(role.name, false\)\)/);
 assert.match(role,/this\.previewButton\(role.voice, role.speed, 'role:' \+ role.name, true\)/);
 assert.match(panel,/this\.previewButton\(voice.id, this.roleSpeed, 'picker:' \+ voice.id, false\)/);
 assert.doesNotMatch(role,/\.clip\(true\)/);
 // Geometry model at base viewport and with wrapping. The target extends only
 // upward into display-only demographics; symmetric minimum 44vp zones protect edit targets.
 for(const width of [200,240,280,320]){const side=Math.max(44,(width-8)*2/9);const voice=width-8-2*side;assert.ok(voice>0);assert.equal(side+4+voice/2,width/2);assert.ok(side>=44);}
 const padding=5,gap=1,visibleHeight=24,hitHeight=44;
 for(const heading of [20,40,80])for(const detail of [24,48,120]){
  const height=padding+heading+gap+detail+padding;
  const buttonTop=padding+heading+gap+(detail-visibleHeight)/2;
  const touchTop=buttonTop-(hitHeight-visibleHeight);
  assert.ok(touchTop>=padding && touchTop+hitHeight<=height-padding);
  const headingCenter=padding+heading/2,detailCenter=padding+heading+gap+detail/2;
  assert.equal(buttonTop+visibleHeight/2,detailCenter);
  if(heading===20&&detail===24){assert.equal(height,55);assert.equal(detailCenter-headingCenter,23);}
 }
});
