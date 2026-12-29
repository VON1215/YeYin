import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {stripTypeScriptTypes} from 'node:module';
import vm from 'node:vm';
const src=readFileSync(new URL('../entry/src/main/ets/pages/Reader.ets',import.meta.url),'utf8');
function fixture(){
 const a=src.indexOf('  private async copySelection()'),b=src.indexOf('\n  private ',a+3);assert.ok(a>=0&&b>a);
 let resolve,reject;const pending=new Promise((r,j)=>{resolve=r;reject=j;});const copied=[],toasts=[],clears=[];
 const ctx={pasteboard:{MIMETYPE_TEXT_PLAIN:'text/plain',createData:(_m,v)=>v,getSystemPasteboard:()=>({setData:(value)=>{copied.push(value);return pending;}})}};
 vm.runInNewContext(stripTypeScriptTypes('class Reader{'+src.slice(a,b)+'};globalThis.Reader=Reader;'),ctx);
 const r=new ctx.Reader();Object.assign(r,{selectedText:'original selected words',selectionGeneration:1,hasSelection:true,pageVisible:true,readerDisposed:false,clearSelection(){clears.push(this.selectedText);this.selectionGeneration++;this.hasSelection=false},selectionT:s=>s,toast:s=>toasts.push(s)});
 return {r,resolve,reject,copied,toasts,clears};
}
test('copy writes original snapshot and never clears or toasts on a newer selection',async()=>{
 const f=fixture();const op=f.r.copySelection();f.r.selectedText='new synthetic selection';f.r.selectionGeneration++;
 f.resolve();await op;
 assert.deepEqual(f.copied,['original selected words']);assert.deepEqual(f.clears,[]);assert.deepEqual(f.toasts,[]);
});
test('successful current copy clears exactly once and displays actual success',async()=>{
 const f=fixture();const op=f.r.copySelection();f.resolve();await op;
 assert.deepEqual(f.copied,['original selected words']);assert.deepEqual(f.clears,['original selected words']);assert.equal(f.toasts.length,1);
});
test('clipboard error preserves selection, reports failure only while current; hidden page is untouched',async()=>{
 const f=fixture();const op=f.r.copySelection();f.reject(Error('fixture denied'));await op;
 assert.deepEqual(f.clears,[]);assert.equal(f.toasts.length,1);assert.equal(f.r.hasSelection,true);
 const g=fixture();const late=g.r.copySelection();g.r.pageVisible=false;g.resolve();await late;assert.deepEqual(g.clears,[]);assert.deepEqual(g.toasts,[]);
});