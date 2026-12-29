import * as mobiFormats from '../entry/src/main/ets/model/BookFormats.ts';
import {MOBI_PARSER_VERSION,MOBI_TOC_VERSION} from '../entry/src/main/ets/model/MobiBookModel.ts';
const formatHelpers={...mobiFormats,MOBI_PARSER_VERSION,MOBI_TOC_VERSION};
import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import {stripTypeScriptTypes} from 'node:module';
import * as pagination from '../entry/src/main/ets/service/Pagination.ts';
import {replaceText} from '../entry/src/main/ets/service/Replacements.ts';
import {ChineseConversionTable,addChineseEntries,convertWithAnchors} from '../entry/src/main/ets/service/ChineseConversion.ts';
const {paginate, chapterHeading}=pagination;
const key='fixture-content-id:parser4:layout-v10:width320:height640:font22:scale2';
const sourceParagraphs=['Original chapter',...Array.from({length:1800},(_,i)=>'\u539f\u521b\u957f\u7ae0 '+i+' \u00b7 '+('\u7af9\u6865\u4e0b\u7684\u6c34\u6f7a\u6f7a\u6d41\u8fc7\u3002\uD83D\uDE42').repeat(8))];
let measures=0;
const measure=(s,indent,heading)=>{measures++;const lineCount=Math.ceil((Array.from(s).length+(indent?2:0))/(heading?12:18));return {height:lineCount*(heading?42:30),lineCount};};
const metric=(p)=>p.map(page=>[page.height,page.blocks.map(b=>[b.text,b.paragraph,b.start,b.end,b.indent,b.heading,b.endsHeading,b.height,b.lineCount,b.lineHeight,b.continues])]);
test('R3 TXT geometry reuse preserves every fitted block and avoids new measurements or persisted text',async()=>{
 assert.equal(typeof pagination.encodeTxtPageGeometry,'function');
 const coldStart=performance.now();const pages=await paginate(sourceParagraphs,640,12,measure,async()=>{},0,37);const coldMs=performance.now()-coldStart;
 const coldCount=measures;assert.ok(coldCount>1800);
 const encodeStart=performance.now();const raw=pagination.encodeTxtPageGeometry(key,sourceParagraphs,pages,640,12,0,37);const encodeMs=performance.now()-encodeStart;
 assert.ok(raw.length>0);assert.ok(!raw.includes('Original chapter'));assert.ok(!raw.includes(sourceParagraphs[1]));
 const restoreStart=performance.now();const warm=pagination.restoreTxtPageGeometry(raw,key,sourceParagraphs,640,12,0,37);const restoreMs=performance.now()-restoreStart;
 assert.ok(warm);assert.equal(measures,coldCount);assert.deepEqual(metric(warm),metric(pages));
 console.log('R3TXT deterministic geometry baseline measures='+coldCount+' warm additional=0 pages='+pages.length+' bytes='+raw.length+' syntheticColdMs='+coldMs.toFixed(2)+' encodeMs='+encodeMs.toFixed(2)+' restoreMs='+restoreMs.toFixed(2));
});
test('R3 TXT geometry rejects stale or corrupt entries, including changed same-length content and split surrogate',async()=>{
 const ps=['original '+String.fromCodePoint(0x1f642)+' ending','next paragraph'];
 const pages=await paginate(ps,640,12,measure,async()=>{},-1,37);
 assert.equal(typeof pagination.encodeTxtPageGeometry,'function');
 const raw=pagination.encodeTxtPageGeometry(key,ps,pages,640,12,-1,37);
 assert.ok(raw);assert.equal(pagination.restoreTxtPageGeometry(raw,key+'new',ps,640,12,-1,37),null);
 assert.equal(pagination.restoreTxtPageGeometry(raw,key,['changed! '+String.fromCodePoint(0x1f642)+' ending','next paragraph'],640,12,-1,37),null);
 const resign=record=>{const body=JSON.stringify(record.pages);let hash=2166136261;for(let i=0;i<body.length;i++)hash=Math.imul(hash^body.charCodeAt(i),16777619);record.checksum=(hash>>>0).toString(16)+':'+body.length;return JSON.stringify(record);};
 const bad=JSON.parse(raw);bad.pages[0][1][2]=10; // ends inside the high/low surrogate pair
 assert.equal(pagination.restoreTxtPageGeometry(resign(bad),key,ps,640,12,-1,37),null);
 bad.pages[0][1][2]=ps[0].length;bad.pages[0][0][0]=Number.MAX_SAFE_INTEGER;
 assert.equal(pagination.restoreTxtPageGeometry(resign(bad),key,ps,640,12,-1,37),null);
 assert.equal(pagination.restoreTxtPageGeometry('not JSON',key,ps,640,12,-1,37),null);
 const malicious=JSON.parse(raw);malicious.pages[0][1][4]=1000000;malicious.pages[0][1][5]=malicious.pages[0][1][3]/1000000;assert.equal(pagination.restoreTxtPageGeometry(resign(malicious),key,ps,640,12,-1,37),null);
 assert.deepEqual(pagination.restorePageCounts('[9007199254740991,9007199254740991]',2),[0,0]);
 assert.equal(pagination.encodeTxtPageGeometry(key,['x'.repeat(2000001)],[],640,12,-1,37),'');
});
const readerSource=fs.readFileSync(new URL('../entry/src/main/ets/pages/Reader.ets',import.meta.url),'utf8');
function method(name){const start=readerSource.indexOf('  private '+name);assert.ok(start>=0,name);const end=readerSource.indexOf('\n  private ',start+3);return readerSource.slice(start,end<0?readerSource.length:end)}
function readerHarness(raw,transformed=false){
 const table=new ChineseConversionTable();addChineseEntries(table,'\u6865\t\u6a4b',false);addChineseEntries(table,'\u539f\u521b\t\u539f\u5275',true);
 let nativeMeasures=0,reads=0;
 class ChapterPages{constructor(){this.paragraphs=[];this.anchors=[];this.pages=[];this.diskRestored=false;}}
 const context={ChapterPages,BlockTextLayout:class{},paginate,chapterHeading,BookTasks:{async chapter(){return sourceParagraphs.slice(0,100)}},ChineseText:{async ensure(){return table;}},replaceText,convertWithAnchors,
 TxtPaginationStore:{async read(_directory,_id,_index,layoutKey,paras,available,spacing,heading,decoration){reads++;return raw?pagination.restoreTxtPageGeometry(raw,layoutKey,paras,available,spacing,heading,decoration):null}},
 measureBlock(text,layout){nativeMeasures++;const count=Math.ceil((Array.from(text).length+(layout.indent?2:0))/(layout.weight===500?12:18));return{height:count*layout.lineHeight,lineCount:count}},console:{info(){}}};
 vm.createContext(Object.assign(context,formatHelpers));vm.runInContext(stripTypeScriptTypes('class Reader{'+method('async buildChapter(')+'};globalThis.Reader=Reader;'),context);
 const reader=new context.Reader();Object.assign(reader,{book:{id:'a'.repeat(64),format:'txt',chapter:0,chapters:[{title:'Original chapter',start:0,end:123456}]},countKey:key,requestedChapter:0,layoutGeneration:1,cache:new Map(),counts:[],traditional:transformed,effectiveReplacements:transformed?[{from:'Original',to:'An extended original'},{from:'\u6d41\u8fc7',to:'\u6d41'}]:[],fontSize:22,lineSpacing:8,letterSpacing:0,bodyWidth:320,bodyHeight:642,paragraphSpacing:12,renderFontFamily(){return ''},getUIContext(){return{vp2px:n=>n,px2vp:n=>n}},context(){return {cacheDir:'/fictional'}},yieldChapter:async()=>{}});
 return{reader,measures:()=>nativeMeasures,reads:()=>reads};
}
test('R3 Reader cold and reopen use identical source-anchored page geometry while the warm path bypasses native measure',async()=>{
 assert.equal(typeof pagination.encodeTxtPageGeometry,'function');
 const cold=readerHarness(null);const first=await cold.reader.buildChapter(0,1,false);
 assert.ok(cold.measures()>0);assert.equal(cold.reads(),1);
 const raw=pagination.encodeTxtPageGeometry(key+':0:0:123456',first.paragraphs,first.pages,640,12,0,37);
 const warm=readerHarness(raw);const second=await warm.reader.buildChapter(0,1,false);
 assert.equal(warm.reads(),1);assert.equal(warm.measures(),0);assert.equal(second.diskRestored,true);
 assert.deepEqual(JSON.stringify(metric(second.pages)),JSON.stringify(metric(first.pages)));
 assert.deepEqual(JSON.stringify(second.pages.flatMap(p=>p.blocks.map(b=>[b.sourceStart,b.sourceEnd]))),JSON.stringify(first.pages.flatMap(p=>p.blocks.map(b=>[b.sourceStart,b.sourceEnd]))));
});
test('R3 duplicate startup layout requests share work and old count restore cannot open a newer layout',async()=>{
 const waits=[];const opens=[];const countRuns=[];const ctx={Library:{style:{},styleSave:async()=>{},setting:(key)=>new Promise(resolve=>waits.push({key,resolve}))},restorePageCounts:pagination.restorePageCounts,console:{info(){}}};
 vm.createContext(Object.assign(ctx,formatHelpers));vm.runInContext(stripTypeScriptTypes('class Reader{'+method('cancelProgressSeek()')+method('async repaginate()')+'};globalThis.Reader=Reader;'),ctx);
 const r=new ctx.Reader();Object.assign(r,{book:{id:'original',chapter:0,paragraph:2,character:7,chapters:[{},{}]},layoutGeneration:0,reflowParagraph:-1,reflowCharacter:0,countKey:'',layoutStarting:false,currentPages:[],cache:new Map(),counts:[],wholeTotal:0,error:'',key:'layout-A',paginationLayoutKey(){return this.key;},async open(){opens.push(this.countKey);},countAll(layout){countRuns.push(layout);}});
 const old=r.repaginate();await Promise.resolve();await r.repaginate();assert.equal(waits.length,1);
 r.key='layout-B';const fresh=r.repaginate();await Promise.resolve();assert.equal(waits.length,2);
 waits[1].resolve('[3,4]');await fresh;waits[0].resolve('[8,9]');await old;
 assert.deepEqual(opens,['layout-B']);assert.deepEqual(Array.from(r.counts),[3,4]);assert.equal(countRuns.length,1);
});
test('R3 font/viewport/source geometry key varies for every relevant source and style revision',()=>{
 const code='class Reader{'+method('paginationFontIdentity()')+'\n'+method('paginationLayoutKey()')+'};globalThis.Reader=Reader;';
 let mtime=10;const ctx={deviceInfo:{osFullName:'OriginalOS'},DOWNLOADED_READER_FONT_DIR:'downloads',IMPORTED_READER_FONT_DIR:'fonts',downloadFontForKey:key=>key==='downloaded'?{sha256:'original-sha'}:undefined,downloadFontFileName:()=> 'font.ttf',fs:{lstatSync:()=>({size:1234,mtime,isFile:()=>true,isSymbolicLink:()=>false})}};
 vm.createContext(Object.assign(ctx,formatHelpers));vm.runInContext(stripTypeScriptTypes(code),ctx);
 const r=new ctx.Reader();Object.assign(r,{book:{id:'original',fingerprint:'123:4',parserVersion:4,tocVersion:6,format:'txt',encoding:'utf-8'},bodyWidth:320,bodyHeight:640,fontSize:22,letterSpacing:0,lineSpacing:8,paragraphSpacing:12,replacementVersion:'0',traditional:false,bottomAlign:true,fontOptions:[{key:'downloaded',family:'OriginalFont',installed:true}],renderFontFamily:()=> 'OriginalFont',context:()=>({filesDir:'/fictional'}),getUIContext:()=>({vp2px:n=>n*2,fp2px:n=>n*2})});
 const base=r.paginationLayoutKey();
 for(const [owner,k,v] of [[r.book,'fingerprint','123:5'],[r.book,'encoding','gb18030'],[r.book,'parserVersion',5],[r,'bodyWidth',321],[r,'fontSize',23],[r,'replacementVersion','new'],[r,'traditional',true]]){
  const old=owner[k];owner[k]=v;assert.notEqual(r.paginationLayoutKey(),base,k);owner[k]=old;
 }
 mtime=11;assert.notEqual(r.paginationLayoutKey(),base,'font file registration revision');
});
test('R3 unchanged TXT retains identity source coordinates without per-character arrays',async()=>{
 const h=readerHarness(null);const chapter=await h.reader.buildChapter(0,1,false);
 assert.equal(chapter.anchors.length,0);
 for(const page of chapter.pages)for(const block of page.blocks){assert.equal(block.sourceStart,block.start);assert.equal(block.sourceEnd,block.end);}
});
test('R3 background countAll skips known geometry counts and remains layout-generation scoped',async()=>{
 const ctx={setTimeout:fn=>queueMicrotask(fn)};
 vm.createContext(Object.assign(ctx,formatHelpers));vm.runInContext(stripTypeScriptTypes('class Reader{'+method('async countAll(')+'};globalThis.Reader=Reader;'),ctx);
 const calls=[];const r=new ctx.Reader();Object.assign(r,{layoutGeneration:1,book:{chapters:[{}, {}, {}, {}]},counts:[3,0,7,0],
  backgroundPaused:()=>false,chapterPages:async index=>{calls.push(index);r.counts[index]=5;},updateCounter(){},persistCounts(){},save(){}});
 await r.countAll(1);assert.deepEqual(calls,[1,3]);r.layoutGeneration=2;await r.countAll(1);assert.deepEqual(calls,[1,3]);
});

