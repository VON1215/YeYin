import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {stripTypeScriptTypes} from 'node:module';
import vm from 'node:vm';
const root=new URL('../',import.meta.url);const read=p=>readFileSync(new URL(p,root),'utf8');
const index=read('entry/src/main/ets/pages/Index.ets');
function method(name,next){const a=index.indexOf('  private '+name+'('),b=index.indexOf(next,a);assert.ok(a>=0&&b>a,'missing method '+name);return index.slice(a,b).trim().replace(/^private (\w+)\(([^)]*)\):\s*\w+\s*\{/,(_,n,args)=>'function '+n+'('+args.replace(/:\s*boolean/g,'')+') {').replace(/const (\w+): MenuOptions =/g,'const $1 =').replace(/\(\): void =>/g,'() =>');}
function probe({version=260000,available=true,supported=true,state=0,throws=false}={}){
  const calls=[];
  const deviceInfo={distributionOSApiVersion:version,apiAvailable:v=>{calls.push('api:'+v);return available;}};
  const uiMaterial={isImmersiveMaterialSupported:()=>{calls.push('supported');if(throws)throw Error('unsupported');return supported;},getMaterialInfo:()=>{calls.push('state');return {state};},MaterialState:{DISABLE:2},ImmersiveStyle:{THICK:3},ImmersiveMaterial:class { constructor(options){calls.push('create');this.options=options;} }};
  const ctx={shelfMenuMaterialProbed:false,shelfMenuMaterialReady:false,shelfMenuMaterial:undefined,shelfMenuPalette:'',tv(){return{surface:'#f3f3f3'}},sortOpened:0,pagesOpened:0,pendingPage:true,openSortAfterMenu(){this.sortOpened++;},openShelfPageAfterMenu(){if(this.pendingPage){this.pendingPage=false;this.pagesOpened++;}}};
  ctx.resetShelfMenuPalette=Function('return ('+method('resetShelfMenuPalette','  private prepareShelfMenuMaterial(')+')')();
  const invoke=Function('deviceInfo','uiMaterial','return ('+method('prepareShelfMenuMaterial','  private requestShelfMenuPage(')+')')(deviceInfo,uiMaterial);
  const options=Function('deviceInfo','menuRevealTransition','ReadingRecordsWarm','return ('+method('shelfMenuOptions','  @Builder menu(')+')')(deviceInfo,()=> 'original-transition',{prepare(){},cancelUnclaimed(){}});
  const old=options.call(ctx,false);assert.equal(old.systemMaterial,undefined);assert.equal(old.transition,'original-transition');
  invoke.call(ctx);invoke.call(ctx);
  const next=options.call(ctx,ctx.shelfMenuMaterialReady);assert.equal(next.onWillDisappear,undefined);next.onDisappear();assert.equal(ctx.sortOpened,1);assert.equal(ctx.pagesOpened,0);
  return {ctx,calls,next};
}
test('API20 fallback does not touch new API or lazy material; unsupported, disabled and errors preserve original menu',()=>{
  for(const config of [{version:60000},{version:60101},{available:false},{supported:false},{state:2},{throws:true}]){
    const {ctx,calls,next}=probe(config);assert.equal(ctx.shelfMenuMaterialReady,false);assert.equal(next.systemMaterial,undefined);assert.ok(!calls.includes('create'));
    if(config.version)assert.deepEqual(calls,[]);
    assert.equal(next.transition,'original-transition');
  }
});
test('Supported device creates one local native menu material, lets system determine intensity and keeps original transition + sort handoff',()=>{
  const {ctx,calls,next}=probe();assert.equal(ctx.shelfMenuMaterialReady,true);
  assert.equal(calls.filter(v=>v==='create').length,1);
  assert.equal(next.systemMaterial,ctx.shelfMenuMaterial);
  assert.equal(next.systemMaterial.options.style,3);
  assert.equal(next.systemMaterial.options.materialColor,'#E6F3F3F3');
  assert.deepEqual(Object.keys(next.systemMaterial.options).sort(),['materialColor','style']);
  assert.equal(next.transition,'original-transition');
});
test('Only one shelf native menu probes on first user interaction; no startup, reading or global configuration changes',()=>{
  assert.match(index,/import lazy uiMaterial from '@ohos\.arkui\.uiMaterial'/);
  assert.match(index,/\.id\('shelfMenu'\)[^\n]*\.onTouch\(\(event: TouchEvent\) => \{ if \(event\.type === TouchType\.Down\) \{ this\.prepareShelfMenuMaterial\(\); \} \}\)[^\n]*\.bindMenu\(this\.menu, this\.shelfMenuOptions\(this\.shelfMenuMaterialReady\)\)/);
  assert.equal((index.match(/this\.prepareShelfMenuMaterial\(\)/g)||[]).length,1);
  assert.equal((index.match(/new uiMaterial\.ImmersiveMaterial/g)||[]).length,1);
  const body=index.slice(index.indexOf('  @Builder menu()'),index.indexOf('  @Builder bookMenu('));
  assert.match(body,/\.fontColor\(this\.tv\(\)\.text\)\.backgroundColor\(this\.tv\(\)\.surface\)/);
  const manifest=read('entry/src/main/module.json5');assert.doesNotMatch(manifest,/ohos\.arkui\.UIMaterial\.state/);
  assert.doesNotMatch(index,/backgroundBlurStyle\(|getGlobalMaterialLevel\(|set.*MaterialLevel\(/);
  for(const page of ['Reader','Player','Settings','Listening'])assert.doesNotMatch(read('entry/src/main/ets/pages/'+page+'.ets'),/uiMaterial|systemMaterial/);
});

test('root sort opens once whether or not the native menu dismissal callback arrives',async()=>{
  const start=index.indexOf('  private openSortAfterMenu()'),end=index.indexOf('  private requestFolderSort()',start);
  assert.ok(start>=0&&end>start);
  const ctx=vm.createContext({});
  vm.runInContext(stripTypeScriptTypes('class Shelf{'+index.slice(start,end)+'};globalThis.Shelf=Shelf;'),ctx);
  const pending=[];
  const h=Object.assign(new ctx.Shelf(),{hostGeneration:1,rootSortRequest:0,foreground:true,folderMotion:'idle',
    showingFolder:()=>false,updateAutoSyncVisibility(){},waitForShelfMotion:()=>new Promise(resolve=>pending.push(resolve))});
  h.requestRootSort();h.openSortAfterMenu();
  assert.equal(h.sortSheet,true);
  h.sortSheet=false;h.requestRootSort();pending.shift()();await Promise.resolve();
  assert.equal(h.sortSheet,false);
  pending.shift()();await Promise.resolve();assert.equal(h.sortSheet,true);
  h.sortSheet=false;h.requestRootSort();h.hostGeneration++;pending.shift()();await Promise.resolve();
  assert.equal(h.sortSheet,false);
});
