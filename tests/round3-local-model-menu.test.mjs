import test from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs';import vm from 'node:vm';import {stripTypeScriptTypes} from 'node:module';
const read=p=>fs.readFileSync('entry/src/main/ets/'+p,'utf8');
const manager=read('pages/VoiceManager.ets'),local=read('service/LocalVoices.ets');
test('last menu row opens one multi-select sheet for installed models and voice imports',()=>{
 const menu=manager.slice(manager.indexOf('  @Builder menu()'),manager.indexOf('  @Builder trailing()'));
 assert.match(menu,/恢复已移除音色[\s\S]*?MenuItem\(\{ content: appUiText\('删除音色文件', this\.appUiLanguage\) \}\)\.id\('voiceDeleteImported'\)\s*\.onClick\(\(\) => this\.requestRemovalPanel\(\)\)\s*\}\s*\}/);
 assert.match(manager,/voiceCatalogDeadline\(LocalVoices\.models\(\), VOICE_CATALOG_EXTRAS_MS\)[\s\S]*?new VoiceRemovalEntry\('model'/);
 assert.match(manager,/LazyForEach\(this\.removalSource,[\s\S]*?this\.toggleRemovalEntry\(entry\.key\(\)\)/);
 assert.match(manager,/\.bindSheet\(\$\$this\.removalVisible, this\.removalPanel\(\)/);
 const panel=manager.slice(manager.indexOf('  @Builder removalPanel()'),manager.indexOf('  @Builder menu()'));
 assert.match(panel,/id\('voiceRemovalBack'\)[\s\S]*?id\('voiceRemovalMultiSelect'\)[\s\S]*?name: 'check'[\s\S]*?id\('voiceRemovalConfirm'\)[\s\S]*?LazyForEach\(this\.removalSource/);
 assert.match(panel,/Text\(appUiText\('删除导入项', this\.appUiLanguage\)\)/);
 assert.doesNotMatch(panel,/voiceRemovalSelectAll/);
 assert.match(panel,/name: 'list-checks'[\s\S]*?id\('voiceRemovalMultiSelect'\)/);
 assert.match(panel,/voiceRemovalUnknownSources/);
 assert.match(panel,/\.onClick\(this\.removalMultiSelect \? \(\) => this\.toggleRemovalEntry\(entry\.key\(\)\) : undefined\)/);
 assert.match(panel,/\.enabled\(this\.removalMultiSelect && !this\.removalBusy && !this\.removalLoading && this\.removalSelected\.length > 0\)/);
 assert.equal((panel.match(/id\('voiceRemovalConfirm'\)/g)||[]).length,1);
 assert.match(manager,/case 'model': await LocalVoices\.remove\(entry\.id\)/);
 assert.match(manager,/voice\.provider === 'local'[\s\S]*?this\.requestLocalModelRemoval\(voice\.model\)/);
 assert.match(manager,/showDialog\([\s\S]*?model\.speakers[\s\S]*?不会删除原始 ZIP[\s\S]*?result\.index !== 1[\s\S]*?await Speech\.stop\('local-model-remove'\)[\s\S]*?await Speech\.stopPreview\(\)[\s\S]*?await LocalVoices\.remove\(id\)/);
});
test('actual local service blocks only target synthesis during release/delete and preserves other installed assets',async()=>{
 const a='a'.repeat(32),b='b'.repeat(32),calls=[];let done;const release=new Promise(r=>done=r);
 const code=stripTypeScriptTypes(local.replace(/^import .*;\r?\n/gm,'').replace(/^export /gm,'')+'\nLocalVoices;');
 const cls=vm.runInNewContext(code,{GeneratedServiceGate:{async require(){return 1},assert(){}},Library:{context:{filesDir:'/private'}},readInstalledModel:(root,id)=>[a,b].includes(id)?{id}:undefined,AudioResult:class{},LocalSynthesis:{releaseModel:async(id)=>{calls.push(['release',id]);await release},request:async(model)=>{calls.push(['synth',model.id]);return {}}},LocalModelTasks:{remove:async(root,id)=>{calls.push(['delete',root,id])}}});
 const pending=cls.remove(a);await assert.rejects(cls.synthesize({model:a,voiceId:'0'},'text','preview'),/正在删除/);await cls.synthesize({model:b,voiceId:'0'},'text','preview');await assert.rejects(cls.remove(a),/正在删除/);
 done();await pending;assert.deepEqual(calls,[['release',a],['synth',b],['delete','/private/local-tts-v1',a]]);await assert.rejects(cls.remove('../source.zip'),/标识无效/);
});

test('actual VoiceManager removal flow confirms exact model and never removes on cancel or hidden page',async()=>{
 const src=manager.slice(manager.indexOf('  private async requestLocalModelRemoval('),manager.indexOf('  private async remove(voice: Voice)'));
 const id='a'.repeat(32),other='b'.repeat(32),calls=[];let response=0;
 const models=[{id,name:'Synthetic',speakers:3},{id:other,name:'Other',speakers:2}];
 const V=vm.runInNewContext(stripTypeScriptTypes('class V{'+src+'};V'),{appUiText:v=>v,nativeDialogBackground:()=>undefined,nativeDialogBlur:()=>undefined,$r:x=>x,LocalVoices:{models:async()=>models,remove:async i=>calls.push(['remove',i])},Speech:{stop:async()=>calls.push('stop'),stopPreview:async()=>calls.push('preview'),refreshVoiceConfig:()=>calls.push('refresh')}});
 const v=Object.assign(new V(),{removing:false,batchBusy:false,catalogPending:false,pageShown:true,localModelEntries:models.slice(),previewSeq:0,previewPlaying:true,previewId:'local:'+id+':0',getUIContext:()=>({getPromptAction:()=>({showDialog:async options=>{calls.push(['dialog',options.message]);return{index:response}}})}),load:async()=>calls.push('load'),refreshLocalModels:async()=>{},toast:()=>{}});
 await v.requestLocalModelRemoval(id);assert.equal(calls.length,1);assert.match(calls[0][1],/3 款音色/);assert.equal(v.removing,false);
 calls.length=0;response=1;await v.requestLocalModelRemoval(id);assert.deepEqual(calls.slice(1),['stop','preview',['remove',id],'refresh','load']);assert.equal(v.previewPlaying,false);
 calls.length=0;v.pageShown=false;await v.requestLocalModelRemoval(other);assert.deepEqual(calls,[]);
});

test('combined removal selects by kind, cancels cleanly, and retries only failed selected entries', async () => {
 const start=manager.indexOf('  private toggleRemovalMultiSelect(');
 const end=manager.indexOf('  private async edit(',start);
 const code=stripTypeScriptTypes('class V{'+manager.slice(start,end)+'};V');
 const calls=[];
 let response=0;
 let rejectPlugin=true;
 const Manager=vm.runInNewContext(code,{appUiText:v=>v,nativeDialogBackground:()=>undefined,nativeDialogBlur:()=>undefined,
  $r: value=>value,
  Speech: { stop: async()=>calls.push('stop'), stopPreview:async()=>calls.push('preview'), refreshVoiceConfig:()=>calls.push('refresh') },
  LocalVoices: { remove:async id=>calls.push(['model',id]) },
  CustomVoiceImport: { removeImportedFile:async id=>calls.push(['json',id]) },
  Plugins: { remove:async (id,dir)=>{calls.push(['plugin',id,dir]);if(rejectPlugin)throw Error('fixture failure');} }
 });
 const row=(kind,id,directory='')=>({kind,id,directory,key:()=>kind+':'+id});
 const page=Object.assign(new Manager(),{
  pageShown:true,removalVisible:true,removalBusy:false,removing:false,removalLoading:false,removalMultiSelect:false,removalCount:3,previewSeq:0,
  removalEntries:[row('json','a'),row('plugin','a','/owned/package-1'),row('model','m')],
  removalSelected:[], load:()=>calls.push('load'), toast:()=>{}, loadRemovalEntries:async()=>calls.push('reload-removals'),
  getUIContext:()=>({getPromptAction:()=>({showDialog:async options=>{calls.push(options.title);return {index:response};}})})
 });
 for(const key of ['json:a','plugin:a','model:m'])page.toggleRemovalEntry(key);
 assert.equal(page.removalMultiSelect,false);assert.equal(page.removalSelected.length,0);
 await page.deleteRemovalEntries();assert.deepEqual(calls,[]);
 // A late confirm event may retain a stale selected key, but browsing cannot delete.
 page.removalSelected=['json:a'];await page.deleteRemovalEntries();assert.deepEqual(calls,[]);page.removalSelected=[];
 page.toggleRemovalMultiSelect();assert.equal(page.removalMultiSelect,true);
 page.toggleRemovalEntry('model:m');assert.equal(page.removalSelected.join(','),'model:m');
 page.toggleRemovalMultiSelect();assert.equal(page.removalMultiSelect,false);assert.equal(page.removalSelected.length,0);
 for(const key of ['json:a','plugin:a','model:m'])page.toggleRemovalEntry(key);
 assert.equal(page.removalMultiSelect,false);assert.equal(page.removalSelected.length,0);
 page.toggleRemovalMultiSelect();
 page.toggleRemovalEntry('unknown:stale');assert.equal(page.removalSelected.length,0);
 page.toggleRemovalEntry('json:a');page.toggleRemovalEntry('plugin:a');
 await page.deleteRemovalEntries();
 assert.deepEqual(calls,['删除所选的 2 项？']);
 assert.equal(page.removalVisible,true);
 calls.length=0;response=1;
 await page.deleteRemovalEntries();
 assert.deepEqual(calls,['删除所选的 2 项？','stop','preview',['json','a'],['plugin','a','/owned/package-1'],'reload-removals','refresh','load']);
 assert.equal(page.removalSelected.join(','),'plugin:a');
 assert.equal(page.removalVisible,true);
 calls.length=0;rejectPlugin=false;
 page.toggleRemovalEntry('model:m');
 await page.deleteRemovalEntries();
 assert.deepEqual(calls,['删除所选的 2 项？','stop','preview',['plugin','a','/owned/package-1'],['model','m'],'refresh','load']);
 assert.equal(page.removalVisible,false);
});

test('voice editor header has a separate cancel/back affordance disabled during save',()=>{
 const editor=manager.slice(manager.indexOf('  @Builder editor()'),manager.indexOf('  build()'));
 assert.match(editor,/name: 'chevron-left'[\s\S]*?id\('voiceEditBack'\)\.width\(44\)\.height\(44\)[\s\S]*?\.enabled\(!this\.editSaving\)[\s\S]*?\.onClick\(\(\) => this\.consumeBack\(\)\)/);
 assert.ok(editor.indexOf("id('voiceEditBack')")<editor.indexOf("id('voiceEditSave')"));
 assert.match(manager,/if \(this\.editVisible\) \{ if \(!this\.editSaving\) \{ this\.editVisible = false; \} return true; \}/);
});
test('removal projection uses safe original archive filenames and not business labels as source fallback',()=>{
 assert.match(manager,/voiceSourceBasename\(plugin\.sourceFileName, '\.qyplugin'\)/);
 assert.match(manager,/voiceSourceBasename\(model\.sourceFileName, '\.zip'\)/);
 assert.match(manager,/new VoiceRemovalEntry\('plugin', plugin\.manifest\.id, name \|\| '原文件名未知',[^\n]*plugin\.directory\)/);
 assert.match(manager,/new VoiceRemovalEntry\('model', model\.id, name \|\| '原文件名未知'/);
 assert.match(manager,/files\.filter\(\(file: ImportedVoiceFile\): boolean => file\.known\)/);
});