import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import vm from 'node:vm';
import { stripTypeScriptTypes } from 'node:module';

const read=f=>readFileSync(new URL('../entry/src/main/ets/'+f+'.ets',import.meta.url),'utf8');
const block=(s,name)=>{
 const a=s.indexOf(name);assert.ok(a>=0,'missing '+name);
 const b=s.indexOf('  private ',a+name.length);
 return s.slice(a,b);
};
function helperFixture({verified=false, delayedCheck=false, loginStatus={phase:'authorized'}, delayedLogin=false, gateValid=true, throwCheck=false, throwLogin=false}={}){
 const path=new URL('../entry/src/main/ets/components/GenerationLoginAction.ets',import.meta.url);
 assert.ok(existsSync(path),'missing shared account login entry');
 const source=readFileSync(path,'utf8').replace(/^import[^\n]*\n/gm,'').replace(/^export /gm,'');
 let checks=0,logins=0,refreshes=0,intent=1,checkResolve,dialogResolve,loginResolve,status={phase:'signedOut',message:'未登录华为账号'};
 const dialogs=[],feedback=[],host={id:'fixture'};
 const context={HuaweiAccount:{
  loginIntentGeneration:()=>intent,sessionGeneration:()=>7,status:()=>status,
  refreshDisplayAfterLogin(ctx,gen,expected){assert.equal(ctx,host);assert.equal(gen,7);assert.equal(expected,intent);refreshes++;return new Promise(()=>{})},
  async ensureGenerationLogin(ctx){assert.equal(ctx,host);checks++;if(throwCheck)throw Error('synthetic check failure');return delayedCheck?await new Promise(r=>checkResolve=r):verified},
  async login(ctx,expected){assert.equal(ctx,host);assert.equal(expected,intent);logins++;if(throwLogin)throw Error('synthetic login failure');status=delayedLogin?await new Promise(r=>loginResolve=r):loginStatus;return status}
 },GeneratedServiceGate:{async require(){if(!gateValid)throw Error('invalid grant');return 5}},'$r':v=>v};
 const ui={getHostContext:()=>host,getPromptAction:()=>({showDialog(options){dialogs.push(options);return new Promise(r=>dialogResolve=r)}})};
 vm.runInNewContext(stripTypeScriptTypes(source)+'\nglobalThis.request=requestGenerationLogin;',context);
 return{request:(active=()=>true)=>context.request(ui,active,msg=>feedback.push(msg)),dialogs,feedback,decide:i=>dialogResolve({index:i}),finishCheck:v=>checkResolve(v),finishLogin:v=>loginResolve(v),logout:()=>intent++,get checks(){return checks},get logins(){return logins},get refreshes(){return refreshes}};
}
const tick=()=>new Promise(setImmediate);
test('verified current account keeps ordinary generation fast; stale native check cannot continue',async()=>{
 const current=helperFixture({verified:true});assert.equal(await current.request(),true);assert.equal(current.logins,0);assert.equal(current.dialogs.length,0);assert.equal(current.refreshes,0);
 const late=helperFixture({delayedCheck:true});let active=true;const p=late.request(()=>active);active=false;late.finishCheck(true);assert.equal(await p,false);
 assert.equal(await late.request(()=>active),false);assert.equal(late.checks,1);assert.equal(late.dialogs.length,0);
 const logout=helperFixture({delayedCheck:true});const stale=logout.request();logout.logout();logout.finishCheck(true);assert.equal(await stale,false);assert.equal(logout.dialogs.length,0);
 // A native check discovering an account change can return false in a new
 // epoch; only a new explicit dialog decision may authorize that epoch.
 const changed=helperFixture({delayedCheck:true});const decision=changed.request();changed.logout();changed.finishCheck(false);await tick();
 assert.equal(changed.dialogs.length,1);assert.equal(changed.logins,0);changed.decide(1);assert.equal(await decision,true);assert.equal(changed.logins,1);
});
test('signed-out generation requires an explicit account confirmation, globally single flight; cancel stays signed out',async()=>{
 const h=helperFixture();
 const p=h.request();await tick();assert.equal(h.dialogs.length,1);assert.equal(h.logins,0);
 assert.equal(h.dialogs[0].title,'请先登录华为账号');assert.equal(h.dialogs[0].buttons[0].text,'取消');assert.equal(h.dialogs[0].buttons[1].text,'登录');
 assert.equal(await h.request(),false);assert.equal(h.dialogs.length,1);assert.equal(h.logins,0);
 h.decide(0);assert.equal(await p,false);assert.equal(h.logins,0);assert.deepEqual(h.feedback,[]);
 const allowed=h.request();await tick();h.decide(1);assert.equal(await allowed,true);assert.equal(h.logins,1);assert.equal(h.refreshes,1);
});
test('logout, route exit, or rejected native account never let an old confirmation generate',async()=>{
 const logout=helperFixture();const p=logout.request();await tick();logout.logout();logout.decide(1);assert.equal(await p,false);assert.equal(logout.logins,0);
 const hidden=helperFixture();let active=true;const stale=hidden.request(()=>active);await tick();active=false;hidden.decide(1);assert.equal(await stale,false);assert.equal(hidden.logins,0);
 const invalid=helperFixture({gateValid:false});const accepted=invalid.request();await tick();invalid.decide(1);assert.equal(await accepted,false);assert.equal(invalid.logins,1);assert.equal(invalid.feedback.length,1);assert.equal(invalid.refreshes,0);
 const ended=helperFixture({delayedLogin:true});active=true;const pending=ended.request(()=>active);await tick();ended.decide(1);await tick();active=false;ended.finishLogin({phase:'authorized'});assert.equal(await pending,false);assert.equal(ended.feedback.length,0);
});
test('every reachable narration/preview/analysis/test UI entry gates generation and keeps edits/read-only operations ungated',()=>{
 const reader=read('pages/Reader'),player=read('pages/Player'),panel=read('components/ListeningPanel'),old=read('pages/Listening'),manager=read('pages/VoiceManager'),settings=read('pages/AnalysisSettings');
 for(const [source,name] of [[reader,'private async toggleSpeech()'],[reader,'private async startSpeechAndOpenPlayer()'],[reader,'private async listenFromPage()'],[reader,'private async skipFloatingSentence('],[player,'private async playSentence('],[player,'private async retryBlockedPluginVoice()'],[player,'private async togglePlayback()'],[panel,'private async analyzeCurrentChapter()'],[panel,'private async previewVoice('],[old,'private async analyzeCurrentChapter()'],[old,'private async previewVoice('],[manager,'private async preview('],[settings,'private async runTest()']]){
  assert.match(block(source,name),/await (?:this\.(?:readerGenerationLogin|playerGenerationLogin)|requestGenerationLogin)\(/,name);
 }
 for(const [source,name] of [[panel,'private async saveRole()'],[old,'private async saveRole()'],[settings,'private async save()'],[settings,'private async refresh()']]) assert.doesNotMatch(block(source,name),/GenerationLogin\(/,name);
 assert.match(block(player,'private async togglePlayback()'),/Speech\.pause\(\)[\s\S]*?await this\.playerGenerationLogin\(/,'pause need not log in');
});

function classFixture(source,names,context){
 vm.runInNewContext(stripTypeScriptTypes('class Fixture{'+names.map(n=>block(source,n)).join('\n')+'}\nglobalThis.Fixture=Fixture;'),context);
 return new context.Fixture();
}
test('actual Reader start-from-page request is single-flight and discards late login after route/position changes',async()=>{
 let finish,starts=0,prompts=0;
 const speech={activeBookId:'',sessionId:()=>1,async start(){starts++}};
 const requestGenerationLogin=async(_context,active)=>{prompts++;return await new Promise(r=>finish=r)&&active()};
 const ui=classFixture(read('pages/Reader'),['private async readerGenerationLogin()','private async listenFromPage()'],{Speech:speech,Library:{copyAccountReadingOwner(){}},requestGenerationLogin});
 Object.assign(ui,{pageVisible:true,readerDisposed:false,exitingReaderRoute:false,readerPreferenceEpoch:1,book:{id:'fixture',chapter:2,paragraph:3,character:0},generationLoginPending:false,controls:true,getUIContext:()=>({getHostContext:()=>({id:'fixture'})}),toast(){}});
 const p=ui.listenFromPage();await ui.listenFromPage();assert.equal(prompts,1);assert.equal(starts,0);
 ui.book.character=5;finish(true);await p;assert.equal(starts,0);assert.equal(ui.controls,true);
 const canceled=ui.listenFromPage();finish(false);await canceled;assert.equal(starts,0);
 const allowed=ui.listenFromPage();finish(true);await allowed;assert.equal(starts,1);assert.equal(ui.controls,false);
});
test('actual Player sentence playback cannot start after user leaves or selects a different chapter while login is shown',async()=>{
 let finish,starts=[],prompts=0;
 const requestGenerationLogin=async(_context,active)=>{prompts++;return await new Promise(r=>finish=r)&&active()};
 const ui=classFixture(read('pages/Player'),['private async playerGenerationLogin(','private async playSentence('],{requestGenerationLogin,Speech:{async start(book){starts.push(book)}},Library:{copyAccountReadingOwner(){}}});
 Object.assign(ui,{loading:false,routeRetryPending:false,generationLoginPending:false,appAppearanceVisible:true,pageReady:true,returningToReader:false,book:{id:'fixture'},chapter:2,loadGeneration:3,sentences:[{paragraph:4,start:12}],getUIContext:()=>({getHostContext:()=>({})}),scrollToActive(){}});
 const p=ui.playSentence(0);await ui.playSentence(0);assert.equal(prompts,1);
 ui.loadGeneration++;finish(true);await p;assert.equal(starts.length,0);
 const denied=ui.playSentence(0);finish(false);await denied;assert.equal(starts.length,0);
 const accepted=ui.playSentence(0);finish(true);await accepted;assert.equal(starts.length,1);assert.equal(starts[0].chapter,2);assert.equal(starts[0].character,12);
});

test('explicit account login surfaces native unavailability/errors without cancellation or stale-page feedback',async()=>{
 const unavailable=helperFixture({loginStatus:{phase:'unavailable',message:'当前设备不支持华为账号授权'}});
 let p=unavailable.request();await tick();unavailable.decide(1);assert.equal(await p,false);assert.deepEqual(unavailable.feedback,['当前设备不支持华为账号授权']);
 const canceled=helperFixture({loginStatus:{phase:'signedOut',message:'已取消华为账号授权'}});p=canceled.request();await tick();canceled.decide(1);assert.equal(await p,false);assert.deepEqual(canceled.feedback,[]);
 const failure=helperFixture({throwLogin:true});p=failure.request();await tick();failure.decide(1);assert.equal(await p,false);assert.deepEqual(failure.feedback,['华为账号授权失败，请稍后重试']);
 const stale=helperFixture({delayedLogin:true});let active=true;p=stale.request(()=>active);await tick();stale.decide(1);await tick();active=false;stale.finishLogin({phase:'unavailable',message:'当前设备不支持华为账号授权'});assert.equal(await p,false);assert.deepEqual(stale.feedback,[]);
 const failedCheck=helperFixture({throwCheck:true});assert.equal(await failedCheck.request(),false);assert.deepEqual(failedCheck.feedback,['华为账号授权失败，请稍后重试']);
});