test('R3 warm geometry reconstructs fresh nonidentity source anchors after expanded/shortened replacements and traditional conversion',async()=>{
 const cold=readerHarness(null,true);const first=await cold.reader.buildChapter(0,1,false);
 assert.ok(cold.measures()>0);assert.ok(first.anchors.length>0);
 assert.ok(first.pages.flatMap(p=>p.blocks).some(b=>b.sourceEnd!==b.end||b.sourceStart!==b.start));
 const raw=pagination.encodeTxtPageGeometry(key+':0:0:123456',first.paragraphs,first.pages,640,12,0,37);assert.ok(raw);
 const warm=readerHarness(raw,true);const second=await warm.reader.buildChapter(0,1,false);
 assert.equal(warm.measures(),0);assert.equal(second.diskRestored,true);
 assert.deepEqual(JSON.stringify(second.anchors),JSON.stringify(first.anchors));
 assert.deepEqual(JSON.stringify(second.pages.flatMap(p=>p.blocks.map(b=>[b.text,b.paragraph,b.start,b.end,b.sourceStart,b.sourceEnd]))),JSON.stringify(first.pages.flatMap(p=>p.blocks.map(b=>[b.text,b.paragraph,b.start,b.end,b.sourceStart,b.sourceEnd]))));
});
test('R3 TXT storage is atomic, bounded by known file names and least recently used entries',async()=>{
 const files=new Map(),dirs=new Set();let stamp=0;
 const openMode={READ_ONLY:1,CREATE:2,WRITE_ONLY:4,TRUNC:8,NOFOLLOW:16};
 const stat=path=>{if(dirs.has(path))return{isFile:()=>false,isDirectory:()=>true,isSymbolicLink:()=>false,size:0,mtime:0};const item=files.get(path);if(!item)throw Error('missing');return{isFile:()=>true,isDirectory:()=>false,isSymbolicLink:()=>false,size:item.bytes.length,mtime:item.mtime};};
 const fakeFs={OpenMode:openMode,lstatSync:stat,accessSync:path=>dirs.has(path)||files.has(path),mkdirSync:path=>dirs.add(path),unlinkSync:path=>{if(!files.delete(path))throw Error('missing');},listFileSync:dir=>[...files.keys()].filter(p=>p.startsWith(dir+'/')).map(p=>p.slice(dir.length+1)),
  async open(path,mode){if(mode&openMode.CREATE)files.set(path,{bytes:new Uint8Array(),mtime:++stamp});if(!files.has(path))throw Error('missing');return{fd:{path,offset:0}};},
  async close(){},async stat(fd){return stat(fd.path)},
  async read(fd,buffer){const bytes=files.get(fd.path).bytes.slice(fd.offset,fd.offset+buffer.byteLength);new Uint8Array(buffer).set(bytes);fd.offset+=bytes.length;return bytes.length;},
  async write(fd,buffer){files.set(fd.path,{bytes:new Uint8Array(buffer.slice(0)),mtime:++stamp});return buffer.byteLength;},
  renameSync(from,to){const item=files.get(from);if(!item)throw Error('missing');files.set(to,item);files.delete(from);},
  utimes(path){files.get(path).mtime=++stamp;}
 };
 const context={fs:fakeFs,util:{TextEncoder:class{encodeInto(value){return new TextEncoder().encode(value)}},TextDecoder:{create(){return{decodeToString(value){return new TextDecoder().decode(value)}}}}},TXT_PAGE_CACHE_MAX_BYTES:pagination.TXT_PAGE_CACHE_MAX_BYTES,restoreTxtPageGeometry:pagination.restoreTxtPageGeometry};
 const code=fs.readFileSync(new URL('../entry/src/main/ets/service/TxtPaginationStore.ets',import.meta.url),'utf8').replace(/^import .*;\r?\n/gm,'').replace(/^export /gm,'')+'\nglobalThis.store=TxtPaginationStore;';
 vm.createContext(Object.assign(context,formatHelpers));vm.runInContext(stripTypeScriptTypes(code),context);
 const store=context.store,root='/fictional',id='a'.repeat(64),dir=root+'/txt-reader-geometry-v1',paragraphs=['Original fixture'];
 const pages=await paginate(paragraphs,640,12,measure,async()=>{},-1,37);const raw=pagination.encodeTxtPageGeometry(key,paragraphs,pages,640,12,-1,37);
 for(let i=0;i<16;i++)await store.write(root,id,i,raw);
 assert.equal(files.size,16);assert.ok(await store.read(root,id,0,key,paragraphs,640,12,-1,37));
 await store.write(root,id,16,raw);assert.equal(files.size,16);assert.ok(files.has(dir+'/'+id+'-0.json'));assert.ok(!files.has(dir+'/'+id+'-1.json'));
 assert.equal(await store.read(root,id,0,'wrong-key',paragraphs,640,12,-1,37),null);
 const before=files.size;await store.write(root,'../bad',0,raw);await store.write(root,id,17,'x'.repeat(pagination.TXT_PAGE_CACHE_MAX_BYTES+1));assert.equal(files.size,before);
 assert.ok(![...files.keys()].some(p=>p.endsWith('.pending')));
});

