import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

import {extractEpubRich,paginateEpubRich} from '../entry/src/main/ets/model/EpubRichText.ts';
function fixture(html,dimensions){const rich=extractEpubRich(html);rich.extras.filter(e=>e.kind==='image').forEach((e,i)=>{e.imageWidth=dimensions[i][0];e.imageHeight=dimensions[i][1];e.path='original-fixture-'+i+'.png'});return rich;}
const m20=()=>({height:20,lineCount:1});
const near=(a,b)=>assert.ok(Math.abs(a-b)<.021,actual(a,b));
function actual(a,b){return `actual ${a} expected ${b}`;}
test('portrait single-image EPUB page uses full available height not mixed-image 72% cap; no source text or fake anchor',async()=>{
 const chapter=fixture('<div><img src="portrait.png"/></div>',[[600,1200]]);
 const pages=await paginateEpubRich(chapter,320,500,12,()=>{throw Error('must not measure text');},undefined,360);
 assert.equal(pages.length,1);assert.equal(pages[0].blocks.length,1);const b=pages[0].blocks[0];
 assert.equal(b.kind,'image');assert.equal(b.paragraph,0);assert.equal(b.start,0);assert.equal(b.end,0);
 near(b.imageHeight,500);near(b.imageWidth,250);near(b.height,500);near(pages[0].height,500);near(b.imageHeight/b.imageWidth,2);
});
test('landscape singleton respects aspect and fills width even when CSS smaller; no crop or forced height stretch',async()=>{
 const chapter=fixture('<p><img src="landscape.png" style="width:25%"/></p>',[[1600,900]]);
 const pages=await paginateEpubRich(chapter,320,500,12,m20,undefined,360);
 assert.equal(pages.length,1);const b=pages[0].blocks[0];near(b.imageWidth,320);near(b.imageHeight,180);near(pages[0].height,180);near(b.imageHeight/b.imageWidth,.5625);
});
test('text-image-text mixed page keeps original size/cap, CSS and anchor order',async()=>{
 const chapter=fixture('<p>Original start</p><img src="mixed.png" style="width:50%"/><p>Original end</p>',[[600,1000]]);
 const pages=await paginateEpubRich(chapter,320,500,12,m20,undefined,360);
 assert.equal(pages.length,1);const page=pages[0],b=page.blocks.find(b=>b.kind==='image');
 assert.deepEqual(page.blocks.map(x=>x.kind),['text','image','text']);
 near(b.imageWidth,160);near(b.imageHeight,160*1000/600);assert.equal(b.paragraph,1);assert.equal(page.blocks[0].text,'Original start');assert.equal(page.blocks[2].text,'Original end');assert.ok(page.height<500);
});
test('image alone due to neighboring long text expands only after sealed pagination, text stays on original page and anchors unchanged',async()=>{
 const chapter=fixture('<p>Original before</p><img src="portrait.png"/><p>Original after</p>',[[600,1200]]);
 const measure=()=>({height:250,lineCount:5});
 const pages=await paginateEpubRich(chapter,300,300,12,measure,undefined,216);
 assert.equal(pages.length,3);assert.deepEqual(pages.map(p=>p.blocks.map(b=>b.kind)),[['text'],['image'],['text']]);
 assert.equal(pages[0].blocks[0].text,'Original before');assert.equal(pages[2].blocks[0].text,'Original after');
 const b=pages[1].blocks[0];near(b.height,300);near(b.imageWidth,150);assert.equal(b.paragraph,1);assert.equal(b.start,0);assert.equal(b.end,0);
});
test('repeated singleton image pages retain identity/order, but two small images and decorative HR page are not enlarged',async()=>{
 const repeated=fixture('<img src="a.png"/><img src="a.png"/><img src="a.png"/>',[[600,1200],[600,1200],[600,1200]]);
 const pages=await paginateEpubRich(repeated,320,500,12,m20,undefined,360);
 assert.equal(pages.length,3);assert.deepEqual(pages.map(p=>p.blocks[0].imagePath),['original-fixture-0.png','original-fixture-1.png','original-fixture-2.png']);
 assert.ok(pages.every(p=>Math.abs(p.height-500)<.021));
 const multi=fixture('<img src="a.png" style="width:20%"/><img src="b.png" style="width:20%"/><hr/>',[[100,100],[100,100]]);
 const small=await paginateEpubRich(multi,320,500,12,m20,undefined,360);
 assert.equal(small.length,1);assert.deepEqual(small[0].blocks.map(b=>b.kind),['image','image','hr']);near(small[0].blocks[0].imageHeight,64);near(small[0].blocks[1].imageHeight,64);
});
test('user-restored stable Reader renders sealed singleton in common reading body with original fit, previous page and ordinary gestures',()=>{
 const reader=fs.readFileSync(new URL('../entry/src/main/ets/pages/Reader.ets',import.meta.url),'utf8');
 assert.match(reader,/pagination-v12-epub:/);assert.match(reader,/pagination-v10:/);
 assert.match(reader,/private singleImagePage\(blocks: PageBlock\[\]\): boolean \{\s*return blocks.length === 1 && blocks\[0\].rich && blocks\[0\].richKind === 'image'/);
 assert.match(reader,/Image\(block.imageSrc\)[^\n]+width\(block.imageWidth\)\.height\(block.imageHeight\)\.objectFit\(ImageFit.Contain\)/);
 assert.match(reader,/justifyContent\(this\.singleImagePage\(this\.blocks\) \? FlexAlign\.Center : FlexAlign\.Start\)/);
 assert.match(reader,/justifyContent\(this\.singleImagePage\(blocks\) \? FlexAlign\.Center : FlexAlign\.Start\)/);
 assert.match(reader,/bottom: this\.singleImagePage\(this\.blocks\) \? this\.verticalMargin : 0/);
 const build=reader.slice(reader.indexOf('  build() {'));
 assert.match(build,/if \(this.previousBlocks.length && this.pageAnimation !== 'curl'\) \{ this.previousPage\(\) \}/);
 assert.match(build,/else if \(this.previousBlocks.length && this.pageAnimation === 'curl'\) \{[\s\S]+?this.previousPage\(\)/);
 assert.match(reader,/@Builder activePageContent\(\)[\s\S]+?ForEach\(this.blocks, \(block: PageBlock\) => \{[\s\S]+?this.richImageBlock\(block, this.bottomGap\)/);
 assert.match(build,/readerHeaderFrame'\)\.height\(READER_HEADER_BASE_HEIGHT \+ this.headerMargin\)/);
 assert.match(build,/readerFooterFrame'\)\.opacity\(0.5\)\.height\(READER_FOOTER_BASE_HEIGHT \+ this.footerMargin\)/);
 assert.match(build,/readerTapSurface'\)\.layoutWeight\(1\)\.width\('100%'\)\.clip\(true\)\.onClick\(\(event: ClickEvent\) => this.tap\(event.windowX,event.windowY\)\)/);
 assert.match(build,/PanGesture\(\{ direction: this.pageAnimation === 'scroll' \? PanDirection.None : PanDirection.All, distance: 10 \}\)/);
 assert.match(reader,/event.offsetY > 70\) \{ this.bookmark\(\); \}/);
 for (const removed of ['fullScreenSingletonImage','fullScreenSingletonKey','singletonTouchSurface','readerSingletonTapSurface','fullScreenImageActive']) assert.ok(!reader.includes(removed),removed);
 // Preserve later independent safe-area, scrim and search fixes.
 assert.match(build,/readerWindowScrim/);assert.match(build,/readerBottomControlsFrame/);assert.match(build,/readerSearchOverlay/);
 assert.match(build,/id\('readerChromeSafeFrame'\)[^\n]+padding\(\{ top: this.readerStatusInset, bottom: this.readerChromeBottomInset\(\) \}\)/);
});
