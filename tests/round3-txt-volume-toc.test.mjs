import * as mobiFormats from '../entry/src/main/ets/model/BookFormats.ts';
import {MOBI_PARSER_VERSION,MOBI_TOC_VERSION} from '../entry/src/main/ets/model/MobiBookModel.ts';
const formatHelpers={...mobiFormats,MOBI_PARSER_VERSION,MOBI_TOC_VERSION};
import test from 'node:test';import assert from 'node:assert/strict';
import {chapterHeadings,txtChapterRanges,isTxtVolumeHeading} from '../entry/src/main/ets/service/TxtStructure.ts';
import {groupedTxtTocEntries,visibleEpubToc} from '../entry/src/main/ets/model/EpubToc.ts';
const ranges=(s)=>txtChapterRanges(chapterHeadings(s),0,s.length,true);
const sample='原创前言内容。\n第一卷\n\n卷序\n原创序文。\n第一章\n原创正文。\n第二卷 风景\n卷序\n原创卷序。\n第二章\n原创章节。';
test('standalone 卷序 becomes a real chapter, default 正文 unchanged, volume header itself remains reachable',()=>{const s=ranges(sample);assert.deepEqual(s.map(x=>x.title),['正文','第一卷','卷序','第一章','第二卷 风景','卷序','第二章']);assert.equal(s.map(x=>sample.slice(x.start,x.end)).join(''),sample);const rows=groupedTxtTocEntries(s.map(x=>x.title),s.map(x=>isTxtVolumeHeading(x.title)));assert.deepEqual(rows.map(x=>[x.chapter,x.depth,x.group,x.childCount]),[[0,0,false,0],[1,0,true,2],[2,1,false,0],[3,1,false,0],[4,0,true,2],[5,1,false,0],[6,1,false,0]]);assert.deepEqual(visibleEpubToc(rows,[rows[1].id]).map(x=>x.chapter),[0,1,4,5,6]);});
test('only exact same-active-volume terminal marker is ignored; real named volumes, numbered terminal chapters preserved',()=>{const s='第一部 1-31完结\n序章\n原创。\n第一部（终）\n第二部 风景\n第一章\n原创。\n第二部 终\n第三部 终章\n序章\n原创。\n第三部 终章\n第三章 终章\n原创。';const r=ranges(s);assert.deepEqual(r.map(x=>x.title),['第一部 1-31完结','序章','第二部 风景','第一章','第三部 终章','序章','第三章 终章']);assert.equal(r.map(x=>s.slice(x.start,x.end)).join(''),s);});
test('plain no-volumes remains root-flat, final standalone volume still reachable, group ids stable and unique',()=>{const a=['正文','第一章','第二章','第一部 风景'];const rows=groupedTxtTocEntries(a,a.map(isTxtVolumeHeading));assert.deepEqual(rows.map(x=>[x.chapter,x.depth,x.group]),[[0,0,false],[1,0,false],[2,0,false],[3,0,false]]);assert.equal(new Set(rows.map(r=>r.id)).size,4);});
import fs from 'node:fs';import vm from 'node:vm';import {stripTypeScriptTypes} from 'node:module';
import * as txt from '../entry/src/main/ets/service/TxtStructure.ts';
const src=fs.readFileSync(new URL('../entry/src/main/ets/service/BookParsing.ets',import.meta.url),'utf8');
const remapSource=src.slice(src.indexOf('export function remapBookAnchors('),src.indexOf('export function scanFolder(')).replace('export function','function');
function actualRemap(bytes,encoding,oldChapters,newChapters,anchors){class BookAnchor{chapter=0;paragraph=0;character=0;}const context={...txt,BookAnchor,old:{format:'txt',chapters:oldChapters},rebuilt:{format:'txt',uri:'fixture',encoding,chapters:newChapters},anchors,fs:{OpenMode:{READ_ONLY:0},openSync:()=>({fd:0}),closeSync:()=>{}},util:{TextEncoder:{create:()=>({encodeInto:s=>{if(encoding!=='utf-8')throw Error('GB18030 re-encoding must not be used');return new TextEncoder().encode(s);}})}},readBytes:(_,start,length)=>bytes.subarray(start,start+length),decode:(b,e)=>new TextDecoder(e).decode(b)};vm.createContext(Object.assign(context,formatHelpers));return JSON.parse(JSON.stringify(vm.runInContext(stripTypeScriptTypes(remapSource)+'\nremapBookAnchors(old,rebuilt,anchors);',context)));}
test('actual old→new remap after split 卷序 preserves exact quote/paragraph and fractional source anchors',()=>{const text='第一卷\n卷序\n原创文字甲乙丙。\n';const bytes=new TextEncoder().encode(text),split=new TextEncoder().encode('第一卷\n').length;const old=[{start:0,end:bytes.length}],next=[{start:0,end:split},{start:split,end:bytes.length}];const anchors=[{chapter:0,paragraph:0,character:1},{chapter:0,paragraph:1,character:1},{chapter:0,paragraph:2,character:4.5}];const out=actualRemap(bytes,'utf-8',old,next,anchors);assert.deepEqual(out,[{chapter:0,paragraph:0,character:1},{chapter:1,paragraph:0,character:1},{chapter:1,paragraph:1,character:4.5}]);for(let i=0;i<anchors.length;i++){const a=anchors[i],b=out[i],oldP=txt.paragraphSlices(text)[a.paragraph].text;const newP=txt.paragraphSlices(new TextDecoder().decode(bytes.subarray(next[b.chapter].start,next[b.chapter].end)))[b.paragraph].text;assert.equal(oldP,newP);}});
test('GB18030 byte line mapping survives split and exact CRLF without re-encoding',()=>{const bytes=Buffer.concat([Buffer.from([0xd6,0xd0,13,10]),Buffer.from('preface\r\n'),Buffer.from([0xd6,0xd0,0xce,0xc4,13,10])]);const split=4;const old=[{start:0,end:bytes.length}],next=[{start:0,end:split},{start:split,end:bytes.length}];assert.deepEqual(actualRemap(bytes,'gb18030',old,next,[{chapter:0,paragraph:2,character:1.25}]),[{chapter:1,paragraph:1,character:1.25}]);});
test('changed volume-terminal merge preserves exact previous source line, unrelated/malformed destination fails closed',()=>{const text='第一部\n第一章\n原创段落。\n第一部 终\n第二部\n下一段。\n';const bytes=new TextEncoder().encode(text),term=new TextEncoder().encode('第一部\n第一章\n原创段落。\n').length,s2=new TextEncoder().encode('第一部\n第一章\n原创段落。\n第一部 终\n').length;const old=[{start:0,end:term},{start:term,end:s2},{start:s2,end:bytes.length}],next=[{start:0,end:s2},{start:s2,end:bytes.length}];assert.deepEqual(actualRemap(bytes,'utf-8',old,next,[{chapter:1,paragraph:0,character:2.25},{chapter:2,paragraph:1,character:1}]),[{chapter:0,paragraph:3,character:2.25},{chapter:1,paragraph:1,character:1}]);const original=new TextEncoder().encode('原文\n');const other=new TextEncoder().encode('异文\n');const anchor=txt.txtAnchorLine(original,'原文\n',0,1);assert.throws(()=>txt.txtAnchorAtLine(other,'异文\n',0,anchor),/changed/);});

