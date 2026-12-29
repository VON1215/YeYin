import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import {stripTypeScriptTypes} from 'node:module';

const p=fs.readFileSync('entry/src/main/ets/pages/Player.ets','utf8');

test('Player transcript extends into the bottom system area while controls keep their safe inset',()=>{
  assert.match(p,/height\(WindowStyle.fullWindowLayout\(\) \? '100%' : \(this.navigationInset >= 0 \? LayoutPolicy.matchParent : '100%'\)\)\s*\.ignoreLayoutSafeArea\([^\n]*LayoutSafeAreaEdge.BOTTOM/);
  assert.match(p,/Stack\(\{ alignContent: Alignment.Bottom \}\) \{[\s\S]*?id\('playerScrollArea'\)\.width\('100%'\)\.height\('100%'\)[\s\S]*?id\('playerFloatingControls'\)/);
  assert.doesNotMatch(p,/transcriptFooterReservation|id\('playerSentenceList'\)[^\n]*bottom:/);
  assert.match(p,/id\('playerSentenceList'\)[^\n]*\.contentEndOffset\(this.transcriptEndOffset\(\)\)/);
  assert.match(p,/id\('playerBottomFade'\)[^\n]*height\(this.bottomFadeHeight\(\)\)[\s\S]*?fadeColor\(false\), 0[\s\S]*?HitTestMode.None[\s\S]*?id\('playerScrollArea'\)/);
  assert.match(p,/id\('playerFloatingControls'\)[^\n]*HitTestMode.Transparent\)\s*\.margin\(\{ bottom: this.bottomInset\(\) \}\)/);
  assert.match(p,/id\('playerControls'\)[^\n]*\.height\(48\)[^\n]*\.hitTestBehavior\(HitTestMode.Transparent\)/);
});

test('end offset clears both overlay and gesture band using the measured native inset',()=>{
  const a=p.indexOf('private bottomInset()'),b=p.indexOf('private activeSentenceChanged()',a);
  assert.ok(a>=0&&b>a);
  const ctx={PLAYER_EDGE_FADE:26,WindowStyle:{cachedStatusBottomInset:()=>98}};
  vm.runInNewContext(stripTypeScriptTypes('class Player{'+p.slice(a,b)+'};globalThis.h=new Player();'),ctx);
  const h=ctx.h;
  h.getUIContext=()=>({px2vp:px=>px/3.5});
  h.floatingControlsHeight=60;
  h.navigationInset=-1;
  assert.equal(h.bottomFadeHeight(),26);
  assert.equal(h.transcriptEndOffset(),64);
  h.updateNavigationInset();
  assert.equal(h.bottomFadeHeight(),54);
  assert.equal(h.transcriptEndOffset(),92);
  h.floatingControlsHeight=90;
  assert.equal(h.transcriptEndOffset(),122);
});

test('manual transcript scroll stays put while playback is paused',()=>{
 const a=p.indexOf('private resumeFollowAfterScroll()'),b=p.indexOf('private releaseFollowPause()',a);
 assert.ok(a>=0&&b>a);
 const fn=vm.runInNewContext(stripTypeScriptTypes('('+p.slice(a,b).trim().replace(/^private \w+\(/,'function(')+')'),{});
 let scrolled=0;
 const player={followScroll:{onResumeTimer:()=>true,isActiveVisible:()=>false},pageReady:true,loading:false,playing:false,activeIndex:1,sentences:[{},{}],scrollToActive:()=>scrolled++};
 fn.call(player);assert.equal(scrolled,0);
 player.playing=true;fn.call(player);assert.equal(scrolled,1);
});
