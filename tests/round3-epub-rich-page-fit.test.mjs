import {test} from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
import {stripTypeScriptTypes} from 'node:module';
import {EpubRichChapter,EpubRichParagraph,EpubRichExtra,EpubRichRun,paginateEpubRich,buildEpubRichSpans} from '../entry/src/main/ets/model/EpubRichText.ts';
function chapter(...texts){const c=new EpubRichChapter();c.valid=true;c.paragraphs=texts;c.items=texts.map((text,paragraph)=>Object.assign(new EpubRichParagraph(),{text,paragraph}));return c}
test('punctuation retreat rechecks real height; no clipped prefix, gaps, duplicate source or over-height pages',async()=>{
 const c=chapter('ABCDEF）ZZ');
 const measured=(item,s,start)=>({height:start===0?(s.length===5?40:s.length<=6?20:40):20,lineCount:1});
 const pages=await paginateEpubRich(c,240,30,0,measured);
 assert.ok(pages.every(p=>p.height<=30));
 const blocks=pages.flatMap(p=>p.blocks);assert.equal(blocks.map(b=>b.text).join(''),c.paragraphs[0]);
 assert.equal(blocks[0].end,4);
 for(let i=1;i<blocks.length;i++)assert.equal(blocks[i-1].end,blocks[i].start);
});
test('synthetic mixed image/text pages are bounded and preserve every text code unit and every image',async()=>{
 const c=chapter('第一行。第二行。第三行。第四行。'.repeat(9),'原创新段落。'.repeat(15));
 const run=Object.assign(new EpubRichRun(),{start:4,end:9,fontScale:1.6,bold:true});c.items[0].runs=[run];
 c.extras=[Object.assign(new EpubRichExtra(),{kind:'image',paragraph:0,path:'/fixture/a.png',imageWidth:320,imageHeight:200}),Object.assign(new EpubRichExtra(),{kind:'image',paragraph:1,path:'/fixture/b.png',imageWidth:320,imageHeight:512})];
 const pages=await paginateEpubRich(c,240,210,6,(p,s,start)=>{const lines=Math.ceil(Array.from(s).length/10);return {height:lines*(start<9&&p===c.items[0]?30:24),lineCount:lines}},undefined,120);
 assert.ok(pages.length>2);assert.ok(pages.every(p=>p.height<=210.01));
 const blocks=pages.flatMap(p=>p.blocks);assert.equal(blocks.filter(b=>b.kind==='image').length,2);
 for(let i=0;i<c.items.length;i++){
  const textBlocks=blocks.filter(b=>b.kind==='text'&&b.paragraph===i);
  assert.equal(textBlocks.map(b=>b.text).join(''),c.items[i].text);
  assert.equal(textBlocks.map(b=>buildEpubRichSpans(b,b.runs,20,'#000',-1,-1,'','').map(s=>s.text).join('')).join(''),c.items[i].text);
  for(let j=1;j<textBlocks.length;j++)assert.equal(textBlocks[j-1].end,textBlocks[j].start);
 }
});
function richMeasurement(api){
 const styles=[];const push=[];
 const ctx={deviceInfo:{sdkApiVersion:api},text:{FontWeight:{W400:400,W500:500,W600:600,W700:700},FontStyle:{ITALIC:1},TextAlign:{JUSTIFY:0,START:1,CENTER:2,END:3},WordBreak:{NORMAL:0},BreakStrategy:{GREEDY:0},LineHeightStyle:{FONT_SIZE:0},FontCollection:{getGlobalInstance:()=>({})},ParagraphBuilder:class{constructor(style){styles.push(style)}pushStyle(s){push.push(s)}addText(){}build(){return{layoutSync(){},getHeight(){return 18.2},getLineCount(){return 2}};}}}};
 const s=readFileSync(new URL('../entry/src/main/ets/service/TextLayout.ets',import.meta.url),'utf8').replace(/^import .*;\r?$/gm,'').replace(/export /g,'');
 vm.runInNewContext(stripTypeScriptTypes(s)+';globalThis.RichBlockLayout=RichBlockLayout;globalThis.measureRichBlock=measureRichBlock;',ctx);
 const l=new ctx.RichBlockLayout();Object.assign(l,{fontSize:16,lineHeight:24,width:200,align:'right',spans:[{start:2,end:4,fontSize:22,weight:700,italic:true}]});
 const result=ctx.measureRichBlock('原创新文',l);
 return{styles,push,result};
}
test('rich measurement never budgets less than renderer line height; explicit physical-pixel scaling and alignment aliases on API20/21+',()=>{
 for(const api of [20,21,26]){
  const m=richMeasurement(api);assert.equal(m.result.height,48);assert.equal(m.styles[0].align,3);
  for(const s of m.push){assert.equal(s.heightOnly,true);assert.equal(s.heightScale,24/s.fontSize);assert.equal('lineHeightMinimum' in s,api>=21);}
 }
});
test('rich continuations render exactly measured text without invisible full-width spacer; image-only books and repeated extras remain renderable',()=>{
 const r=readFileSync(new URL('../entry/src/main/ets/pages/Reader.ets',import.meta.url),'utf8');
 assert.match(r,/!rich\.paragraphs\.length && !rich\.extras\.length/);
 assert.equal((r.match(/if \(!block\.rich && block\.continues\) \{ ImageSpan/g)||[]).length,2);
 assert.match(r,/block\.richExtraIndex = extraIndex\+\+/);
});

import {PageBlock,PageTextRun,ReadingPage,pageAt} from '../entry/src/main/ets/service/Pagination.ts';
test('actual Reader rich builder displays image-only chapter with zero source characters and distinct repeated extra keys',async()=>{
 const c=chapter();
 c.extras=[0,1,2].map(i=>Object.assign(new EpubRichExtra(),{kind:'image',paragraph:0,path:'/fixture/image-'+i+'.png',imageWidth:300,imageHeight:600}));
 const r=readFileSync(new URL('../entry/src/main/ets/pages/Reader.ets',import.meta.url),'utf8');
 const method=(name)=>{const start=r.indexOf('  private '+name+'(');return r.slice(start,r.indexOf('\n  private ',start+3))};
 const ctx={BookTasks:{async chapterRich(){return c}},EpubRichChapter,EpubRichParagraph,PageBlock,PageTextRun,ReadingPage,paginateEpubRich,console};
 const chapterPagesClass=r.split(/\r?\n/).find(l=>l.startsWith('class ChapterPages'));
 vm.runInNewContext(stripTypeScriptTypes(chapterPagesClass+'\nclass Reader{'+['async buildRichChapter','copyRichRuns','anchorRichExtra','hasAnchor','speechOnPage'].map(method).join('\n')+'};globalThis.Reader=Reader;'),ctx);
 const reader=new ctx.Reader();
 Object.assign(reader,{book:{chapter:0,format:'epub'},bodyWidth:240,bodyHeight:280,paragraphSpacing:10,traditional:false,effectiveReplacements:[],fontSize:24,letterSpacing:0,layoutGeneration:1,requestedChapter:0,cache:new Map(),counts:[0],async yieldChapter(){}});
 const result=await reader.buildRichChapter(0,1,false);
 assert.ok(result);assert.equal(result.paragraphs.length,0);assert.equal(result.anchors.length,0);assert.equal(result.pages.length,3);
 const blocks=result.pages.flatMap(p=>p.blocks);
 assert.deepEqual(Array.from(blocks,b=>b.richExtraIndex),[0,1,2]);
 assert.ok(blocks.every(b=>b.text===''&&b.sourceStart===0&&b.sourceEnd===0&&b.paragraph===0&&b.imageHeight<=278));
 assert.equal(pageAt(result.pages,0,0),0);
 reader.blocks=result.pages[0].blocks; reader.speakingChapter=0;reader.speakingParagraph=0;reader.speakingStart=0;
 assert.equal(reader.speechOnPage(),false);assert.equal(reader.hasAnchor({chapter:0,paragraph:0,character:0}),true);
 const text=new PageBlock();Object.assign(text,{rich:true,richKind:'text',text:'原创',paragraph:0,sourceStart:0,sourceEnd:2});
 const textPage=new ReadingPage();textPage.blocks=[text];
 assert.equal(pageAt([...result.pages,textPage],0,0,true),3);
});
