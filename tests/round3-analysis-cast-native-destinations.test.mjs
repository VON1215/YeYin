import {analysisRequestHeaders} from '../entry/src/main/ets/model/Analysis.ts';
import {test} from 'node:test';import assert from 'node:assert/strict';import {readFileSync} from 'node:fs';import {stripTypeScriptTypes} from 'node:module';import vm from 'node:vm';
const read=n=>readFileSync('entry/src/main/ets/pages/'+n+'.ets','utf8');
function method(s,name){const a=s.indexOf('  '+name);assert.ok(a>=0,name);let b=s.indexOf('{',a),e=b+1,d=1;while(d&&e<s.length){if(s[e]==='{')d++;if(s[e]==='}')d--;e++;}assert.equal(d,0);return s.slice(a,e)}
test('Cast lifecycle one active load, gate busy, nested analysis callback and original Reader route',()=>{
 const s=read('CastLibrary'),calls=[],gate={handle:()=>false};
 const c={WindowStyle:{apply:()=>calls.push('palette')}};
 vm.runInNewContext(stripTypeScriptTypes('class H{'+['aboutToAppear()','aboutToDisappear()','private activeChanged()','private consumeBack()','private openAnalysis()'].map(n=>method(s,n)).join('\n')+'};globalThis.H=H;'),c);
 const h=Object.assign(new c.H(),{active:false,pageShown:false,opening:false,clearing:false,backGate:gate,updateNavigationInset:()=>calls.push('inset'),refreshNavigationInset:()=>calls.push('refresh'),load:()=>calls.push('load'),tv:()=>({statusInk:'black',bg:'white'}),onOpenAnalysis:()=>calls.push('analysis')});
 h.aboutToAppear();h.active=true;h.activeChanged();h.activeChanged();assert.deepEqual(calls,['inset','palette','refresh','load']);
 h.openAnalysis();assert.equal(calls.at(-1),'analysis');h.opening=true;h.openAnalysis();assert.equal(gate.handle(),true);h.opening=false;h.clearing=true;assert.equal(gate.handle(),true);
 h.aboutToDisappear();assert.equal(gate.handle(),false);
 assert.match(s,/await this.getUIContext\(\).getRouter\(\).pushUrl\(\{ url: 'pages\/Reader', params: \{ openListening: '1' \} \}\)/);
 assert.match(s,/export struct CastLibraryContent/);
});
test('Analysis params and editor state lifecycles, gate ordinary exit and commit bypass only after successful mutation',async()=>{
 const s=read('AnalysisSettings'),calls=[],gate={handle:()=>false};
  const clientSource=readFileSync('entry/src/main/ets/service/AnalysisClient.ets','utf8');
 const nativeClient=vm.runInNewContext(stripTypeScriptTypes('class C{'+method(clientSource,'static endpoint(')+'}; C;'));
 const c={analysisRequestHeaders,AnalysisRouteParams:class{analysisNew=false;analysisEditId=''},WindowStyle:{apply:()=>calls.push('palette')},AnalysisClient:{endpoint:nativeClient.endpoint,save:async()=>calls.push('save')}};
 vm.runInNewContext(stripTypeScriptTypes('class H{'+['aboutToAppear()','aboutToDisappear()','private activeChanged()','private consumeBack()','private openNew()','private openEdit(','private async save()'].map(n=>method(s,n)).join('\n')+'};globalThis.H=H;'),c);
 const h=Object.assign(new c.H(),{active:false,pageShown:false,busy:false,saving:false,params:{analysisEditId:'fixture'},backGate:gate,editorLoaded:false,selectionGeneration:1,updateNavigationInset:()=>calls.push('inset'),refreshNavigationInset:()=>calls.push('refresh'),load:()=>calls.push('load'),tv:()=>({statusInk:'black',bg:'white'}),onOpenEditor:p=>calls.push(p),onCommitExit:()=>calls.push('commit'),getUIContext:()=>({getPromptAction:()=>({showToast(){}})}),resolveCredential:()=>'synthetic-key',profile:()=>({id:'fixture',provider:'deepseek',baseUrl:'https://api.deepseek.com',name:'Fixture',model:'fixture'})});
 h.aboutToAppear();assert.equal(h.isEditor,true);assert.equal(h.editingId,'fixture');h.active=true;h.activeChanged();h.active=false;h.activeChanged();h.active=true;h.activeChanged();assert.equal(calls.filter(v=>v==='load').length,1);
 h.openNew();assert.equal(calls.at(-1).analysisNew,true);h.openEdit({id:'a'});assert.equal(calls.at(-1).analysisEditId,'a');
 h.busy=true;assert.equal(gate.handle(),true);h.busy=false;await h.save();assert.deepEqual(calls.slice(-2),['save','commit']);
 h.resolveCredential=()=>'';await h.save();assert.equal(calls.filter(v=>v==='commit').length,1);assert.equal(calls.filter(v=>v==='save').length,1);assert.match(h.status,/DeepSeek/);
 h.resolveCredential=()=>'synthetic-key';c.AnalysisClient.save=async()=>{throw Error('fixture')};await h.save();assert.equal(calls.filter(v=>v==='commit').length,1);
 h.credential='fixture';h.storedKey='fixture';h.aboutToDisappear();assert.equal(h.credential,'');assert.equal(h.storedKey,'');assert.equal(gate.handle(),false);
 assert.match(s,/await AnalysisClient.remove\(targetId\)[^\n]+this.onCommitExit\(\)/);assert.match(s,/export class AnalysisRouteParams/);assert.match(s,/@Prop params: AnalysisRouteParams/);
});
