import test from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs';import vm from 'node:vm';import {stripTypeScriptTypes} from 'node:module';
const read=p=>fs.readFileSync('entry/src/main/ets/'+p,'utf8');
const player=read('pages/Player.ets'),reader=read('pages/Reader.ets');
test('route anchor is scoped to exact indexed source, chapter bounds, preserves fractional offsets',async()=>{
 const {captureReaderSpeechAnchor,parseReaderSpeechAnchor,readerSpeechAnchorMatches}=await import('../entry/src/main/ets/service/ReaderSpeechReturn.ts');
 const a=captureReaderSpeechAnchor('book','fingerprint',5,3,7,2,4,12.5);assert.ok(a);assert.equal(a.character,12.5);
 assert.equal(parseReaderSpeechAnchor(JSON.stringify(a)).sessionId,7);
 assert.equal(readerSpeechAnchorMatches(a,'book','fingerprint',5,3),true);
 for(const v of [['other','fingerprint',5,3],['book','changed',5,3],['book','fingerprint',4,3],['book','fingerprint',5,2]])assert.equal(readerSpeechAnchorMatches(a,...v),false);
 assert.equal(captureReaderSpeechAnchor('book','fingerprint',5,3,7,3,0,0),undefined);
 for(const raw of ['','{}','{"chapter":-1}','{"bookId":"book","fingerprint":"fingerprint","parserVersion":5,"sessionId":7,"chapter":0,"paragraph":0,"character":"2"}'])assert.equal(parseReaderSpeechAnchor(raw),undefined);
});
test('shelf Player hands its source anchor to the native host, with the marked path reserved for the legacy wrapper',()=>{
 assert.match(player,/fromShelfListening: boolean = false/);
 assert.match(player,/this\.fromShelfListening = params\?\.fromShelfListening === true/);
 assert.match(player,/private consumeBack\(\): boolean \{[\s\S]*?if \(this.showListening\)[\s\S]*?if \(this.fromShelfListening\) \{ this.returnFromPlayer\(\); return true; \}/);
 assert.match(player,/if \(!this.fromShelfListening\) \{ this.popPlayerRoute\(\); return; \}/);
 assert.match(player,/this.route.returnToReader\(raw\)/);
 assert.match(player,/else \{\s*this\.route\.push\('Reader', \{ readerSpeechAnchor: raw, fromShelfPlayerReturn: true \}\)/);
 assert.match(player,/onBack: \(\): void => \{ this.route.back\(\); \}/);
 assert.match(reader,/this.readerSpeechAnchor = parseReaderSpeechAnchor\(/);
 assert.match(reader,/await this.loadReplacements\(\);[\s\S]*?this.applyReaderSpeechReturn\(\);[\s\S]*?this.prepared = true;[\s\S]*?await this.repaginate\(\)/);
});

function extract(s,start,end){const a=s.indexOf('private '+start),b=s.indexOf('private '+end,a+2);assert.ok(a>=0&&b>a);return s.slice(a,b);}
const clone=x=>JSON.parse(JSON.stringify(x));
test('actual Player return uses latest live bound book, blocks duplicate exit, and restores only own prewarm on route failure',async()=>{
 const helpers=await import('../entry/src/main/ets/service/ReaderSpeechReturn.ts');
 const book={id:'book',fingerprint:'same',parserVersion:5,chapters:[{},{}],chapter:0,paragraph:0,character:0};const other={id:'other'};
 let fail=false;const calls=[];const speech={activeBookId:'book',playing:true,status:'正在朗读 · fixture',position:{bookId:'book',chapter:1,paragraph:3,character:7.25},sessionBook:()=>book,sessionId:()=>9};
 const library={current:other,beginReaderOpen:id=>{calls.push(['open',id]);return 11;},cancelReaderOpen:token=>calls.push(['cancel',token])};
 const route={back:()=>calls.push(['back']),returnToReader:raw=>{calls.push(['return',JSON.parse(raw)]);return !fail;}};
 const ctx={...helpers,Speech:speech,Library:library,Book:class Book{chapters=[];toc=[];}};vm.runInNewContext(stripTypeScriptTypes('class P{'+extract(player,'popPlayerRoute(','initialBook(')+'};globalThis.p=new P();'),ctx);
 const p=ctx.p;Object.assign(p,{fromShelfListening:true,boundBookId:'book',book,activeIndex:0,sentences:[{paragraph:1,start:1}],chapter:0,returningToReader:false,allowRoutePop:false,route});
 p.returnFromPlayer();p.returnFromPlayer();await Promise.resolve();assert.equal(calls.length,2);assert.equal(calls[1][0],'return');const a=calls[1][1];assert.equal(a.chapter,1);assert.equal(a.paragraph,3);assert.equal(a.character,7.25);assert.equal(a.sessionId,9);assert.equal(library.current.id,'book');assert.notEqual(library.current,book);
 // The session may change while this stale Player is still on-screen: never open another book.
 p.returningToReader=false;speech.activeBookId='other';library.current=other;fail=true;p.returnFromPlayer();assert.equal(library.current,other);assert.equal(p.returningToReader,false);assert.deepEqual(calls.at(-1),['cancel',11]);const fallback=calls.at(-2)[1];assert.equal(fallback.bookId,'book');assert.equal(fallback.sessionId,-1);
 p.fromShelfListening=false;p.returnFromPlayer();assert.deepEqual(calls.at(-1),['back']);
});
test('shelf Player return does not enumerate indexed chapters or transfer mutable source arrays into the Reader preview',async()=>{
 const helpers=await import('../entry/src/main/ets/service/ReaderSpeechReturn.ts');
 const book={id:'book',title:'测试书',format:'epub',fingerprint:'same',parserVersion:5,chapter:0,paragraph:0,character:0,
   chapters:new Proxy({length:20000},{ownKeys(){throw new Error('chapter traversal on return');}}),
   toc:new Proxy([],{ownKeys(){throw new Error('toc traversal on return');}})};
 const calls=[],other={id:'other'};
 const speech={activeBookId:'book',playing:true,status:'正在朗读',position:{bookId:'book',chapter:19999,paragraph:8,character:4.5},sessionBook:()=>book,sessionId:()=>9};
 const library={current:other,beginReaderOpen:id=>{calls.push(['open',id]);return 11;},cancelReaderOpen:token=>calls.push(['cancel',token])};
 const route={returnToReader:raw=>{calls.push(['return',JSON.parse(raw)]);return true;}};
 const ctx={...helpers,Speech:speech,Library:library,Book:class Book{chapters=[];toc=[];}};
 vm.runInNewContext(stripTypeScriptTypes('class P{'+extract(player,'popPlayerRoute(','initialBook(')+'};globalThis.p=new P();'),ctx);
 Object.assign(ctx.p,{fromShelfListening:true,boundBookId:'book',book,activeIndex:-1,sentences:[],chapter:0,returningToReader:false,allowRoutePop:false,route});
 assert.doesNotThrow(()=>ctx.p.returnFromPlayer());
 assert.equal(calls.length,2);const anchor=calls[1][1];
 assert.equal(anchor.chapter,19999);assert.equal(anchor.character,4.5);assert.equal(anchor.sessionId,9);
 const preview=library.current;
 assert.notEqual(preview,book);assert.equal(preview.id,book.id);assert.equal(preview.title,book.title);
 assert.equal(preview.format,book.format);assert.equal(preview.fingerprint,book.fingerprint);assert.equal(preview.parserVersion,book.parserVersion);
 assert.equal(preview.chapters.length,0);assert.equal(preview.toc.length,0);assert.notEqual(preview.chapters,book.chapters);
 assert.equal(book.chapter,0);assert.equal(book.character,0);
 // Native destination uses only the selected ID and format; strict prepare owns source identity and anchor recovery.
 assert.match(reader,/this\.fixed=fixedPageFormat\(Library\.current\?\.format/);
 assert.match(reader,/this\.book\.title = preview\.title/);
 assert.match(reader,/const bookTask = Library\.consumeReaderOpen\(bookId\)/);
 assert.match(reader,/this\.book = await bookTask; Library\.current = this\.book;/);
 assert.match(read('service/Library.ets'),/static consumeReaderOpen\(id: string\): Promise<Book>[\s\S]*?return task \|\| Library\.prepare\(id\);/);
});
test('native host stages Reader under shelf Player, then uses ordinary Pop twice',async()=>{
 const index=read('pages/Index.ets'),dest=read('navigation/CentralDestination.ets');
 const from=index.indexOf('private topId()'),to=index.indexOf('onPageShow():void',from);
 const helpers=await import('../entry/src/main/ets/service/ReaderSpeechReturn.ts');
 const ctx={...helpers,CentralRouteEntry:class{},Library:{current:{id:'book'}}};
 vm.runInNewContext(stripTypeScriptTypes('class Index{'+index.slice(from,to)+'};globalThis.host=new Index();'),ctx);
 const paths=[],calls=[];
 const stack={size:()=>paths.length,getParamByIndex:i=>paths[i]?.param,pushPath(path,animated){paths.push(path);calls.push(['stage',animated]);},
   async pushDestination(path){paths.push(path);calls.push(['push',path.name]);},pop(){calls.push(['pop']);return paths.pop();}};
 const host=Object.assign(ctx.host,{stack,ownerId:0,nextId:0,pageVisible:true,appActive:true});
 await host.push(0,'Player',{fromShelfListening:true});
 assert.deepEqual(paths.map(path=>path.name),['Reader','Player']);
 assert.equal(paths[0].param.deferredShelfReader,true);
 assert.equal(host.shelfReaderAnchor,'');
 const [readerPath,playerPath]=paths;
 host.activate(playerPath.param.id,()=>{});
 assert.equal(host.returnToShelfReader(playerPath.param.id,'{}'),false);
 const raw=JSON.stringify(helpers.captureReaderSpeechAnchor('book','fixture',5,3,7,2,4,6));
 assert.equal(host.returnToShelfReader(playerPath.param.id,raw),true);
 assert.equal(host.shelfReaderAnchor,raw);
 assert.deepEqual(paths.map(path=>path.name),['Reader']);
 host.activate(readerPath.param.id,()=>{});
 host.pop(readerPath.param.id);
 assert.deepEqual(calls,[['stage',false],['push','Player'],['pop'],['pop']]);
 assert.equal(host.ownerId,0);
 assert.match(dest,/else if\(this.shelfReaderAnchor\)[\s\S]+?params:\{readerSpeechAnchor:this.shelfReaderAnchor\}/);
 assert.doesNotMatch(index,/customNavContentTransition\(/);
});
test('actual Reader applies live latest same source/session once, otherwise captured same book or DB position unchanged',async()=>{
 const helpers=await import('../entry/src/main/ets/service/ReaderSpeechReturn.ts');
 const b={id:'book',fingerprint:'same',parserVersion:5,chapters:[{},{}],chapter:0,paragraph:0,character:0};const session=clone(b);
 const speech={activeBookId:'book',playing:true,status:'正在朗读 · fixture',position:{bookId:'book',chapter:1,paragraph:5,character:8.5},sessionBook:()=>session,sessionId:()=>9};
 // Reader.applyReaderSpeechReturn is immediately followed by private openPendingListen.
 const ctx={...helpers,Speech:speech};vm.runInNewContext(stripTypeScriptTypes('class R{'+extract(reader,'applyReaderSpeechReturn()','openPendingListen()')+'};globalThis.r=new R();'),ctx);
 const r=ctx.r;const captured=helpers.captureReaderSpeechAnchor('book','same',5,2,9,0,2,4.25);Object.assign(r,{book:clone(b),readerSpeechAnchor:captured,followingSpeech:false});r.applyReaderSpeechReturn();assert.equal(r.book.chapter,1);assert.equal(r.book.character,8.5);assert.equal(r.followingSpeech,true);assert.equal(r.readerSpeechAnchor,undefined);
 speech.position.character=20;r.applyReaderSpeechReturn();assert.equal(r.book.character,8.5);
 speech.activeBookId='other';r.book=clone(b);r.readerSpeechAnchor=captured;r.applyReaderSpeechReturn();assert.equal(r.book.chapter,0);assert.equal(r.book.character,4.25);assert.equal(r.followingSpeech,false);
 r.book={...clone(b),fingerprint:'new',chapter:1,character:99};r.readerSpeechAnchor=captured;r.applyReaderSpeechReturn();assert.equal(r.book.character,99);assert.equal(r.followingSpeech,false);
});
test('Reader marked animated return leaves directly for shelf on system or toolbar back, normal Reader pop remains ordinary',()=>{
 const a=reader.indexOf('private consumeReaderBack(): boolean'),b=reader.indexOf('private themeColor(',a);assert.ok(a>=0&&b>a);
 const calls=[];const router={back:(args)=>calls.push(args||'normal')};const ctx={WindowStyle:{relinquishPendingColors(){calls.push('relinquish')} }};
 vm.runInNewContext(stripTypeScriptTypes('class R{'+reader.slice(a,b)+'};globalThis.r=new R();'),ctx);
 const r=ctx.r;Object.assign(r,{fromShelfPlayerReturn:true,exitingReaderRoute:false,pageVisible:true,moreHandoff:{hasPending:()=>false},readerPrimaryPanelActive:()=>false,save:()=>calls.push('save'),route:{active:()=>true,back(){if(!r.consumeReaderBack())router.back()},backToIndex(){if(!r.consumeReaderBack())router.back({url:'pages/Index'})}}});
 r.route.backToIndex();assert.equal(calls.at(-1).url,'pages/Index');assert.equal(r.exitingReaderRoute,true);
 r.exitingReaderRoute=false;r.leaveReaderRoute();assert.equal(calls.at(-1).url,'pages/Index');
 r.exitingReaderRoute=false;r.fromShelfPlayerReturn=false;assert.equal(r.consumeReaderBack(),false);assert.equal(calls.at(-1),'save');
 r.exitingReaderRoute=false;r.leaveReaderRoute();assert.equal(calls.at(-1),'normal');
});
test('retained Player invalidates pending chapter/follow events on every hidden route without touching audio',()=>{
 const start=player.indexOf('private hidePage(): void'),end=player.indexOf('private consumeBack()',start);const source=player.slice(start,end);const calls=[];
 const ctx={clearTimeout:x=>calls.push(x)};vm.runInNewContext(stripTypeScriptTypes('class P{'+source+'};globalThis.p=new P();'),ctx);const p=ctx.p;
 Object.assign(p,{returningToReader:false,appAppearanceVisible:true,pageReady:true,loadGeneration:5,scrollTimer:10,resumeFollowTimer:11,followScroll:{reset:()=>calls.push('reset')},detachSpeech:()=>calls.push('detach')});p.hidePage();assert.equal(p.appAppearanceVisible,false);assert.equal(p.loadGeneration,6);assert.equal(p.pageReady,false);assert.equal(p.scrollTimer,-1);assert.equal(p.resumeFollowTimer,-1);assert.deepEqual(calls,[10,11,'reset','detach']);
 p.returningToReader=true;p.hidePage();assert.equal(p.loadGeneration,6);assert.deepEqual(calls,[10,11,'reset','detach']);assert.doesNotMatch(source,/Speech\.stop|Speech\.start|Library\.progress/);
 assert.match(player,/if \(this.returningToReader\) \{ this.returningToReader = false;/);assert.match(player,/this.attachSpeech\(\)/);
});
test('actual Player show reattaches idempotently even if failed handoff cleared returning flag after hidden detach',async()=>{
 const a=player.indexOf('private showPage(): void'),b=player.indexOf('private consumeBack()',a);const calls=[];const ctx={clearTimeout(){},WindowStyle:{statusTopInset:()=>Promise.resolve()},Library:{setting:()=>Promise.resolve('#dce6c9')}};
 vm.runInNewContext(stripTypeScriptTypes('class P{'+player.slice(a,b)+'};globalThis.p=new P();'),ctx);const p=ctx.p;
 Object.assign(p,{returningToReader:true,appAppearanceVisible:true,pageReady:true,loadGeneration:0,scrollTimer:-1,resumeFollowTimer:-1,highlightRevision:0,showPrewarm:false,sentences:[],activeIndex:-1,followScroll:{reset(){}},detachSpeech:()=>calls.push('detach'),attachSpeech:()=>calls.push('attach'),updateNavigationInset(){},applyAppearanceWindow(){},syncReaderTypography(){},setHighlightColor(){},initialize:()=>calls.push('initialize')});
 p.hidePage();p.returningToReader=false;p.showPage();await Promise.resolve();assert.deepEqual(calls,['detach','attach','initialize']);
});test('central host owns marked Reader clear and ordinary pop, compact six-field route anchors preserve verified legacy transition',()=>{
 const dest=read('navigation/CentralDestination.ets'),index=read('pages/Index.ets');
 assert.match(dest,/this.name==='Reader' && this.entry.params.fromShelfPlayerReturn===true && parseReaderSpeechAnchor\(this.entry.params.readerSpeechAnchor\|\|''\)!==undefined\)\{this.route.backToIndex\(\);\}/);
 assert.match(dest,/else \{this.route.back\(\);\}/);
 assert.match(dest,/\.onBackPressed\(\(\):boolean=>\{this.back\(\);return true;\}\)/);
 assert.match(index,/private backToIndex\(id:number\):void\{if\(!this.isOwner\(id\)\|\|id===0\)return;[^\n]*this.stack.clear\(\)/);
 assert.match(index,/onIndex:\(id:number\):void=>this.backToIndex\(id\)/);
 assert.match(reader,/const anchor: string = JSON.stringify\(\{ id: source.id, fingerprint: source.fingerprint, parserVersion: source.parserVersion, chapter: source.chapter, paragraph: source.paragraph, character: source.character \}\)/);
 assert.match(index,/const anchor = JSON.stringify\(\{ id: session.id, chapter: session.chapter, paragraph: session.paragraph,\s*character: session.character \|\| 0, fingerprint: session.fingerprint, parserVersion: session.parserVersion \}\)/);
 assert.match(player,/if \(this.markedReturn\) \{\s*PageTransitionExit\(\{ type: RouteType.Push, duration: 220, curve: Curve.FastOutSlowIn \}\).slide\(SlideEffect.Right\)/);
});
