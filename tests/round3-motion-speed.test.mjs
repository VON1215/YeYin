import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { stripTypeScriptTypes } from 'node:module';
import * as settings from '../entry/src/main/ets/service/SettingsMotion.ts';
import * as shelf from '../entry/src/main/ets/service/ShelfFolderMotion.ts';
import * as page from '../entry/src/main/ets/model/PageTurn.ts';
import { sourceAnchorOnPage } from '../entry/src/main/ets/service/Pagination.ts';
import { READER_THEME_TRANSITION_MS, readerThemeTransitionDuration } from '../entry/src/main/ets/model/ReaderTheme.ts';

test('R3 animation speed: live short reveals share 120ms while retaining directional geometry', () => {
  assert.equal(settings.READER_TOOLBAR_MS, 120);
  assert.equal(settings.SETTINGS_ACCORDION_MS, settings.READER_TOOLBAR_MS);
  assert.equal(settings.SETTINGS_REVEAL_MS, settings.READER_TOOLBAR_MS);
  assert.equal(settings.DIRECTORY_MENU_MS, settings.READER_TOOLBAR_MS);
  assert.equal(shelf.SHELF_REVEAL_MS, settings.READER_TOOLBAR_MS);
  assert.equal(settings.READER_TOOLBAR_OFFSET, 10);
  assert.equal(settings.READER_TOP_TOOLBAR_OFFSET, 8);
  assert.equal(settings.SETTINGS_ACCORDION_OFFSET, 8);
  assert.equal(settings.DIRECTORY_MENU_SCALE, 0.96);
  assert.equal(shelf.SHELF_REVEAL_OFFSET, 10);
});

test('R3 animation speed: previous swap timings remain historical and current independent overlay stays short', () => {
  const plan = shelf.shelfFolderTransitionPlan();
  assert.equal(plan.outMs, 60);
  assert.equal(plan.inMs, 120);
  assert.ok(plan.outMs + 16 + plan.inMs < 200);
  assert.equal(plan.opacity, 0.78);
  assert.equal(plan.scale, 0.96);
  assert.equal(plan.shift, 10);
  assert.equal(shelf.shelfFolderExitShift('folder'), -10);
  assert.equal(shelf.shelfFolderExitShift('shelf'), 10);
  // Keep historical unused zoom/exit constants, do not change frozen source fixtures.
  assert.equal(shelf.SHELF_FOLDER_EXIT_MS, 120);
  assert.equal(shelf.SHELF_FOLDER_ENTER_MS, 200);
  assert.equal(shelf.SHELF_FOLDER_ZOOM_MS, 260);
  const active = shelf.shelfFolderOverlayPlan({x:40,y:60,width:70,height:90},{x:0,y:0,width:360,height:720});
  assert.equal(active.durationMs,200);
  assert.ok(active.contentDelayMs + active.contentFadeMs <= active.durationMs);
  assert.equal(shelf.shelfFolderOverlayPlan(undefined,{x:0,y:0,width:360,height:720}).durationMs,120);
});

test('R3 animation speed: page motion duration follows travel and rapid consecutive turns never queue', () => {
  assert.equal(page.PAGE_TURN_MS, 140);
  assert.equal(page.PAGE_TURN_CLEANUP_MS, page.PAGE_TURN_MS + 10);
  for (const [mode, duration, curve] of [['none',0,'none'],['fade',120,'easeOut'],['cover',180,'fastOutSlowIn'],['slide',180,'fastOutSlowIn'],['scroll',180,'fastOutSlowIn'],['curl',220,'fastOutSlowIn'],['invalid',0,'none']]) {
    const plan=page.pageTurnMotionPlan(mode);
    assert.equal(plan.durationMs,duration);
    assert.equal(plan.cleanupMs,duration ? duration+10 : 0);
    assert.equal(plan.curve,curve);
    assert.deepEqual(page.pageTurnMotionPlan(mode,true),page.pageTurnMotionPlan('none'));
  }
  const forward = page.pageTurnStart('slide', 1, 360);
  const back = page.pageTurnStart('slide', -1, 360);
  assert.equal(forward.pageShift, 360);
  assert.equal(back.pageShift, -360);
  assert.equal(page.pageTurnEnd('curl', 1, 360).previousAngle, -84);
  assert.equal(page.pageTurnEnd('curl', -1, 360).previousAngle, 84);
});

