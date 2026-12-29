import * as mobiFormats from '../entry/src/main/ets/model/BookFormats.ts';
import {MOBI_PARSER_VERSION,MOBI_TOC_VERSION} from '../entry/src/main/ets/model/MobiBookModel.ts';
const formatHelpers={...mobiFormats,MOBI_PARSER_VERSION,MOBI_TOC_VERSION};
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import {stripTypeScriptTypes} from 'node:module';
import * as pag from '../entry/src/main/ets/service/Pagination.ts';
import * as motion from '../entry/src/main/ets/model/PageTurn.ts';
const reader=readFileSync(new URL('../entry/src/main/ets/pages/Reader.ets',import.meta.url),'utf8');
const method=(name)=>{const start=reader.indexOf('  private '+name);assert.ok(start>=0,name);return reader.slice(start,reader.indexOf('\n  private ',start+3));};
const block=(paragraph,sourceStart,sourceEnd,extra={})=>({paragraph,sourceStart,sourceEnd,start:sourceStart,end:sourceEnd,text:'synthetic',...extra});
const pages=[{blocks:[block(0,0,20),block(1,0,10)]},{blocks:[block(1,10,30),block(2,0,9)]},{blocks:[block(2,9,20)]}];
const build=()=>{
  const ctx=vm.createContext({...formatHelpers,...pag,...motion,findEpubVisualResumePage:()=>-1,Curve:{Linear:'linear',EaseOut:'easeout',FastOutSlowIn:'fastOutSlowIn'},setTimeout:()=>0,clearTimeout(){}});
  vm.runInContext(stripTypeScriptTypes('class Reader{'+['displayChapter(','selectPage(','publishPartial('].map(method).join('\n')+'};globalThis.Reader=Reader;'),ctx);
  const r=new ctx.Reader(),saved=[];
  Object.assign(r,{book:{chapter:0,paragraph:1,character:21,chapters:[{}],format:'txt'},currentPages:pages,pageAnimation:'none',turnDirection:0,blocks:[],animationTimer:-1,animationSequence:0,textControllers:new Map(),partialShown:false,bodyHeight:600,bodyWidth:360,pageVisible:true,layoutGeneration:1,generation:1,partialToken:1,requestedChapter:0,partialTargetPage:-1,partialTargetParagraph:1,partialTargetCharacter:21,clearSelection(){},markReadReady(){},updateCounter(){},persistCounts(){},updateMarked(){},openPendingListen(){},persistChapterGeometry(){},getUIContext(){return{animateTo(_opts,paint){paint();}}},save(){saved.push([this.book.chapter,this.book.paragraph,this.book.character]);}});
  return{r,saved};
};
test('initial restored source anchor in middle of page is preserved durably, including reflow; explicit page turn stores new page head',()=>{
  const {r,saved}=build();
  r.displayChapter(0,{pages},1,21,false);
  assert.equal(r.page,1);assert.deepEqual(saved.at(-1),[0,1,21]);
  r.displayChapter(0,{pages},1,21,false);
  assert.deepEqual(saved.at(-1),[0,1,21]);
  r.selectPage(2);assert.deepEqual(saved.at(-1),[0,2,9]);
});
test('progressive sealed page restores exact imported anchor before complete count; later user turn really advances anchor',()=>{
 const {r,saved}=build();
 const entry={pages:[pages[0]]};
 assert.equal(r.publishPartial(0,entry,1),false);
 entry.pages.push(pages[1]);assert.equal(r.publishPartial(0,entry,1),true);
 assert.equal(r.page,1);assert.deepEqual(saved.at(-1),[0,1,21]);
});
test('explicit page index and invalid target use real page head, never fabricate a portable source position',()=>{
 const {r,saved}=build();
 r.displayChapter(0,{pages},1,21,false,0);assert.deepEqual(saved.at(-1),[0,0,0]);
 r.displayChapter(0,{pages},1,100,false);assert.equal(r.page,1);assert.deepEqual(saved.at(-1),[0,1,10]);
});
test('EPUB visual and text source anchors remain exact, with original real visual coordinate only',()=>{
 assert.equal(typeof pag.sourceAnchorOnPage,'function');
 assert.equal(pag.sourceAnchorOnPage(pages[1],1,21),true);
 assert.equal(pag.sourceAnchorOnPage(pages[1],1,30),false);
 assert.equal(pag.sourceAnchorOnPage({blocks:[block(0,0,0,{rich:true,richKind:'image',text:''})]},0,0),true);
 assert.equal(pag.sourceAnchorOnPage({blocks:[block(0,0,0,{rich:true,richKind:'image',text:''})]},0,1),false);
});

