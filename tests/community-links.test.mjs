import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import {createHash} from 'node:crypto';
import {stripTypeScriptTypes} from 'node:module';
const src=fs.readFileSync(new URL('../entry/src/main/ets/pages/Settings.ets',import.meta.url),'utf8');
function harness(failOpen=false,failCopy=false){
 const start=src.indexOf('  private async openCommunityGithub()');
 const end=src.indexOf('  private loginChanged()',start);assert.ok(start>=0&&end>start);
 const calls=[];const ctx={pasteboard:{MIMETYPE_TEXT_PLAIN:'text/plain',createData:(type,text)=>({type,text}),getSystemPasteboard:()=>({setData:async data=>{calls.push(['copy',data]);if(failCopy)throw Error('error');}})}};
 vm.createContext(ctx);
 vm.runInContext(stripTypeScriptTypes('class P{'+src.slice(start,end).replace(/private /g,'')+'};globalThis.P=P;'),ctx);
 const p=new ctx.P();Object.assign(p,{t:s=>s,toast:s=>calls.push(['toast',s]),getUIContext:()=>({getHostContext:()=>({openLink:async (...args)=>{calls.push(['link',...args]);if(failOpen)throw Error('error');},startAbility:async want=>{calls.push(['launch',want]);if(failOpen)throw Error('error');}})})});
 return {p,calls};
}
const plain=v=>JSON.parse(JSON.stringify(v));
test('personal settings footer wires fixed GitHub, honest QQ open and separate copy controls',()=>{
 const start=src.indexOf(".id('settingsAbout')");const end=src.indexOf(".id('personalSettingsList')",start);
 assert.ok(start>=0&&end>start);assert.match(src.slice(start,end),/this\.communityLinks\(\)/);
 assert.match(src,/id\('settingsCommunityGithub'\)[^\n]*/);assert.match(src,/id\('settingsCommunityQqOpen'\)[^\n]*\.onClick\(\(\) => this.openCommunityQq\(\)\)/);
 assert.match(src,/id\('settingsCommunityQqCopy'\)[^\n]*\.onClick\(\(\) => this.copyCommunityQq\(\)\)/);
});
test('actual handlers call official system APIs and never send or join a group',async()=>{
 const {p,calls}=harness();await p.openCommunityGithub();await p.openCommunityQq();await p.copyCommunityQq();
  assert.equal(calls.length,4);
 assert.deepEqual(plain(calls[0]),['link','https://github.com/VON1215/YeYin',{appLinkingOnly:false}]);
 assert.equal(calls[1][0],'link');assert.deepEqual(plain(calls[1][2]),{appLinkingOnly:false});
 // Check exact supplied invitation without printing the URL or embedded identifiers.
 assert.ok(createHash('sha256').update(calls[1][1]).digest('hex')==='7d7b4626a269e79390bbf4d06db552a16c167015ee4298bb94966dbfd53e25dd','exact official invite mismatch');
 const qq=new URL(calls[1][1]);assert.ok(qq.origin==='https://qun.qq.com'&&qq.pathname==='/universal-share/share','unexpected QQ share target');
 assert.ok(JSON.parse(Buffer.from(qq.searchParams.get('busi_data'),'base64').toString('utf8')).groupCode==='1072627710','wrong group number');
 assert.deepEqual(plain(calls.slice(2)),[['copy',{type:'text/plain',text:'1072627710'}],['toast','群号已复制']]);
 const failed=harness(true,true);await failed.p.openCommunityGithub();await failed.p.openCommunityQq();await failed.p.copyCommunityQq();
 assert.deepEqual(plain(failed.calls.filter(c=>c[0]==='toast')),[['toast','暂时无法打开GitHub'],['toast','暂时无法打开QQ群，可复制群号手动搜索'],['toast','复制失败，请重试']]);
});
