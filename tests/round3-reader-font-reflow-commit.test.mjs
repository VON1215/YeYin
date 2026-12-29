import * as mobiFormats from '../entry/src/main/ets/model/BookFormats.ts';
import {MOBI_PARSER_VERSION,MOBI_TOC_VERSION} from '../entry/src/main/ets/model/MobiBookModel.ts';
const formatHelpers={...mobiFormats,MOBI_PARSER_VERSION,MOBI_TOC_VERSION};
import {test} from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
import {stripTypeScriptTypes} from 'node:module';
import {epubRichFontSize,buildEpubRichSpans,EpubRichPageBlock} from '../entry/src/main/ets/model/EpubRichText.ts';
import {sourceAnchorOnPage} from '../entry/src/main/ets/service/Pagination.ts';
import {speechHighlightBackground,speechHighlightInk} from '../entry/src/main/ets/model/ColorContrast.ts';
const source=readFileSync(new URL('../entry/src/main/ets/pages/Reader.ets',import.meta.url),'utf8');
function method(name){const i=source.indexOf('  private '+name+'(');assert.ok(i>=0,name);return source.slice(i,source.indexOf('\n  private ',i+3));}
function fixture(){
 const pending=[];const settings=[];const commits=[];
 const ctx={pageAt:()=>0,sourceAnchorOnPage,epubRichFontSize,buildEpubRichSpans,EpubRichPageBlock,speechHighlightBackground,speechHighlightInk,Library:{style:{},styleSave:async()=>{},setting:async()=>new Promise(r=>settings.push(r)),activate:async()=>{}},restorePageCounts:()=>[0],pageTurnMotionPlan:()=>({durationMs:0}),bottomAlignmentGap:p=>p.gap,console:{info(){}},Date,setTimeout,clearTimeout};
 vm.runInNewContext(stripTypeScriptTypes('class Reader{'+['async repaginate','async open','selectPage','singleImagePage','displayChapter','blockFontSize','blockLineHeight','blockTextIndent','richSpans','highlightInk'].map(name=>method(name).split('  @Builder')[0]).join('\n')+'};globalThis.Reader=Reader;'),Object.assign(ctx,formatHelpers));
 const r=new ctx.Reader();
 const block={paragraph:0,start:2,end:12,sourceStart:2,sourceEnd:12,text:'Synthetic text',height:64,lineCount:2,indent:true,rich:false,runs:[]};
 const rich={...block,rich:true,richFontScale:1.5,richColor:'#222',richIndentEm:2,runs:[{start:3,end:6,fontScale:2}]};
 Object.assign(r,{fontSize:22,pageFontSize:22,lineSpacing:10,paragraphSpacing:14,letterSpacing:0,bottomGap:2,book:{id:'fixture',chapter:0,paragraph:0,character:7,chapters:[{}]},layoutGeneration:1,generation:1,reflowParagraph:-1,cache:new Map(),inflight:new Map(),currentPages:[{blocks:[block],gap:2}],blocks:[block],animationTimer:-1,animationSequence:0,turnDirection:0,textControllers:new Map(),bodyHeight:600,pageVisible:true,bodyWidth:320,countKey:'old',error:'',loading:false,
  paginationLayoutKey(){return String(this.fontSize)},cancelProgressSeek(){},clearSelection(){},wakeChapter(){},markReadReady(){commits.push({font:this.blockFontSize(this.blocks[0]),height:this.blocks[0].height,gap:this.bottomGap,anchor:this.book.character})},updateCounter(){},persistCounts(){},updateMarked(){},save(){},persistChapterGeometry(){},countAll(){},chapterPages(){const size=this.fontSize;return new Promise(resolve=>pending.push(()=>resolve({pages:[{blocks:[{...block,height:2*(size+10)}],gap:size-20}]})))},bodyFg:()=> '#222',highlight:()=>false,highlightColor:'#dce6c9',richRunViews:r=>r
 });
 return {r,block,rich,settings,pending,commits,ctx,flush:()=>new Promise(resolve=>setImmediate(resolve))};
}
test('visible TXT and rich glyph metrics remain old while desired font changes; first new measured page commits once',async()=>{
 const {r,block,rich,settings,pending,commits,ctx,flush}=fixture();
 assert.equal(r.blockFontSize(block),22);assert.equal(r.blockLineHeight(rich),54);
 r.fontSize=24;const operation=r.repaginate();
 assert.equal(r.fontSize,24);assert.equal(r.blockFontSize(block),22);assert.equal(r.blockLineHeight(block),32);assert.equal(r.blockLineHeight(rich),54);assert.equal(r.blockTextIndent(block),44);
 assert.ok(r.richSpans(rich).some(s=>s.fontSize===33));
 assert.equal(r.blocks[0],block);assert.equal(r.bottomGap,2);assert.deepEqual(commits,[]);
 settings.shift()('[]');await flush();assert.equal(pending.length,1);assert.equal(r.blockLineHeight(block),32);
 pending.shift()();await operation;
 assert.equal(r.blockFontSize(block),24);assert.equal(r.blockLineHeight(block),34);assert.equal(r.blockLineHeight(rich),58);assert.equal(r.blockTextIndent(block),48);
 assert.deepEqual(commits,[{font:24,height:68,gap:4,anchor:7}]);
 assert.equal(ctx.Library.style.lineSpacing,10);assert.equal(ctx.Library.style.paragraphSpacing,14);
});
test('rapid desired changes cannot commit an outdated measured page or change selected spacing',async()=>{
 const {r,block,settings,pending,commits,flush}=fixture();
 r.fontSize=24;const first=r.repaginate();settings.shift()('[]');await flush();
 r.fontSize=27;const second=r.repaginate();settings.shift()('[]');await flush();
 assert.equal(pending.length,2);assert.equal(r.blockLineHeight(block),32);assert.equal(r.reflowCharacter,7);
 pending[0]();await first;assert.deepEqual(commits,[]);assert.equal(r.blockFontSize(block),22);
 pending[1]();await second;assert.deepEqual(commits,[{font:27,height:74,gap:7,anchor:7}]);assert.equal(r.lineSpacing,10);assert.equal(r.paragraphSpacing,14);
});
