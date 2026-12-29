import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as motion from '../entry/src/main/ets/service/ShelfFolderMotion.ts';

const viewport={x:12,y:30,width:360,height:720};
const plan=(source,root=viewport)=>motion.shelfFolderOverlayPlan(source,root);

test('R3 folder overlay expands only the measured source into window-local side-and-bottom flush viewport',()=>{
 assert.equal(typeof motion.shelfFolderOverlayPlan,'function');
 const p=plan({x:84,y:120,width:70,height:100});
 assert.equal(p.useSource,true);
 assert.deepEqual(p.source,{x:72,y:90,width:70,height:100});
 assert.deepEqual(p.target,{x:0,y:72,width:360,height:648});
 assert.equal(p.sourceRadius,6);assert.equal(p.targetRadius,16);
 assert.equal(p.durationMs,200);assert.equal(p.contentFadeMs,80);assert.equal(p.contentDelayMs,100);
 assert.ok(p.contentDelayMs+p.contentFadeMs<=p.durationMs);
});

test('R3 folder overlay handles the visible intersection instead of jumping from a clipped card',()=>{
 const p=plan({x:5,y:10,width:70,height:100});
 assert.equal(p.useSource,true);
 assert.deepEqual(p.source,{x:0,y:0,width:63,height:80});
 assert.deepEqual(p.target,{x:0,y:72,width:360,height:648});
 const q=plan({x:368,y:720,width:60,height:120});
 assert.equal(q.useSource,false);
 assert.deepEqual(q.source,q.target);
 assert.notEqual(q.source,q.target);
});

test('R3 folder overlay unknown, malformed or off-screen source falls back to upper-inset fade without fabricated geometry',()=>{
 for(const source of [undefined,{x:800,y:800,width:50,height:70},{x:NaN,y:1,width:20,height:20},{x:12,y:30,width:6,height:30},{x:10,y:10,width:0,height:50}]){
  const p=plan(source);
  assert.equal(p.useSource,false);
  assert.deepEqual(p.source,{x:0,y:72,width:360,height:648});
  assert.deepEqual(p.target,p.source);
  assert.equal(p.durationMs,120);assert.equal(p.contentDelayMs,0);
  assert.equal(p.sourceRadius,16);assert.equal(p.targetRadius,16);
 }
});

test('R3 folder overlay unmeasured viewport does not invent a fixed phone size',()=>{
 for(const root of [{x:0,y:0,width:0,height:0},{x:NaN,y:0,width:360,height:720},{x:0,y:0,width:360,height:Infinity}]){
  const p=plan({x:10,y:10,width:20,height:40},root);
  assert.equal(p.useSource,false);
  assert.deepEqual(p.source,p.target);
  assert.deepEqual(p.target,{x:0,y:0,width:0,height:0});
 }
});

test('R3 folder overlay geometry is reversible and safe for repeated opens and different available widths',()=>{
 const narrow={x:0,y:24,width:320,height:640}, wide={x:18,y:32,width:430,height:820};
 const same={x:45,y:100,width:45,height:70};
 const first=plan(same,narrow),second=plan(same,wide);
 assert.deepEqual(first.source,{x:45,y:76,width:45,height:70});
 assert.deepEqual(second.source,{x:27,y:68,width:45,height:70});
 assert.deepEqual(first.target,{x:0,y:64,width:320,height:576});
 assert.deepEqual(second.target,{x:0,y:82,width:430,height:738});
 assert.deepEqual(plan(same,narrow),first);
 assert.deepEqual(same,{x:45,y:100,width:45,height:70});
});

test('R3 partial expansion leaves only visible root top, including tiny and very large windows',()=>{
 assert.equal(typeof motion.shelfFolderTargetFrame,'function');
 assert.equal(motion.SHELF_FOLDER_TARGET_RADIUS,16);
 for(const root of [{x:20,y:25,width:90,height:120},{x:0,y:0,width:10,height:5},{x:80,y:20,width:1800,height:2000}]){
  const target=motion.shelfFolderTargetFrame(root),fallback=plan(undefined,root);
  assert.equal(target.x,0);assert.ok(target.y>0);
  assert.ok(target.width>0&&target.height>0);
  assert.ok(target.y<=96);
  assert.equal(target.width,root.width);
  assert.equal(target.height+target.y,root.height);
  assert.deepEqual(fallback.target,target);
  assert.ok(fallback.targetRadius<=Math.min(16,target.width/2,target.height/2));
 }
});
