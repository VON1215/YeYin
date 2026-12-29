import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {stripTypeScriptTypes} from 'node:module';
import vm from 'node:vm';
const r=readFileSync(new URL('../entry/src/main/ets/pages/Reader.ets',import.meta.url),'utf8');
function method(name){const a=r.indexOf('  private '+name),b=r.indexOf('\n  private ',a+3);assert.ok(a>=0,name);return r.slice(a,b);}
test('footer immediately uses the authoritative published pair even while auxiliary reader flags are stale',()=>{
 const ctx={tocPageStarts:()=>[]};vm.createContext(ctx);
 vm.runInContext(stripTypeScriptTypes('class Reader{'+method('readerFooterPageReady()')+method('readerFooterPageText()')+method('updateCounter()')+'};globalThis.Reader=Reader;'),ctx);
 const x=new ctx.Reader();const ready={prepared:true,loading:false,error:'',partialShown:false,wholePage:17,wholeTotal:804,countedChapters:4,book:{chapter:0,chapters:[{}, {}, {}, {}]}};Object.assign(x,ready);
 assert.equal(x.readerFooterPageText(),'17 / 804');
 for(const stale of [{prepared:false},{loading:true},{error:'transient'},{partialShown:true},{countedChapters:3},{book:{chapters:[]}}]){
  Object.assign(x,ready,stale);assert.equal(x.readerFooterPageText(),'17 / 804',JSON.stringify(stale));
 }
 for(const invalid of [{wholeTotal:0},{wholePage:0},{wholePage:805},{wholePage:NaN},{wholeTotal:Infinity},{wholePage:1.5},{wholeTotal:Number.MAX_SAFE_INTEGER+1}]){
  Object.assign(x,ready,invalid);assert.equal(x.readerFooterPageText(),'',JSON.stringify(invalid));
 }
 // Real updateCounter is the sole publishing point for a complete total.
 Object.assign(x,ready,{counts:[200,200,0,200],page:16});x.updateCounter();assert.equal(x.wholeTotal,0);assert.equal(x.readerFooterPageText(),'');
 x.counts[2]=204;x.updateCounter();assert.equal(x.wholeTotal,804);assert.equal(x.readerFooterPageText(),'17 / 804');
 x.partialShown=true;x.countedChapters=0;assert.equal(x.readerFooterPageText(),'17 / 804');
 // Structure-only EPUB check found 23 spine refs, one non-linear; loader skips it.
 // Use a synthetic 22 linear-entry count vector, not the private book text.
 const linear=Array.from({length:22},()=>3);linear[21]=0;
 Object.assign(x,ready,{counts:linear,book:{chapter:0,chapters:Array.from({length:22},()=>({}))},page:0});
 x.updateCounter();assert.equal(x.readerFooterPageText(),'');
 linear[21]=3;x.updateCounter();assert.equal(x.readerFooterPageText(),'1 / 66');
 x.countedChapters=23;assert.equal(x.readerFooterPageText(),'1 / 66');
 // Layout invalidation resets the published total before a new count.
 x.wholeTotal=0;assert.equal(x.readerFooterPageText(),'');
 Object.assign(x,ready,{wholePage:1,wholeTotal:1,countedChapters:1,book:{chapters:[{}]}});assert.equal(x.readerFooterPageText(),'1 / 1');
});
test('page counter remains one fixed-footer text node and never mounts placeholder or fake numbers',()=>{
 const at=r.indexOf("id('readerPageCounter')"),a=r.lastIndexOf('\n          Text(',at),b=r.indexOf("id('readerFooterFrame')",at);
 const block=r.slice(a,b);assert.match(block,/Text\(this.readerFooterPageText\(\)\)/);
 assert.match(block,/accessibilityLevel\(this.readerFooterPageReady\(\) \? 'auto' : 'no'\)/);
 assert.doesNotMatch(block,/…|\.\.\./);
 assert.match(r.slice(b,b+280),/height\(READER_FOOTER_BASE_HEIGHT \+ this.footerMargin\)/);
 assert.match(r,/height\(this.readerStableContentHeight\(\)\)/);
});
