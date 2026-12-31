import {officialOpenAiRouteFixture} from './official-openai-voice-route-fixture.mjs';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import {stripTypeScriptTypes} from 'node:module';
const source=readFileSync(new URL('../entry/src/main/ets/service/Speech.ets',import.meta.url),'utf8');
const slice=(a,b)=>{const start=source.indexOf(a),end=source.indexOf(b,start+1);assert.ok(start>=0&&end>start);return source.slice(start,end)};
const uid=n=>'custom:11111111-1111-4111-8111-0000000000'+String(n).padStart(2,'0');
const imported=(n,provider='openai',extra={})=>({id:uid(n),provider,endpoint:'https://audio'+n+'.example.com/v1',voiceId:'synthetic',model:'synthetic',enabled:true,...extra});
const plugin=(id,voiceId)=>({id:id+':'+voiceId,provider:'plugin',pluginId:id,voiceId,enabled:true});
function fixture(){
 const native=imported(1,'openai',{nativeAdapter:'fixture-native',nativeAuthentication:'bearer-key'}),legacy=imported(2,'legacy-tts'),keyless=imported(3),missing=imported(4,'openai',{nativeAdapter:'fixture-native',nativeAuthentication:'bearer-key'}),broken=imported(5,'legacy-tts'),clear=imported(6,'legacy-tts',{endpoint:'http://audio6.example.com/v1'}),disabled=imported(7,'openai',{enabled:false}),wrong=imported(8,'openai',{endpoint:'https://127.0.0.1/speech'}),stale=imported(9),chosenPlugin=plugin('reviewed','voice'),unknown=plugin('unknown','voice');
 const voices=[native,legacy,keyless,missing,broken,clear,disabled,wrong,stale,chosenPlugin,unknown,{id:'system:13',provider:'system',enabled:true},{id:'local:one',provider:'local',enabled:true}];
 const stored=[native,legacy,keyless,missing,broken,clear,disabled,wrong,{...stale,endpoint:'https://changed.example.com/v1'}];
 const grants=[],checks=[],built=[],pluginClaims=[];let active=true,lease=1,network=true;
 const origin=v=>{try{const u=new URL(v);return u.protocol==='https:'&&!/^(127\.0\.0\.1|localhost)$/.test(u.hostname)?u.origin:''}catch{return''}};
 const isImportedVoice=v=>v.id.startsWith('custom:');const hasNativeVoiceMarker=v=>!!v.nativeAdapter;
 const identity=v=>JSON.stringify([v.id,v.provider,v.endpoint,v.voiceId,v.model,v.nativeAdapter,v.nativeAuthentication]);
 const readyBinding=async v=>{if(!origin(v.endpoint))throw Error('invalid origin');return 'binding:'+v.id};
 const ctx={...officialOpenAiRouteFixture,isImportedVoice,hasNativeVoiceMarker,importedSampleIdentity:identity,VOICE_PREVIEW_SAMPLE:'original public fixture',
  validateNativeVoiceCredential(v,k,present){if(officialOpenAiRouteFixture.isOfficialOpenAiSpeechVoice(v))return officialOpenAiRouteFixture.validateNativeVoiceCredential(v,k,present);if(v.nativeAuthentication==='bearer-key'&&!k)throw Error('credential missing');},
  SecureStore:{get:async key=>key==='voice:'+native.id?'fixture-secret':''},
  CustomVoiceImport:{nativeBinding:readyBinding,binding:readyBinding,openaiBinding:readyBinding,async buildRequest(v,text){built.push([v.id,text]);if(v===broken||v.id===broken.id)throw Error('template missing');return{url:v.endpoint+'?text=public'}}},
  RemoteSpeechConsent:{origin,actualOrigin:origin,transportSupported:()=>true,generation:()=>1,current:()=>network,explicitNetworkEnabled:async()=>network,requireNetworkEnabled:async()=>{if(!network)throw Error('off')},
    async checkOrigins(_p,endpoints,binding=''){checks.push([endpoints,binding]);return grants.some(g=>g.binding===binding&&g.endpoint===endpoints[0]);},
    async approveTtsScope(endpoint,binding,_rev,still){if(!await still())return false;grants.push({endpoint,binding});return true;}},
  HttpVoiceConsent:{generation:()=>1,currentGeneration:()=>true},requireHttpVoiceConsent:async()=>{throw Error('no cleartext grant')},
  VoiceLibrary:{importedFailureLease:()=>lease,apply:async rows=>rows},
  Plugins:{list:async()=>[{manifest:{id:'reviewed',permissions:['network']}},{manifest:{id:'unknown',permissions:['network']}}],automaticVoiceSelectable:async r=>r.manifest.id==='reviewed',automaticVoiceAuthorized:async()=>false,requestVoiceConsent:async(r,v,_confirm,_observed,explicit,live)=>{if(!explicit||!live())return false;pluginClaims.push([r.manifest.id,v]);return true;}}
 };
 vm.createContext(ctx);
 const methods=slice('  private static async approveSelectedImportedVoice(','  /** Existing consent only:')+slice('  private static async authorizedOnlineVoices(','  /** Explicitly selected client-side analysis');
 vm.runInContext(stripTypeScriptTypes('class Speech{static url(base,path){return base+"/"+path;}static async importedVoiceCatalogForManagement(){return globalThis.stored;}static async pluginCatalogVoices(){return globalThis.pluginRows;}' + methods + '}globalThis.S=Speech;'),ctx);
 ctx.stored=stored;ctx.pluginRows=[chosenPlugin,unknown];
 return{S:ctx.S,voices,stored,native,legacy,keyless,chosenPlugin,missing,broken,clear,disabled,stale,grants,checks,built,pluginClaims,active:()=>active,cancel:()=>active=false,network:v=>network=v,bump:()=>lease++,ctx};
}
test('default network with no grant: pure discovery admits valid exact imported and plugin candidates, not disabled/invalid/missing credential/HTTP/local/system',async()=>{
 const h=fixture();const candidates=await h.S.automaticVoiceCandidates(h.voices,h.active);
 assert.deepEqual(Array.from(candidates,v=>v.id),[h.native.id,h.legacy.id,h.keyless.id,h.chosenPlugin.id]);
 assert.equal(h.grants.length,0);assert.equal(h.pluginClaims.length,0);
 assert.ok(h.built.every(([_,text])=>text==='original public fixture'));
 assert.equal((await h.S.authorizedOnlineVoices(h.voices)).length,0,'playback stays strict until selected');
});
test('only actual selected voice receives exact grant, no other candidate or plugin is approved; revalidate stale/canceled choice',async()=>{
 const h=fixture();assert.equal(await h.S.approveAutoSelectedVoice(h.native,h.active),true);
 assert.deepEqual(h.grants.map(g=>g.binding),['binding:'+h.native.id]);
 assert.equal(await h.S.approveAutoSelectedVoice(h.missing,h.active),false);
 assert.equal(await h.S.approveAutoSelectedVoice(h.clear,h.active),false);
 assert.equal(await h.S.approveAutoSelectedVoice(h.chosenPlugin,h.active),true);
 assert.deepEqual(h.pluginClaims,[['reviewed','voice']]);assert.equal(h.grants.length,1);
 h.ctx.stored=h.stored.map(v=>v.id===h.legacy.id?{...v,enabled:false}:v);
 assert.equal(await h.S.approveAutoSelectedVoice(h.legacy,h.active),false);
 h.cancel();assert.equal(await h.S.approveAutoSelectedVoice(h.keyless,h.active),false);assert.equal(h.grants.length,1);
});
test('network disabled stays fail-closed; no catalog-wide grant or probe',async()=>{
 const h=fixture();h.network(false);assert.equal((await h.S.automaticVoiceCandidates(h.voices,h.active)).length,0);
 assert.equal(await h.S.approveAutoSelectedVoice(h.native,h.active),false);assert.equal(h.grants.length,0);assert.equal(h.pluginClaims.length,0);
});
test('official old config without key cannot become an automatic candidate or acquire a selected scope; proxy remains keyless',async()=>{
 const h=fixture(),official=imported(10,'openai',{endpoint:'https://api.openai.com/v1///'});h.stored.push(official);
 assert.equal((await h.S.automaticVoiceCandidates([official],h.active)).length,0);
 assert.equal(await h.S.approveAutoSelectedVoice(official,h.active),false);assert.equal(h.grants.length,0);
 let key='synthetic-test-key';h.ctx.SecureStore.get=async()=>key;
 assert.equal((await h.S.automaticVoiceCandidates([official],h.active)).length,1);
 assert.equal(await h.S.approveAutoSelectedVoice(official,h.active),true);
 assert.equal((await h.S.authorizedOnlineVoices([official])).length,1);
 key='';assert.equal((await h.S.authorizedOnlineVoices([official])).length,0);
 assert.equal((await h.S.automaticVoiceCandidates([h.keyless],h.active)).length,1);
});
