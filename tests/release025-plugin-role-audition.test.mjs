import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import {stripTypeScriptTypes} from 'node:module';
const read=p=>fs.readFileSync(new URL('../entry/src/main/ets/'+p,import.meta.url),'utf8');
const sources={manager:read('pages/VoiceManager.ets'),panel:read('components/ListeningPanel.ets'),legacy:read('pages/Listening.ets')};
function method(source,name){
  const start=source.indexOf('  private async '+name+'(');assert.ok(start>=0);
  const next=/\n  (?:private |@Builder |build\()/g;next.lastIndex=start+4;
  return source.slice(start,next.exec(source).index);
}
const plugin={id:'fixture:voice',provider:'plugin',pluginId:'fixture',voiceId:'voice',speed:1.3};
function setup(entry,{decision=true,cancel=false,login=true}={}){
  const calls=[],toasts=[];let authorized=false,ui;
  const Speech={
    previewBlockedMessage:()=>'',newPreviewLease:()=>1,stopPreview:async()=>{},
    async requestVoiceConsent(voice,confirm,active){
      calls.push(['authorize',voice.id]);assert.equal(await confirm('no modal'),false);
      if(cancel){ui.disposed=true;ui.pageShown=false;ui.previewSeq++;ui.previewLoginEpoch++;}
      if(!active())return false;
      authorized=decision;return decision;
    },
    async previewConcurrent(voice,speed,owner,lease){
      if(voice.provider==='plugin'&&!authorized)throw Error('fixture: missing plugin route authorization');
      calls.push(['play',voice.id,speed,owner,lease]);
    },
    async preview(voice,speed,owner){return this.previewConcurrent(voice,speed,owner);}
  };
  const ctx={Speech,requestGenerationLogin:async()=>login,isLegacyHttpVoice:()=>false,isImportedVoice:()=>false,listeningActionError:e=>e.message};
  const name=entry==='manager'?'preview':'previewVoice';
  vm.createContext(ctx);vm.runInContext(stripTypeScriptTypes('class Entry{'+method(sources[entry],name)+'};globalThis.Entry=Entry;'),ctx);
  ui=Object.assign(new ctx.Entry(),{pageShown:true,disposed:false,previewSeq:0,voiceLoadGeneration:1,previewLoginEpoch:0,voiceSheet:true,previewConsentPending:false,previewPlaying:false,
    getUIContext:()=>({getPromptAction:()=>({showToast:({message})=>toasts.push(message)})}),toast:m=>toasts.push(m),stopPreviewIfNeeded(){this.previewSeq++;this.previewPlaying=false;this.previewConsentPending=false;}});
  return {calls,toasts,ui,run:(v=plugin)=>entry==='manager'?ui.preview(v):ui.previewVoice(v,1.3,'picker:fixture:voice')};
}
for(const entry of Object.keys(sources)){
  test(entry+' plugin audition obtains the same explicit route authorization before fixed sample playback',async()=>{
    const h=setup(entry);await h.run();
    assert.deepEqual(h.calls.map(c=>c.slice(0,3)),[['authorize',plugin.id],['play',plugin.id,1.3]]);
    assert.deepEqual(h.toasts,[]);
  });
  test(entry+' denied or closed audition cannot dispatch plugin synthesis',async()=>{
    for(const opts of [{decision:false},{cancel:true},{login:false}]){
      const h=setup(entry,opts);await h.run();assert.equal(h.calls.some(c=>c[0]==='play'),false);
      assert.deepEqual(h.toasts,[]);
    }
  });
  test(entry+' system audition does not request plugin permission',async()=>{
    const h=setup(entry);await h.run({id:'system:13',provider:'system',speed:1.3});
    assert.deepEqual(h.calls.map(c=>c.slice(0,3)),[['play','system:13',1.3]]);
  });
}
