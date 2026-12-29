import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import {stripTypeScriptTypes} from 'node:module';
const read=p=>fs.readFileSync(new URL('../entry/src/main/ets/'+p,import.meta.url),'utf8');
const ctx=vm.createContext({Date,setTimeout,clearTimeout});
const source=read('model/VoiceCatalogLoad.ts').replace(/^import .*;\r?\n/gm,'').replace(/^export /gm,'');
vm.runInContext(stripTypeScriptTypes(source)+';globalThis.choose=chooseVoiceCatalogSummary;globalThis.count=countCatalogVoices;',ctx);
const snapshot=(count,partial)=>({count,partial,capturedAt:Date.now()});
test('partial local 2 never masks known complete 47; actual displayed complete remains authoritative',()=>{assert.equal(ctx.choose(snapshot(2,true),snapshot(47,false)).count,47);assert.equal(ctx.choose(snapshot(2,false),snapshot(47,false)).count,2);assert.equal(ctx.choose(snapshot(47,true),snapshot(2,false)).count,47);assert.equal(ctx.choose(snapshot(47,true),snapshot(47,false)).partial,false);});
test('unique catalog IDs count visible loaded offline and remote entries without synthesis',()=>{const voices=[{id:'system:13'},{id:'system:21'},...Array.from({length:45},(_,i)=>({id:'plugin:'+i})),{id:'plugin:0'},{id:'hidden',hidden:true}];assert.equal(ctx.count(voices),47);});

test('newer complete snapshot replaces stale complete count, tie stays displayed and incomplete cannot replace exact',()=>{const old={count:47,partial:false,capturedAt:100};assert.equal(ctx.choose(old,{count:46,partial:false,capturedAt:101}).count,46);assert.equal(ctx.choose(old,{count:48,partial:false,capturedAt:100}).count,47);assert.equal(ctx.choose(old,{count:48,partial:true,capturedAt:102}).count,47);});