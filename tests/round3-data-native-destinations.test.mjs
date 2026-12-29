import {test} from 'node:test';import assert from 'node:assert/strict';import {readFileSync} from 'node:fs';import {stripTypeScriptTypes} from 'node:module';import vm from 'node:vm';
const pages=['DataStorage','WebDavSettings'];
function source(name){return readFileSync('entry/src/main/ets/pages/'+name+'.ets','utf8')}
function method(s,name){let a=s.indexOf('  '+name);assert.ok(a>=0,name);let b=s.indexOf('{',a),e=b+1,d=1;while(d&&e<s.length){if(s[e]==='{')d++;if(s[e]==='}')d--;e++;}assert.equal(d,0);return s.slice(a,e)}
for(const name of pages){
 test(name+' exposes same body to legacy Router and native Navigation, preserves active guard, busy back, disposal and credentials',()=>{
  const s=source(name),web=name==='WebDavSettings';const c={};
  vm.runInNewContext(stripTypeScriptTypes('class H{'+['aboutToAppear()','aboutToDisappear()','private activeChanged()','private consumeBack()','private back()'].map(n=>method(s,n)).join('\n')+'};globalThis.H=H;'),c);
  const calls=[];const gate={handle:()=>false};
  const h=Object.assign(new c.H(),{active:false,pageShown:false,shown:false,busy:false,password:'fixture-secret',generation:7,backGate:gate,onExit:()=>calls.push('exit'),load:()=>calls.push('load'),loadLanguage:()=>calls.push('language'),updateNavigationInset:()=>calls.push('inset'),refreshNavigationInset:()=>calls.push('refresh'),uiThemeChanged:()=>calls.push('palette'),refreshUnresolvedCount:()=>calls.push('unresolved')});
  h.aboutToAppear();assert.deepEqual(calls,web?['inset','load']:['inset']);assert.equal(gate.handle(),false);
  h.active=true;h.activeChanged();h.activeChanged();assert.deepEqual(calls.slice(web?-3:-4),web?['palette','refresh','language']:['palette','refresh','language','unresolved']);
  h.busy=true;assert.equal(gate.handle(),true);h.back();assert.equal(calls.includes('exit'),false);h.active=false;h.activeChanged();assert.equal(h.generation,7);assert.equal(h.password,'fixture-secret');
  h.active=true;h.busy=false;h.activeChanged();h.back();assert.equal(calls.at(-1),'exit');if(web)assert.equal(h.password,'');
  h.password='fixture-secret';h.aboutToDisappear();assert.equal(h.generation,8);assert.equal(gate.handle(),false);if(web)assert.equal(h.password,'');
  assert.match(s,new RegExp('export struct '+name+'Content'));assert.match(s,new RegExp('@Entry\\s+@Component\\s+struct '+name+'\\s*\\{'));
  assert.match(s,/onBackPress\(\): boolean \{ return this.gate.handle\(\); \}/);assert.match(s,/active: this.visible, backGate: this.gate, onExit: \(\): void => this.requestBack\(\)/);
  const core=s.slice(s.indexOf('export struct'),s.indexOf('@Entry'));assert.doesNotMatch(core,/getRouter\(\)/);
 });
}
