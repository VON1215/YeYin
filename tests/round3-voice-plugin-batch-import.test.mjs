import assert from 'node:assert/strict';
import {test} from 'node:test';
import {readFileSync} from 'node:fs';
import {stripTypeScriptTypes} from 'node:module';
import vm from 'node:vm';
import {VOICE_IMPORT_BATCH_LIMIT, runVoiceImportBatch, voiceImportProgress, voiceImportSummary} from '../entry/src/main/ets/model/VoiceImportBatch.ts';
const settings=readFileSync(new URL('../entry/src/main/ets/pages/Settings.ets',import.meta.url),'utf8');
test('bounded sequential imports never overlap, count duplicate URI and zero result as skipped and continue after failure',async()=>{
 const order=[],progress=[];let running=0,peak=0;
 const report=await runVoiceImportBatch(['ok','bad','ok','empty','last'],async uri=>{
  running++;peak=Math.max(peak,running);order.push(uri);await Promise.resolve();running--;
  if(uri==='bad')throw Error('PRIVATE OMIT');
  return uri==='empty'?0:2;
 },(i,n)=>progress.push([i,n]));
 assert.deepEqual(order,['ok','bad','empty','last']);assert.equal(peak,1);
 assert.equal(report.succeeded,2);assert.equal(report.failed,1);assert.equal(report.skipped,2);assert.equal(report.importedUnits,4);
 assert.equal(progress.length,5);
 const text=voiceImportSummary(report,'zh-Hans','json');assert.match(text,/成功 2、跳过 2、失败 1/);assert.match(text,/4 款音色/);assert.doesNotMatch(text,/PRIVATE|bad|last/);
 const bounded=await runVoiceImportBatch(Array.from({length:VOICE_IMPORT_BATCH_LIMIT+3},(_,i)=>String(i)),async()=>1,()=>{});
 assert.equal(bounded.succeeded,VOICE_IMPORT_BATCH_LIMIT);assert.equal(bounded.skipped,3);
 const cancelled=await runVoiceImportBatch(['a','b'],async()=>{throw Error('must not run')},()=>{},()=>false);
 assert.equal(cancelled.skipped,2);assert.equal(cancelled.failed,0);
});
function setup(kind,uris,repeated=false){
 const calls=[];let options;const fixture=new Map([['ok.json','[{"fixture":"one"},{"fixture":"two"}]'],['bad.json','{"PRIVATE":"not-a-valid-fixture"}'],['last.json','[{"fixture":"three"}]']]);
 const ctx={
   VOICE_IMPORT_BATCH_LIMIT,runVoiceImportBatch,voiceImportProgress,voiceImportSummary,
   picker:{DocumentSelectOptions:class{},DocumentViewPicker:class{async select(arg){options=arg;return uris}}},
   Plugins:{async install(u){calls.push(['plugin',u]);if(u==='bad')throw Error('PRIVATE');},async list(){calls.push(['list']);return []}},
   LocalVoices:{async install(u){calls.push(['model',u]);if(u==='bad')throw Error('PRIVATE');}},
   Library:{fileName:uri=>uri.split('/').at(-1)},
   CustomVoiceImport:{async importFileCompatible(uri,fileName){calls.push(['open',uri]);try{calls.push(['parse',fileName]);const v=JSON.parse(fixture.get(uri));if(!Array.isArray(v))throw Error('PRIVATE');return repeated?0:v.length;}finally{calls.push(['close',uri]);}}},
   Speech:{refreshVoiceConfig(){calls.push(['refresh']);}},
   fs:{OpenMode:{READ_ONLY:1},async open(uri){calls.push(['open',uri]);return {fd:uri}},async stat(fd){return {size:Buffer.byteLength(fixture.get(fd))}},async read(fd,b){const bytes=Buffer.from(fixture.get(fd));new Uint8Array(b).set(bytes);return bytes.length},async close(file){calls.push(['close',file.fd]);}},
   util:{TextDecoder:{create(){return {decodeToString(bytes){return Buffer.from(bytes).toString('utf8')}}}}}
 };
 const start=settings.indexOf('  private async importVoiceBatch('),end=settings.indexOf('  private async pluginAction(',start);
 assert.ok(start>=0&&end>start);
 vm.createContext(ctx);vm.runInContext(stripTypeScriptTypes('class Settings{'+settings.slice(start,end)+'};globalThis.Settings=Settings;'),ctx);
 const page=new ctx.Settings();
 Object.assign(page,{busy:false,disposed:false,statusError:false,status:'previous',uiLanguage:'zh-Hans',getUIContext:()=>({getHostContext:()=>({})}),t:v=>v,settingsUsable:()=>true});
 const run=async()=>{if(kind==='plugin')await page.importPlugin();else if(kind==='model')await page.importLocalModel();else await page.importVoices();};
 return {page,calls,run,options:()=>options};
}
for(const kind of ['plugin','model']){
 test(kind+' same picker multi-select runs successful files around a failing file and refreshes once',async()=>{
  const {page,calls,run,options}=setup(kind,['first','bad','last','first']);
  await run();
  assert.equal(options().maxSelectNumber,VOICE_IMPORT_BATCH_LIMIT);
  assert.match(options().fileSuffixFilters[0],kind==='plugin'?/\.qyplugin/:/\.zip/);
  assert.deepEqual(calls.filter(c=>c[0]===kind).map(c=>c[1]),['first','bad','last']);
  assert.equal(calls.filter(c=>c[0]==='refresh').length,1);
  assert.equal(calls.filter(c=>c[0]==='list').length,kind==='plugin'?1:0);
  assert.match(page.status,/成功 2、跳过 1、失败 1/);assert.doesNotMatch(page.status,/PRIVATE|first|last/);assert.equal(page.busy,false);
 });
}
test('JSON batch closes each file, preserves successful fixture voices and counts failed files without displaying raw input',async()=>{
 const {page,calls,run,options}=setup('json',['ok.json','bad.json','last.json']);
 await run();
 assert.equal(options().maxSelectNumber,VOICE_IMPORT_BATCH_LIMIT);
 assert.match(options().fileSuffixFilters[0],/\.json/);
 assert.equal(calls.filter(c=>c[0]==='parse').length,3);
 assert.deepEqual(calls.filter(c=>c[0]==='parse').map(c=>c[1]),['ok.json','bad.json','last.json']);
 assert.equal(calls.filter(c=>c[0]==='close').length,3);
 assert.equal(calls.filter(c=>c[0]==='refresh').length,1);
 assert.match(page.status,/成功 2、跳过 0、失败 1/);assert.match(page.status,/3 款音色/);assert.doesNotMatch(page.status,/PRIVATE|fixture|\.json/);
});
test('every picker cancel leaves all data, prior status and busy state unchanged',async()=>{
 for(const kind of ['plugin','model','json']){
  const {page,calls,run}=setup(kind,[]);
  await run();assert.deepEqual(calls,[]);assert.equal(page.status,'previous');assert.equal(page.busy,false);
 }
});
test('entirely duplicate JSON selections report skipped and do not refresh voice configuration again',async()=>{
 const {page,calls,run}=setup('json',['ok.json','last.json'],true);await run();
 assert.match(page.status,/成功 0、跳过 2、失败 0/);
 assert.equal(calls.filter(c=>c[0]==='refresh').length,0);
 assert.equal(calls.filter(c=>c[0]==='close').length,2);
});

