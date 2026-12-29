import {test} from 'node:test';
import assert from 'node:assert/strict';
import {recentShelfLayout} from '../entry/src/main/ets/service/RecentShelf.ts';
test('recent books form a centered overlapping stack for one to five books at narrow and wide widths',()=>{
 for(const width of [240,320,376,800]) for(let count=1;count<=5;count++){
  const layout=recentShelfLayout(count,width);assert.equal(layout.length,count);
  const left=Math.min(...layout.map(p=>p.x-p.width/2));const right=Math.max(...layout.map(p=>p.x+p.width/2));
  assert.ok(Math.abs(left+right)<1e-9);assert.ok(right-left<=width-72+1e-9);
  assert.ok(layout.every(p=>p.width>0 && p.width<=88 && p.width<=layout[0].width && p.z<=layout[0].z));
  for(let i=1;i<count;i++)assert.ok(layout.some((p,j)=>j<i && Math.abs(p.x-layout[i].x)<(p.width+layout[i].width)/2));
 }
 assert.deepEqual(recentShelfLayout(0,320),[]);assert.equal(recentShelfLayout(20,320).length,5);
});
