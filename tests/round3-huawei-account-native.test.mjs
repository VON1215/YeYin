import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {stripTypeScriptTypes} from 'node:module';
import vm from 'node:vm';
import {createHash} from 'node:crypto';
const file=new URL('../entry/src/main/ets/service/HuaweiAccount.ets',import.meta.url);
function harness({metadata=[{name:'client_id',value:'123456789'}],entry=true,supported=true,code='temporary-original',stateMatch=true,fail=0,paused=false,openID='synthetic-account-a',pref=new Map(),saveFail=false,flushGate,profile={},profileFail=0,silentProfileFail=0,interactiveProfileFail=0,silentProfile,profilePaused=false,avatarPaused=false,avatarOversize=false,api=26,disk=new Map(),now=()=>Date.now()}={}){
 const source=readFileSync(file,'utf8');let count=0,requests=[],release,avatarRequests=[],avatarDestroyed=0,avatarReleased=0,displayEvents=[];const waiting=new Promise(r=>release=r);
 class HuaweiIDProvider{async getHuaweiIDState(request){return {state:request.idValue===openID?1:2}}createLoginWithHuaweiIDRequest(){return{};}createAuthorizationWithHuaweiIDRequest(){return{profileRequest:true};}}
 class AuthenticationController{async executeRequest(r){count++;requests.push(r);if(r.profileRequest){if(profilePaused)await waiting;const failure=profileFail||(r.forceAuthorization?interactiveProfileFail:silentProfileFail);if(failure)throw {code:failure};return{state:r.state,data:r.forceAuthorization?profile:(silentProfile??profile)};}if(paused)await waiting;if(fail)throw {code:fail,message:'DO NOT LEAK fixture credential'};return{state:stateMatch?r.state:'wrong',data:{authorizationCode:code,idToken:'secret-fixture',openID}};}}
 let uuid=0,preferenceQueue=Promise.resolve(),accountScopeClears=0,nativeCancels=0;const cacheFs={OpenMode:{READ_ONLY:0,CREATE:1,WRITE_ONLY:2,TRUNC:4},async open(path,mode){if(mode===0&&!disk.has(path))throw Error('missing');if(mode!==0)disk.set(path,new Uint8Array());return{fd:path}},async stat(path){return{size:disk.get(path).length}},async read(path,buffer){const bytes=disk.get(path);new Uint8Array(buffer).set(bytes);return bytes.length},async write(path,buffer){disk.set(path,new Uint8Array(buffer).slice());return buffer.byteLength},async close(){},async rename(a,b){disk.set(b,disk.get(a));disk.delete(a)},async unlink(path){disk.delete(path)}};const ctx={fs:cacheFs,Date:{now},ArrayBuffer,deviceInfo:{sdkApiVersion:api},http:{RequestMethod:{GET:'GET'},HttpDataType:{ARRAY_BUFFER:'buffer'},createHttp(){return{async request(uri,options){avatarRequests.push({uri,options});if(avatarPaused)await waiting;return{responseCode:200,result:new ArrayBuffer(avatarOversize?2*1024*1024+1:8)}},destroy(){avatarDestroyed++}}}},image:{createImageSource(){return{async getImageInfo(){return{size:{width:512,height:256}}},async createPixelMap(options){assert.deepEqual(JSON.parse(JSON.stringify(options.desiredSize)),{width:128,height:64});return{async release(){avatarReleased++}}},async release(){}}}},Library:{clearAccountReadingScope(){accountScopeClears++},async readSettingsPreference(k,f){await preferenceQueue;return pref.get(k)??f},async saveSettingsPreference(k,v){const task=preferenceQueue.then(async()=>{if(saveFail)throw Error('disk');pref.set(k,v);await flushGate?.(k,v)});preferenceQueue=task.catch(()=>{});await task}},HuaweiAccountReadingTransport:{async cancel(){nativeCancels++}},HUAWEI_ACCOUNT_READING_CONSENT_KEY:'huaweiAccountReadingConsentV2',HUAWEI_AUTO_READING_DATA_CONSENT_KEY:'huaweiCloudReadingDataConsentV2',HUAWEI_AUTO_COMPOSITE_V3_CONSENT_KEY:'huaweiCloudReadingDataConsentV3',HUAWEI_AUTO_PROGRESS_CONSENT_KEY:'huaweiCloudProgressConsentV1',cryptoFramework:{createMd(){const h=createHash('sha256');return {async update(v){h.update(v.data)},async digest(){return{data:h.digest()}}}}},canIUse:()=>supported,util:{TextEncoder:class{encodeInto(s){return new TextEncoder().encode(s)}},generateRandomUUID:()=>`original-${++uuid}`},bundleManager:{BundleFlag:{GET_BUNDLE_INFO_WITH_HAP_MODULE:2,GET_BUNDLE_INFO_WITH_METADATA:32},ModuleType:{ENTRY:1},async getBundleInfoForSelf(flags){assert.equal(flags,34);return{hapModulesInfo:[{type:entry?1:2,metadata}]}}},authentication:{HuaweiIDProvider,AuthenticationController,IdType:{OPEN_ID:2,UNION_ID:3},State:{AUTHORIZED:1}}};
 Object.assign(ctx,{setTimeout,clearTimeout,setInterval,clearInterval,AppStorage:{setOrCreate(key,value){assert.equal(key,'huaweiAccountDisplayRevision');displayEvents.push({revision:value,status:ctx.HuaweiAccount.status()})}}}); vm.createContext(ctx);vm.runInContext(stripTypeScriptTypes(readFileSync(new URL('../entry/src/main/ets/service/GeneratedServiceGate.ets',import.meta.url),'utf8').replace(/\bexport /g,'')+'\nglobalThis.GeneratedServiceGate=GeneratedServiceGate;'),ctx);vm.runInContext(stripTypeScriptTypes(source.replace(/^import [^\r\n]*\r?\n/gm,'').replace(/\bexport /g,'')+'\nglobalThis.HuaweiAccount=HuaweiAccount;'),ctx);
 return {account:ctx.HuaweiAccount,gate:ctx.GeneratedServiceGate,requests,pref,disk,displayEvents,get count(){return count},release,avatarRequests,get avatarDestroyed(){return avatarDestroyed},get avatarReleased(){return avatarReleased},get accountScopeClears(){return accountScopeClears},get nativeCancels(){return nativeCancels},setIdentity(value){openID=value},setProfile(value){profile=value},setProfileFailure(value){profileFail=value}};
}
test('missing entry client ID, placeholder, duplicate or unrelated feature metadata never starts native auth',async()=>{for(const options of [{metadata:[]},{metadata:[{name:'client_id',value:'YOUR_CLIENT_ID'}]},{metadata:[{name:'client_id',value:'xxxxx'}]},{metadata:[{name:'client_id',value:'1234'},{name:'client_id',value:'5678'}]},{entry:false}]){const h=harness(options);const status=await h.account.login({});assert.equal(status.phase,'unavailable');assert.equal(h.count,0)}});
test('unsupported device does not invoke native auth',async()=>{const h=harness({supported:false});assert.equal((await h.account.login({})).phase,'unavailable');assert.equal(h.count,0)});
test('native ordinary ID request with state and nonce yields authorization only, no business account, credential or sync',async()=>{const h=harness();assert.equal(h.account.status().phase,'signedOut');const status=await h.account.login({});assert.equal(status.phase,'authorized');assert.match(status.message,/尚未绑定同步服务/);assert.equal(h.count,1);assert.equal(h.requests[0].forceLogin,true);assert.notEqual(h.requests[0].state,h.requests[0].nonce);assert.equal(h.requests[0].scopes,undefined);assert.doesNotMatch(JSON.stringify(status),/secret-fixture|temporary-original|123456789/);status.phase='signedOut';assert.equal(h.account.status().phase,'authorized')});
test('wrong response state or absent authorization code rejects native callback',async()=>{for(const options of [{stateMatch:false},{code:''}]){const h=harness(options);assert.equal((await h.account.login({})).phase,'signedOut');assert.match(h.account.status().message,/校验失败/);}});
test('native cancel, signature, not logged in, other errors return fixed safe user copy',async()=>{for(const fail of [1001502012,1001500001,1001502001,1001502009]){const h=harness({fail});const status=await h.account.login({});assert.notEqual(status.phase,'authorized');assert.doesNotMatch(status.message,/DO NOT LEAK|secret/);}});
test('rapid repeated taps share one native request; local clearing invalidates late success and cannot persist authorization',async()=>{const h=harness({paused:true});const a=h.account.login({}),b=h.account.login({});while(!h.count)await Promise.resolve();assert.equal(h.count,1);assert.equal(h.account.status().phase,'authorizing');const logout=h.account.logout();assert.equal(h.account.status().phase,'signedOut');await logout;h.release();await Promise.all([a,b]);assert.equal(h.account.status().phase,'signedOut');assert.equal(h.count,1)});