test('aggregate actual per-row outcomes without disguising all-insecure files or disclosing secret errors',async()=>{
 const outcomes=[{committed:10,duplicates:0,insecureHttp:5,unsupported:0},{committed:10,duplicates:0,insecureHttp:6,unsupported:0},{committed:0,duplicates:0,insecureHttp:7,unsupported:0}];
 const report=await runVoiceImportBatch(['a','b','c'],async u=>outcomes['abc'.indexOf(u)],()=>{});assert.equal(report.partial,2);assert.equal(report.failed,1);assert.equal(report.importedUnits,20);
 assert.equal(voiceImportSummary(report,'zh-Hans','json'),'已导入20款音色，18款HTTP配置不支持');
 const repeated=await runVoiceImportBatch(['a','b','c'],async u=>{const v=outcomes['abc'.indexOf(u)];return {...v,committed:0,duplicates:v.committed};},()=>{});
 assert.equal(voiceImportSummary(repeated,'zh-Hans','json'),'已导入0款音色，20款已存在，18款HTTP配置不支持');
 const blocked=await runVoiceImportBatch(['a'],async()=>({committed:0,duplicates:0,insecureHttp:7,unsupported:0}),()=>{});assert.equal(blocked.failed,1);assert.equal(blocked.importedUnits,0);
 const independent=await runVoiceImportBatch(['a','b'],async u=>{if(u==='b')throw Error('PRIVATE credential');return {committed:1,duplicates:0,insecureHttp:1,unsupported:1};},()=>{});
 assert.match(voiceImportSummary(independent,'zh-Hans','json'),/已导入1款音色，1款HTTP配置不支持，1款配置不支持，1个文件失败/);assert.doesNotMatch(voiceImportSummary(independent,'zh-Hans','json'),/PRIVATE|credential/);
});
