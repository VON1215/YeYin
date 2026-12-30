import {ReadingSessionGate} from '../entry/src/main/ets/service/ReadingSessionGate.ts';
import {test} from 'node:test';import assert from 'node:assert/strict';import {readFileSync} from 'node:fs';import {stripTypeScriptTypes} from 'node:module';import vm from 'node:vm';
const src=readFileSync('entry/src/main/ets/pages/Player.ets','utf8');
function method(name){const a=src.indexOf('  '+name);assert.ok(a>=0,name);let b=src.indexOf('{',a),e=b+1,d=1;while(d&&e<src.length){if(src[e]==='{')d++;if(src[e]==='}')d--;e++;}assert.equal(d,0);return src.slice(a,e)}
test('PlayerBody host lifecycle is one show/hide, per-instance gate; original marked transition stays on legacy wrapper',()=>{
 const calls=[],c={};vm.runInNewContext(stripTypeScriptTypes('class H{'+['private onHostVisibleChanged()','aboutToAppear()','aboutToDisappear()'].map(method).join('\n')+'};globalThis.H=H'),c);
 const route={setBackHandler:h=>calls.push(h?'gate':'ungate')};const h=Object.assign(new c.H(),{hostVisible:false,appAppearanceVisible:false,route,readSpeechAnchor:()=>calls.push('anchor'),attachSpeech:()=>calls.push('attach'),syncReaderTypography:()=>calls.push('typography'),initialize:()=>calls.push('init'),showPage(){this.appAppearanceVisible=true;calls.push('show')},hidePage(){this.appAppearanceVisible=false;calls.push('hide')},followScroll:{reset:()=>calls.push('reset')},detachSpeech:()=>calls.push('detach'),loadGeneration:0,scrollTimer:-1,resumeFollowTimer:-1});
 h.aboutToAppear();assert.deepEqual(calls,['gate','anchor','attach','typography','init']);h.hostVisible=true;h.onHostVisibleChanged();h.onHostVisibleChanged();h.hostVisible=false;h.onHostVisibleChanged();assert.deepEqual(calls.slice(-2),['show','hide']);h.aboutToDisappear();assert.ok(calls.includes('ungate'));
 assert.match(src,/export struct PlayerBody/);const wrapper=src.slice(src.indexOf('@Entry'));assert.match(wrapper,/if \(this.markedReturn\)/);assert.match(wrapper,/PageTransitionExit\(\{ type: RouteType.Push, duration: 220, curve: Curve.FastOutSlowIn \}\).slide\(SlideEffect.Right\)/);
});
test('ordinary/shelf fallback route pop does not recurse through its own gate; modal consumes back; special valid push retained',()=>{
 const calls=[],c={Speech:{activeBookId:'',sessionBook:()=>undefined}};vm.runInNewContext(stripTypeScriptTypes('class H{'+['private consumeBack()','private popPlayerRoute(','private returnFromPlayer()'].map(method).join('\n')+'};globalThis.H=H'),c);
 const h=Object.assign(new c.H(),{allowRoutePop:false,showListening:false,fromShelfListening:true,returningToReader:false,boundBookId:'fixture',book:{id:'fixture',chapters:[]},route:{back(){if(!h.consumeBack())calls.push('pop')}}});h.consumeBack();assert.deepEqual(calls,['pop']);h.showListening=true;assert.equal(h.consumeBack(),true);assert.equal(h.showListening,false);
 h.route={returnToReader:()=>false,backToIndex(){if(!h.consumeBack())calls.push('index')}};
 h.consumeBack();assert.deepEqual(calls,['pop','index']);
 assert.match(src,/this.route.push\('Reader', \{ readerSpeechAnchor: raw, fromShelfPlayerReturn: true \}\)/);
 assert.match(src,/Library.cancelReaderOpen\(token\)/);
});
test('compact anchor resolves true local metadata and validates source identity without dropping legacy anchor or exact coordinates',()=>{
 const s=method('private async initialize()');assert.match(s,/anchorBook.chapters.length \? anchorBook : this.initialBook\(bookId\)/);assert.match(s,/anchorBook.fingerprint[^\n]+selected.fingerprint/);assert.match(s,/anchorBook.parserVersion[^\n]+selected.parserVersion/);assert.match(s,/chapter = anchor.chapter; paragraph = anchor.paragraph; character = anchor.character/);
 assert.match(method('private readSpeechAnchor()'),/const params = this.params/);
});
test('actual initialize resolves compact anchor against local session; source-version mismatch does not read old coordinates',async()=>{
 const calls=[],book={id:'fixture',fingerprint:'abc',parserVersion:7,chapter:0,paragraph:0,character:0,chapters:[{},{},{}]};
 const c={readingSessionGate:new ReadingSessionGate(),Speech:{activeBookId:'fixture',playing:false,sessionBook:()=>book},Library:{current:book,find:async()=>book}};
 vm.runInNewContext(stripTypeScriptTypes('class H{'+method('private async initialize()')+'};globalThis.H=H'),c);
 function make(fingerprint){return Object.assign(new c.H(),{loadGeneration:0,boundBookId:'',speechAnchor:{book:{id:'fixture',fingerprint,parserVersion:7,chapters:[]},chapter:2,paragraph:3,character:4},book:{id:''},sentences:[],chapter:0,activeIndex:-1,initialBook:()=>book,isSameBook:()=>true,loadChapter:async(...a)=>calls.push(a)});}
 const okay=make('abc');await okay.initialize();assert.equal(okay.book.id,'fixture');assert.deepEqual(calls,[[2,3,4]]);assert.equal(okay.speechAnchor,undefined);const lease=c.readingSessionGate.capture(book);assert.equal(c.readingSessionGate.capture(okay.book),lease);c.readingSessionGate.revoke(book.id);assert.equal(c.readingSessionGate.current(c.readingSessionGate.capture(okay.book),book.id),false);
 const stale=make('old');await stale.initialize();assert.equal(calls.length,1);assert.ok(stale.error);assert.ok(stale.speechAnchor);
});