const CLOUD='huaweiCloudProgressConsentV1';
test('first launch never silently signs in; explicit authorization stores only a local recovery intent and hashed native identifier',async()=>{
 const h=harness();assert.equal((await h.account.restore({})).phase,'signedOut');assert.equal(h.count,0);
 assert.equal((await h.account.login({})).phase,'authorized');
 const saved=JSON.stringify([...h.pref]);assert.doesNotMatch(saved,/synthetic-account-a|secret-fixture|temporary-original/);assert.match(saved,/allow:[a-f0-9]{64}/);
 const restarted=harness({pref:h.pref});assert.equal(restarted.account.status().phase,'signedOut');
 const restored=await restarted.account.restore({});assert.equal(restored.phase,'authorized');assert.equal(restarted.count,1);assert.equal(restarted.requests[0].forceLogin,false);
});
test('same native account preserves independent explicit cloud consent; changed account fails closed and revokes local recovery',async()=>{
 const h=harness();await h.account.login({});h.pref.set(CLOUD,'enabled');
 const same=harness({pref:h.pref});assert.equal((await same.account.restore({})).phase,'authorized');assert.equal(h.pref.get(CLOUD),'enabled');
 const changed=harness({pref:h.pref,openID:'synthetic-account-b'});assert.equal((await changed.account.restore({})).phase,'signedOut');assert.equal(h.pref.get(CLOUD),'');
 const restarted=harness({pref:h.pref,openID:'synthetic-account-b'});assert.equal((await restarted.account.restore({})).phase,'signedOut');assert.equal(restarted.count,0);
 assert.equal((await restarted.account.login({})).phase,'authorized');assert.equal(restarted.requests[0].forceLogin,true);
});
test('missing direct native identifier may restore display but cannot reuse an unverifiable cloud grant',async()=>{
 const h=harness({openID:''});assert.equal((await h.account.login({})).phase,'authorized');h.pref.set(CLOUD,'enabled');
 const restarted=harness({pref:h.pref,openID:''});assert.equal((await restarted.account.restore({})).phase,'authorized');assert.equal(h.pref.get(CLOUD),'');
});
test('system sign-out/native revoked authorization blocks and clears recovery, transient failures never claim authorized',async()=>{
 for(const fail of [1001502001,1001502002,1001502005]){
  const h=harness();await h.account.login({});h.pref.set(CLOUD,'enabled');
  const s=harness({pref:h.pref,fail});assert.equal((await s.account.restore({})).phase,'signedOut');assert.equal(s.requests[0].forceLogin,false);
  if(fail!==1001502005){assert.equal(h.pref.get(CLOUD),'');const next=harness({pref:h.pref});await next.account.restore({});assert.equal(next.count,0)}
 }
});
test('explicit logout clears persistent recovery and late silent success cannot resurrect it; suspension invalidates current generation',async()=>{
 const h=harness();await h.account.login({});h.pref.set(CLOUD,'enabled');
 const restarted=harness({pref:h.pref,paused:true});const restore=restarted.account.restore({});while(!restarted.count)await Promise.resolve();
 const logout=restarted.account.logout();assert.equal(restarted.account.status().phase,'signedOut');await logout;restarted.release();await restore;
 assert.equal(restarted.account.status().phase,'signedOut');assert.equal(h.pref.get(CLOUD),'');const next=harness({pref:h.pref});await next.account.restore({});assert.equal(next.count,0);
 await next.account.login({});const generation=next.account.sessionGeneration();next.account.suspend();assert.notEqual(next.account.sessionGeneration(),generation);assert.equal(next.account.status().phase,'signedOut');
});
test('persistence failure cannot create a false restart authorization or cloud capability',async()=>{
 const h=harness({saveFail:true});assert.notEqual((await h.account.login({})).phase,'authorized');assert.equal(h.pref.size,0);
});
test('quick foreground return waits for obsolete native request, then shares one fresh silent attempt',async()=>{
 const initial=harness();await initial.account.login({});
 const h=harness({pref:initial.pref,paused:true});const old=h.account.restore({});while(!h.count)await Promise.resolve();
 h.account.suspend();const latest=h.account.restore({}),also=h.account.restore({});
 assert.equal(h.count,1);h.release();
 assert.equal((await old).phase,'signedOut');assert.equal((await latest).phase,'authorized');assert.equal((await also).phase,'authorized');
 assert.equal(h.count,2);assert.ok(h.requests.every(r=>r.forceLogin===false));assert.notEqual(h.requests[0].state,h.requests[1].state);
});
test('another background or logout cancels a queued foreground restoration before any new native dispatch',async()=>{
 for(const logout of [false,true]){
  const initial=harness();await initial.account.login({});
  const h=harness({pref:initial.pref,paused:true});const old=h.account.restore({});while(!h.count)await Promise.resolve();
  h.account.suspend();const next=h.account.restore({});
  if(logout){await h.account.logout()}else{h.account.suspend()}
  h.release();await Promise.all([old,next]);assert.equal(h.account.status().phase,'signedOut');assert.equal(h.count,1);
  if(logout){const restarted=harness({pref:h.pref});await restarted.account.restore({});assert.equal(restarted.count,0)}
 }
});
test('logout during an already queued explicit login preference flush writes its clear after the old grant, no resurrection after restart',async()=>{
 let release,entered=false;const gate=new Promise(r=>release=r);
 const h=harness({flushGate:async(k,v)=>{if(k==='huaweiAccountRestoreV1'&&v.startsWith('allow')){entered=true;await gate}}});
 const login=h.account.login({});while(!entered)await new Promise(r=>setImmediate(r));
 assert.match(h.pref.get('huaweiAccountRestoreV1'),/^allow:/);
 const logout=h.account.logout();assert.equal(h.account.status().phase,'signedOut');release();await Promise.all([login,logout]);
 assert.equal(h.pref.get('huaweiAccountRestoreV1'),'');assert.equal(h.account.status().phase,'signedOut');
 const restarted=harness({pref:h.pref});await restarted.account.restore({});assert.equal(restarted.count,0);
});
test('Settings foreground watcher only observes cache and never requests native profile or avatar',async()=>{
 const source=readFileSync(new URL('../entry/src/main/ets/pages/Settings.ets',import.meta.url),'utf8');
 const method=name=>{const start=source.indexOf('  private '+name+'(');assert.ok(start>=0);return source.slice(start,source.indexOf('\n  private ',start+3))};
 let phase='signedOut',syncs=0;
 const ctx={HuaweiAccount:{status:()=>({phase}),restore:()=>assert.fail('route must not restore'),loadAvatar:()=>assert.fail('route must not fetch')}};
 vm.runInNewContext(stripTypeScriptTypes('class Settings{'+['onAccountAppActive','onHuaweiAccountDisplay'].map(method).join('\n')+'};globalThis.Settings=Settings;'),ctx);
 const ui=new ctx.Settings();Object.assign(ui,{disposed:false,pageActive:true,accountAppActive:true,section:'account',huaweiAccountBusy:false,huaweiAccountRestoring:false,huaweiAccountStatus:{phase},async refreshHuaweiSync(){syncs++},refreshHuaweiAvatar(){}});
 ui.onAccountAppActive();ui.onAccountAppActive();assert.equal(ui.huaweiAccountBusy,false);
 phase='authorized';ui.onHuaweiAccountDisplay();assert.equal(ui.huaweiAccountStatus.phase,'authorized');assert.equal(syncs,3);
});
test('native profile is separate, requires granted profile scope and state, never requests token/email/phone or persists profile',async()=>{
 const profile={authorizedScopes:['profile'],nickName:'Fixture reader',avatarUri:'https://avatar.example.test/fixture.png',openID:'synthetic-account-a',idToken:'do-not-copy'};
 const h=harness({profile});assert.equal((await h.account.profile({},false)).phase,'signedOut');assert.equal(h.count,0);
 await h.account.login({});const gen=h.account.sessionGeneration();
 const actual=await h.account.profile({},false);assert.equal(actual.phase,'authorized');assert.equal(actual.profilePhase,'available');assert.equal(actual.nickname,'Fixture reader');assert.equal(actual.avatarUri,profile.avatarUri);
 assert.equal(h.account.sessionGeneration(),gen);const req=h.requests[1];assert.equal(req.forceAuthorization,false);assert.deepEqual([...req.scopes],['profile']);assert.deepEqual([...req.permissions],[]);assert.ok(req.state);assert.notEqual(req.state,h.requests[0].state);
 assert.doesNotMatch(JSON.stringify([...h.pref]),/Fixture reader|avatar.example|do-not-copy/);
 assert.doesNotMatch(JSON.stringify(actual),/do-not-copy|synthetic-account-a/);
 await h.account.profile({},false);assert.equal(h.count,2);
 await h.account.logout();assert.equal(h.account.status().nickname,'');assert.equal(h.account.status().avatarUri,'');
});
test('profile denial, wrong grant and unsafe avatar preserve real login, and explicit retry uses native consent',async()=>{
 const h=harness({profile:{authorizedScopes:['openid'],nickName:'Do not show',avatarUri:'http://unsafe.test/a'}});
 await h.account.login({});let s=await h.account.profile({},false);assert.equal(s.phase,'authorized');assert.equal(s.profilePhase,'denied');assert.equal(s.nickname,'');assert.equal(s.avatarUri,'');
 s=await h.account.profile({},true);assert.equal(h.requests.at(-1).forceAuthorization,true);assert.equal(s.phase,'authorized');
 const unsafe=harness({profile:{authorizedScopes:['profile'],nickName:'Real name',avatarUri:'http://unsafe.test/a',openID:'synthetic-account-a'}});await unsafe.account.login({});s=await unsafe.account.profile({},false);assert.equal(s.nickname,'Real name');assert.equal(s.avatarUri,'');
});
test('profile request late callback after logout does not resurrect account; same profile request shares native call',async()=>{
 const h=harness({profilePaused:true,profile:{authorizedScopes:['profile'],nickName:'Fixture reader',avatarUri:'https://avatar.example.test/a',openID:'synthetic-account-a'}});
 await h.account.login({});const pending=h.account.profile({},true),duplicate=h.account.profile({},true);while(h.count<2)await Promise.resolve();
 await h.account.logout();h.release();await Promise.all([pending,duplicate]);assert.equal(h.count,2);assert.equal(h.account.status().phase,'signedOut');assert.equal(h.account.status().nickname,'');
});

