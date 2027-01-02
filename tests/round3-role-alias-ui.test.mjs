import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import {stripTypeScriptTypes} from 'node:module';
const src=fs.readFileSync(new URL('../entry/src/main/ets/components/ListeningPanel.ets',import.meta.url),'utf8');
function method(name){const a=src.indexOf('  private '+name+'(');let start=a;if(start<0)start=src.indexOf('  private async '+name+'(');assert.ok(start>=0,name);const r=/\n  (?:private |@Builder |build\()/g;r.lastIndex=start+4;return src.slice(start,r.exec(src).index).replace(/^  private /,'  ');}
function harness({answer=1,fail=false}={}){
 const narrator={name:'旁白',voice:'system:13',speed:1},source={name:'阿明',voice:'source',speed:1.4},target={name:'明远',voice:'target',speed:0.9};
 const cast={roles:[narrator,source,target],aliases:[{alias:'小明',target:'阿明'}]};const calls=[];const toasts=[];
 const ctx={appUiText:v=>v,nativeDialogBackground:()=>undefined,nativeDialogBlur:()=>undefined,listeningRoleRows:(roles,voices,order)=>({roles,order}),$r:v=>v,Library:{async setSetting(key,value){calls.push(['order',key,JSON.parse(value)])}},Speech:{async setRoleAliases(book,name,aliases){calls.push(['aliases',book.id,name,Array.from(aliases)]);if(fail)throw Error('别名冲突');return {...cast,aliases:Array.from(aliases,a=>({alias:a,target:name}))}},async mergeRoles(book,source,target){calls.push(['merge',book.id,source,target]);if(fail)throw Error('合并失败');return {roles:[narrator,cast.roles[2]],aliases:[{alias:source,target}]}}}};
 vm.runInNewContext(stripTypeScriptTypes('class Panel{'+['aliasesFor','mergeOptions','openAliases','saveAliases','mergeIntoRole','toggleRoleTrait'].map(method).join('\n')+'};globalThis.Panel=Panel;'),ctx);
 const p=Object.assign(new ctx.Panel(),{book:{id:'fixture'},cast,voices:[],roleOrder:['明远','阿明','旁白'],draftRoleIdentity:'阿明',view:'role',roleName:'未保存的名称',roleTraits:['温柔'],selectedVoice:'source',roleSpeed:1.4,disposed:false,analyzing:false,savingRole:false,roleIndexByIdentity:n=>cast.roles.findIndex(r=>r.name===n),stopPreviewIfNeeded(){},roleSource:{replace(v){calls.push(['rows',v])}},getUIContext:()=>({getPromptAction:()=>({async showDialog(){calls.push(['confirm']);return {index:answer}},showToast({message}){toasts.push(message)}})})});return {p,calls,toasts,cast};
}
const plain=value=>JSON.parse(JSON.stringify(value));
test('role settings expose only aliases, merge, and traits, not manual per-sentence speaker edits',()=>{
 assert.match(src,/id\('listeningRoleAliases'\)/);assert.match(src,/id\('listeningAliasSave'\)/);assert.match(src,/id\('listeningMergeRole'\)/);assert.match(src,/id\('listeningRoleTrait_' \+ trait\)/);assert.doesNotMatch(src,/correctSpeaker|resetSpeakerCorrection|chapterSpeakers/);
});
test('alias editing is independent of unsaved name and voice; split punctuation and persist explicit target',async()=>{
 const {p,calls}=harness();p.openAliases();assert.equal(p.view,'aliases');assert.equal(p.aliasDraft,'小明');p.aliasDraft='小明、老明,明哥\n明儿';await p.saveAliases();assert.deepEqual(plain(calls[0]),['aliases','fixture','阿明',['小明','老明','明哥','明儿']]);assert.equal(p.view,'role');assert.equal(p.roleName,'未保存的名称');assert.equal(p.selectedVoice,'source');assert.equal(p.roleSpeed,1.4);
});
test('alias conflict keeps the draft and shows error without pretending to save',async()=>{
 const {p,calls}=harness({fail:true});p.openAliases();p.aliasDraft='明远';await p.saveAliases();assert.equal(p.view,'aliases');assert.equal(p.aliasError,'别名冲突');assert.equal(p.aliasDraft,'明远');assert.equal(p.savingRole,false);assert.equal(calls.length,1);
});
test('merge confirmation is required; target keeps existing voice, speed and ordering',async()=>{
 const no=harness({answer:0});no.p.openAliases();no.p.mergeTarget='明远';await no.p.mergeIntoRole();assert.deepEqual(plain(no.calls),[['confirm']]);assert.equal(no.p.view,'aliases');
 const yes=harness();yes.p.openAliases();assert.deepEqual(plain(yes.p.mergeOptions()),['明远']);yes.p.mergeTarget='明远';await yes.p.mergeIntoRole();assert.deepEqual(plain(yes.calls.slice(0,3)),[['confirm'],['merge','fixture','阿明','明远'],['order','roleDisplayOrder:fixture',['明远','旁白']]]);assert.equal(yes.p.cast.roles[1].voice,'target');assert.equal(yes.p.cast.roles[1].speed,0.9);assert.equal(yes.p.view,'list');
});
test('narrator cannot open the merge and alias editor; trait toggles are explicit, use supported four-value limit',()=>{
 const {p,toasts}=harness();p.draftRoleIdentity='旁白';p.openAliases();assert.equal(p.view,'role');p.toggleRoleTrait('冷静');p.toggleRoleTrait('坚定');p.toggleRoleTrait('严肃');p.toggleRoleTrait('活泼');assert.equal(p.roleTraits.length,4);assert.equal(toasts.length,1);p.toggleRoleTrait('温柔');assert.ok(!p.roleTraits.includes('温柔'));
});
test('metadata-only correction saves even if a character has no available voice and leaves it eligible for automatic matching',async()=>{
 const calls=[];class Role{};const initial={name:'阿明',gender:'未知',age:'',voice:'',speed:1,voiceSelection:'auto'};
 const ctx={appUiText:v=>v,nativeDialogBackground:()=>undefined,nativeDialogBlur:()=>undefined,Role,listeningRoleRows:roles=>roles,listeningActionError:e=>e.message,Speech:{async saveRoleEdit(book,old,role){calls.push([book.id,old,JSON.parse(JSON.stringify(role))]);return {roles:[{name:'旁白'},role],aliases:[]}},async requestVoiceConsent(){throw Error('metadata-only change must not request network')}}};
 vm.runInNewContext(stripTypeScriptTypes('class Panel{'+['roleIndexByIdentity','saveRole'].map(method).join('\n')+'};globalThis.Panel=Panel;'),ctx);
 const p=Object.assign(new ctx.Panel(),{book:{id:'fixture'},cast:{roles:[{name:'旁白'},initial]},roleOrder:[],roleSource:{replace(){}},voices:[],view:'role',ready:true,draftRoleIdentity:'阿明',roleName:'阿明',roleGender:'男',roleAge:'成人',roleTraits:['沉稳'],roleSpeed:1,selectedVoice:'',stopPreviewIfNeeded(){},failEdit(m){throw Error(m)}});
 await p.saveRole();assert.equal(calls.length,1);assert.equal(calls[0][2].manualIdentity,true);assert.equal(calls[0][2].voiceSelection,'auto');assert.equal(calls[0][2].gender,'男');assert.deepEqual(plain(calls[0][2].traits),['沉稳']);assert.equal(p.view,'list');
});