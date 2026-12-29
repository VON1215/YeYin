import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import {stripTypeScriptTypes} from 'node:module';
const source=readFileSync(new URL('../entry/src/main/ets/pages/Settings.ets',import.meta.url),'utf8');
const extract=name=>{
 const a=source.indexOf('  private '+name+'(');assert.ok(a>=0,name);
 const b=source.indexOf('\n  }',a);assert.ok(b>a,name);return source.slice(a,b+4);
};
test('retained Settings samples a newly verified cached avatar before native onShown; outgoing display remains sealed',()=>{
 let phase='signedOut',generation=1,pixels,profile='unrequested',nickname='',uri='',networkCalls=0;
 const status=()=>({phase,profilePhase:profile,nickname,avatarUri:uri});
 const ctx={HuaweiAccount:{status,sessionGeneration:()=>generation,cachedAvatar:(u,g)=>u===uri&&g===generation?pixels:undefined,cachedDisplayAvatar:g=>g===generation?pixels:undefined,
  restore(){networkCalls++;throw Error('route must not restore')},profile(){networkCalls++;throw Error('route must not request profile')},loadAvatar(){networkCalls++;throw Error('route must not fetch avatar')}},
  Library:{style:{animation:'slide',hideReadingStatusBar:true}},WindowStyle:{apply(){},statusTopInset:async()=>48},normalizePageMotion:v=>v};
 vm.runInNewContext(stripTypeScriptTypes('class S{'+['showSettingsPage','hideSettingsPage','onSettingsNavigationShown','onHuaweiAccountDisplay','onAccountAppActive','refreshHuaweiAvatar'].map(extract).join('\n')+'};globalThis.S=S;'),ctx);
 const ui=Object.assign(new ctx.S(),{disposed:false,pageActive:false,accountAppActive:true,navigationShown:false,section:'',huaweiAccountStatus:status(),huaweiAvatarGeneration:-1,huaweiAvatarRevision:0,huaweiAvatarUri:'',huaweiAvatar:undefined,
  tv:()=>({statusInk:'#000'}),pageBacking:()=> '#fff',updateNavigationInset(){},settingsSaving:()=>false,seedSettingsDisplay(){},cancelVoiceSummary(){},async load(){},refreshHuaweiSync(){}});
 phase='authorized';generation=2;profile='available';nickname='Reader';uri='https://avatar.example.invalid/granted';pixels={id:'decoded'};
 ui.onHuaweiAccountDisplay();assert.equal(ui.huaweiAccountStatus.phase,'signedOut','hidden route ignores display revision');
 ui.showSettingsPage();assert.equal(ui.settingsReadStarted,undefined,'optional work still deferred until onShown');
 assert.equal(ui.huaweiAccountStatus.nickname,'Reader');assert.equal(ui.huaweiAvatar,pixels,'cached avatar is visible in incoming first frame');
 const revision=ui.huaweiAvatarRevision;ui.onHuaweiAccountDisplay();assert.equal(ui.huaweiAvatarRevision,revision,'unchanged cached image never repaints via duplicate revision');
 ui.hideSettingsPage();phase='signedOut';generation=3;profile='unrequested';nickname='';uri='';pixels=undefined;
 ui.onHuaweiAccountDisplay();assert.equal(ui.huaweiAvatar.id,'decoded','outgoing native transition is not mutated');
 ui.showSettingsPage();assert.equal(ui.huaweiAccountStatus.phase,'signedOut');assert.equal(ui.huaweiAvatar,undefined);assert.equal(ui.huaweiAvatarGeneration,-1);
 assert.equal(networkCalls,0);
});