test('avatar fetch is bounded, non-cached, direct native-granted URI only, shared in memory and cleared on logout',async()=>{
 const uri='https://avatar.example.test/native.png',profile={authorizedScopes:['profile'],nickName:'Fixture',avatarUri:uri,openID:'synthetic-account-a'};
 const h=harness({profile});await h.account.login({});await h.account.profile({},false);const gen=h.account.sessionGeneration();
 assert.equal(await h.account.loadAvatar('https://other.example.test/x',gen),undefined);assert.equal(h.avatarRequests.length,0);
 const [a,b]=await Promise.all([h.account.loadAvatar(uri,gen),h.account.loadAvatar(uri,gen)]);assert.ok(a);assert.equal(a,b);
 const req=h.avatarRequests[0];assert.equal(req.uri,uri);assert.equal(req.options.usingCache,false);assert.equal(req.options.maxRedirects,0);assert.equal(req.options.maxLimit,2*1024*1024);assert.equal(h.avatarDestroyed,1);
 assert.equal(await h.account.loadAvatar(uri,gen),a);assert.equal(h.avatarRequests.length,1);
 await h.account.logout();assert.equal(h.avatarReleased,1);assert.equal(await h.account.loadAvatar(uri,gen),undefined);
 const stale=harness({profile,avatarPaused:true});await stale.account.login({});await stale.account.profile({},false);const job=stale.account.loadAvatar(uri,stale.account.sessionGeneration());while(!stale.avatarRequests.length)await Promise.resolve();await stale.account.logout();stale.release();assert.equal(await job,undefined);assert.equal(stale.avatarDestroyed,1);
 const tooLarge=harness({profile,avatarOversize:true});await tooLarge.account.login({});await tooLarge.account.profile({},false);assert.equal(await tooLarge.account.loadAvatar(uri,tooLarge.account.sessionGeneration()),undefined);assert.equal(tooLarge.account.status().nickname,'Fixture');
});

