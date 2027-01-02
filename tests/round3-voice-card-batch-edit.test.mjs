import { readUiContractSource } from './ui-contract-source.mjs';
import test from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs';import vm from 'node:vm';import {stripTypeScriptTypes} from 'node:module';import {moveItemAt} from '../entry/src/main/ets/service/VoiceManagement.ts';
const manager=readUiContractSource('entry/src/main/ets/pages/VoiceManager.ets','utf8');
const row=manager.slice(manager.indexOf('@Builder voiceCard('),manager.indexOf('@Builder voiceDeleteAction('));
test('batch full row owns selection but leaves native ancestor List pan in the response chain',()=>{
 assert.doesNotMatch(row,/HitTestMode\.Block|HitTestMode\.BLOCK_HIERARCHY/);
 assert.match(row,/onClick\(this\.batch && !this\.sorting \? \(\) => this\.toggleBatchVoice\(voice\.id\) : undefined\)/);
 const checkbox=row.split('\n').find(x=>x.includes('Checkbox({ name: voice.id }'));
 assert.doesNotMatch(checkbox,/\.onChange\(/);
 assert.match(checkbox,/\.hitTestBehavior\(HitTestMode\.None\)/);
 assert.match(row,/voiceName_[^\n]*\.onClick\(isLegacyHttpVoice\(voice\) && !this\.batch && !this\.sorting && !this\.httpConsentBusy \? \(\) => this\.edit\(this\.cardVoice\(voice\)\) : undefined\)/);
 assert.match(row,/voiceSubtitle_[^\n]*\.onClick\(isLegacyHttpVoice\(voice\) && !this\.batch && !this\.sorting && !this\.httpConsentBusy \? \(\) => this\.edit\(this\.cardVoice\(voice\)\) : undefined\)/);
 assert.match(row,/\.onClick\(!isLegacyHttpVoice\(voice\) && !this\.batch && !this\.sorting \? \(\) => this\.edit\(voice\) : undefined\)/);
 const removal=manager.slice(manager.indexOf('List({ space: 6 })'),manager.indexOf(".id('voiceRemovalList')"));
 assert.doesNotMatch(removal,/HitTestMode\.Block|HitTestMode\.BLOCK_HIERARCHY/);
 assert.match(removal,/Checkbox\([\s\S]*?\.hitTestBehavior\(HitTestMode\.None\)/);
 assert.match(manager,/private toggleBatchVoice\(id: string\): void \{\s*if \(!this\.batch \|\| this\.sorting \|\| this\.batchBusy\) \{ return; \}/);
});
test('changing same-id metadata changes only its render key before native row notification',()=>{
 const code=readUiContractSource('entry/src/main/ets/service/VoiceListSource.ets','utf8').replace(/^import .*;\r?\n/gm,'').replace(/^export /gm,'');
 const source=vm.runInNewContext(stripTypeScriptTypes(code+'\nnew VoiceListSource();'),{moveItemAt});
 const a={id:'one',description:'a'},b={id:'two',description:'b'};
 source.replace([a,b]);const before=[source.renderKey(a.id),source.renderKey(b.id)];const events=[];
 source.registerDataChangeListener({onDataChange(i){events.push([i,source.renderKey(source.getData(i).id)]);}});
 source.reconcile([{...a,description:'edited'},b],v=>v.id,(a,b)=>a.description===b.description);
 assert.notEqual(source.renderKey(a.id),before[0]);assert.equal(source.renderKey(b.id),before[1]);assert.deepEqual(events,[[0,source.renderKey(a.id)]]);
 assert.match(manager,/\(voice: Voice\) => this\.source\.renderKey\(voice\.id\)/);
});
test('actual batch toggle and filtered select-all are identity based, including equal counts and hidden selections',()=>{
 const from=manager.indexOf('  private allVisibleVoicesSelected()'),to=manager.indexOf('  private async bulk(',from);
 const V=vm.runInNewContext(stripTypeScriptTypes('class V{'+manager.slice(from,to)+'};V'));
 const v=Object.assign(new V(),{batch:true,sorting:false,batchBusy:false,selected:['hidden'],filtered:()=>[{id:'a'}]});
 assert.equal(v.allVisibleVoicesSelected(),false);v.toggleAllVisibleVoices();assert.equal(v.selected.join(','),'hidden,a');assert.equal(v.allVisibleVoicesSelected(),true);v.toggleAllVisibleVoices();assert.equal(v.selected.join(','),'hidden');
 v.toggleBatchVoice('a');assert.equal(v.selected.join(','),'hidden,a');v.toggleBatchVoice('a');assert.equal(v.selected.join(','),'hidden');v.batchBusy=true;v.toggleAllVisibleVoices();v.toggleBatchVoice('a');assert.equal(v.selected.join(','),'hidden');
 assert.match(manager,/id\('voiceSelectAll'\)[\s\S]*?accessibilityText\(this\.allVisibleVoicesSelected\(\) \? '取消全选' : '全选'\)[\s\S]*?enabled\(!this\.batchBusy && this\.filtered\(\)\.length > 0\)/);
});