import {isChapterHeading} from '../entry/src/main/ets/service/TxtStructure.ts';
test('explicitly separated chapter titles retain literary punctuation and long authored names within the scanner bound',()=>{
 const punctuated='\u7b2c\u4e00\u7ae0 \u539f\u521b\u7684\u957f\u6807\u9898\u3002';
 const twoSentences='\u7b2c\u4e8c\u7ae0 '+ '\u539f\u521b'.repeat(15)+'\u3002'+'\u539f\u521b'.repeat(14)+'\u3002';
 const longTitle='\u7b2c\u4e09\u7ae0 '+ '\u539f\u521b'.repeat(29);
 const noDelimiter='\u7b2c\u56db\u7ae0\u539f\u521b\u53e5\u5b50\u3002';
 const falseVolume='\u7b2c\u4e00\u90e8\u7535\u5f71\u3002';
 const tooLong='\u7b2c\u4e94\u7ae0 '+ '\u539f\u521b'.repeat(45);
 const raw=[punctuated,'ordinary body',twoSentences,'ordinary body',longTitle,noDelimiter,falseVolume,tooLong].join('\n');
 assert.deepEqual(chapterHeadings(raw).map(x=>x.title),[punctuated,twoSentences,longTitle]);
 assert.equal(isChapterHeading(noDelimiter),false);
 assert.equal(isChapterHeading(falseVolume),false);
 assert.equal(isChapterHeading(tooLong),false);
 assert.equal(ranges(raw).map(r=>raw.slice(r.start,r.end)).join(''),raw);
});

