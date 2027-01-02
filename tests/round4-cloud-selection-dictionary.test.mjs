import test from 'node:test';
import assert from 'node:assert/strict';
import { cloudSelectionBindingInput, cloudSelectionInput, parseCloudSelectionEntry, cloudSelectionPrompt, CLOUD_SELECTION_MAX } from '../entry/src/main/ets/model/CloudSelectionDictionary.ts';
test('only exact selected text and bounded input, never book metadata or silent truncation',()=>{
 assert.equal(cloudSelectionInput('  sample  '),'  sample  ');
 assert.equal(cloudSelectionInput('   '),'');
 for(const p of ['。','…，！','?!','  ——  ','🟢'])assert.equal(cloudSelectionInput(p),'');
 assert.equal(cloudSelectionInput('中文。'),'中文。');
 assert.equal(cloudSelectionInput('a'.repeat(CLOUD_SELECTION_MAX+1)),'');
});
test('automatic cloud selection binding changes with profile, provider, model and exact endpoint; separates old manual translation',()=>{
 const base=cloudSelectionBindingInput('id','provider','model','https://fixture.test/v1/chat/completions');
 assert.match(base,/selection-cloud-v1/);
 for(const args of [['other','provider','model','https://fixture.test/v1/chat/completions'],['id','different','model','https://fixture.test/v1/chat/completions'],['id','provider','different','https://fixture.test/v1/chat/completions'],['id','provider','model','https://fixture.test/v2/chat/completions']])assert.notEqual(base,cloudSelectionBindingInput(...args));
 assert.doesNotMatch(base,/apiKey|Authorization/i);
});
test('validated structured model results cannot inject arbitrary UI or fake authoritative dictionary entries',()=>{
 const result=parseCloudSelectionEntry(JSON.stringify({definition:'简短释义',translation:'sample',pronunciation:'shì yì'}));
 assert.equal(result.definition,'简短释义');assert.equal(result.translation,'sample');assert.equal(result.pronunciation,'shì yì');
 for(const bad of ['no json','[]','{}',JSON.stringify({definition:1,translation:'sample',pronunciation:''}),JSON.stringify({definition:'x',translation:'',pronunciation:''}),JSON.stringify({definition:'x'.repeat(2001),translation:'ok',pronunciation:''})])assert.equal(parseCloudSelectionEntry(bad),undefined);
 assert.match(cloudSelectionPrompt('zh-Hans'),/JSON/);
});
