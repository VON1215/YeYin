import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import {stripTypeScriptTypes} from 'node:module';
import * as pull from '../entry/src/main/ets/service/ShelfFolderPull.ts';
const src=fs.readFileSync('entry/src/main/ets/pages/Index.ets','utf8');
const section=(a,b)=>src.slice(src.indexOf(a),src.indexOf(b,src.indexOf(a)+1));
test('raw touch must start at real top, single downward motion, never upward/horizontal/inertia or held long press',()=>{
 const p=new pull.ShelfFolderPull();assert.equal(pull.shelfFolderAtTop(0.5),true);assert.equal(pull.shelfFolderAtTop(2),false);assert.equal(pull.shelfFolderAtTop(-3),false);assert.equal(pull.shelfFolderAtTop(NaN),false);
 for(const c of [{top:false,x:0,y:100,dt:25},{top:true,x:100,y:20,dt:25},{top:true,x:0,y:-40,dt:25},{top:true,x:0,y:100,dt:501}]){p.down(true,c.top,1,0,0,0);assert.equal(p.move(1,c.x,c.y,c.dt,true),false);assert.equal(p.release(1,0,200,120,700,true),false);}
 p.down(true,true,1,0,0,0);assert.equal(p.move(1,0,12,25,true),true);assert.equal(p.active,true);assert.equal(p.release(1,0,15,150,700,true),false);p.reset();assert.equal(p.active,false);
 p.down(true,true,1,0,0,0);p.move(1,0,160,300,true);p.move(1,0,130,400,true);assert.equal(p.release(1,0,130,410,700,true),false,'reverse from peak cancels');
 p.down(true,true,1,0,0,0);p.move(1,0,50,30,true);assert.equal(p.release(1,0,50,40,700,true),true,'flick');assert.equal(p.release(2,0,200,40,700,true),false,'different pointer');
 assert.equal(pull.shelfFolderPullDismiss(0,40,0,700),false);assert.equal(pull.shelfFolderPullDismiss(0,70,950,700),true);assert.equal(pull.shelfFolderPullDismiss(0,150,-150,700),false);assert.equal(pull.shelfFolderPullDismiss(190,150,1000,700),false);assert.equal(pull.shelfFolderPullDismiss(0,150,0,700),true);
});
test('real raw Up with empty touches uses changedTouches; top-only long down dismisses, cancellation restores, native offset unchanged otherwise',()=>{
 const methods=section('  private folderPullAllowed()', '  private clearGroupReturnSearch()');
 let clock=0;const calls=[],timers=[],logs=[];const c={...pull,Date:{now:()=>clock},TouchType:{Down:0,Move:1,Up:2,Cancel:3},SourceType:{Unknown:0,Mouse:1,TouchScreen:2},Curve:{EaseOut:1,FastOutSlowIn:2},console:{info(s){logs.push(s)}},shelfModeUsesList:m=>m==='list',setTimeout:fn=>timers.push(fn)};
 vm.runInNewContext(stripTypeScriptTypes('class H{'+methods+'};globalThis.H=H'),c);
 let offset=0;const scroller={currentOffset:()=>({yOffset:offset})};const h=Object.assign(new c.H(),{foreground:true,appActive:true,folderMotion:'idle',folderFrameHeight:650,shelfHeight:720,folderFrameY:70,folderFrameOpacity:1,folderPullOffset:0,folderPull:new pull.ShelfFolderPull(),folderPullTicket:0,shelfType:'list',folderSource:{totalCount:()=>5},folderListScroller:scroller,folderGridScroller:scroller,showingFolder:()=>true,shelfSheetVisible(){return !!this.sheet},getUIContext(){return{animateTo(o,fn){fn();o.onFinish?.();}}},closeFolderWithMotion(mode){calls.push(mode);this.folderMotion='closing';this.folderPull.reset()}});
 const touch=(type,y=0,dt=25,n=1,x=0,source=2)=>{clock+=dt;const point={id:1,windowX:x,windowY:y};h.folderPullTouch({type,source,touches:type===2||type===3?[]:Array.from({length:n},(_,i)=>({...point,id:i+1})),changedTouches:[point]});};
 for(const mode of ['list','classic','grid']){h.shelfType=mode;h.folderMotion='idle';offset=10;touch(0);offset=0;touch(1,140);touch(2,150);assert.equal(h.folderPullOffset,0);assert.equal(h.folderPullScrollOffset(true,7),7);}
 h.managing=true;touch(0);touch(1,150);touch(2,150);h.managing=false;h.sheet=true;touch(0);touch(1,150);touch(2,150);h.sheet=false;
 touch(0,0,25,1,0,1);touch(1,150);touch(2,150);assert.equal(calls.length,0);
 touch(0);touch(1,40,180);assert.ok(h.folderPullOffset>0&&h.folderFrameOpacity<1);assert.equal(h.folderPullScrollOffset(true,7),0);assert.equal(h.folderPullScrollOffset(false,7),7);touch(2,40,150);assert.equal(h.folderPullOffset,0);assert.equal(h.folderFrameOpacity,1);assert.equal(calls.length,0);
 touch(0);touch(1,140,300);touch(1,100,60);touch(2,100);assert.equal(h.folderPullOffset,0);assert.equal(calls.length,0);
 touch(0);touch(1,140,300);touch(0,140,25,2);assert.equal(h.folderPullOffset,0);assert.equal(calls.length,0);
 touch(0,0,25,1,0,0);touch(1,10,25);touch(1,150,900);touch(2,150,160);assert.deepEqual(calls,[true]);assert.ok(h.folderPullOffset>0);
 assert.ok(logs.some(log=>log.includes('pullDown allowed=true top=true')));assert.ok(logs.includes('R3FOLDER pullStart'));assert.ok(logs.some(log=>log.includes('pullEnd dismiss=true')));
 return h.animateFolderPullOffscreen().then(()=>{assert.ok(h.folderPullOffset>=650);assert.equal(h.folderFrameOpacity,0);});
});
test('only pull release selects offscreen transition; shared-element Back path remains unchanged and retained snapshot applies once',()=>{
 const methods=section('  private async runShelfSwap(', '  private folderPullAllowed()');const events=[];const c={Curve:{EaseOut:1},console:{info(){}},Date};
 vm.runInNewContext(stripTypeScriptTypes('class H{'+methods+'};globalThis.H=H'),c);const plan={target:{width:360,height:640},source:{width:100,height:100},contentFadeMs:100};
 const h=Object.assign(new c.H(),{folderMotionRequest:1,overlayPlan:()=>plan,getUIContext:()=>({animateTo:(o,fn)=>fn()}),animateFolderFrame:async()=>events.push('shrink'),animateFolderPullOffscreen:async()=>events.push('slide-bottom'),resetShelfMotion:()=>events.push('reset')});
 return h.runShelfSwap(1,'shelf',()=>events.push('apply'),true).then(()=>h.runShelfSwap(1,'shelf',()=>events.push('apply'))).then(()=>assert.deepEqual(events,['slide-bottom','apply','reset','shrink','apply','reset']));
});
test('native wiring observes List/Grid directly and never competes with their Pan or captures the root',()=>{
 const page=section('  @Builder shelfPage(', '  @Builder folderOverlay()');
 for(const id of ['folderShelfList','folderShelfGrid']){const start=page.indexOf(id);const end=page.indexOf('.onScrollIndex(',start);const node=page.slice(start,end);assert.ok(node.includes('if(folderPage){this.folderPullTouch(event);}'));assert.ok(node.includes('this.folderPullScrollOffset(folderPage,offset)'));}
 const overlay=section('  @Builder folderOverlay()', '  build() {');assert.ok(!overlay.includes('.priorityGesture('));assert.ok(!overlay.includes('.onGestureJudgeBegin('));assert.ok(overlay.includes('.translate({ x: this.folderFrameX, y: this.folderFrameY + this.folderPullOffset })'));
 assert.ok(src.includes('scroller.currentOffset().yOffset'));assert.ok(src.includes('this.closeFolderWithMotion(true)'));assert.ok(src.includes('.onClick(() => this.backToShelf())'));
});