test('generic strong title grammar handles simplified and traditional notation, numeral systems, spaces, named extras and punctuation',()=>{
 const good=['\u7b2c\u4e00\u767e\u96f6\u4e8c\u7ae0 \u539f\u521b','\u7b2c123\u8282 \u539f\u521b','\u7b2c\uff11\uff12\uff13\u56de\uff1a\u539f\u521b','\u7b2c\u5169\u767e\u7bc0 \u539f\u521b','\u7b2c \uff11\uff12 \u7ae0 \u539f\u521b','\u7b2c\u4e8c\u7ae0\u3001\u539f\u521b\u3002','\u7b2c\u58f9\u4f70\u8d30\u62fe\u53c1\u7ae0','Chapter 12: Original','\u5e8f\u7ae0','\u5e8f\u7ae0\uff1a\u539f\u521b','\u5377\u5e8f','\u5e8f\u8a00','\u5f8c\u8a18','\u7d42\u7ae0','\u756a\u5916','\u756a\u5916\u4e8c','\u756a\u5916\uff1a\u539f\u521b','\u5377\u9996\u8a9e','\u7b2c\u4e03\u7ae0\u539f\u521b\u77ed\u6807\u9898'];
 const bad=['\u7b2c\u4e00\u90e8\u7535\u5f71\u5f88\u957f','\u7b2c\u4e00\u7ae0\u8bb2\u4e86\u4e00\u4ef6\u4e8b\u3002','\u756a\u5916\u53e6\u6709\u539f\u521b\u6b63\u6587\u3002','\u5377\u9996\u8a9e\u662f\u4e00\u53e5\u8bdd','\u539f\u521b\u7b2c\u4e00\u7ae0','\u5168\u6587\u5b8c','\u5b8c\u7ed3'];
 const content=good.map((x,i)=>'  '+x+'\r\nordinary prose '+i+'\r\n'+(bad[i]||'ordinary prose')).join('\r\n');
 assert.deepEqual(chapterHeadings(content).map(x=>x.title),good);
 for(const x of bad) assert.equal(isChapterHeading(x),false,x);
 assert.equal(ranges(content).map(x=>content.slice(x.start,x.end)).join(''),content);
});
test('volume grammar treats all four kinds as real groups, normalizes spacing for same-label closures only',()=>{
 const volume=['\u7b2c 1 \u5377\uff1a\u539f\u521b','\u7b2c\uff12\u90e8\u3001\u539f\u521b','\u7b2c\u5169\u7bc7 \u539f\u521b','\u7b2c\u56db\u96c6 \u539f\u521b'];
 const content=[volume[0],'\u5377\u5e8f','\u7b2c\u4e00\u7ae0 \u539f\u521b','\u7b2c1\u5377 \u5b8c',volume[1],'\u7b2c\u4e8c\u7ae0 \u539f\u521b',volume[2],'\u7b2c\u4e09\u7ae0 \u539f\u521b',volume[3],'\u7b2c\u56db\u7ae0 \u7ec8\u7ae0'].join('\n');
 const r=ranges(content),actual=r.map(x=>x.title),rows=groupedTxtTocEntries(actual,actual.map(isTxtVolumeHeading));
 assert.equal(r.length,9);assert.deepEqual(rows.filter(x=>x.group).map(x=>x.title),volume);assert.deepEqual(rows.filter(x=>x.group).map(x=>x.childCount),[2,1,1,1]);assert.equal(r.map(x=>content.slice(x.start,x.end)).join(''),content);
});

test('long explanatory prefatory prose after a numbered chapter stays body; real special headings and authored subparts stay reachable',()=>{
 const prose='前言：为了便于读者了解这次远行，作者在这里说明行程准备以及与后续故事相关的几点背景。';
 const text=['序言：原创短题','原创序文。','第一章','',prose,'','原创内容。','第二章（上）','原创。','第二章（中）','原创。','第二章（下）','原创。','后记：远行归来','原创。'].join('\n');
 const expected=['序言：原创短题','第一章','第二章（上）','第二章（中）','第二章（下）','后记：远行归来'];
 const after=ranges(text);assert.deepEqual(after.map(x=>x.title),expected);
 assert.equal(after.map(x=>text.slice(x.start,x.end)).join(''),text);
 assert.ok(text.slice(after[1].start,after[1].end).includes(prose));
 // Reproduce the old extra chapter boundary, then exercise actual source-byte remap.
 const bytes=Buffer.from(text,'utf8'),byteAt=i=>Buffer.byteLength(text.slice(0,i));
 const oldStarts=[...expected,prose].map(t=>text.indexOf(t)).sort((a,b)=>a-b);
 const old=oldStarts.map((v,i)=>({start:byteAt(v),end:byteAt(oldStarts[i+1]??text.length)}));
 const next=after.map(x=>({start:byteAt(x.start),end:byteAt(x.end)}));
 const anchors=[{chapter:1,paragraph:0,character:2},{chapter:2,paragraph:0,character:8.5},{chapter:2,paragraph:1,character:2},{chapter:3,paragraph:0,character:3}];
 const moved=actualRemap(bytes,'utf-8',old,next,anchors);
 assert.deepEqual(moved.map(a=>a.chapter),[1,1,1,2]);
 for(let i=0;i<anchors.length;i++){
  const a=anchors[i],b=moved[i];const before=txt.paragraphSlices(bytes.subarray(old[a.chapter].start,old[a.chapter].end).toString('utf8'));
  const now=txt.paragraphSlices(bytes.subarray(next[b.chapter].start,next[b.chapter].end).toString('utf8'));
  assert.equal(now[b.paragraph].text,before[a.paragraph].text);assert.equal(b.character,a.character);
 }
});
