import {test} from 'node:test';import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';import {stripTypeScriptTypes} from 'node:module';import vm from 'node:vm';
import {parseReadingBackup} from '../entry/src/main/ets/model/ReadingBackup.ts';import {parseProgressSync} from '../entry/src/main/ets/model/ProgressSync.ts';
const M=vm.createContext({parseReadingBackup,parseProgressSync});const read=p=>readFileSync(new URL('../entry/src/main/ets/model/'+p,import.meta.url),'utf8').replace(/^import[\s\S]*?;\s*/gm,'').replace(/export /g,'');
vm.runInContext(stripTypeScriptTypes(read('ReadingDataArchive.ts')+'\n'+read('ReadingDataTocV3.ts'))+';globalThis.T={parseTocDataV3,mergeTocDataV3,canonicalTocDataV3,tocDataMatchesGroups};',M);
const T=M.T,A='a'.repeat(64),B='b'.repeat(64),W='11111111-1111-4111-8111-111111111111',W2='22222222-2222-4222-8222-222222222222';
const r=(id=A,parserVersion=5,tocVersion=6,collapsed=['toc_2'],counter=1,writer=W,time=100)=>({bookId:id,parserVersion,tocVersion,collapsed,revision:{writer,counter,time}});
const a=records=>({format:'yueting-toc-data',version:3,records});const p=v=>T.parseTocDataV3(JSON.stringify(v));const j=v=>JSON.parse(JSON.stringify(v));
test('canonical TOC exact SHA/epoch/set and explicit empty; no path/anchor/cache or unknown keys',()=>{
 const v=p(a([r(B,5,6,['toc_10','toc_2']),r(A,5,6,[])]));assert.deepEqual(j(v.records.map(x=>[x.bookId,x.collapsed])),[[A,[]],[B,['toc_2','toc_10']]]);
 for(const row of [{...r(),bookId:'file:///private'}, {...r(),tocVersion:0}, {...r(),parserVersion:0}, {...r(),collapsed:['toc_01']},{...r(),collapsed:['toc_2','toc_2']},{...r(),collapsed:['toc_abc']},{...r(),chapter:2},{...r(),cache:'local'}, {...r(),collapsed:['toc_1000000']}]) assert.throws(()=>p(a([row])),/invalid/i);
 assert.throws(()=>p(a([r(),r()])),/invalid/i);assert.throws(()=>p({...a([]),unknown:true}),/invalid/i);
});
test('actual newer empty set wins, omission never resets, exact distinct parser/TOC epochs retained, ties deterministic/conflict',()=>{
 const older=a([r(A,5,6),r(A,5,7,['toc_3'])]);const newer=a([r(A,5,6,[],2,W,101),r(A,6,6,['toc_4'])]);const result=T.mergeTocDataV3(older,newer);assert.equal(result.records.length,3);assert.equal(result.records.find(x=>x.parserVersion===5&&x.tocVersion===6).collapsed.length,0);assert.equal(T.canonicalTocDataV3(result),T.canonicalTocDataV3(T.mergeTocDataV3(newer,older)));assert.equal(T.canonicalTocDataV3(result),T.canonicalTocDataV3(T.mergeTocDataV3(result,a([]))));assert.throws(()=>T.mergeTocDataV3(a([r()]),a([r(A,5,6,['toc_3'])])),/conflict/i);assert.deepEqual(j(T.mergeTocDataV3(a([r()]),a([r(A,5,6,[],1,W2,100)])).records[0].collapsed),[]);
});
test('all folded IDs must be actual group IDs (not leaf), no partial activation',()=>{
 const entries=[{id:'toc_1',group:true},{id:'toc_2',group:false},{id:'toc_3',group:true}];assert.equal(T.tocDataMatchesGroups(r(A,5,6,['toc_1','toc_3']),entries),true);assert.equal(T.tocDataMatchesGroups(r(A,5,6,['toc_1','toc_2']),entries),false);assert.equal(T.tocDataMatchesGroups(r(A,5,6,['toc_9']),entries),false);assert.equal(T.tocDataMatchesGroups(r(A,5,6,[]),entries),true);
});
