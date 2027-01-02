import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import {createHash} from 'node:crypto';
import {stripTypeScriptTypes} from 'node:module';
import {localizeText} from '../entry/src/main/ets/service/AppLanguage.ts';
const src=fs.readFileSync(new URL('../entry/src/main/ets/pages/Settings.ets',import.meta.url),'utf8');
const about=fs.readFileSync(new URL('../entry/src/main/ets/pages/About.ets',import.meta.url),'utf8');
function extract(source,method){const a=source.indexOf('  private '+method),b=source.indexOf('\n  }',a);assert.ok(a>=0&&b>a,method);return source.slice(a,b+4).replace(/^  private /,'  ');}
function harness(kind,{failOpen=false,failCopy=false,choice=0,pause=false}={}){
 const calls=[];let resolve;const wait=new Promise(r=>resolve=r);const ctx={pasteboard:{MIMETYPE_TEXT_PLAIN:'text/plain',createData:(type,text)=>({type,text}),getSystemPasteboard:()=>({setData:async data=>{calls.push(['copy',data]);if(failCopy)throw Error('error');}})},$r:v=>v};
 const methods=kind==='github'?[extract(about,'async openCommunityGithub()')]:[extract(src,'async openCommunityQq()'),extract(src,'async copyCommunityQq()')];
 vm.createContext(ctx);vm.runInContext(stripTypeScriptTypes('class P{'+methods.join('\n')+'};globalThis.P=P;'),ctx);
 const open=async (...args)=>{calls.push(['link',...args]);if(failOpen)throw Error('error');};const p=new ctx.P();Object.assign(p,{disposed:false,pageActive:true,accountAppActive:true,pageShown:true,section:'',communityLinkOpening:false,communityLinkGeneration:0,t:s=>s,toast:s=>calls.push(['toast',s]),context:()=>({openLink:open}),getUIContext:()=>({getHostContext:()=>({openLink:open}),getPromptAction:()=>({async showDialog(config){calls.push(['confirm',config.title]);return pause?await wait:{index:choice};}})})});
 return{p,calls,resolve:choice=>resolve({index:choice})};
}
const plain=v=>JSON.parse(JSON.stringify(v));
test('GitHub appears only in About; QQ retains exclusive short and long press without an extra copy button',()=>{
 assert.doesNotMatch(src,/settingsCommunityGithub|openCommunityGithub|github\.com\/VON1215\/YeYin/);assert.match(about,/id\('aboutCommunityGithub'\)/);assert.match(about,/this\.openCommunityGithub\(\)/);
 const start=src.indexOf(".id('settingsAbout')"),end=src.indexOf(".id('personalSettingsList')",start);assert.match(src.slice(start,end),/this\.communityLinks\(\)/);
 const qq=src.slice(src.indexOf('@Builder communityLinks()'),src.indexOf('@Builder previewBook'));
 assert.match(qq,/id\('settingsCommunityQqOpen'\)/);assert.match(qq,/GestureMode\.Exclusive,\s*LongPressGesture\(\{ repeat: false, duration: 500 \}\)\.onAction\(\(\) => this.copyCommunityQq\(\)\),\s*TapGesture\(\{ count: 1 \}\)\.onAction\(\(\) => this.openCommunityQq\(\)\)/);
 assert.doesNotMatch(qq,/\.onClick\(|settingsCommunityQqCopy|Button\(/);assert.match(qq,/Text\('1072627710'\)/);assert.ok(qq.includes("Text(this.t('问题反馈'))"));assert.ok(!qq.includes("Text(this.t('QQ交流群'))"));assert.equal(localizeText('问题反馈','en'),'Feedback');assert.equal(localizeText('问题反馈','zh-Hant'),'問題回饋');
});
test('explicit native confirmation is required for both exact external destinations; cancel and copy never navigate',async()=>{
 const gc=harness('github'),qc=harness('qq');await gc.p.openCommunityGithub();await qc.p.openCommunityQq();await qc.p.copyCommunityQq();assert.equal(gc.calls.filter(c=>c[0]==='link').length,0);assert.equal(qc.calls.filter(c=>c[0]==='link').length,0);assert.deepEqual(plain(qc.calls.slice(-2)),[['copy',{type:'text/plain',text:'1072627710'}],['toast','群号已复制']]);
 const g=harness('github',{choice:1}),q=harness('qq',{choice:1});await g.p.openCommunityGithub();await q.p.openCommunityQq();const gl=g.calls.find(c=>c[0]==='link'),ql=q.calls.find(c=>c[0]==='link');assert.deepEqual(plain(gl),['link','https://github.com/VON1215/YeYin',{appLinkingOnly:false}]);assert.deepEqual(plain(ql[2]),{appLinkingOnly:false});assert.ok(createHash('sha256').update(ql[1]).digest('hex')==='7d7b4626a269e79390bbf4d06db552a16c167015ee4298bb94966dbfd53e25dd','exact official invite mismatch');
 const failed=harness('qq',{choice:1,failOpen:true,failCopy:true});await failed.p.openCommunityQq();await failed.p.copyCommunityQq();assert.deepEqual(plain(failed.calls.filter(c=>c[0]==='toast')),[['toast','暂时无法打开QQ群，可复制群号手动搜索'],['toast','复制失败，请重试']]);
});
test('double tap and hiding/reopening route invalidate stale confirmation for both destinations',async()=>{
 for(const kind of ['github','qq']){const h=harness(kind,{pause:true});const method=kind==='github'?'openCommunityGithub':'openCommunityQq';const job=h.p[method]();await h.p[method]();assert.equal(h.calls.filter(c=>c[0]==='confirm').length,1);h.p.communityLinkGeneration++;h.resolve(1);await job;assert.equal(h.calls.filter(c=>c[0]==='link').length,0);assert.equal(h.p.communityLinkOpening,false);}
 for(const key of ['确认','确认跳转','即将打开 GitHub 仓库，是否继续？','即将打开 QQ 交流群，是否继续？']){assert.notEqual(localizeText(key,'en'),key);assert.notEqual(localizeText(key,'zh-Hant'),key);}
 assert.match(src,/private hideSettingsPage\(\): void \{[\s\S]*?communityLinkGeneration\+\+/);assert.match(about,/private activeChanged\(\): void \{[\s\S]*?communityLinkGeneration\+\+/);
});
