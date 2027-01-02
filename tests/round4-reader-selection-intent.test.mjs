import test from 'node:test';
import assert from 'node:assert/strict';
import { ReaderSelectionIntent, readerSelectionPlacement, readerNativeSelectionRange } from '../entry/src/main/ets/model/ReaderSelectionIntent.ts';

const a='chapter:3:layout:4:block:15:0';
const b='chapter:3:layout:4:block:16:0';

test('a genuine one-finger long press is accepted before or just after release, with no delay in normal taps',()=>{
 const g=new ReaderSelectionIntent();
 g.down(a,7,10,20,100);
 assert.equal(g.accept(a,599),false);
 assert.equal(g.accept(a,600),true);
 assert.equal(g.allowsMenu(a),true);
 g.up(a,7,10,20,650);
 assert.equal(g.accept(a,1000),true);
 g.reset();
 g.down(b,7,30,20,1100);
 g.up(b,7,30,20,1600);
 assert.equal(g.accept(b,1680),true);
 assert.equal(g.allowsMenu(a),false);
});

test('rapid double tap callbacks and stale events do not initiate selection or menu',()=>{
 const g=new ReaderSelectionIntent();
 g.down(a,2,10,20,100);
 g.up(a,2,10,20,150);
 assert.equal(g.accept(a,150),false);
 g.down(a,2,11,20,220);
 assert.equal(g.accept(a,250),false);
 g.up(a,2,11,20,270);
 assert.equal(g.accept(a,271),false);
 assert.equal(g.accept(a,800),false);
 assert.equal(g.allowsMenu(a),false);
 g.down(b,2,11,20,900);
 assert.equal(g.accept(a,1500),false);
 assert.equal(g.accept(b,1500),true);
});

test('drag, canceled/multitouch, different pointer and mismatched block do not authorize selection',()=>{
 const g=new ReaderSelectionIntent();
 g.down(a,1,0,0,100);
 g.move(a,1,11,0);
 g.move(a,1,0,0);
 assert.equal(g.accept(a,800),false);
 g.down(a,1,0,0,900);
 g.move(a,2,0,0);
 assert.equal(g.accept(a,1500),false);
 g.down(a,1,0,0,1600);
 g.cancel();
 assert.equal(g.accept(a,2200),false);
 g.down(a,1,0,0,2300);
 g.up(b,1,0,0,2850);
 assert.equal(g.accept(a,2900),false);
 g.down(a,1,0,0,3000);
 g.up(a,1,20,20,3600);
 assert.equal(g.accept(a,3601),false);
});

test('existing authorized selection supports native handle adjustment without new body touch; a new quick tap does not inherit it',()=>{
 const g=new ReaderSelectionIntent();
 g.down(a,7,10,20,100);
 assert.equal(g.accept(a,700),true);
 g.cancel(); // native long-press may cancel the ordinary touch path after recognition
 assert.equal(g.accept(a,2000),true);
 assert.equal(g.accept(b,2000),false);
 assert.equal(g.allowsMenu(a),true);
 g.down(a,7,20,20,2100);
 g.up(a,7,20,20,2150);
 assert.equal(g.accept(a,2160),false);
 assert.equal(g.allowsMenu(a),false);
});

test('layout/selection/page reset invalidates accepted and pending state, and stale release grace expires',()=>{
 const g=new ReaderSelectionIntent();
 g.down(a,1,0,0,100);
 g.up(a,1,0,0,650);
 assert.equal(g.accept(a,1000),false);
 g.down(a,1,0,0,1100);
 assert.equal(g.accept(a,1700),true);
 g.reset();
 assert.equal(g.accept(a,1800),false);
 assert.equal(g.allowsMenu(a),false);
 g.down(a,1,0,0,1900);
 g.reset();
 assert.equal(g.accept(a,2500),false);
 g.down(a,1,0,0,2600);
 assert.equal(g.accept(a,2599),false);
});

test('selection card prefers above when there is room, otherwise below, and stays outside native handle gap',()=>{
 const above=readerSelectionPlacement(700,350,370);assert.equal(above.above,true);assert.ok(above.y+above.height<=320);assert.equal(above.compact,false);
 const below=readerSelectionPlacement(700,40,65);assert.equal(below.above,false);assert.ok(below.y>=95);assert.ok(below.y+below.height<=694);
 const bottom=readerSelectionPlacement(700,620,660);assert.equal(bottom.above,true);assert.ok(bottom.y+bottom.height<=590);
 const multi=readerSelectionPlacement(700,80,420);assert.equal(multi.above,false);assert.ok(multi.y>=450);
 const cramped=readerSelectionPlacement(700,30,670);assert.equal(cramped.compact,true);assert.ok(cramped.y>=6 && cramped.y+cramped.height<=694);
});

test('native recognizer takeover can settle a completed stationary hold but not an early or multi-finger cancellation',()=>{
 const g=new ReaderSelectionIntent();
 g.down(a,1,0,0,100);g.cancel(200);assert.equal(g.accept(a,700),false);
 g.down(a,1,0,0,800);g.cancel(1400);assert.equal(g.accept(a,1401),true);
 g.reset();g.down(a,1,0,0,1500);g.cancel();assert.equal(g.accept(a,2200),false);
});

test('native raw trailing placeholder, collapsed end and invisible-only ranges are rejected before clamping; real selected text remains',()=>{
 const value='正文 ';
 assert.equal(readerNativeSelectionRange(value,4,5).action,'reject');
 assert.equal(readerNativeSelectionRange(value,3,3).action,'reject');
 assert.equal(readerNativeSelectionRange(value,2,3).action,'reject');
 assert.equal(readerNativeSelectionRange('\u200b\ufffc',0,2).action,'reject');
 assert.equal(readerNativeSelectionRange(value,-1,-1).action,'ignore');
 assert.equal(readerNativeSelectionRange(value,0,0).action,'ignore');
 const mixed=readerNativeSelectionRange(value,0,4);
 assert.equal(mixed.action,'select');assert.equal(mixed.start,0);assert.equal(mixed.end,3);
 assert.equal(readerNativeSelectionRange('。',0,1).action,'select');
 assert.equal(readerNativeSelectionRange('a b',0,3).action,'select');
});
test('second and later fast taps on the same native text request cleanup even with no repeated selection callback; a genuine long press does not',()=>{
 const g=new ReaderSelectionIntent();
 g.down(a,1,10,20,100);assert.equal(g.up(a,1,10,20,150),false);
 g.down(a,2,11,20,200);assert.equal(g.up(a,2,11,20,240),true);
 g.down(a,3,11,21,300);assert.equal(g.up(a,3,11,21,350),true);
 g.down(a,4,11,21,400);assert.equal(g.accept(a,1000),true);assert.equal(g.up(a,4,11,21,1010),false);
 g.reset();g.down(a,1,10,20,1100);g.up(a,1,10,20,1150);
 g.down(b,1,10,20,1200);assert.equal(g.up(b,1,10,20,1250),false);
 g.down(b,1,50,20,1300);assert.equal(g.up(b,1,50,20,1350),false);
 g.down(b,1,50,20,1400);g.move(b,1,100,20);assert.equal(g.up(b,1,100,20,1450),false);
});