test('profile cannot expose another known native account or reuse old cloud permission',async()=>{
 const h=harness({profile:{authorizedScopes:['profile'],nickName:'Other profile',avatarUri:'https://avatar.example.test/a',openID:'synthetic-account-b'}});
 await h.account.login({});h.pref.set(CLOUD,'enabled');
 const result=await h.account.profile({},true);assert.equal(result.phase,'signedOut');assert.equal(result.nickname,'');assert.equal(h.pref.get(CLOUD),'');assert.equal(h.pref.get('huaweiAccountRestoreV1'),'');
 const unknown=harness({profile:{authorizedScopes:['profile'],nickName:'Cannot verify',avatarUri:'https://avatar.example.test/a'}});
 await unknown.account.login({});const status=await unknown.account.profile({},false);assert.equal(status.phase,'authorized');assert.equal(status.nickname,'');assert.equal(status.avatarUri,'');
});

const grantedProfile={authorizedScopes:['profile'],nickName:'Synthetic reader',avatarUri:'https://avatar.example.test/p.png',openID:'synthetic-account-a'};
test('explicit login profile flow follows silent permission probe with at most one immediate native confirmation; no duplicate prompt for grant',async()=>{
 for(const option of [{silentProfileFail:1001502014},{silentProfileFail:1001502002},{silentProfile:{} }]){
  const h=harness({profile:grantedProfile,...option});await h.account.login({});const generation=h.account.sessionGeneration();
  const [a,b]=await Promise.all([h.account.profileAfterLogin({},generation,()=>true),h.account.profileAfterLogin({},generation,()=>true)]);
  assert.equal(a.profilePhase,'available');assert.equal(b.nickname,'Synthetic reader');assert.deepEqual(h.requests.slice(1).map(r=>r.forceAuthorization),[false,true]);assert.equal(h.account.sessionGeneration(),generation);
 }
 const existing=harness({profile:grantedProfile});await existing.account.login({});assert.equal((await existing.account.profileAfterLogin({},existing.account.sessionGeneration(),()=>true)).profilePhase,'available');assert.deepEqual(existing.requests.slice(1).map(r=>r.forceAuthorization),[false]);
});
test('cancel/network failure, existing granted empty profile, logout or hidden page do not cause a second prompt or break login',async()=>{
 for(const option of [{silentProfileFail:1001502012},{silentProfileFail:1001502005},{silentProfile:{authorizedScopes:['profile'],openID:'synthetic-account-a'}}]){
 const h=harness({profile:grantedProfile,...option});await h.account.login({});const result=await h.account.profileAfterLogin({},h.account.sessionGeneration(),()=>true);assert.equal(result.phase,'authorized');assert.equal(h.count,2);}
 const canceled=harness({silentProfileFail:1001502014,interactiveProfileFail:1001502012});await canceled.account.login({});const result=await canceled.account.profileAfterLogin({},canceled.account.sessionGeneration(),()=>true);assert.equal(result.phase,'authorized');assert.equal(result.profilePhase,'denied');assert.equal(canceled.count,3);await canceled.account.profileAfterLogin({},canceled.account.sessionGeneration(),()=>true);assert.equal(canceled.count,3);
 const hidden=harness({profilePaused:true,silentProfileFail:1001502014});await hidden.account.login({});let active=true;const job=hidden.account.profileAfterLogin({},hidden.account.sessionGeneration(),()=>active);while(hidden.count<2)await Promise.resolve();active=false;hidden.release();await job;assert.equal(hidden.count,2);assert.equal(hidden.account.status().phase,'authorized');
 const changed=harness({profilePaused:true,silentProfileFail:1001502014});await changed.account.login({});const pending=changed.account.profileAfterLogin({},changed.account.sessionGeneration(),()=>true);while(changed.count<2)await Promise.resolve();await changed.account.logout();changed.release();await pending;assert.equal(changed.count,2);assert.equal(changed.account.status().phase,'signedOut');
});
test('Settings login directly chains native profile confirmation, restoration is silent and no duplicate manual consent row',()=>{
 const source=readFileSync(new URL('../entry/src/main/ets/pages/Settings.ets',import.meta.url),'utf8');
 const login=source.slice(source.indexOf('  private async openHuaweiAccount()'),source.indexOf('  private async logoutHuaweiAccount()'));
 const service=readFileSync(file,'utf8');const restore=service.slice(service.indexOf('  static refreshInForeground('),service.indexOf('  private static bindCache('));
 assert.match(login,/await HuaweiAccount\.login\(/);assert.match(login,/await this\.continueProfileLogin\(/);assert.match(source,/await HuaweiAccount\.profileAfterLogin\(/);assert.doesNotMatch(login,/this\.requestHuaweiProfileConsent\(/);
 assert.match(restore,/HuaweiAccount\.profile\(context, false\)/);assert.doesNotMatch(restore,/profileAfterLogin/);assert.doesNotMatch(source,/huaweiProfileConsent|requestHuaweiProfileConsent|openHuaweiProfile/);assert.match(source,/id\('huaweiLoginProfileNotice'\)/);
});

test('Settings route OUT animation retains the authenticated avatar and never invalidates cached native pixels; background clears even hidden pages',async()=>{
 const source=readFileSync(new URL('../entry/src/main/ets/pages/Settings.ets',import.meta.url),'utf8');
 const extract=(name)=>{const mark=name.startsWith('onPage')?'  '+name+'(': '  private '+name+'(';const a=source.indexOf(mark);assert.ok(a>=0,name);const b=source.indexOf('\n  ',a+3); // methods contain deeper indentation, use next top-level closing line
 return source.slice(a,source.indexOf('\n  }',a)+4).replace(/^  private /,'  ');};
 const pixels={id:'original-avatar'},uri='https://avatar.example.test/a';let generation=8,phase='authorized',loads=0,cached=pixels;
 const ctx={HuaweiAccount:{status:()=>({phase,avatarUri:phase==='authorized'?uri:''}),sessionGeneration:()=>generation,cachedAvatar:(u,g)=>u===uri&&g===generation?cached:undefined,loadAvatar:async()=>{loads++;return cached;}}};
 vm.runInNewContext(stripTypeScriptTypes('class Settings{'+['activeChanged','hideSettingsPage','cancelVoiceSummary','onAccountAppActive','refreshHuaweiAvatar'].map(extract).join('\n')+'};globalThis.Settings=Settings;'),ctx);
 const ui=new ctx.Settings();Object.assign(ui,{disposed:false,pageActive:true,accountAppActive:true,section:'',huaweiAccountBusy:false,huaweiAccountRestoring:false,huaweiAccountStatus:{phase,avatarUri:uri},huaweiAvatar:pixels,huaweiAvatarUri:uri,huaweiAvatarGeneration:generation,huaweiAvatarFailedUri:'',loading:false,voiceSummaryGeneration:0,voiceSummaryTimer:-1,restoreHuaweiAccount(){}});
 ui.active=false;ui.activeChanged();assert.equal(ui.pageActive,false);assert.equal(ui.huaweiAvatar,pixels,'outgoing render during route transition must retain avatar');
 ui.refreshHuaweiAvatar();assert.equal(ui.huaweiAvatar,pixels,'late refresh cannot clear outgoing card');assert.equal(loads,0);
 ui.pageActive=true;ui.onAccountAppActive();assert.equal(ui.huaweiAvatar,pixels);assert.equal(loads,0);
 // New Settings page gets cached pixels synchronously, not a promise tick.
 ui.huaweiAvatar=undefined;ui.huaweiAvatarUri='';ui.huaweiAvatarGeneration=-1;ui.refreshHuaweiAvatar();assert.equal(ui.huaweiAvatar,pixels);assert.equal(loads,0);
 ui.active=false;ui.activeChanged();phase='signedOut';generation++;cached=undefined;ui.accountAppActive=false;ui.onAccountAppActive();assert.equal(ui.huaweiAvatar,undefined);assert.equal(ui.huaweiAvatarUri,'');assert.equal(ui.huaweiAccountStatus.phase,'signedOut');
});
test('resume only reuses avatar after native identity and profile grant both match',async()=>{
 const uri='https://avatar.example.test/a', profile={authorizedScopes:['profile'],nickName:'Fixture',avatarUri:uri,openID:'synthetic-account-a'};
 const h=harness({profile});
 await h.account.login({});await h.account.profile({},false);
 const initial=h.account.sessionGeneration(),pixels=await h.account.loadAvatar(uri,initial);
 assert.equal(h.account.cachedAvatar(uri,initial),pixels);
 assert.equal(h.account.cachedAvatar(uri,initial+1),undefined);
 assert.equal(h.account.cachedAvatar('https://other.test/a',initial),undefined);
 h.account.suspend();
 assert.equal(h.account.cachedDisplayAvatar(h.account.sessionGeneration()),undefined);
 assert.equal(h.account.status().nickname,'');
 await h.account.restore({});
 const verified=h.account.sessionGeneration();
 assert.equal(h.account.cachedDisplayAvatar(verified),undefined);
 assert.equal(h.account.status().nickname,'');
 assert.equal((await h.account.profile({},false)).nickname,'Fixture');
 assert.equal(await h.account.loadAvatar(uri,verified),pixels);
 assert.equal(h.avatarRequests.length,1);
 assert.equal(h.avatarReleased,0);
 await h.account.logout();
 assert.equal(h.avatarReleased,1);
});

test('revoking profile access or changing account while backgrounded discards suspended pixels',async()=>{
 const uri='https://avatar.example.test/a', profile={authorizedScopes:['profile'],nickName:'Fixture',avatarUri:uri,openID:'synthetic-account-a'};
 for (const change of ['scope','identity']) {
   const h=harness({profile});await h.account.login({});await h.account.profile({},false);
   await h.account.loadAvatar(uri,h.account.sessionGeneration());h.account.suspend();
   if (change === 'scope') h.setProfile({authorizedScopes:[]});
   else h.setIdentity('synthetic-account-b');
   await h.account.restore({});await h.account.profile({},false);
   assert.equal(h.account.cachedDisplayAvatar(h.account.sessionGeneration()),undefined);
   assert.equal(h.account.status().nickname,'');
   assert.equal(h.avatarReleased,1);
   assert.equal(h.avatarRequests.length,1);
 }
});

test('refresh within one verified session retains display on transient failure and swaps finished pixels',async()=>{
 const avatarUri='https://avatar.example.test/a', profile={authorizedScopes:['profile'],nickName:'Fixture',avatarUri,openID:'synthetic-account-a'};
 const h=harness({profile});await h.account.login({});await h.account.profile({},false);
 const generation=h.account.sessionGeneration(),original=await h.account.loadAvatar(avatarUri,generation);
 h.setProfileFailure(1001502005);
 const failed=await h.account.profile({},true);
 assert.equal(failed.nickname,'Fixture');
 assert.equal(h.account.cachedDisplayAvatar(generation),original);
 h.setProfileFailure(0);const next='https://avatar.example.test/b';h.setProfile({...profile,avatarUri:next});
 await h.account.profile({},true);
 assert.equal(h.account.cachedAvatar(next,generation),undefined);
 assert.equal(h.account.cachedDisplayAvatar(generation),original);
 const replacement=await h.account.loadAvatar(next,generation);
 assert.ok(replacement);assert.notEqual(replacement,original);
 assert.equal(h.account.cachedDisplayAvatar(generation),replacement);
 await h.account.logout();
 assert.equal(h.avatarReleased,2);
});

test('repeated new Settings route instances synchronously seed verified profile and skip restoration/GET and busy state',async()=>{
 const uri='https://avatar.example.test/a',profile={authorizedScopes:['profile'],nickName:'Cached reader',avatarUri:uri,openID:'synthetic-account-a'};const h=harness({profile});await h.account.login({});await h.account.profile({},false);const pixels=await h.account.loadAvatar(uri,h.account.sessionGeneration());
 const source=readFileSync(new URL('../entry/src/main/ets/pages/Settings.ets',import.meta.url),'utf8');
 const extract=name=>{const a=source.indexOf('  '+name);assert.ok(a>=0,name);const rest=source.slice(a+3);const b=rest.search(/\n  (?:private |onPageShow\(|onPageHide\(|aboutToDisappear\(|onBackPress\(|@Builder)/);assert.ok(b>=0);return source.slice(a,a+3+b).replace(/^  private /,'  ');};
 let restores=0;const ctx={HuaweiAccount:h.account,WindowStyle:{cachedStatusBottomInset:()=>48}};vm.runInNewContext(stripTypeScriptTypes('class Settings{'+['aboutToAppear()','private updateNavigationInset()','private activeChanged()','private seedHuaweiAccountDisplay()','private onAccountAppActive()','private refreshHuaweiAvatar()'].map(extract).join('\n')+'};globalThis.Settings=Settings;'),ctx);
 for(let i=0;i<3;i++){const ui=new ctx.Settings();Object.assign(ui,{section:'',params:{section:''},backGate:{},active:false,disposed:false,pageActive:false,accountAppActive:true,huaweiAccountBusy:false,huaweiAccountRestoring:false,huaweiAvatar:undefined,huaweiAvatarUri:'',huaweiAvatarGeneration:-1,huaweiAvatarFailedUri:'',getUIContext:()=>({px2vp:px=>px/2,getRouter:()=>({getParams:()=>({section:''})})}),seedSettingsDisplay(){},restoreHuaweiAccount(){restores++}});
 ui.aboutToAppear();assert.equal(ui.navigationInset,24);assert.equal(ui.huaweiAvatar,pixels,'before build/pageShow');assert.equal(ui.huaweiAccountStatus.nickname,'Cached reader');ui.pageActive=true;ui.onAccountAppActive();assert.equal(ui.huaweiAvatar,pixels);assert.equal(ui.huaweiAccountBusy,false);}
 assert.equal(restores,0);assert.equal(h.count,2);assert.equal(h.avatarRequests.length,1);
});
test('failed avatar GET is not repeated per route in same session; explicit retry resets only memory failure',async()=>{
 const uri='https://avatar.example.test/a',profile={authorizedScopes:['profile'],nickName:'Fixture',avatarUri:uri,openID:'synthetic-account-a'};const h=harness({profile,avatarOversize:true});await h.account.login({});await h.account.profile({},false);const generation=h.account.sessionGeneration();
 assert.equal(await h.account.loadAvatar(uri,generation),undefined);assert.equal(await h.account.loadAvatar(uri,generation),undefined);assert.equal(h.avatarRequests.length,1);
 await h.account.profile({},true);assert.equal(await h.account.loadAvatar(uri,generation),undefined);assert.equal(h.avatarRequests.length,2);
});


test('older SDK leaves native nickname/authorization intact and never requests remote avatar without safe redirect control',async()=>{
 const uri='https://avatar.example.test/native.png',profile={authorizedScopes:['profile'],nickName:'Fixture',avatarUri:uri,openID:'synthetic-account-a'};
 for(const api of [20,21,22]){const h=harness({profile,api});await h.account.login({});await h.account.profile({},false);const generation=h.account.sessionGeneration();
 assert.equal(h.account.status().phase,'authorized');assert.equal(h.account.status().nickname,'Fixture');assert.equal(h.account.status().avatarUri,uri);
 assert.equal(await h.account.loadAvatar(uri,generation),undefined);assert.equal(await h.account.loadAvatar(uri,generation),undefined);assert.equal(h.avatarRequests.length,0);assert.equal(h.avatarDestroyed,0);assert.equal(h.account.status().phase,'authorized');}
 for(const api of [23,24,26]){const h=harness({profile,api});await h.account.login({});await h.account.profile({},false);assert.ok(await h.account.loadAvatar(uri,h.account.sessionGeneration()));assert.equal(h.avatarRequests.length,1);assert.equal(h.avatarRequests[0].options.maxRedirects,0);}
});

test('verified account scope is invalidated on suspend/logout, never inherited by a different native identity',async()=>{
 const h=harness();await h.account.login({});const a=h.account.currentSyncScope();assert.match(a,/^[a-f0-9]{64}$/);
 h.pref.set('huaweiAccountReadingConsentV2',a);const clears=h.accountScopeClears,cancels=h.nativeCancels;
 h.account.suspend();assert.equal(h.account.currentSyncScope(),'');assert.ok(h.accountScopeClears>clears);assert.ok(h.nativeCancels>cancels);
 assert.equal(h.pref.get('huaweiAccountReadingConsentV2'),a,'temporary suspend preserves the explicit grant for revalidation');
 await h.account.restore({});assert.equal(h.account.currentSyncScope(),a);
 h.account.suspend();h.setIdentity('synthetic-account-b');await h.account.restore({});assert.equal(h.account.currentSyncScope(),'');assert.equal(h.pref.get('huaweiAccountReadingConsentV2'),'');
 await h.account.login({});const b=h.account.currentSyncScope();assert.match(b,/^[a-f0-9]{64}$/);assert.notEqual(a,b);
 h.pref.set('huaweiAccountReadingConsentV2',b);await h.account.logout();assert.equal(h.account.currentSyncScope(),'');assert.equal(h.pref.get('huaweiAccountReadingConsentV2'),'');
});

test('foreground warming ignores rotated signed URI until TTL while same verified account remains',async()=>{
 const a='https://avatar.example.test/a?sig=one',b='https://avatar.example.test/a?sig=two';
 const h=harness({profile:{...grantedProfile,avatarUri:a}});await h.account.login({});
 await h.account.refreshInForeground({});assert.equal(h.avatarRequests.length,1);
 h.account.suspend();h.setProfile({...grantedProfile,avatarUri:b});
 await h.account.refreshInForeground({});assert.equal(h.avatarRequests.length,1);
 assert.ok(h.account.cachedDisplayAvatar(h.account.sessionGeneration()));
});

test('cold start reads only matching granted private image, avoids GET until day TTL, logout purges disk',async()=>{
 let time=1788420000000;const now=()=>time;const context={cacheDir:'/private/cache'};
 const h=harness({profile:grantedProfile,now});await h.account.login(context);await h.account.refreshInForeground(context);await h.account.diskQueue;
 assert.equal(h.disk.size,1);assert.equal(h.avatarRequests.length,1);
 const raw=[...h.disk.values()][0];assert.equal(raw.length,85);assert.doesNotMatch(Buffer.from(raw).toString(),/avatar\.example|Synthetic reader|synthetic-account-a/);
 const restart=harness({pref:h.pref,disk:h.disk,profile:grantedProfile,now});assert.equal(restart.account.cachedDisplayAvatar(0),undefined);
 await restart.account.refreshInForeground(context);assert.equal(restart.avatarRequests.length,0);assert.ok(restart.account.cachedDisplayAvatar(restart.account.sessionGeneration()));
 time+=86400001;restart.account.suspend();await restart.account.refreshInForeground(context);await restart.account.diskQueue;assert.equal(restart.avatarRequests.length,1);
 await restart.account.logout();assert.equal(restart.disk.size,0);assert.equal(restart.account.cachedDisplayAvatar(restart.account.sessionGeneration()),undefined);
});
test('failed retrieval backoff is account scoped across foregrounds and old image is not exposed after account change',async()=>{
 let time=1788420000000;const context={cacheDir:'/private/cache'},now=()=>time;
 const h=harness({profile:grantedProfile,avatarOversize:true,now});await h.account.login(context);await h.account.refreshInForeground(context);
 for(let i=0;i<3;i++){h.account.suspend();await h.account.refreshInForeground(context);}
 assert.equal(h.avatarRequests.length,1);time+=900001;h.account.suspend();await h.account.refreshInForeground(context);assert.equal(h.avatarRequests.length,2);
 const prior=harness({profile:grantedProfile,now});await prior.account.login(context);await prior.account.refreshInForeground(context);await prior.account.diskQueue;assert.equal(prior.disk.size,1);
 const changed=harness({pref:prior.pref,disk:prior.disk,openID:'synthetic-account-b',now});await changed.account.refreshInForeground(context);
 assert.equal(changed.disk.size,0);assert.equal(changed.avatarRequests.length,0);assert.equal(changed.account.cachedDisplayAvatar(changed.account.sessionGeneration()),undefined);
});

test('generation access starts denied; genuine login survives normal suspend only while same native identity, and logout or switch revokes',async()=>{const h=harness();await assert.rejects(h.gate.require());assert.equal(await h.account.ensureGenerationLogin({}),false);assert.equal(h.count,0);assert.equal((await h.account.login({})).phase,'authorized');assert.equal(await h.account.ensureGenerationLogin({}),true);const lease=await h.gate.require();h.account.suspend();assert.equal(await h.gate.require(),lease);h.setIdentity('synthetic-account-b');await assert.rejects(h.gate.require());assert.equal(h.gate.current(lease),false);await h.account.logout();await assert.rejects(h.gate.require());});
test('a preference alone or native response without identity never enables generation',async()=>{const a=harness({openID:''});await a.account.login({});await assert.rejects(a.gate.require());const b=harness({pref:new Map([['huaweiAccountRestoreV1','allow']])});await assert.rejects(b.gate.require());});

test('no generation action or foreground restoration may sign in after explicit logout',async()=>{
 const h=harness();assert.equal(await h.account.ensureGenerationLogin({}),false);assert.equal(h.count,0);
 const before=h.account.loginIntentGeneration();await h.account.login({});assert.equal(h.count,1);
 await h.account.logout();assert.notEqual(h.account.loginIntentGeneration(),before);
 await Promise.all([h.account.ensureGenerationLogin({}),h.account.ensureGenerationLogin({}),h.account.restore({}),h.account.refreshInForeground({})]);
 assert.equal(h.count,1);assert.equal(h.account.status().phase,'signedOut');await assert.rejects(h.gate.require());
 // Even an affirmative action callback from BEFORE logout is obsolete.
 assert.equal((await h.account.login({},before)).phase,'signedOut');assert.equal(h.count,1);
 const fresh=h.account.loginIntentGeneration();assert.equal((await h.account.login({},fresh)).phase,'authorized');assert.equal(h.count,2);
 assert.equal((await h.account.login({},before)).phase,'signedOut');assert.equal(h.account.status().phase,'authorized');assert.equal(h.count,2);
});
test('logout persists denial before slow avatar cleanup; new explicit login cannot overtake cleanup, second logout invalidates queued intent',async()=>{
 const h=harness();await h.account.login({cacheDir:'/private'});
 let release;h.account.diskQueue=new Promise(r=>release=r);
 const logout=h.account.logout();while(h.pref.get('huaweiAccountRestoreV1')!=='')await new Promise(r=>setImmediate(r));
 const fresh=h.account.loginIntentGeneration(), queued=h.account.login({},fresh);
 await new Promise(r=>setImmediate(r));assert.equal(h.count,1);
 assert.equal(await h.account.ensureGenerationLogin({}),false);
 const restarted=harness({pref:h.pref});assert.equal((await restarted.account.restore({})).phase,'signedOut');assert.equal(restarted.count,0);
 const logoutAgain=h.account.logout();release();await Promise.all([logout,queued,logoutAgain]);assert.equal(h.count,1);assert.equal(h.account.status().phase,'signedOut');
 assert.equal((await h.account.login({},h.account.loginIntentGeneration())).phase,'authorized');assert.equal(h.count,2);
});
test('generation validation awaiting an old native restore cannot issue interactive login after logout',async()=>{
 const first=harness();await first.account.login({});
 const h=harness({pref:first.pref,paused:true});const validating=h.account.ensureGenerationLogin({});while(!h.count)await new Promise(r=>setImmediate(r));
 await h.account.logout();h.release();assert.equal(await validating,false);assert.equal(h.count,1);assert.equal(h.account.status().phase,'signedOut');
 assert.equal(first.pref.get('huaweiAccountRestoreV1'),'');await assert.rejects(h.gate.require());
});

test('generation entry publishes authorized nickname before slow avatar and warms exactly once without prompting for new profile',async()=>{
 const profile={authorizedScopes:['profile'],openID:'synthetic-account-a',nickName:'Fixture reader',avatarUri:'https://avatar.example.test/fixture.png'};
 const h=harness({profile,avatarPaused:true});const context={cacheDir:'/private'};
 await h.account.login(context);const gen=h.account.sessionGeneration(),intent=h.account.loginIntentGeneration();assert.equal(h.displayEvents.at(-1).status.phase,'authorized');
 const first=h.account.refreshDisplayAfterLogin(context,gen,intent),same=h.account.refreshDisplayAfterLogin(context,gen,intent);assert.equal(first,same);
 while(!h.avatarRequests.length)await new Promise(r=>setImmediate(r));
 assert.equal(h.account.status().nickname,'Fixture reader');assert.equal(h.displayEvents.at(-1).status.nickname,'Fixture reader');
 assert.equal(h.requests.filter(x=>x.profileRequest).length,1);assert.equal(h.requests.find(x=>x.profileRequest).forceAuthorization,false);
 h.release();await first;assert.ok(h.account.cachedDisplayAvatar(gen));await h.account.refreshDisplayAfterLogin(context,gen,intent);assert.equal(h.avatarRequests.length,1);
});
test('generation display refresh silently respects absent profile grant and never reopens authorization',async()=>{
 const h=harness({silentProfileFail:1001502002});await h.account.login({});const gen=h.account.sessionGeneration(),intent=h.account.loginIntentGeneration();
 await h.account.refreshDisplayAfterLogin({},gen,intent);await h.account.refreshDisplayAfterLogin({},gen,intent);
 assert.equal(h.account.status().phase,'authorized');assert.equal(h.account.status().profilePhase,'denied');assert.equal(h.requests.filter(x=>x.profileRequest).length,1);
 assert.equal(h.requests.some(x=>x.forceAuthorization===true),false);assert.equal(h.avatarRequests.length,0);await h.gate.require();
});
test('logout during background profile or avatar fetch never resurrects prior display',async()=>{
 const profile={authorizedScopes:['profile'],openID:'synthetic-account-a',nickName:'Old display',avatarUri:'https://avatar.example.test/fixture.png'};
 for(const options of [{profilePaused:true},{avatarPaused:true}]){
  const h=harness({profile,...options});await h.account.login({});const gen=h.account.sessionGeneration(),intent=h.account.loginIntentGeneration();
  const task=h.account.refreshDisplayAfterLogin({},gen,intent);while(options.profilePaused?!h.requests.find(x=>x.profileRequest):!h.avatarRequests.length)await new Promise(r=>setImmediate(r));
  await h.account.logout();const revision=h.displayEvents.at(-1).revision;h.release();await task;
  assert.equal(h.account.status().phase,'signedOut');assert.equal(h.account.status().nickname,'');assert.equal(h.account.cachedDisplayAvatar(gen),undefined);
  assert.equal(h.displayEvents.at(-1).revision,revision);
 }
});

test('login failures provide only bounded AccountKit numeric diagnostics and accurate cause categories',async()=>{
 for(const [fail,word] of [[1001500001,'签名'],[1001500004,'当前华为账号不支持'],[1001502003,'参数'],[1001502005,'网络'],[1001502014,'权限'],[1001502009,'授权'],[801,'设备']]){
  const h=harness({fail});const status=await h.account.login({});
  assert.notEqual(status.phase,'authorized');assert.match(status.message,new RegExp(String(fail)));assert.match(status.message,new RegExp(word));
  assert.doesNotMatch(status.message,/DO NOT LEAK|fixture credential|secret-fixture|123456789/);
  assert.equal(h.pref.size,0);
 }
 for(const fail of ['synthetic-private-value',10000000000,-1,Infinity,1.5]){
  const h=harness({fail});const status=await h.account.login({});
  assert.equal(status.phase,'signedOut');assert.match(status.message,/未返回有效错误码/);
  assert.doesNotMatch(status.message,/synthetic-private-value|DO NOT LEAK|10000000000|Infinity/);
 }
 const local=harness({saveFail:true});const status=await local.account.login({});
 assert.notEqual(status.phase,'authorized');assert.match(status.message,/本地.*失败/);assert.doesNotMatch(status.message,/disk|secret-fixture/);
});

test('explicit profile continuation not consumed by a temporary hidden native callback, but cancellation and logout stay terminal',async()=>{
 const h=harness({profilePaused:true,silentProfileFail:1001502014,profile:grantedProfile});await h.account.login({});const g=h.account.sessionGeneration();let active=true;const first=h.account.profileAfterLogin({},g,()=>active);while(h.count<2)await Promise.resolve();active=false;h.release();await first;
 assert.equal(h.count,2);assert.equal(h.account.profileAfterLoginPending(g),true);active=true;const result=await h.account.profileAfterLogin({},g,()=>active);assert.equal(result.nickname,'Synthetic reader');assert.equal(h.count,3);assert.equal(h.account.profileAfterLoginPending(g),false);
 const canceled=harness({silentProfileFail:1001502014,interactiveProfileFail:1001502012});await canceled.account.login({});const cg=canceled.account.sessionGeneration();await canceled.account.profileAfterLogin({},cg,()=>true);assert.equal(canceled.account.profileAfterLoginPending(cg),false);await canceled.account.logout();assert.equal(canceled.account.profileAfterLoginPending(cg),false);
});

function actualSettingsProfile(h){
 const source=readFileSync(new URL('../entry/src/main/ets/pages/Settings.ets',import.meta.url),'utf8');
 const extract=name=>{const i=Math.max(source.indexOf('  private '+name+'('),source.indexOf('  private async '+name+'('));assert.ok(i>=0,name);return source.slice(i,source.indexOf('\n  }',i)+4).replace(/^  private /,'  ')};
 const ctx=vm.createContext({HuaweiAccount:h.account,settingsIslandParams:()=>({})});
 const methods=['cancelProfileLoginContinuation','profileLoginRouteActive','continueProfileLogin','openHuaweiAccount','onAccountAppActive','openWebDavSettings','huaweiAccountCanLogout'].map(extract).join('\n');vm.runInContext(stripTypeScriptTypes('class Settings{'+methods+'};globalThis.Settings=Settings;'),ctx);
 const page=new ctx.Settings();Object.assign(page,{disposed:false,pageActive:true,accountAppActive:true,navigationShown:true,section:'account',profileLoginRouteIntent:0,profileLoginPendingGeneration:-1,profileLoginPendingIntent:-1,profileLoginRunning:false,huaweiAccountStatus:h.account.status(),huaweiAccountBusy:false,settingsSaving:()=>false,getUIContext:()=>({getHostContext:()=>({})}),refreshHuaweiSync:async()=>{},refreshHuaweiAvatar:()=>{},onOpen:()=>{},toast:()=>{},t:s=>s});return page;
}
const awaitProfile=async(page)=>{for(let i=0;i<100&&page.profileLoginRunning;i++)await new Promise(r=>setImmediate(r));assert.equal(page.profileLoginRunning,false)};
test('actual Settings native login callback before page show continues once when same foreground route returns',async()=>{
 const h=harness({paused:true,silentProfileFail:1001502014,profile:grantedProfile});const p=actualSettingsProfile(h);const login=p.openHuaweiAccount();while(h.count<1)await Promise.resolve();p.pageActive=false;p.accountAppActive=false;h.release();await login;assert.equal(h.count,1);assert.equal(h.account.status().phase,'authorized');p.pageActive=true;p.accountAppActive=true;p.onAccountAppActive();await awaitProfile(p);assert.equal(h.count,3);assert.deepEqual(h.requests.slice(1).map(r=>r.forceAuthorization),[false,true]);assert.equal(p.huaweiAccountStatus.nickname,'Synthetic reader');p.onAccountAppActive();assert.equal(h.count,3);
});
test('actual Settings owned continuation is canceled on route navigation, logout or canceled optional native consent',async()=>{
 for(const action of ['navigate','logout']){const h=harness({paused:true,silentProfileFail:1001502014,profile:grantedProfile});const p=actualSettingsProfile(h);const job=p.openHuaweiAccount();while(h.count<1)await Promise.resolve();p.pageActive=false;p.accountAppActive=false;h.release();await job;if(action==='navigate')p.openWebDavSettings();else await h.account.logout();p.pageActive=true;p.accountAppActive=true;p.onAccountAppActive();await awaitProfile(p);assert.equal(h.count,1);}
 const h=harness({profilePaused:true,silentProfileFail:1001502014,interactiveProfileFail:1001502012});const p=actualSettingsProfile(h);const job=p.openHuaweiAccount();while(h.count<2)await Promise.resolve();p.pageActive=false;p.accountAppActive=false;h.release();await job;assert.equal(h.count,2);p.pageActive=true;p.accountAppActive=true;p.onAccountAppActive();await awaitProfile(p);assert.equal(h.count,3);p.onAccountAppActive();assert.equal(h.count,3);
 const fresh=harness({profile:grantedProfile});const freshPage=actualSettingsProfile(fresh);freshPage.onAccountAppActive();assert.equal(fresh.count,0);
});
