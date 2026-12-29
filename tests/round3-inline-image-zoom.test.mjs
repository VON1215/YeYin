import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import {stripTypeScriptTypes} from 'node:module';
import {inlineImageGeometry,inlineImagePan} from '../entry/src/main/ets/model/InlineImageGeometry.ts';
const read=p=>fs.readFileSync(new URL('../entry/src/main/ets/'+p,import.meta.url),'utf8').replace(/\r\n/g,'\n');
const reader=read('pages/Reader.ets'), preview=read('components/InlineImagePreview.ets');
test('single selected illustration uses bounded original decode dimensions with correct fit and pan limits',()=>{
 for(const ratio of [.05,.5,1,1.8,8,1000]){
  const g=inlineImageGeometry(360,800,ratio,4);
  assert.ok(g.decodeWidth*g.decodeHeight<=8000000);
  assert.ok(g.decodeWidth<=4096&&g.decodeHeight<=4096);
  assert.ok(Math.abs(g.height/g.width-ratio)<1e-9);
  assert.equal(inlineImagePan(99999,g.panX),g.panX);
  assert.equal(inlineImagePan(-99999,g.panY),-g.panY);
 }
 assert.equal(inlineImageGeometry(360,800,1.5,3).decodeWidth,2160);
});
test('actual Reader entry opens only valid local rich image and returns without modifying chapter/page/anchor',()=>{
 const methods=reader.slice(reader.indexOf('  private observeInlineImage'),reader.indexOf('  private async saveInlineImage')).replace(/private /g,'');
 const ctx=vm.createContext({Date,TouchType:{Down:0,Up:1}});
 vm.runInContext(stripTypeScriptTypes('class Reader{'+methods+'};globalThis.Reader=Reader;'),ctx);
 let volume=0,pause=0,cancel=0;
 const body=Object.assign(new ctx.Reader(),{pageVisible:true,readerDisposed:false,loading:false,exitingReaderRoute:false,animationTimer:-1,dragBlocks:[],
  book:{cache:'/cache/book',chapter:2,paragraph:17,character:5},page:3,inlineZoomUri:'',readerOverlayActive:()=>!!body.inlineZoomUri,
  syncVolumeKeys:()=>volume++,pauseBackground:()=>{pause++;body.syncVolumeKeys();},cancelProgressSeek:()=>cancel++});
 const block={rich:true,richKind:'image',imageSrc:'file:///cache/book/picture.png',imageWidth:300,imageHeight:450,imageAlt:'test'};
 body.openInlineZoom({...block,imageSrc:'https://example.com/image.png'});assert.equal(body.inlineZoomUri,'');
 body.openInlineZoom({...block,imageSrc:'file:///cache/other.png'});assert.equal(body.inlineZoomUri,'');
 body.openInlineZoom(block);assert.equal(body.inlineZoomUri,block.imageSrc);assert.equal(body.inlineZoomRatio,1.5);
 body.openInlineZoom({...block,imageSrc:'file:///cache/book/other.png'});assert.equal(body.inlineZoomUri,block.imageSrc);
 body.closeInlineZoom();assert.deepEqual(body.book,{cache:'/cache/book',chapter:2,paragraph:17,character:5});assert.equal(body.page,3);
 assert.equal(volume,2);assert.equal(pause,1);assert.equal(cancel,1);assert.equal(body.inlineZoomUri,'');
 body.animationTimer=1;body.openInlineZoom(block);assert.equal(body.inlineZoomUri,'');
});
test('exclusive image tap is scoped to shared rich builder; ancestor ordinary click guarded, native back closes overlay first',()=>{
 assert.match(reader,/richImageBlock\(block: PageBlock, gap: number\)[\s\S]*?GestureGroup\(GestureMode.Exclusive,\s*TapGesture\(\{count:2,fingers:1\}\)[\s\S]*?TapGesture\(\{count:1,fingers:1\}\)/);
 assert.match(reader,/this.tap\(f.globalX,f.globalY,true\)/);
 assert.match(reader,/if\(!fromImage&&x>=third&&x<third\*2&&Date.now\(\)<this.inlineTapUntil/);
 assert.match(reader,/if\(this.inlineZoomUri\)\{this.closeInlineZoom\(\);return true;\}/);
 assert.match(reader,/this.pageVisible && this.volumePages && !this.inlineZoomUri/);
 assert.match(reader,/InlineImagePreview\(\{uri:this.inlineZoomUri/);
 assert.match(preview,/TapGesture\(\{count:2,fingers:1\}\).onAction\(\(\)=>this.onClose\(\)\)/);
 assert.match(preview,/sourceSize\(\{width:this.getUIContext\(\).px2vp\(this.geometry\(\).decodeWidth\)/);
});

test('overlay close is a separate top-z sibling outside the image tap/pan recognizer',()=>{
 const surface=preview.indexOf("id('readerInlineImageZoomSurface')"), double=preview.indexOf('TapGesture({count:2,fingers:1})',surface);
 const close=preview.indexOf("id('readerInlineImageZoomClose')"), root=preview.indexOf("id('readerInlineImageZoom')");
 assert.ok(surface>=0&&surface<double&&double<close&&close<root);
 assert.match(preview.slice(close,root),/zIndex\(1\)\.hitTestBehavior\(HitTestMode.Block\)[\s\S]*?\.onClick\(\(\)=>this.onClose\(\)\)/);
 assert.doesNotMatch(preview.slice(root),/\.gesture\(/);
 assert.match(preview.slice(root),/hitTestBehavior\(HitTestMode.BLOCK_HIERARCHY\)/);
});

test('full-width and narrow images only reserve middle third; ordinary side clicks never wait for double tap',()=>{
 const start=reader.indexOf('  private inlineImageZoomTouchWidth(');
 const end=reader.indexOf('  private openInlineZoom(',start);
 const tapStart=reader.indexOf('  private tap('),tapEnd=reader.indexOf('  private onAppActivityChanged()',tapStart);
 const ctx=vm.createContext({Date:{now:()=>100},TouchType:{Down:0,Up:1}});
 vm.runInContext(stripTypeScriptTypes('class Reader{'+reader.slice(start,end)+reader.slice(tapStart,tapEnd)+'};globalThis.Reader=Reader;'),ctx);
 const actions=[],h=Object.assign(new ctx.Reader(),{bodyWidth:320,horizontalMargin:20,pageVisible:true,moreHandoff:{hasPending:()=>false},readerOverlayActive:()=>false,loading:false,error:'',selectionActive:false,hasSelection:false,suppressTapUntil:0,controls:false,pauseBackground(){},turn(d){actions.push(d)}});
 assert.equal(h.inlineImageZoomTouchWidth({imageWidth:320}),120);
 assert.equal(h.inlineImageZoomTouchWidth({imageWidth:80}),80);
 // On a 360vp viewport a preceding center tap very close to either boundary
 // cannot suppress even one adjacent side tap.
 h.observeInlineImage({type:0,changedTouches:[{windowX:121,windowY:300}]});h.tap(119,300);
 h.observeInlineImage({type:0,changedTouches:[{windowX:239,windowY:300}]});h.tap(241,300);
 assert.deepEqual(actions,[-1,1]);
 h.tap(239,300);assert.equal(h.controls,false);h.tap(239,300,true);assert.equal(h.controls,true);
 const image=reader.slice(reader.indexOf('@Builder richImageBlock'),reader.indexOf('@Builder richRuleBlock'));
 assert.match(image,/Image\(block.imageSrc\)[\s\S]*?Row\(\).width\(this.inlineImageZoomTouchWidth\(block\)\)[\s\S]*?GestureGroup/);
 assert.doesNotMatch(image.slice(image.indexOf('Image(block.imageSrc)'),image.indexOf('Row().width(this.inlineImageZoomTouchWidth')),/\.gesture\(|\.onTouch\(/);
});
