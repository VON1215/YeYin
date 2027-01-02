import { simplifiedUiText } from './ui-contract-source.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import {stripTypeScriptTypes} from 'node:module';
import {listeningRoleRows,listeningVoiceRows,isListeningCustomVoice,listeningVoiceFeature} from '../entry/src/main/ets/service/ListeningRows.ts';
const panel=readFileSync(new URL('../entry/src/main/ets/components/ListeningPanel.ets',import.meta.url),'utf8');
const roles=[{name:'旁白',voice:'local:original-a',speed:1,gender:'',age:''},{name:'原创人物',voice:'system:original-b',speed:1.2,gender:'女',age:'青年'}];
const catalog=[{id:'local:original-a',name:'原创测试音色甲',description:'沉稳自然，适合长篇叙事与旁白，普通话清晰。',provider:'local',group:'本地离线'},{id:'system:original-b',name:'原创测试音色乙',description:'明亮清晰，温柔叙事。',provider:'system',group:'系统离线'}];
function methods(start,end){const a=panel.indexOf('  private '+start);assert.ok(a>=0);const b=panel.indexOf('  private '+end,a+1);assert.ok(b>a);return panel.slice(a,b);}
function harness(){
 const context={appUiText:simplifiedUiText,listeningRoleRows,listeningVoiceRows,isListeningCustomVoice,listeningVoiceFeature};
 const source='class Panel {'+methods('publishCatalogVoices(','async load(')+methods('voiceName(','loadDraft(')+'} globalThis.page=new Panel();';
 vm.runInNewContext(stripTypeScriptTypes(source),context);const page=context.page;
 Object.assign(page,{cast:{roles},voices:[],voiceCatalogPending:true,voiceCatalogPartial:false,voiceQuery:'',roleSource:{rows:[],replace(rows){this.rows=rows;}},voiceSourceRows:{rows:[],replace(rows){this.rows=rows;}}});
 return page;
}
test('late catalogue publication refreshes actual role source name and characteristics',()=>{
 const page=harness();page.publishCatalogVoices([]);const before=page.roleSource.rows.map(row=>row.key);assert.equal(page.voiceName(roles[0].voice),'音色正在更新');
 page.publishCatalogVoices(catalog);const after=page.roleSource.rows.map(row=>row.key);
 assert.notEqual(before[1],after[1]);assert.notEqual(before[2],after[2]);assert.equal(page.voiceName(roles[0].voice),catalog[0].name);assert.equal(page.roleVoiceFeature(roles[0].voice),catalog[0].description);
 assert.equal(page.roleSource.rows[1].value,roles[0]);assert.equal(page.roleSource.rows[2].value,roles[1]);
});
test('only roles whose catalogue text changed receive a new lazy key',()=>{
 const first=listeningRoleRows(roles,catalog),second=listeningRoleRows(roles,[{...catalog[0],description:'新特点：清晰播音，语气舒缓。'},catalog[1]]);
 assert.notEqual(first[1].key,second[1].key);assert.equal(first[2].key,second[2].key);assert.equal(first[0].key,second[0].key);assert.equal(first.at(-1).key,second.at(-1).key);
 assert.deepEqual(first.map(row=>row.key),listeningRoleRows(roles,catalog.map(voice=>({...voice}))).map(row=>row.key));
});
test('unknown, empty and custom characteristics have readable fallbacks without altering role bindings',()=>{
 const page=harness();page.publishCatalogVoices([{...catalog[0],description:'   ',provider:'openai',group:'自定义'}]);assert.equal(page.roleVoiceFeature(roles[0].voice),'自定义音色 · 暂无特点描述');assert.equal(page.roleVoiceFeature('missing'),'暂无特点描述');
 assert.equal(roles[0].voice,'local:original-a');assert.equal(roles[1].speed,1.2);
});
test('unassigned roles explain the actual match failure, character traits remain separate from voice descriptions and refresh rows',()=>{
 const page=harness();page.publishCatalogVoices(catalog);
 const role={name:'原创角色',voice:'',speed:1,gender:'女',age:'青年',traits:['温柔'],voiceMatchReason:'no-match'};
 assert.equal(page.roleVoiceFeature('',role),'角色：温柔 · 无符合角色条件的音色');
 assert.equal(page.roleVoiceFeature('',{...role,traits:[],voiceMatchReason:'no-online'}),'暂无可用在线音色');
 assert.equal(page.roleVoiceFeature('',{...role,traits:[],voiceMatchReason:'catalog'}),'音色信息未完整');
 assert.equal(page.roleVoiceFeature(catalog[0].id,role),catalog[0].description);
 assert.notEqual(listeningRoleRows([role])[1].key,listeningRoleRows([{...role,traits:['冷静']}])[1].key);
 assert.notEqual(listeningRoleRows([role])[1].key,listeningRoleRows([{...role,voiceMatchReason:'unavailable'}])[1].key);
});
test('only exact retired system default descriptions normalize; user characteristics remain unchanged',()=>{
 for(const description of ['官方内置 · 离线可用','官方内置 · 首次使用自动下载'])assert.equal(listeningVoiceFeature({...catalog[1],description}),'系统离线');
 assert.equal(listeningVoiceFeature({...catalog[1],description:'清晰、轻柔，适合原创故事。'}),'清晰、轻柔，适合原创故事。');
 assert.equal(listeningVoiceFeature({...catalog[0],description:'官方内置 · 离线可用'}),'官方内置 · 离线可用');
});
test('heading leads role name and centers two remaining regions; detail leads feature while centering speed and audition',()=>{
 const start=panel.indexOf('@Builder roleRow('),end=panel.indexOf('@Builder listView(',start);const row=panel.slice(start,end);
 assert.match(row,/id\('roleName_'[\s\S]*?TextAlign.Start[\s\S]*?id\('roleVoiceName_'[\s\S]*?TextAlign.Center[\s\S]*?id\('roleDemographics_'[\s\S]*?TextAlign.Center[\s\S]*?id\('roleHeading_'/);
 assert.match(row,/id\('roleVoiceFeature_'[\s\S]*?\.layoutWeight\(1\)[\s\S]*?id\('roleSpeedMeta_'[\s\S]*?this\.previewButton\(role\.voice, role\.speed[\s\S]*?id\('roleVoiceActions_'.*alignItems\(VerticalAlign.Center\)/);
 const feature=row.slice(row.indexOf('Text(this.roleVoiceFeature'),row.indexOf('Row({ space: 2 })',row.indexOf('Text(this.roleVoiceFeature')));
 assert.doesNotMatch(feature,/maxLines|textOverflow|\.width\(\d/);
 assert.match(feature,/textAlign\(TextAlign.Start\)\.layoutWeight\(1\)/);
 assert.match(row,/this\.startEdit\(role.name, false\)/);assert.equal((row.match(/\.onClick\(/g)||[]).length,2);assert.match(row,/\.backgroundColor\(this\.roleCardSurface\(\)\)/);
 assert.doesNotMatch(panel,/voiceById/);
});
test('two-row cards size from heading, distinct compact audition and vertical padding; long descriptions may grow',()=>{
 const row=panel.slice(panel.indexOf('@Builder roleRow('),panel.indexOf('@Builder listView('));
 assert.match(row,/id\('roleHeading_' \+ index\)\.width\('100%'\)\.constraintSize\(\{ minHeight: 20 \}\)/);
 assert.match(row,/id\('roleRow_' \+ index\)\.width\('100%'\)\.alignItems\(VerticalAlign.Center\)/);
 assert.match(row,/padding\(\{ left: 10, right: 8, top: 5, bottom: 5 \}\)/);
 assert.doesNotMatch(row,/\.height\((76|44)\)|maxHeight/);
 const preview=panel.slice(panel.indexOf('@Builder previewButton('),panel.indexOf('@Builder roleRow('));
 assert.match(preview,/\.width\(44\)\s*\.height\(compact \? 24 : 44\)/);assert.match(preview,/\.responseRegion\(\{ x: 0, y: 0, width: 44, height: compact \? 24 : 44 \}\)/);
});

test('role demographics display one honest unknown placeholder or a known value plus unknown counterpart',()=>{
 const match=panel.match(/  private roleDemographicsText\(role: Role\): string \{[\s\S]*?\n  \}/);
 assert.ok(match,'display-only demographics helper must exist');
 const context={appUiText:simplifiedUiText};vm.runInNewContext(stripTypeScriptTypes('class Panel {'+match[0]+'} globalThis.page=new Panel();'),context);
 for(const [gender,age,expected] of [['未知','未知','未知'],['','','未知'],['女','青年','女 青年'],['女','','女 未知'],['未知','青年','未知 青年']]){
  const role={gender,age};assert.equal(context.page.roleDemographicsText(role),expected);assert.deepEqual(role,{gender,age});
 }
 assert.match(panel,/Text\(this.roleDemographicsText\(role\)\)\s*\.id\('roleDemographics_'/);
});test('both role name and feature start at the shared parent edge with no text measurement state or per-card offset',()=>{
 const row=panel.slice(panel.indexOf('@Builder roleRow('),panel.indexOf('@Builder listView('));
 assert.match(row,/id\('roleName_'[\s\S]*?TextAlign.Start[\s\S]*?layoutWeight\(2\)\.justifyContent\(FlexAlign.Start\)/);
 assert.match(row,/id\('roleVoiceFeature_'[\s\S]*?textAlign\(TextAlign.Start\)\.layoutWeight\(1\)/);
 // The only permitted layout observer belongs to the outer card and reads
 // its height solely for the separately built native swipe action button.
 // No text child is measured and no horizontal position is adjusted.
 const actionHeightObserver=/\.onAreaChange\(\(_:\s*Area, area:\s*Area\) => this\.captureRoleSwipeHeight\(role\.name, Number\(area\.height\)\)\)/g;
 assert.equal((row.match(actionHeightObserver)||[]).length,1);
 assert.match(row,/\.id\('roleRow_' \+ index\)[\s\S]*?\.onAreaChange\(\(_:\s*Area, area:\s*Area\) => this\.captureRoleSwipeHeight\(role\.name, Number\(area\.height\)\)\)/);
 const textLayout=row.replace(actionHeightObserver,'');
 assert.doesNotMatch(textLayout,/onAreaChange|roleLeadingOffset|\.offset\(|\.translate\(/);
 assert.doesNotMatch(panel,/roleLeadingOffsets/);
});