test('R3 disposed Reader cannot overwrite a fresh Reader of the same book during async preparation',async()=>{
 let finish;const delayed=new Promise(resolve=>finish=resolve);
 const fresh={id:'same-original',label:'fresh'},stale={id:'same-original',label:'stale'};
 const Library={current:fresh,consumeReaderOpen:()=>delayed};const ctx={Library};
 vm.createContext(Object.assign(ctx,formatHelpers));vm.runInContext(stripTypeScriptTypes('class Reader{'+method('async prepare()')+'};globalThis.Reader=Reader;'),ctx);
 const r=new ctx.Reader();Object.assign(r,{generation:0,prepared:false,prepareReaderFonts:async()=>{},book:{id:''},syncSpeechState(){throw Error('Disposed reader prepared');}});
 const old=r.prepare();await Promise.resolve();r.generation++;Library.current=fresh;finish(stale);await old;
 assert.equal(Library.current,fresh);assert.equal(r.prepared,false);
});
test('R3 viewport resize invalidates older geometry before the debounce timer runs',()=>{
 let callback;const ctx={setTimeout:fn=>{callback=fn;return 1},clearTimeout(){}};
 vm.createContext(Object.assign(ctx,formatHelpers));vm.runInContext(stripTypeScriptTypes('class Reader{'+method('resize(')+'};globalThis.Reader=Reader;'),ctx);
 const r=new ctx.Reader();Object.assign(r,{generation:1,layoutGeneration:4,countKey:'old-layout',layoutStarting:true,bodyWidth:320,bodyHeight:640,horizontalMargin:10,verticalMargin:10,prepared:true,loading:false,resizeTimer:-1,deferStatusGeometry:()=>false,readerStableContentHeight:()=> '100%',repaginate(){r.called=true;}});
 r.resize(350,700);assert.equal(r.layoutGeneration,5);assert.equal(r.countKey,'');assert.equal(r.layoutStarting,false);assert.equal(r.loading,true);assert.equal(r.called,undefined);callback();assert.equal(r.called,true);
});
test('R3 stale asynchronous count restoration cannot overwrite a newer navigation request',async()=>{
 let finish;const opens=[];const ctx={Library:{style:{},styleSave:async()=>{},setting:()=>new Promise(resolve=>finish=resolve)},restorePageCounts:pagination.restorePageCounts,console:{info(){}}};
 vm.createContext(Object.assign(ctx,formatHelpers));vm.runInContext(stripTypeScriptTypes('class Reader{'+method('cancelProgressSeek()')+method('async repaginate()')+'};globalThis.Reader=Reader;'),ctx);
 const r=new ctx.Reader();Object.assign(r,{generation:10,book:{id:'original',chapter:0,paragraph:0,character:0,chapters:[{},{}]},layoutGeneration:0,reflowParagraph:-1,reflowCharacter:0,countKey:'',layoutStarting:false,currentPages:[],cache:new Map(),counts:[],error:'',paginationLayoutKey:()=> 'layout-A',async open(){opens.push(this.book.chapter);},countAll(){}});
 const old=r.repaginate();await Promise.resolve();r.generation++;r.book.chapter=1;finish('[3,4]');await old;assert.deepEqual(opens,[]);assert.equal(r.book.chapter,1);
});
