import { simplifiedUiText } from './ui-contract-source.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import {stripTypeScriptTypes} from 'node:module';
import {chooseNarratorGenderVoice, narratorVoiceGender, narratorVoiceSelectionError} from '../entry/src/main/ets/service/ListeningRows.ts';
const sources={
 panel:fs.readFileSync(new URL('../entry/src/main/ets/components/ListeningPanel.ets',import.meta.url),'utf8'),
 legacy:fs.readFileSync(new URL('../entry/src/main/ets/pages/Listening.ets',import.meta.url),'utf8')
};
const female={id:'system:13',provider:'system',gender:'女',enabled:true};
const male={id:'local:fixtureMale',provider:'local',gender:'男',enabled:true,speed:0.9};
const remote={id:'fixture:maleRemote',provider:'plugin',gender:'男',enabled:true,speed:0.6};
const oldMale={id:'system:21',provider:'system',gender:'男',enabled:true};
const hidden={...male,id:'hidden',hidden:true},disabled={...male,id:'disabled',enabled:false}, autoDisabled={...male,id:'blocked',autoDisabled:true};
test('gender-only selection uses available matching voice, not an invalid retired built-in or disabled voice',()=>{
 assert.equal(chooseNarratorGenderVoice('男', female.id,[female,oldMale,hidden,disabled,autoDisabled]),'');
 assert.equal(chooseNarratorGenderVoice('男', female.id,[female,remote,male]),male.id);
 assert.equal(chooseNarratorGenderVoice('男', remote.id,[female,remote,male]),remote.id);
 assert.equal(chooseNarratorGenderVoice('女', male.id,[female,male]),female.id);
 assert.equal(chooseNarratorGenderVoice('未知', male.id,[female,male]),male.id);
 assert.equal(narratorVoiceGender({...female,gender:'男'}),'女','system female cannot become male from user-edited metadata');
 assert.ok(narratorVoiceSelectionError('男',female));
 assert.ok(narratorVoiceSelectionError('男',oldMale));
 assert.equal(narratorVoiceSelectionError('男',male),'');
});
function method(source,name){
 const i=source.indexOf('  private '+name+'(');assert.ok(i>=0,name);
 const re=/\n  (?:private |@Builder |build\()/g;re.lastIndex=i+4;return source.slice(i,re.exec(source).index);
}
for(const [entry,src] of Object.entries(sources)){
 test(entry+' actual gender handler changes voice but preserves speed; no matching male means no female preview',()=>{
   assert.match(src,/\.onSelect\(\(index: number, _: string\) => this.changeRoleGender\(\['未知', '女', '男'\]\[index\] \|\| '未知'\)\)/);
   const ctx={appUiText:simplifiedUiText,chooseNarratorGenderVoice,narratorVoiceGender,narratorVoiceSelectionError};
   vm.runInNewContext(stripTypeScriptTypes('class Panel{'+['changeRoleGender','selectRoleVoice'].map(n=>method(src,n)).join('\n')+'};globalThis.Panel=Panel;'),ctx);
   const p=Object.assign(new ctx.Panel(),{roleName:'旁白',draftRoleIdentity:'旁白',activeRole:0,
     cast:{roles:[{name:'旁白',voice:female.id}]},voices:[female,male],roleGender:'女',selectedVoice:female.id,roleSpeed:1.4,
     stopPreviewIfNeeded(){},stopPreviewForSelection(){},getUIContext:()=>({getPromptAction:()=>({showToast(){}})})});
   p.changeRoleGender('男');assert.equal(p.roleGender,'男');assert.equal(p.selectedVoice,male.id);assert.equal(p.roleSpeed,1.4);
   p.selectRoleVoice(female);assert.equal(p.roleGender,'女');assert.equal(p.selectedVoice,female.id);
   p.voices=[female];p.changeRoleGender('男');assert.equal(p.roleGender,'男');assert.equal(p.selectedVoice,'');assert.equal(p.roleSpeed,1.4);
   p.roleName='角色 B';p.draftRoleIdentity='角色 B';p.activeRole=1;p.cast.roles.push({name:'角色 B',voice:'chosen'});p.selectedVoice='chosen';
   p.changeRoleGender('女');assert.equal(p.selectedVoice,'chosen','character metadata does not override explicit role voice');
 });
}
for(const [entry,src] of Object.entries(sources)){
 test(entry+' actual save rejects an old contradictory narrator combination and persists a matching voice and independent rate',async()=>{
   const i=src.indexOf('  private async saveRole(');const next=/\n  (?:private |@Builder |build\()/g;next.lastIndex=i+4;
   const calls=[],errors=[];
   class Role{}
   const ctx={appUiText:simplifiedUiText,Role,narratorVoiceSelectionError,listeningActionError:e=>e.message,listeningRoleRows:roles=>roles,
      Speech:{async requestVoiceConsent(voice){calls.push(['authorize',voice.id]);return true;},async renameRole(){},async saveCast(id,cast){calls.push(['save',id,JSON.parse(JSON.stringify(cast))]);},async saveRoleEdit(book,oldName,role){const cast={roles:[role]};calls.push(['save',book.id,JSON.parse(JSON.stringify(cast))]);return cast;}}};
   const extra=entry==='panel'?method(src,'roleIndexByIdentity'):'';
   vm.runInNewContext(stripTypeScriptTypes('class Panel{'+extra+'\n'+src.slice(i,next.exec(src).index)+'};globalThis.Panel=Panel;'),ctx);
   const p=Object.assign(new ctx.Panel(),{view:'role',ready:true,pageShown:true,disposed:false,roleName:'旁白',draftRoleIdentity:'旁白',activeRole:0,book:{id:'fixture'},cast:{roles:[{name:'旁白',voice:female.id,gender:'女',speed:1.4}]},voices:[female,male],roleGender:'男',roleAge:'青年',selectedVoice:female.id,roleSpeed:1.4,roleSource:{replace(){}},stopPreviewIfNeeded(){},failEdit(m){errors.push(m)},getUIContext:()=>({getPromptAction:()=>({showToast:o=>errors.push(o.message)})})});
   await p.saveRole();assert.deepEqual(calls,[]);assert.match(errors.at(-1),/男声/);assert.equal(p.cast.roles[0].voice,female.id);
   p.selectedVoice=male.id;await p.saveRole();assert.deepEqual(calls[0],['authorize',male.id]);assert.equal(calls[1][2].roles[0].voice,male.id);assert.equal(calls[1][2].roles[0].gender,'男');assert.equal(calls[1][2].roles[0].speed,1.4);
 });
}
test('native narrator download and engine errors never fall back to female audio',async()=>{
 const src=fs.readFileSync(new URL('../entry/src/main/ets/service/Speech.ets',import.meta.url),'utf8');
 const extract=n=>{const a=src.indexOf('  private static async '+n+'(');assert.ok(a>0);const b=src.indexOf('\n  private static ',a+5);return src.slice(a,b);};
 const spoken=[],statuses=[],fallbacks=[];
 const ctx={appUiText:simplifiedUiText,SYSTEM_STOPPED_MESSAGE:'STOP',narrationFallbackPerson(...args){fallbacks.push(args);return 13;},console:{info(){}}};
 vm.runInNewContext(stripTypeScriptTypes('class Speech{'+extract('afterOfficialDownloadFailed')+'\n'+extract('system')+'};globalThis.Speech=Speech;'),ctx);
 const speech=Object.assign(ctx.Speech,{activeBookId:'fixture',position:{role:'旁白'},token:2,update:m=>statuses.push(m),femaleOfficialAvailable:async()=>true,prepareSystemVoice:async()=>42,
   speakOfficial:async(_text,person)=>{spoken.push(person);throw Error('fixture unsupported voice');},playbackFailures:{remember(){}}});
 await assert.rejects(speech.afterOfficialDownloadFailed(21,2,'fixture download failure'),/旁白音色不可用/);
 await assert.rejects(speech.system('Original review text.',{...male,voiceId:'42'},1.4,2,true),/旁白音色不可用/);
 assert.deepEqual(spoken,[42]);assert.deepEqual(statuses,[]);assert.deepEqual(fallbacks,[]);
});