import {analyzeTxtV4,resolveTxtV4Anchor} from '../scripts/duokan-txt-v4.mjs';
import {analyzeTxt,resolveTxtAnchor} from '../scripts/duokan-txt-anchor.mjs';
import * as txt from '../entry/src/main/ets/service/TxtStructure.ts';
test('actual six historical parser4 variants -> production parser6 changed chapter boundaries -> Reader saves exact migrated source anchor',async()=>{
 const sample='unique restored reading anchor';
 const bytes=Buffer.from('\uFEFFChapter 1\r\nFirst original paragraph.\r\n\u5377\u5E8F\r\nBefore '+sample+'. After original paragraph.\r\nChapter 2\r\nThe end.','utf8');
 const oldAnalysis=analyzeTxtV4(bytes),newAnalysis=analyzeTxt(bytes);
 assert.equal(oldAnalysis.reason,undefined);assert.equal(oldAnalysis.variants.length,6);
 assert.notEqual(oldAnalysis.chapters.length,newAnalysis.chapters.length);
 const byteOffset=bytes.indexOf(sample),range=[{byte_offset:byteOffset},{byte_offset:byteOffset}];
 const original=resolveTxtV4Anchor(oldAnalysis,range,sample).anchor,expected=resolveTxtAnchor(newAnalysis,range,sample).anchor;
 assert.notEqual(original.chapter,expected.chapter);assert.ok(expected.character>0);
 const source=readFileSync(new URL('../entry/src/main/ets/service/BookParsing.ets',import.meta.url),'utf8');
 const remap=source.slice(source.indexOf('export function remapBookAnchors('),source.indexOf('export function scanFolder(')).replace('export function','function');
 class BookAnchor{chapter=0;paragraph=0;character=0}
 const ctx=vm.createContext({...formatHelpers,...txt,BookAnchor,old:{format:'txt',chapters:oldAnalysis.chapters},rebuilt:{format:'txt',uri:'fixture',encoding:newAnalysis.encoding,chapters:newAnalysis.chapters},anchor:original,fs:{OpenMode:{READ_ONLY:0},openSync:()=>({fd:0}),closeSync(){}},readBytes:(_fd,start,length)=>bytes.subarray(start,start+length),decode:(b,e)=>new TextDecoder(e).decode(b)});
 const mapped=vm.runInContext(stripTypeScriptTypes(remap)+';remapBookAnchors(old,rebuilt,[anchor])[0]',ctx);
 assert.deepEqual(JSON.parse(JSON.stringify(mapped)),expected);
 const chapter=newAnalysis.chapters[mapped.chapter], pages=await pag.paginate(chapter.paras,120,4,(value)=>Math.ceil(value.length/18)*24,async()=>{});
 const {r,saved}=build();r.book.chapters=newAnalysis.chapters;r.chapterPages=async()=>({});
 r.displayChapter(mapped.chapter,{pages},mapped.paragraph,mapped.character,false);
 assert.ok(pag.sourceAnchorOnPage(r.currentPages[r.page],mapped.paragraph,mapped.character));
 assert.deepEqual(saved.at(-1),[expected.chapter,expected.paragraph,expected.character]);
});