test('R3 animation speed: same-polarity background changes shorten without interpolating dark/light ink', () => {
  assert.equal(READER_THEME_TRANSITION_MS, 140);
  assert.equal(readerThemeTransitionDuration('paper','green'),140);
  assert.equal(readerThemeTransitionDuration('paper','night'),0);
  assert.equal(readerThemeTransitionDuration('paper','green',true),0);
  assert.equal(readerThemeTransitionDuration('paper','paper'),0);
});

test('R3 animation speed: active Reader and shelf call sites actually use the new budgets', () => {
  const reader = readFileSync(new URL('../entry/src/main/ets/pages/Reader.ets',import.meta.url),'utf8');
  const index = readFileSync(new URL('../entry/src/main/ets/pages/Index.ets',import.meta.url),'utf8');
  assert.match(reader,/pageTurnMotionPlan\(this\.pageAnimation, interrupted\)/);
  assert.match(reader,/animateTo\(\{ duration: motion\.durationMs, curve:/);
  assert.match(reader,/finishCallbackType: FinishCallbackType\.REMOVED/);
  assert.doesNotMatch(reader,/this\.animationTimer = setTimeout\(/);
  assert.match(reader,/if \(interrupted\) \{ this\.animationTimer = -1; \}/);
  assert.match(reader,/if \(interrupted\) \{ this\.getUIContext\(\)\.animateTo\(\{ duration: 0, curve: Curve\.Linear \}, resetMotion\); \}/);
  assert.match(reader,/\.index\(this\.drawerTab\)[^\n]+\.duration\(DIRECTORY_MENU_MS\)/);
  assert.match(reader,/private pagePanFinish\([\s\S]+?animateTo\(\{ duration: READER_TOOLBAR_MS, curve: Curve\.EaseOut \}, \(\) => this\.pullOffset = 0\)/);
  assert.match(reader,/\.onActionEnd\(\(event: GestureEvent\) => this\.pagePanFinish\(event\)\)[\s\S]+?\.onActionCancel\(\(\) => this\.pagePanFinish\(\)\)/);
  assert.match(reader,/\.animation\(\{ duration: 760, curve: Curve\.EaseInOut \}\)/);
  assert.match(reader,/this\.suppressTapUntil = Date\.now\(\) \+ 400/);
  assert.match(index,/shelfFolderOverlayPlan\(/);
  assert.match(index,/private async runShelfSwap[\s\S]+?animateFolderFrame\(plan,/);
  assert.doesNotMatch(index,/this\.shelfMotionScale\s*=/);
  assert.doesNotMatch(index,/\.translate\(\{ x: this\.shelfMotionX/);
});

test('R3 rapid page turn runs actual selectPage handler without waiting and old cleanup cannot erase new motion', () => {
  const source=readFileSync(new URL('../entry/src/main/ets/pages/Reader.ets',import.meta.url),'utf8').replace(/\r\n/g,'\n');
  const method=source.match(/private selectPage\(index: number, anchorParagraph: number = -1, anchorCharacter: number = -1\): void \{([\s\S]*?)\n  \}\n  private capturePageCurl\(/);
  assert.ok(method);
  const js=stripTypeScriptTypes('function selectPage(index: number, anchorParagraph: number = -1, anchorCharacter: number = -1): void {'+method[1]+'\n}');
  const timers=new Map(); let seq=0;
  const schedule=(fn,ms)=>{timers.set(++seq,{fn,ms}); return seq;};
  const cancel=(id)=>{timers.delete(id);};
  const fn=new Function('pageTurnMotionPlan','pageTurnFrame','pageTurnEnd','pageTurnShadowStart','pageTurnShadowEnd','bottomAlignmentGap','sourceAnchorOnPage','Curve','setTimeout','clearTimeout','FinishCallbackType',js+';return selectPage;')(page.pageTurnMotionPlan,page.pageTurnFrame,page.pageTurnEnd,page.pageTurnShadowStart,page.pageTurnShadowEnd,()=>0,sourceAnchorOnPage,{EaseOut:'easeOut',FastOutSlowIn:'fastOutSlowIn',Linear:'linear'},schedule,cancel,{REMOVED:0});
  const singleton=source.match(/private singleImagePage\(blocks: PageBlock\[\]\): boolean \{([\s\S]*?)\n  \}/);
  assert.ok(singleton);
  const singleImagePage=new Function(stripTypeScriptTypes('function singleImagePage(blocks: PageBlock[]): boolean {'+singleton[1]+'\n}')+';return singleImagePage;')();
  const makeBlocks=(i)=>[{paragraph:i,sourceStart:0,start:0,rich:i===2,richKind:i===2?'image':'text'}];
  assert.equal(singleImagePage(makeBlocks(0)),false);
  assert.equal(singleImagePage(makeBlocks(2)),true);
  assert.equal(singleImagePage([...makeBlocks(2),...makeBlocks(3)]),false);
  assert.equal(singleImagePage([]),false);
  const currentPages=Array.from({length:5},(_,i)=>({blocks:makeBlocks(i)}));
  const calls=[], palettes=[];
  const ctx={currentPages, pageAnimation:'curl', turnDirection:1, blocks:currentPages[0].blocks,
    animationTimer:-1,animationSequence:0,book:{chapter:0,chapters:[]},textControllers:new Map(),bottomGap:0,
    bodyWidth:360,bodyHeight:720,horizontalMargin:0,verticalMargin:0,turnDragFraction:0,
    singleImagePage,applyWindowStyle(){palettes.push(true)},
    clearSelection(){},markReadReady(){},updateCounter(){},persistCounts(){},updateMarked(){},save(){},capturePageCurl(){},
    getUIContext(){return {animateTo:(opts,paint)=>{calls.push(opts);paint();}}}
  };
  fn.call(ctx,1);assert.equal(ctx.page,1);assert.equal(ctx.previousBlocks[0].paragraph,0);
  const oldFinish=calls[0].onFinish; assert.equal(typeof oldFinish,'function');
  assert.equal(calls[0].duration,220);assert.deepEqual(palettes,[]);
  ctx.turnDirection=1;fn.call(ctx,2);assert.equal(ctx.page,2);
  assert.equal(ctx.animationTimer,-1);assert.deepEqual(ctx.previousBlocks,[]);assert.equal(calls[1].duration,0);assert.deepEqual(palettes,[]);
  ctx.turnDirection=1;fn.call(ctx,3);assert.equal(ctx.page,3);assert.equal(ctx.previousBlocks[0].paragraph,2);
  assert.deepEqual(palettes,[]);assert.equal(singleImagePage(ctx.previousBlocks),true);
  oldFinish();assert.equal(ctx.previousBlocks[0].paragraph,2);
  calls[2].onFinish();assert.equal(ctx.animationTimer,-1);assert.deepEqual(ctx.previousBlocks,[]);
  // Actual selectPage must retain the outgoing snapshot until both native animations complete.
  let released=0,curlEnd;
  ctx.capturePageCurl=function(){this.curlSnapshot={}};
  ctx.releasePageCurl=function(){released++;this.curlSnapshot=undefined};
  ctx.animatePageCurl=(_from,_to,_duration,finish)=>{curlEnd=finish;};
  ctx.turnDirection=1;fn.call(ctx,4);
  calls[3].onFinish();assert.equal(ctx.previousBlocks[0].paragraph,3);assert.equal(released,0);
  curlEnd();assert.equal(ctx.animationTimer,-1);assert.equal(released,1);assert.deepEqual(ctx.previousBlocks,[]);
  ctx.turnDirection=-1;fn.call(ctx,3);
  curlEnd();assert.equal(ctx.previousBlocks[0].paragraph,4);assert.equal(released,1);
  calls[4].onFinish();assert.equal(released,2);assert.equal(ctx.animationTimer,-1);
  ctx.turnDirection=-1;fn.call(ctx,2);
  const obsoleteCurl=curlEnd,obsoleteProperty=calls[5].onFinish;
  ctx.turnDirection=-1;fn.call(ctx,1);assert.equal(released,3);
  ctx.turnDirection=-1;fn.call(ctx,0);
  obsoleteCurl();obsoleteProperty();assert.equal(ctx.previousBlocks[0].paragraph,1);assert.equal(released,3);
  curlEnd();calls[7].onFinish();assert.equal(released,4);
});

test('native curl animator uses system frames, exact easing, detached stale callbacks, and safe startup fallback', () => {
  const source=readFileSync(new URL('../entry/src/main/ets/pages/Reader.ets',import.meta.url),'utf8').replace(/\r\n/g,'\n');
  const methods=source.slice(source.indexOf('  private animatePageCurl('), source.indexOf('  private turn(direction:'));
  assert.match(methods,/getUIContext\(\)\.createAnimator/);
  assert.doesNotMatch(methods,/setTimeout|Date\.now/);
  const cls=new Function(stripTypeScriptTypes('class Curl {\n'+methods.replace(/^  private /gm,'  ')+'\n}')+';return Curl;')();
  const created=[],released=[];
  let mode='normal';
  const ctx=Object.assign(new cls(),{curlAnimationSequence:0,curlProgress:0,getUIContext(){return {
    createAnimator(options){
      if(mode==='create-fail')throw new Error('unavailable');
      const a={options,play(){if(mode==='play-fail')throw new Error('start failed'); if(mode==='immediate'){this.onFrame(1);this.onFinish();}},
        finish(){this.onFrame(1);this.onFinish(); this.onCancel();}};
      created.push(a);return a;
    }
  }}});
  let finished=0;
  const snapshot=()=>({release(){released.push(true);return Promise.resolve();}});
  ctx.curlSnapshot=snapshot();
  ctx.animatePageCurl(.2,1,220,()=>finished++);
  const first=created.at(-1),staleFrame=first.onFrame,staleEnd=first.onFinish;
  assert.deepEqual(first.options,{duration:220,easing:'linear',delay:0,fill:'forwards',direction:'normal',iterations:1,begin:0,end:1});
  first.onFrame(.5);assert.ok(Math.abs(ctx.curlProgress-.8)<1e-9);
  ctx.animatePageCurl(.8,0,160,()=>finished++);
  const second=created.at(-1);assert.equal(ctx.curlProgress,.8);assert.equal(finished,0);
  staleFrame(1);staleEnd();assert.equal(ctx.curlProgress,.8);assert.equal(finished,0);
  second.onFrame(.5);assert.ok(Math.abs(ctx.curlProgress-.2)<1e-9);
  second.onFinish();assert.equal(ctx.curlProgress,0);assert.equal(finished,1);
  assert.equal(ctx.curlAnimator,undefined);assert.equal(ctx.curlSnapshot!==undefined,true);
  ctx.releasePageCurl();ctx.releasePageCurl();assert.equal(released.length,1);
  ctx.curlSnapshot=snapshot();ctx.animatePageCurl(0,1,220,()=>finished++);
  const third=created.at(-1),oldCancel=third.onCancel,oldFrame=third.onFrame;
  ctx.releasePageCurl();oldFrame(1);oldCancel();assert.equal(finished,1);assert.equal(released.length,2);assert.equal(ctx.curlProgress,0);
  for(const failing of ['create-fail','play-fail','immediate']){
    mode=failing;ctx.animatePageCurl(.3,1,220,()=>finished++);
    assert.equal(ctx.curlProgress,1);assert.equal(ctx.curlAnimator,undefined);
  }
  assert.equal(finished,4);
});