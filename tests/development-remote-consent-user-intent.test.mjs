import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {stripTypeScriptTypes} from 'node:module';
import vm from 'node:vm';
const settings=readFileSync(new URL('../entry/src/main/ets/pages/Settings.ets',import.meta.url),'utf8');
const start=settings.indexOf("Toggle({ type: ToggleType.Switch, isOn: this.remoteNetworkEnabled }).id('remoteSpeechNetworking')");
const stop=settings.indexOf('}, (epoch: number) => String(epoch))',start);
const control=settings.slice(start,stop);
const code=(a,b)=>settings.slice(settings.indexOf(a),settings.indexOf(b,settings.indexOf(a)));
function harness(){
 let actual={ready:true,enabled:true,checked:false,identity:'configured-eight',scopes:Array.from({length:8},(_,i)=>'scope-'+i)},writes=[];
 const context={RemoteSpeechScopeCatalog:{async setChecked(enabled,identity){assert.equal(identity,actual.identity);writes.push(enabled);actual={...actual,enabled,checked:enabled};},async status(){return actual;}}};
 vm.runInNewContext(stripTypeScriptTypes('class H{'+code('  private applyRemoteNetworkSnapshot(','  private async loadRemoteNetworkPermission(')+code('  private async saveRemoteNetworkPermission(','  @Builder multiRoleSettingsPanel(')+'};globalThis.H=H'),context);
 const h=Object.assign(new context.H(),{remoteNetworkEnabled:false,remoteNetworkScopesChecked:false,privacyRevokeSaving:false,remoteNetworkReady:false,remoteNetworkIdentity:'',remoteNetworkReadGeneration:0,remoteNetworkControlEpoch:0,disposed:false,pageActive:true,section:'multiRole',t:s=>s,toast:()=>{}});
 // Execute the actual registered callback body, not a second implementation.
 const callback=(kind)=>{const m=control.match(new RegExp('\\.'+kind+'\\(\\(([^)]*)\\) => \\{([^}]+)\\}\\)'));if(!m)return undefined;return vm.runInNewContext(stripTypeScriptTypes('(function('+m[1]+'){'+m[2]+'})'),context);};
 const change=callback('onChange'),click=callback('onClick');
 const tick=()=>new Promise(r=>setImmediate(r));
 return{h,writes,actual:()=>actual,async hydrate(){h.applyRemoteNetworkSnapshot(actual);change?.call(h,actual.enabled);await tick();},async userClick(){const next=!h.remoteNetworkEnabled;if(click)click.call(h);change?.call(h,next);await tick();}};
}
test('settings hydration with no master toggle cannot persist unrelated grants',async()=>{
 const t=harness();assert.equal(start,-1);await t.hydrate();assert.deepEqual(t.writes,[]);assert.equal(t.h.remoteNetworkEnabled,true);assert.equal(t.h.remoteNetworkScopesChecked,false);
 await t.userClick();await t.hydrate();assert.deepEqual(t.writes,[]);
 t.h.pageActive=false;await t.userClick();assert.deepEqual(t.writes,[]);
});
