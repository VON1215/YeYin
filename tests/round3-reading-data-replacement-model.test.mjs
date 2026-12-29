import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {stripTypeScriptTypes} from 'node:module';
import vm from 'node:vm';
import {parseReadingBackup} from '../entry/src/main/ets/model/ReadingBackup.ts';
import {parseProgressSync} from '../entry/src/main/ets/model/ProgressSync.ts';
const clean=p=>readFileSync(new URL('../entry/src/main/ets/'+p,import.meta.url),'utf8').replace(/^import[\s\S]*?;\s*/gm,'').replace(/export /g,'');
const ctx=vm.createContext({parseReadingBackup,parseProgressSync});
vm.runInContext(stripTypeScriptTypes(clean('model/ReadingDataArchive.ts')+'\n'+clean('service/Replacements.ts')+'\n'+clean('model/ReadingDataReplacementModel.ts'))+';globalThis.M={ReadingDataArchive,ReadingDataRule,ReadingDataRevision,ReadingDataRuleFlag,legacyReplacementScope,overlayReplacementJournal,replacementRuleDraft,projectReplacementRules,ruleFlagDraft};',ctx);
const M=ctx.M,A='a'.repeat(64),B='b'.repeat(64),W='11111111-1111-4111-8111-111111111111';
const plain=v=>JSON.parse(JSON.stringify(v));
const legacy=(id,rows,flag='')=>M.legacyReplacementScope(id,rows,flag);
const stamp=(row,n)=>{row.revision.writer=W;row.revision.counter=n;row.revision.time=100+n;return row};
test('legacy projection preserves order, deletion-as-empty-text and explicit scope flag; no synthetic revisions',()=>{
 const a=legacy(A,[{from:'abc',to:''},{from:'x',to:'y'}],'false');assert.equal(a.rules[0].position,0);assert.equal(a.rules[0].to,'');assert.equal(a.rules[0].revision.counter,0);assert.equal(a.globalRulesEnabled[0].enabled,false);assert.equal(legacy(B,[]).globalRulesEnabled.length,0);
});
test('new edit/deletion/reorder draft stamps only changed logical rows and retains explicit tombstone',()=>{
 const old=legacy(A,[{from:'a',to:'b'},{from:'c',to:'d'},{from:'z',to:'q'}]);const delta=M.replacementRuleDraft(old,A,[{from:'z',to:'q'},{from:'a',to:'B'}]);
 assert.deepEqual(plain(delta.rules.map(r=>[r.from,r.to,r.position,r.deleted])),[['z','q',0,false],['a','B',1,false],['c','',0,true]]);
 assert.equal(M.replacementRuleDraft(old,A,[{from:'a',to:'b'},{from:'c',to:'d'},{from:'z',to:'q'}]).rules.length,0);
});
test('accepted journal wins over stale legacy including baseline and tombstones; no live rule resurrects',()=>{
 const orig=legacy(A,[{from:'a',to:'b'},{from:'c',to:'d'}],'true');const accepted=legacy(A,[{from:'a',to:'remote'}],'false');const tomb=new M.ReadingDataRule();tomb.bookId=A;tomb.from='c';tomb.deleted=true;accepted.rules.push(stamp(tomb,1));
 const joined=M.overlayReplacementJournal(orig,accepted);assert.deepEqual(plain(M.projectReplacementRules(joined,A)),[{from:'a',to:'remote'}]);assert.equal(joined.globalRulesEnabled[0].enabled,false);assert.equal(joined.rules.find(r=>r.from==='c').deleted,true);
});
test('rule flag drafts only an actual value change; no false default invented',()=>{
 const a=legacy(A,[]);assert.equal(M.ruleFlagDraft(a,A,false).globalRulesEnabled.length,0);assert.equal(M.ruleFlagDraft(a,A,true).globalRulesEnabled[0].enabled,true);assert.equal(M.ruleFlagDraft(legacy(A,[],'true'),A,false).globalRulesEnabled[0].enabled,false);
});
