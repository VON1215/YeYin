import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import {stripTypeScriptTypes} from 'node:module';
import {scrimOver,ensureThemeContrast,themeContrast} from '../entry/src/main/ets/model/AppTheme.ts';
const source=fs.readFileSync(new URL('../entry/src/main/ets/pages/Reader.ets',import.meta.url),'utf8');
function method(name){const a=source.indexOf('  private '+name+'(');assert.ok(a>=0,name);const b=source.indexOf('\n  private ',a+3);return source.slice(a,b);}
function setup(){
 const timers=new Map(), requests=[], paints=[];let next=0, fail=false;
 const ctx={scrimOver,ensureThemeContrast,WindowStyle:{apply:(...args)=>paints.push(args)},setTimeout:(f,delay)=>{timers.set(++next,{f,delay});return next;},clearTimeout:id=>timers.delete(id),console:{warn(){}}};
 vm.runInNewContext(stripTypeScriptTypes('class Reader{'+['onSearchInputLayout','scheduleSearchFocus','onSearchAppear','readerStatusAreaBackground','applyWindowStyle'].map(method).join('\n')+'} globalThis.Reader=Reader;'),ctx);
 const r=new ctx.Reader();Object.assign(r,{searchGeometryToken:1,searchFocusRequestedFor:-1,searchFocusTimer:-1,pageVisible:true,appActive:true,showSearch:true,readerDisposed:false,readerStatusInset:24,readerStatusLayoutReady:true,hideReadingStatusBar:true,pageTopColor:()=> '#ffffff',pageTopInk:color=>ensureThemeContrast('#333333',color,4.5),getUIContext:()=>({getFocusController:()=>({requestFocus(id){requests.push(id);if(fail)throw Error('not laid out');}})})});
 return {r,timers,requests,paints,setFail:x=>{fail=x;},fire(id){const t=timers.get(id);timers.delete(id);t.f();}};
}
test('search field waits for valid first layout, requests focus once, and does not refocus on IME resize or appearance',()=>{
 const h=setup(),r=h.r;
 r.onSearchAppear();assert.equal(h.timers.size,0);
 r.onSearchInputLayout(0,44);r.onSearchInputLayout(200,NaN);assert.equal(h.timers.size,0);
 r.onSearchInputLayout(200,44);r.onSearchInputLayout(201,44);assert.equal(h.timers.size,1);
 const id=r.searchFocusTimer;assert.equal(h.timers.get(id).delay,0);h.fire(id);assert.deepEqual(h.requests,['bookSearchQuery']);
 r.onSearchInputLayout(220,44);assert.equal(h.timers.size,0);
});
test('rapid close/reopen or leaving page prevents stale focus, only actual failed request retries',()=>{
 const h=setup(),r=h.r;r.onSearchInputLayout(200,44);
 const stale=h.timers.get(r.searchFocusTimer).f;r.showSearch=false;r.searchGeometryToken++;
 r.showSearch=true;r.onSearchInputLayout(200,44);const actual=r.searchFocusTimer;stale();assert.equal(r.searchFocusTimer,actual);assert.equal(h.requests.length,0);
 h.setFail(true);h.fire(actual);assert.equal(h.requests.length,1);const retry=r.searchFocusTimer;assert.equal(h.timers.get(retry).delay,48);
 r.pageVisible=false;h.fire(retry);assert.equal(h.requests.length,1);
});
test('search root is sole animation owner; native keyboard resize below its first layout keeps the held page',()=>{
 const a=source.indexOf("Column().id('readerSearchMask')"), b=source.indexOf(".id('readerChromeSafeFrame')",a);const layer=source.slice(a,b);
 assert.equal((layer.match(/\.transition\(/g)||[]).length,1);assert.match(layer,/readerSearchOverlay[\s\S]*?\.transition\(menuRevealTransition\(\)\)/);
 assert.doesNotMatch(layer.slice(0,layer.indexOf("id('readerSearchOverlay')")),/\.transition\(/);assert.match(layer,/height\(this.readerSearchContentHeight\(\)\)/);
 const field=source.slice(source.indexOf(".id('bookSearchQuery')"),source.indexOf("if (this.searchQuery.length",source.indexOf(".id('bookSearchQuery')")));
 assert.doesNotMatch(field,/defaultFocus/);assert.match(field,/this.onSearchInputLayout/);
 assert.match(source,/id\('readerSearchScrim'\).width\('100%'\).height\('100%'\).backgroundColor\('#66000000'\)/);
});
test('search dims status band for light and dark paper; native fallback, hidden preference and bottom ink remain correct',()=>{
 for(const color of ['#ffffff','#f4f2ec','#222823','#273940']){
  const h=setup(),r=h.r;r.pageTopColor=()=>color;r.applyWindowStyle();const top=scrimOver(color,'#66000000');
  assert.equal(r.readerStatusAreaBackground(),top);assert.equal(h.paints.at(-1)[0],'#00000000');assert.ok(themeContrast(h.paints.at(-1)[1],top)>=4.5);
  assert.equal(h.paints.at(-1)[2],'#00000000');assert.equal(h.paints.at(-1)[3],r.pageTopInk(color));assert.equal(h.paints.at(-1)[4],true);
  r.readerStatusInset=0;r.applyWindowStyle();assert.equal(h.paints.at(-1)[0],top);
  r.readerStatusInset=24;r.showSearch=false;r.applyWindowStyle();assert.equal(h.paints.at(-1)[0],'#00000000');assert.equal(h.paints.at(-1)[4],false);assert.equal(h.paints.at(-1)[1],r.pageTopInk(color));
 }
});
