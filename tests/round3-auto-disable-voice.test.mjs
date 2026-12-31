import {officialOpenAiRouteFixture} from './official-openai-voice-route-fixture.mjs';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {permanentVoiceResponseFailure} from '../entry/src/main/ets/service/VoiceResponseDiagnostic.ts';
test('only explicit service refusals are permanent, including exact verified Baidu error',()=>{
 for(const status of [401,404,410]) assert.equal(permanentVoiceResponseFailure(status),true);
 for(const status of [0,200,400,403,408,429,500,502,503,504]) assert.equal(permanentVoiceResponseFailure(status),false);
 const code='status=200 content=json service=502';
 assert.equal(permanentVoiceResponseFailure(200,code,'tts.baidu.com'),true);
 assert.equal(permanentVoiceResponseFailure(200,code,'tsn.baidu.com'),true);
 assert.equal(permanentVoiceResponseFailure(200,code,'tts.baidu.com.example.com'),false);
 assert.equal(permanentVoiceResponseFailure(200,code+' secret','tts.baidu.com'),false);
});
import fs from 'node:fs';
import vm from 'node:vm';
import {stripTypeScriptTypes} from 'node:module';
import {Voice,VoiceProfile,isImportedVoice,voiceImportSources} from '../entry/src/main/ets/model/Voice.ts';
import {managedVoices,automaticFailureTail} from '../entry/src/main/ets/service/VoiceManagement.ts';
const row=(suffix,enabled=true)=>Object.assign(new Voice(),{id:'custom:00000000-0000-4000-8000-'+suffix.padStart(12,'0'),provider:'legacy-tts',endpoint:'https://fixture.invalid/tts',name:'Voice'+suffix,enabled,description:'metadata',importSources:[{id:'00000000-0000-4000-8000-000000000100',name:'fixture.json'}]});
function harness(){
 const a=row('1'),b=row('2'),manual=row('3',false),unknown={...row('4'),importSources:[]};
 let profiles=[{id:a.id,name:'Manual display',description:'preserved',metadataVersion:1,nameEdited:true,enabled:true,hidden:false}];let writes=0;
 const order=[a.id,manual.id,b.id,unknown.id];const catalog=[a,b,manual,unknown];
 const source=fs.readFileSync(new URL('../entry/src/main/ets/service/VoiceLibrary.ets',import.meta.url),'utf8').replace(/^import[^;]+;/gm,'').replace(/^export /gm,'');
 const state=()=>({profiles:JSON.parse(JSON.stringify(profiles)),profilesText:JSON.stringify(profiles),orderText:JSON.stringify(order),order,journalText:'unchanged',journal:{}});
 const Library={async readSettingsPreference(k){assert.equal(k,'voices');return JSON.stringify(catalog)},async saveSystemVoicePreferencesV3(next,orders,journal,old,_oldOrder,_oldJournal,guard){assert.equal(orders,JSON.stringify(order));assert.equal(journal,'unchanged');assert.equal(old,JSON.stringify(profiles));if(!guard())throw Error('cancelled');profiles=JSON.parse(next);writes++;}};
 const ctx={...officialOpenAiRouteFixture,Library,VoiceProfile,isImportedVoice,voiceImportSources,systemVoiceIdV3:()=>false};vm.createContext(ctx);vm.runInContext(stripTypeScriptTypes(source)+'\nglobalThis.V=VoiceLibrary;',ctx);
 const V=ctx.V;V.stateV3=async()=>state();V.localChangeV3=async(s,p)=>{profiles=JSON.parse(JSON.stringify(p));writes++;};
 return{V,a,b,manual,unknown,profiles:()=>profiles,writes:()=>writes,display:()=>automaticFailureTail(managedVoices(catalog,profiles,order)),order};
}
test('permanent failure only changes the selected imported profile and makes a stable display tail across reload',async()=>{
 const h=harness(),events=[];h.V.subscribeAutoDisabled(id=>events.push(id));const lease=h.V.importedFailureLease();
 assert.equal(await h.V.disableImportedFailure(h.a,lease,()=>true),true);assert.equal(h.writes(),1);assert.deepEqual(events,[h.a.id]);
 const p=h.profiles()[0];assert.equal(p.description,'preserved');assert.equal(p.name,'Manual display');assert.equal(p.enabled,false);assert.equal(p.autoDisabled,true);
 assert.deepEqual(h.display().map(v=>v.id),[h.manual.id,h.b.id,h.unknown.id,h.a.id]);
 assert.equal(await h.V.disableImportedFailure(h.a,lease,()=>true),false);assert.equal(h.writes(),1);
 assert.equal(await h.V.disableImportedFailure(h.unknown,lease,()=>true),false);assert.equal(h.writes(),1);
 const current=h.display().find(v=>v.id===h.a.id);current.enabled=true;await h.V.save(current);
 assert.equal(h.profiles()[0].autoDisabled,undefined);assert.deepEqual(h.display().map(v=>v.id),h.order);
 assert.equal(await h.V.disableImportedFailure(h.a,lease,()=>true),false);assert.equal(h.writes(),2);
 assert.equal(await h.V.disableImportedFailure(h.a,h.V.importedFailureLease(),()=>false),false);
});
test('display stable tail is applied after search and never treats manual disable as automatic failure',()=>{
 const a=row('1'),b=row('2'),c=row('3',false),d=row('4',false);b.enabled=false;b.autoDisabled=true;d.autoDisabled=true;
 assert.deepEqual(automaticFailureTail([a,b,c,d]).map(v=>v.id),[a.id,c.id,b.id,d.id]);
 assert.deepEqual(automaticFailureTail([d,c]).map(v=>v.id),[c.id,d.id]);
 assert.deepEqual([a,b,c,d].map(v=>v.id),[a.id,b.id,c.id,d.id]);
});
