import {test} from 'node:test';
import assert from 'node:assert/strict';
import {paginate} from '../entry/src/main/ets/service/Pagination.ts';
const para=['Chapter 1',...Array.from({length:42},(_,i)=>('Original paragraph '+i+' 测试，春风吹过河岸。').repeat(7))];
const raw=(text,indent,heading)=>{const width=heading?12:18;const lines=Math.ceil((Array.from(text).length+(indent?2:0))/width);return {height:30*lines,lineCount:lines};};
function hinted(text,indent,heading,room){
 const result=raw(text,indent,heading);
 if(room!==undefined&&result.height>room) {
   const width=heading?12:18;
   const chars=Math.max(0,Math.floor(room/30)*width-(indent?2:0));
   return {...result,fitHint:Array.from(text).slice(0,chars).join('').length};
 }
 return result;
}
test('native verified hint reduces exact prefix measurements without changing all page blocks',async()=>{
 let oldCalls=0,newCalls=0;
 const expected=await paginate(para,540,8,(...args)=>{oldCalls++;return raw(...args)},async()=>{},0,37);
 const optimized=await paginate(para,540,8,(...args)=>{newCalls++;return hinted(...args)},async()=>{},0,37);
 assert.deepEqual(optimized,expected);assert.ok(newCalls<oldCalls*0.8,`expected reduction ${oldCalls}→${newCalls}`);
});
test('invalid, non-boundary, and approximate native hints fall back to original exact search',async()=>{
 const expected=await paginate(para,290,8,raw,async()=>{},0,37);
 for(const bad of [NaN,-1,1,999999,4]){
 const actual=await paginate(para,290,8,(text,indent,heading,room)=>({...raw(text,indent,heading),fitHint:bad}),async()=>{},0,37);
 assert.deepEqual(actual,expected);
 }
});

test('complex shaping always retains old search order even with an optimistic hint', async()=>{
 const ps=['Original 🐦 e\u0301 عربى'].map(x=>x.repeat(200)); let a=0,b=0;
 const expected=await paginate(ps,540,8,(...args)=>{a++;return raw(...args)},async()=>{});
 const actual=await paginate(ps,540,8,(...args)=>{b++;return hinted(...args)},async()=>{});
 assert.deepEqual(actual,expected);assert.equal(a,b);
});
