import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {detachedSwipeProgress,detachedSwipeScale,detachedSwipeShift,liquidBridgePath} from '../entry/src/main/ets/model/DetachedSwipeMotion.ts';
const read=p=>fs.readFileSync(new URL('../entry/src/main/ets/'+p,import.meta.url),'utf8');
test('button initially emerges inside card; follows the finger then reaches an independent full-sized circle',()=>{
 assert.equal(detachedSwipeProgress(0),0);assert.equal(detachedSwipeProgress(20),0);assert.equal(detachedSwipeProgress(-36),0.5);assert.equal(detachedSwipeProgress(-72),1);assert.equal(detachedSwipeProgress(NaN),0);
 assert.equal(detachedSwipeScale(1),1);assert.equal(detachedSwipeShift(1),0);
 assert.ok(36+detachedSwipeShift(0)+22*detachedSwipeScale(0)<=0);
 for(const at of [0,.15,.25,1/3])assert.ok(36+detachedSwipeShift(at)+22*detachedSwipeScale(at)<=0, String(at));
 assert.ok(36+detachedSwipeShift(.39)+22*detachedSwipeScale(.39)>0);
 assert.ok(detachedSwipeShift(.94)<0, "do not add a second manual overshoot on top of native spring");
 assert.ok(36+detachedSwipeShift(0.5)<22*detachedSwipeScale(0.5));
});
test('native vector bridge remains attached during stretch and disappears when fully separated',()=>{
 assert.equal(liquidBridgePath(0,48,14,3.5),'');
 assert.match(liquidBridgePath(.655,48,14,3.5),/^M 0 [0-9.]+ C /);
 assert.equal(liquidBridgePath(.7,48,14,3.5),'');
 assert.equal(liquidBridgePath(.95,48,14,3.5),'');
 assert.equal(liquidBridgePath(1,48,14,3.5),'');
 assert.equal(liquidBridgePath(.75,NaN,14,3.5),'');
 assert.notEqual(liquidBridgePath(.655,48,14,1),liquidBridgePath(.655,48,14,3.5));
});
test('both role and voice native ListItem swipe link a noninteractive white bridge and click-only delete',()=>{
 for(const [p,fn] of [['pages/VoiceManager.ets','trackVoiceSwipe'],['components/ListeningPanel.ets','trackRoleSwipe']]){
  const s=read(p);
  assert.match(s,new RegExp('onOffsetChange: \\(offset: number\\) => this\\.'+fn));
  assert.match(s,/scale\(\{ x: detachedSwipeScale/);
  assert.match(s,/width\(this.themeKey === APP_UI_THEME_KEY \? 72 : 64\)/);
  assert.match(s,/Path\(\{[\s\S]*?liquidBridgePath[\s\S]*?\.hitTestBehavior\(HitTestMode.None\)/);
  assert.match(s,/sys.symbol.trash_fill/);
  assert.doesNotMatch(s,/liquidIconOpacity|trash_fill[^\r\n]*?\.opacity\(/, "icon travels with the circle and is naturally clipped at the card edge, not delayed");
  assert.match(s,/edgeEffect: SwipeEdgeEffect.Spring/);
  assert.doesNotMatch(s,/onFullDeleteAction|actionAreaDistance|HdsListItem\(/);
 }
});

test('finger movement preserves subpixel progress without visible jumps or abrupt speed changes',()=>{
 const step=0.01;
 assert.ok(detachedSwipeProgress(-24.01)>detachedSwipeProgress(-24));
 for(let x=0;x<72;x+=step){
  const a=detachedSwipeProgress(-x),b=detachedSwipeProgress(-x-step);
  assert.ok(Math.abs(detachedSwipeShift(b)-detachedSwipeShift(a))<0.12, 'jump at '+x);
 }
 const edge=p=>36+detachedSwipeShift(p)+22*detachedSwipeScale(p);
 const dt=0.0001;
 for(const p of [1/3,0.50,0.67,0.86,1]){
  const left=(edge(p)-edge(p-dt))/dt;
  const right=p===1?0:(edge(p+dt)-edge(p))/dt;
  assert.ok(Math.abs(left-right)<1, 'velocity discontinuity at '+p+': '+left+' -> '+right);
 }
});

test('neck narrows to a point before separation instead of losing a finite-width bridge',()=>{
 const path=liquidBridgePath(.6699,48,14,3.5);
 assert.match(path,/^M 0 /);
 const y=Number(path.split(' ')[2]);
 assert.ok(Math.abs(84-y)<0.3,'bridge should disappear at zero width');
 assert.equal(liquidBridgePath(.67,48,14,3.5),'');
});
test('circle pops free soon after reaching its half-exposed point',()=>{
 const center=p=>36+detachedSwipeShift(p),radius=p=>22*detachedSwipeScale(p);
 assert.ok(Math.abs(center(.50))<1.5);
 assert.ok(center(.67)-radius(.67)>1,'circle should be separated by two thirds');
 assert.equal(liquidBridgePath(.67,48,14,3.5),'','neck releases rather than extending to 90 percent');
 for(let p=.5;p<=1;p+=.001)assert.ok(center(p)+radius(p)<=p*72+0.3,'no circle clipping outside revealed action area at '+p);
});
test('after separating, the circle has no additional visual recoil before the native spring settles',()=>{
 let last=36+detachedSwipeShift(.67);
 for(let p=.671;p<=1;p+=.001){
  const x=36+detachedSwipeShift(p);
  assert.ok(x>=last-.01,'unexpected second recoil at '+p);
  assert.ok(x<=36.03,'manual overshoot at '+p);
  last=x;
 }
});