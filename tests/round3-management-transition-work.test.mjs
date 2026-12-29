import test from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs';import vm from 'node:vm';import {stripTypeScriptTypes} from 'node:module';
const read=p=>fs.readFileSync(new URL('../entry/src/main/ets/'+p,import.meta.url),'utf8');
test('large replacement list uses stable data source and bounded lazy viewport rather than 500 eager row trees',()=>{
 const rules=read('pages/ReplacementRules.ets');assert.match(rules,/private rulesSource: ListSource<ReplacementRule> = new ListSource<ReplacementRule>\(\)/);
 assert.match(rules,/LazyForEach\(this\.rulesSource/);assert.doesNotMatch(rules,/ForEach\(this\.rules,/);assert.match(rules,/\.cachedCount\(4\)/);
 assert.match(rules,/publishRules\(await ReplacementStore\.globals\(\)\)/);assert.match(rules,/publishRules\(await ReplacementStore\.importFile\(uris\[0\]\)\)/);
 assert.equal((rules.match(/this\.publishRules\(next\)/g)||[]).length,3);
});
test('initial large voice publication delivers one dataset notification, not per-row events during entry animation',()=>{
 const src=read('service/VoiceListSource.ets').replace(/^import .*;\r?\n/gm,'').replace(/^export /gm,'');
 const rows=Array.from({length:1000},(_,i)=>({id:String(i),name:'fixture'}));
 const source=vm.runInNewContext(stripTypeScriptTypes(src+'\nnew VoiceListSource();'));
 let reload=0,adds=0;source.registerDataChangeListener({onDataReloaded(){reload++},onDataAdd(){adds++}});
 source.reconcile(rows,v=>v.id,(a,b)=>a.name===b.name);assert.equal(source.totalCount(),1000);assert.equal(reload,1);assert.equal(adds,0);
});

test('analysis page keeps existing cards mounted on editor return and does not expose stale controls',()=>{
 const source=read('pages/AnalysisSettings.ets');assert.match(source,/if \(this\.loading && \(this\.isEditor \|\| this\.profiles\.length === 0\)\)/);
 const method=source.slice(source.indexOf('  private async load()'),source.indexOf('  private reset()'));
 assert.match(method,/let currentId: string = ''/);assert.match(method,/this\.profiles = profiles; this\.activeId = currentId/);
 const edit=source.slice(source.indexOf(".id('analysisEdit_'"),source.indexOf(".id('analysisProfile_'"));assert.match(edit,/\.enabled\(!this\.busy && !this\.saving && !this\.loading\)/);
});
