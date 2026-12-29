import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { stripTypeScriptTypes } from 'node:module';
const src=fs.readFileSync(new URL('../entry/src/main/ets/components/ListeningPanel.ets',import.meta.url),'utf8');
const reader=fs.readFileSync(new URL('../entry/src/main/ets/pages/Reader.ets',import.meta.url),'utf8');
function method(name){const a=src.indexOf('  private '+name+'(');assert.ok(a>=0,name);const re=/\n  (?:private |@Builder |build\()/g;re.lastIndex=a+4;return src.slice(a,re.exec(src).index);}
function fixture(){
 const ctx={};vm.runInNewContext(stripTypeScriptTypes('class Panel{'+['roleIndexByIdentity','loadDraft','startEdit','openVoiceFromEditor','goBack','handleBack','closePanel'].map(method).join('\n')+'}\nglobalThis.Panel=Panel;'),ctx);
 const p=new ctx.Panel();
 Object.assign(p,{view:'list',cast:{roles:[{name:'Narrator',voice:'v1',speed:1},{name:'A',voice:'v2',speed:1.1},{name:'B',voice:'v3',speed:1.2}]},refreshVoiceSources(){},stopPreviewIfNeeded(){},onColorPanel(){},finishRemoteSpeech(){},onClose(){this.closed=(this.closed||0)+1;}});
 return p;
}
test('recycled card resolves the clicked role identity and rapid taps cannot overwrite the draft',()=>{
 const p=fixture();p.cast.roles=[p.cast.roles[0],p.cast.roles[2],p.cast.roles[1]];
 p.startEdit('B',false);assert.equal(p.view,'role');assert.equal(p.activeRole,1);assert.equal(p.draftRoleIdentity,'B');assert.equal(p.selectedVoice,'v3');
 p.startEdit('A',false);assert.equal(p.roleName,'B');assert.equal(p.activeRole,1);
 p.openVoiceFromEditor();assert.equal(p.view,'voice');assert.equal(p.handleBack(),true);assert.equal(p.view,'role');assert.equal(p.handleBack(),true);assert.equal(p.view,'list');assert.equal(p.handleBack(),false);assert.equal(p.closed,undefined);
});
test('missing or ambiguous card identity and busy/disposed state cannot open a stale editor',()=>{
 const p=fixture();p.startEdit('Missing',false);assert.equal(p.view,'list');p.cast.roles.push({...p.cast.roles[1]});
 p.startEdit('A',false);assert.equal(p.view,'list');p.savingRole=true;p.startEdit('B',false);assert.equal(p.view,'list');assert.equal(p.handleBack(),true);p.closePanel();assert.equal(p.closed,undefined);
 p.savingRole=false;p.disposed=true;p.startEdit('B',false);p.closePanel();assert.equal(p.view,'list');assert.equal(p.closed,undefined);
});
test('visible listening panel intercepts background taps without swallowing the exterior scrim',()=>{
 const a=reader.indexOf('@Builder listeningPanel(');assert.ok(a>=0);
 const body=reader.slice(a,reader.indexOf('@Builder',a+10));
 assert.match(body,/\.clip\(true\)[\s\S]*?\.hitTestBehavior\(HitTestMode\.BLOCK_HIERARCHY\)[\s\S]*?\.hitTestBehavior\(HitTestMode\.Transparent\)/);
 const row=src.slice(src.indexOf('@Builder roleRow('),src.indexOf('@Builder listView('));
 assert.equal((row.match(/\.onClick\(/g)||[]).length,2);assert.match(row,/startEdit\(role.name, false\)/);
 assert.match(src,/hitTestBehavior\(compact \? HitTestMode\.BLOCK_HIERARCHY : HitTestMode\.Default\)/);
});
test('compact audition hit region never extends above its own row into demographics; full picker keeps 44vp',()=>{
 const preview=src.slice(src.indexOf('@Builder previewButton('),src.indexOf('@Builder panelHeader('));
 const row=src.slice(src.indexOf('@Builder roleRow('),src.indexOf('@Builder listView('));
 assert.match(preview,/responseRegion\(\{ x: 0, y: 0, width: 44, height: compact \? 24 : 44 \}\)/);
 assert.match(preview,/\.height\(compact \? 24 : 44\)/);
 const heading=row.slice(row.indexOf("id('roleDemographics_"),row.indexOf("id('roleHeading_"));
 assert.match(heading,/HitTestMode\.BLOCK_HIERARCHY\)[\s\S]*?this.startEdit\(role.name, false\)/);
 assert.match(preview,/this.previewVoice\(voice, speed, owner\)/);
 assert.doesNotMatch(preview,/startEdit/);
});
