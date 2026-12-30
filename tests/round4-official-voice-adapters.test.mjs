import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import {stripTypeScriptTypes} from 'node:module';
const raw=p=>fs.readFileSync(new URL('../entry/src/main/ets/service/'+p,import.meta.url),'utf8').replace(/^import[^;]+;/gm,'').replace(/^export /gm,'');
const api=vm.runInNewContext(stripTypeScriptTypes(raw('NativeVoiceConfig.ts')+'\n'+raw('OfficialVoiceAdapters.ts'))+'\n({azureSynthesis,azureVoiceList,parseAzureCatalog,sisSynthesis,parseSisAudio:(raw)=>parseSisAudio(raw,validateNativeMp3),officialVoiceIdentity,nativeVoiceItems})',{Uint8Array,ArrayBuffer});
const azure={adapter:'azure-speech-v1',region:'eastasia',voiceId:'zh-CN-FixtureNeural',locale:'zh-CN'};
const sis={adapter:'huawei-sis-v1',region:'cn-north-4',projectId:'0'.repeat(32),voiceId:'chinese_xiaoyan_common'};
test('Azure standard voices use exact documented regional endpoint and literal SSML',()=>{
 const r=api.azureSynthesis(azure,'fixture-resource-key','A & <voice> "quote"');
 assert.equal(r.url,'https://eastasia.tts.speech.microsoft.com/cognitiveservices/v1');
 assert.equal(r.method,'POST');assert.equal(r.headers['Ocp-Apim-Subscription-Key'],'fixture-resource-key');
 assert.equal(r.headers['X-Microsoft-OutputFormat'],'audio-24khz-48kbitrate-mono-mp3');
 assert.match(r.body,/A &amp; &lt;voice&gt; &quot;quote&quot;/);assert.doesNotMatch(r.body,/<voice> "quote"/);
 for(const v of [{...azure,region:'eastasia.bad.example'},{...azure,region:'eastasia:443'},{...azure,voiceId:'zh-CN-x" & evil'},{...azure,locale:'zh-CN"'}])
  assert.throws(()=>api.azureSynthesis(v,'fixture-resource-key','Text'));
 assert.throws(()=>api.azureSynthesis(azure,'','Text'));assert.throws(()=>api.azureSynthesis(azure,'foo\r\nbar','Text'));
 assert.throws(()=>api.azureSynthesis(azure,'fixture-resource-key','\u0000'));
});
test('catalog request carries no book text and has separate method/path identity; strict metadata',()=>{
 const request=api.azureVoiceList(azure.region,'fixture-resource-key');
 assert.equal(request.method,'GET');assert.equal(request.url,'https://eastasia.tts.speech.microsoft.com/cognitiveservices/voices/list');assert.equal(request.body,'');
 const item={ShortName:'zh-CN-FixtureNeural',Locale:'zh-CN',DisplayName:'Fixture',LocalName:'Fixture Local',VoiceType:'Neural',Status:'GA',Gender:'Female',StyleList:['chat','cheerful']};
 const rows=api.parseAzureCatalog(JSON.stringify([item,{...item,VoiceType:'Custom'},item,{...item,ShortName:'zh-CN-X"Neural'}, { ...item,ShortName:'zh-CN-PreviewNeural',Status:'Preview'}]));
 assert.equal(rows.length,1);assert.equal(rows[0].name,'Fixture Local');assert.equal(rows[0].gender,'female');
 assert.deepEqual(Array.from(rows[0].styles),['chat','cheerful']);
 assert.throws(()=>api.parseAzureCatalog(JSON.stringify({error:'fixture'})));
 assert.throws(()=>api.parseAzureCatalog(JSON.stringify(Array.from({length:10001},()=>item))));
});
test('catalog cannot alter fixed POST authority; identity includes provider, region, project or voice',()=>{
 const a=api.officialVoiceIdentity(azure), b=api.officialVoiceIdentity({...azure,region:'eastus'});
 assert.notEqual(a,b);assert.notEqual(a,api.officialVoiceIdentity({...azure,voiceId:'zh-CN-OtherNeural'}));
 assert.notEqual(api.officialVoiceIdentity(sis),api.officialVoiceIdentity({...sis,projectId:'1'.repeat(32)}));
 assert.throws(()=>api.officialVoiceIdentity({...sis,projectId:'../../x'}));
});
test('SIS uses documented explicit project scope, neutral params and max500 chars',()=>{
 const r=api.sisSynthesis(sis,'fixture-iam-token','Original fixture text');
 assert.equal(r.url,'https://sis-ext.cn-north-4.myhuaweicloud.com/v1/'+sis.projectId+'/tts');
 assert.equal(r.headers['X-Auth-Token'],'fixture-iam-token');assert.equal(r.headers.Authorization,undefined);
 const body=JSON.parse(r.body);assert.equal(body.text,'Original fixture text');assert.equal(body.config.property,sis.voiceId);assert.equal(body.config.speed,0);assert.equal(body.config.sample_rate,'16000');assert.equal(body.config.audio_format,'mp3');
 assert.throws(()=>api.sisSynthesis({...sis,region:'cn-north-4.example.com'},'fixture','x'));
 assert.throws(()=>api.sisSynthesis({...sis,voiceId:'url://evil'},'fixture','x'));assert.throws(()=>api.sisSynthesis(sis,'fixture','x'.repeat(501)));
 assert.doesNotThrow(()=>api.sisSynthesis(sis,'fixture','x'.repeat(500)));assert.throws(()=>api.sisSynthesis(sis,'','x'));
});
test('SIS result bounded strict base64 and actual MP3 signature; rejects error even HTTP200',()=>{
 const sample=Buffer.from([255,251,144,100,0,0,0,0,0,0,0,0]);
 const good=JSON.stringify({trace_id:'no-retention',result:{data:sample.toString('base64')}});
 assert.deepEqual(Array.from(api.parseSisAudio(good)),Array.from(sample));
 for(const bad of [JSON.stringify({error_code:'SIS.X',result:{data:sample.toString('base64')}}),JSON.stringify({result:{data:'data:audio/mp3;base64,'+sample.toString('base64')}}),JSON.stringify({result:{data:'SGVsbG8='}}),JSON.stringify({result:{data:'AAAA==AA'}}),'<html/>'])assert.throws(()=>api.parseSisAudio(bad));
 assert.throws(()=>api.parseSisAudio('x'.repeat(7100000)));
});
test('three source-specific migration manifests preserve 45 exact IDs but cannot execute',()=>{
 const dir=new URL('../docs/voice-migration/',import.meta.url);
 const names=['shengqiao-celia-pending.json','shengqiao-edge-pending.json','shengqiao-hw-pending.json'];
 const docs=names.map(name=>JSON.parse(fs.readFileSync(new URL(name,dir),'utf8')));
 assert.deepEqual(docs.map(d=>d.voices.length),[15,16,14]);assert.equal(new Set(docs.flatMap(d=>d.voices.map(v=>v.originalVoiceId))).size,45);
 for(const doc of docs){assert.equal(doc.runtimeExecutable,false);assert.equal(doc.format,'yueting.native-migration-candidate');assert.throws(()=>api.nativeVoiceItems(doc));
  for(const v of doc.voices){assert.equal(v.enabled,false);assert.equal(v.nativeRoute,null);assert.ok(v.originalName&&v.name&&v.gender&&v.ages.length&&v.description);}
 }
 for(const v of docs[1].voices){
  const route={adapter:v.officialCandidate.adapter,region:'eastus',locale:v.officialCandidate.locale,voiceId:v.officialCandidate.voiceId};
  assert.equal(v.officialCandidate.region,null);assert.equal(v.officialCandidate.realSpeechTested,false);
  assert.throws(()=>api.azureSynthesis(route,'fixture-resource-key','Original fixture text'));
  const req=api.azureSynthesis(route,'fixture-resource-key','Original fixture text',true);
  assert.ok(req.body.includes('name="'+route.voiceId+'"'));
  assert.throws(()=>api.azureSynthesis({...route,region:'eastasia'},'fixture-resource-key','Fixture',true));
 }
 assert.equal(docs[0].voices.filter(v=>v.officialCandidate).length,0);assert.equal(docs[2].voices.filter(v=>v.officialCandidate).length,0);
 // Private source audit aggregates are not part of this public snapshot.
});
