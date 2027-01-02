import { readUiContractSource } from './ui-contract-source.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {uniformVoiceSpeedProfiles,managedVoices} from '../entry/src/main/ets/service/VoiceManagement.ts';
const voice=(id,provider,enabled=true)=>({id,provider,name:id,gender:'未知',ages:[],description:'fixture',speed:1,enabled,hidden:false});
test('batch speed updates all visible installed providers including disabled, preserving metadata/order/status and hidden profiles',()=>{
 const voices=[voice('system:13','system'),voice('plugin:a','plugin',false),voice('custom:a','legacy-tts'),voice('local:a','local')];
 const profiles=[{id:'plugin:a',name:'edited',nameEdited:true,metadataVersion:1,enabled:false,autoDisabled:true,hidden:false,gender:'女',ages:['青年'],description:'edited',speed:1.1},{id:'removed',name:'removed',hidden:true,speed:0.8,enabled:false}];
 const result=uniformVoiceSpeedProfiles(voices,profiles,1.4);
 assert.equal(result.length,5);assert.deepEqual(result[0],{...profiles[0],speed:1.4});assert.deepEqual(result[1],profiles[1]);assert.equal(profiles[0].speed,1.1);
 const order=['local:a','plugin:a','system:13','custom:a']; const managed=managedVoices(voices,result,order);
 assert.deepEqual(managed.map(v=>v.id),order);assert.ok(managed.every(v=>v.speed===1.4));assert.equal(managed[1].enabled,false);assert.equal(managed[1].autoDisabled,true);
 // A subsequent individual speed edit only changes that voice.
 const edited=result.map(p=>p.id==='plugin:a'?{...p,speed:0.9}:p);
 assert.deepEqual(managedVoices(voices,edited,order).map(v=>v.speed),[1.4,0.9,1.4,1.4]);
});
test('batch speed rejects invalid values and duplicate voice identity, leaves hidden voice untouched and skips no-op profiles',()=>{
 const v=voice('system:13','system');for(const speed of [NaN,Infinity,0.4,2.1])assert.throws(()=>uniformVoiceSpeedProfiles([v],[],speed));
 assert.throws(()=>uniformVoiceSpeedProfiles([v,v],[],1.2));
 assert.deepEqual(uniformVoiceSpeedProfiles([v,{...voice('hidden','system'),hidden:true}],[],1),[]);
 const hidden={id:v.id,hidden:true,speed:0.8};assert.deepEqual(uniformVoiceSpeedProfiles([v],[hidden],1.3),[hidden]);
});
test('voice manager uses whole catalog and one transactional voice profile write; role page unchanged',()=>{
 const manager=readUiContractSource(new URL('../entry/src/main/ets/pages/VoiceManager.ets',import.meta.url),'utf8');
 const lib=readUiContractSource(new URL('../entry/src/main/ets/service/VoiceLibrary.ets',import.meta.url),'utf8');
 assert.match(manager,/VoiceLibrary\.setAllSpeeds\(this\.voices, speed\)/);
 assert.match(manager,/id\('voiceUniformSpeedApply'\)/);
 assert.match(lib,/uniformVoiceSpeedProfiles\([\s\S]*?VoiceLibrary\.localChangeV3\(state,profiles,state\.order\)/);
 assert.doesNotMatch(readUiContractSource(new URL('../entry/src/main/ets/components/ListeningPanel.ets',import.meta.url),'utf8'),/voiceUniformSpeedApply/);
});

test('actual bulk entry commits once without reading or changing credentials, and uses original HTTP flag',async()=>{
 const {stripTypeScriptTypes}=await import('node:module');const vm=await import('node:vm');
 const source=readUiContractSource(new URL('../entry/src/main/ets/service/VoiceLibrary.ets',import.meta.url),'utf8');
 const a=source.indexOf('  static setAllSpeeds('),b=source.indexOf('  static order(',a);
 const raw={...voice('custom:fixture','legacy-tts'),endpoint:'http://example.test',voiceId:'fixture',model:'fixture',enabled:true};
 const projected={...raw,enabled:false};
 const profiles=[{id:'plugin:a',name:'edited',nameEdited:true,metadataVersion:1,speed:1,enabled:false,hidden:false,autoDisabled:true}];
 const writes=[];const state={profiles,profilesText:JSON.stringify(profiles),order:['plugin:a',raw.id]};
 const ctx={uniformVoiceSpeedProfiles,systemVoiceIdV3:id=>id.startsWith('system:'),isImportedVoice:v=>v.id.startsWith('custom:'),Library:{async readSettingsPreference(k){assert.equal(k,'voices');return JSON.stringify([raw]);}}};
 vm.createContext(ctx);vm.runInContext(stripTypeScriptTypes('class VoiceLibrary{'+source.slice(a,b)+'};globalThis.VoiceLibrary=VoiceLibrary;'),ctx);
 Object.assign(ctx.VoiceLibrary,{enqueue:fn=>fn(),stateV3:async()=>state,localChangeV3:async(s,p,o)=>writes.push({s,p,o})});
 await ctx.VoiceLibrary.setAllSpeeds([projected,voice('plugin:a','plugin',false)],1.6);
 assert.equal(writes.length,1);assert.equal(writes[0].o,state.order);
 const p=writes[0].p;assert.equal(p.find(v=>v.id===raw.id).enabled,true);assert.equal(p.find(v=>v.id==='plugin:a').autoDisabled,true);assert.ok(p.every(v=>v.speed===1.6));
 await assert.rejects(ctx.VoiceLibrary.setAllSpeeds([{...projected,endpoint:'http://wrong.example.test'}],1.2));assert.equal(writes.length,1);
});

test('individual speed change uses existing settings sheet, without card number or credential/role mutation',async()=>{
 const {stripTypeScriptTypes}=await import('node:module');const vm=await import('node:vm');
 const src=readUiContractSource(new URL('../entry/src/main/ets/pages/VoiceManager.ets',import.meta.url),'utf8');
 const a=src.indexOf('  private onlyVoiceSpeedChanged('),b=src.indexOf('  private async applyUniformSpeed()',a);
 const writes=[],updates=[];const v={...voice('custom:fixture','openai',false),endpoint:'https://example.test',model:'fixture',voiceId:'fixture'};
 const ctx={VoiceLibrary:{invalidateImportedFailureLeases(){},async setAllSpeeds(rows,speed){writes.push([rows.map(r=>r.id),speed])},async apply(rows){return rows.map(r=>({...r,speed:1.3}))}},Speech:{refreshVoiceConfig(){updates.push('refresh')}}};
 vm.createContext(ctx);vm.runInNewContext(stripTypeScriptTypes('class Manager{'+src.slice(a,b)+'};globalThis.Manager=Manager;'),ctx);
 const ui=Object.assign(new ctx.Manager(),{pageShown:true,voices:[v],edited:v,editId:v.id,editName:v.name,editGender:v.gender,editAges:v.ages,editDescription:v.description,editSpeed:1.3,editEndpoint:v.endpoint,editModel:v.model,editVoiceId:v.voiceId,custom:true,editKeyChanged:false,editVisible:true,toast(){},publishVoiceCatalog(rows){updates.push(rows[0].speed)}});
 assert.ok(ui.onlyVoiceSpeedChanged());ui.editKeyChanged=true;assert.equal(ui.onlyVoiceSpeedChanged(),false);ui.editKeyChanged=false;await ui.save();
 assert.deepEqual(JSON.parse(JSON.stringify(writes)),[[['custom:fixture'],1.3]]);assert.deepEqual(updates,['refresh',1.3]);assert.equal(ui.editVisible,false);assert.equal(v.speed,1);
 const card=src.slice(src.indexOf('@Builder voiceCard('),src.indexOf('@Builder voiceDeleteAction('));
 assert.doesNotMatch(card,/voiceQuickSpeed_|\.speed\.toFixed/);
 assert.match(src,/Text\('默认语速'\)/);
 const speech=readUiContractSource(new URL('../entry/src/main/ets/service/Speech.ets',import.meta.url),'utf8');
 const panel=readUiContractSource(new URL('../entry/src/main/ets/components/ListeningPanel.ets',import.meta.url),'utf8');
 assert.match(speech,/role\.speed=result\?\.speed\|\|1/);assert.match(speech,/narrator\.speed = selectedNarrator\.speed/);
 assert.match(panel,/role\.speed = this\.roleSpeed/);assert.doesNotMatch(panel,/VoiceLibrary\.setAllSpeeds/);
});
