import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {stripTypeScriptTypes} from 'node:module';
import vm from 'node:vm';
const source=readFileSync(new URL('../entry/src/main/ets/service/Speech.ets',import.meta.url),'utf8');
function method(name){const a=source.indexOf('  static '+name),b=source.indexOf('\n  ',a+3);assert.ok(a>=0,name);const tail=source.slice(a+3);const end=tail.search(/\n  (?:static |private static )/);return source.slice(a,a+3+end);}
function fixture(){
 let requestResolve;const prompts=[],calls=[];const plugin={manifest:{id:'original-plugin'}};
 const ctx={Library:{copyAccountReadingOwner(){}},Plugins:{list:async()=>[plugin],requestVoiceConsent:async(_p,voice,confirm,requireObserved)=>{assert.equal(requireObserved,true);calls.push(voice);return await confirm('https://region.example.test');}}};
 vm.createContext(ctx);vm.runInContext(stripTypeScriptTypes('class Speech{'+method('blockedVoiceRetryAvailable(')+method('async requestBlockedVoiceConsent(')+'};globalThis.Speech=Speech;'),ctx);
 const s=ctx.Speech;Object.assign(s,{token:4,voiceGeneration:7,playing:false,resumeBook:{id:'original',chapter:2,paragraph:3,character:5},blockedPluginRoute:{bookId:'original',token:4,voiceGeneration:7,pluginId:'original-plugin',voiceId:'role-actual'}});
 const confirm=(message)=>{prompts.push(message);return new Promise(r=>requestResolve=r)};
 return{s,calls,prompts,confirm,resolve:v=>requestResolve(v)};
}
test('explicit retry requests actual failed role voice and returns exact preserved anchor only after approval',async()=>{
 const f=fixture();assert.equal(f.s.blockedVoiceRetryAvailable('other'),false);assert.equal(f.s.blockedVoiceRetryAvailable('original'),true);
 const op=f.s.requestBlockedVoiceConsent('original',f.confirm);await new Promise(resolve=>setImmediate(resolve));
 assert.deepEqual(f.calls,['role-actual']);assert.deepEqual(f.prompts,['https://region.example.test']);
 f.resolve(true);const b=await op;assert.equal(b.chapter,2);assert.equal(b.paragraph,3);assert.equal(b.character,5);
});
test('denial and changed session cannot resume original request',async()=>{
 const f=fixture();const op=f.s.requestBlockedVoiceConsent('original',f.confirm);await new Promise(resolve=>setImmediate(resolve));f.resolve(false);assert.equal(await op,undefined);
 const g=fixture();const late=g.s.requestBlockedVoiceConsent('original',g.confirm);await new Promise(resolve=>setImmediate(resolve));g.s.token++;g.resolve(true);assert.equal(await late,undefined);
});
test('Player explicit retry waits for exact confirmation, starts preserved anchor once and never starts after page leaves',async()=>{
 const page=readFileSync(new URL('../entry/src/main/ets/pages/Player.ets',import.meta.url),'utf8');
 const a=page.indexOf('  private async retryBlockedPluginVoice()'),b=page.indexOf('  private async togglePlayback()',a);
 assert.ok(a>=0&&b>a); const code=stripTypeScriptTypes('class Player{'+page.slice(a,b)+'};globalThis.Player=Player;');
 function make(loginAllowed=true){
   let decision;const starts=[],prompts=[];const anchor={id:'original',chapter:2,paragraph:3,character:5};
   const ctx={Speech:{requestBlockedVoiceConsent:async(_id,confirm)=>await confirm('https://region.example.test')?anchor:undefined,start:async b=>{starts.push(b);}},'$r':v=>v};vm.createContext(ctx);vm.runInContext(code,ctx);
   const r=new ctx.Player();Object.assign(r,{routeRetryPending:false,appAppearanceVisible:true,pageReady:true,book:{id:'original'},loadGeneration:2,async playerGenerationLogin(active){return loginAllowed&&active()},getUIContext:()=>({getPromptAction:()=>({showDialog:({message})=>{prompts.push(message);return new Promise(res=>decision=res)}})})});
   return{r,starts,prompts,decide:index=>decision({index})};
 }
 const noAccount=make(false);const accountIndependent=noAccount.r.retryBlockedPluginVoice();await new Promise(r=>setImmediate(r));assert.equal(noAccount.prompts.length,1);assert.equal(noAccount.starts.length,0);noAccount.decide(0);await accountIndependent;assert.equal(noAccount.starts.length,0);
 const f=make();const first=f.r.retryBlockedPluginVoice();await new Promise(r=>setImmediate(r));await f.r.retryBlockedPluginVoice();assert.equal(f.prompts.length,1);assert.equal(f.starts.length,0);f.decide(1);await first;assert.equal(f.starts.length,1);assert.equal(f.starts[0].character,5);
 const g=make();const denied=g.r.retryBlockedPluginVoice();await new Promise(r=>setImmediate(r));g.decide(0);await denied;assert.equal(g.starts.length,0);
 const h=make();const late=h.r.retryBlockedPluginVoice();await new Promise(r=>setImmediate(r));h.r.appAppearanceVisible=false;h.decide(1);await late;assert.equal(h.starts.length,0);
});