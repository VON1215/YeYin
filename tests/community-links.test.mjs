import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import {stripTypeScriptTypes} from 'node:module';
import {localizeText} from '../entry/src/main/ets/service/AppLanguage.ts';
const src=fs.readFileSync(new URL('../entry/src/main/ets/pages/Settings.ets',import.meta.url),'utf8');
const about=fs.readFileSync(new URL('../entry/src/main/ets/pages/About.ets',import.meta.url),'utf8');
function extract(source,method){const a=source.indexOf('  private '+method),b=source.indexOf('\n  }',a);assert.ok(a>=0&&b>a,method);return source.slice(a,b+4).replace(/^  private /,'  ');}
function harness({failOpen=false,choice=0,pause=false}={}){
 const calls=[];let resolve;const wait=new Promise(r=>resolve=r);const ctx={nativeDialogBackground:()=>undefined,nativeDialogBlur:()=>undefined,$r:v=>v};
 vm.createContext(ctx);vm.runInContext(stripTypeScriptTypes('class P{'+extract(about,'async openCommunityGithub()')+'};globalThis.P=P;'),ctx);
 const open=async (...args)=>{calls.push(['link',...args]);if(failOpen)throw Error('error');};const p=new ctx.P();Object.assign(p,{disposed:false,pageActive:true,accountAppActive:true,pageShown:true,section:'',communityLinkOpening:false,communityLinkGeneration:0,t:s=>s,toast:s=>calls.push(['toast',s]),context:()=>({openLink:open}),getUIContext:()=>({getHostContext:()=>({openLink:open}),getPromptAction:()=>({async showDialog(config){calls.push(['confirm',config.title]);return pause?await wait:{index:choice};}})})});
 return{p,calls,resolve:choice=>resolve({index:choice})};
}
const plain=v=>JSON.parse(JSON.stringify(v));
test('GitHub appears only in About; obsolete QQ group entry and invite removed from Settings',()=>{
 assert.doesNotMatch(src,/settingsCommunityGithub|openCommunityGithub|github\.com\/VON1215\/YeYin/);assert.match(about,/id\('aboutCommunityGithub'\)/);assert.match(about,/this\.openCommunityGithub\(\)/);
 assert.doesNotMatch(src,/communityLinks\(|CommunityQq|qun\.qq\.com|QQ交流群/);
});
test('explicit native confirmation required for exact GitHub destination; cancel never navigates',async()=>{
 const gc=harness();await gc.p.openCommunityGithub();assert.equal(gc.calls.filter(c=>c[0]==='link').length,0);
 const g=harness({choice:1});await g.p.openCommunityGithub();const gl=g.calls.find(c=>c[0]==='link');assert.deepEqual(plain(gl),['link','https://github.com/VON1215/YeYin',{appLinkingOnly:false}]);
 const failed=harness({choice:1,failOpen:true});await failed.p.openCommunityGithub();assert.equal(failed.calls.filter(c=>c[0]==='link').length,1);
});
test('double tap and hiding/reopening invalidate stale GitHub confirmation',async()=>{
 const h=harness({pause:true});const job=h.p.openCommunityGithub();await h.p.openCommunityGithub();assert.equal(h.calls.filter(c=>c[0]==='confirm').length,1);h.p.communityLinkGeneration++;h.resolve(1);await job;assert.equal(h.calls.filter(c=>c[0]==='link').length,0);assert.equal(h.p.communityLinkOpening,false);
 for(const key of ['确认','确认跳转','即将打开 GitHub 仓库，是否继续？']){assert.notEqual(localizeText(key,'en'),key);assert.notEqual(localizeText(key,'zh-Hant'),key);}
 assert.match(about,/private activeChanged\(\): void \{[\s\S]*?communityLinkGeneration\+\+/);
});