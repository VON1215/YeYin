import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import {stripTypeScriptTypes} from 'node:module';
import {compareNaturalTitle} from '../entry/src/main/ets/service/ShelfSort.ts';
const base = new URL('../entry/src/main/ets/',import.meta.url);
const component=fs.readFileSync(new URL('components/ComicFixedPageView.ets',base),'utf8');
const model=fs.readFileSync(new URL('model/ComicContinuous.ts',base),'utf8').replace(/^import\s+[^;]+;\s*/gm,'').replace(/^export\s+/gm,'');
const TouchType={Down:0,Up:1,Move:2,Cancel:3};
function fixture(){
 let t=0,end=true,open=0,reads=0, timer, anchorTimer, cleared=0, pointer=[];
 const c=vm.createContext({compareNaturalTitle,TouchType,SourceType:{TouchScreen:2,Mouse:1},Curve:{EaseOut:0},Date:{now:()=>t},setInterval:(cb)=>{timer=cb;return 1;},clearInterval:()=>{timer=undefined;cleared++;},setTimeout:(cb)=>{anchorTimer=cb;return 2;},clearTimeout:()=>{anchorTimer=undefined;},ScrollAlign:{START:0},LengthMetrics:{vp:x=>x}});
 vm.runInContext(stripTypeScriptTypes(model)+';globalThis.Drag=ComicNextDrag;globalThis.ChromeTap=ComicChromeTap;',c);
 const methods=component.slice(component.indexOf('  private atEnd()'),component.indexOf('  build(){',component.indexOf('  private atEnd()'))).replace(/private /g,'');
 vm.runInContext(stripTypeScriptTypes('class Native{'+methods+'};globalThis.Native=Native;'),c);
 const v=new c.Native();
 Object.assign(v,{alive:true,stillCurrent:()=>true,hostActive:true,firstViewportReady:true,switching:false,nextTitle:'next',mountedList:true,
   book:{chapters:[{},{}]},loaded:new Set([0,1]),scroller:{isAtEnd:()=>end},onPointerActivity:x=>pointer.push(x),drag:new c.Drag(),chromeTap:new c.ChromeTap(),timer:-1, fingerId:-1,
   zoom:1,zoomTimer:-1,reveal:0,dragArmed:false,publish:()=>{reads++;},onOpenNext:async()=>{open++;return true;}});
 function send(type,y,id=1,count=1,x=150){
   const point={id,windowX:x,windowY:y};
   const touches=type===TouchType.Up?[]:count===2?[point,{id:77,windowX:10,windowY:10}]:[point];
   return v.onListTouch({type,touches,changedTouches:[point]});
 }
 return {v,send,set:(now)=>{t=now;timer?.();},edge:(value)=>{end=value;},opened:()=>open,reads:()=>reads,cleared:()=>cleared,pointer,fireAnchor:()=>{const next=anchorTimer;anchorTimer=undefined;next?.();}};
}
test('real List touch adapter tracks slow upward drag at native bottom, with no historical onReachEnd requirement',async()=>{
 const f=fixture();f.send(TouchType.Down,700);f.set(100);f.send(TouchType.Move,620);f.set(600);
 assert.equal(f.v.dragArmed,true);await f.send(TouchType.Up,620);assert.equal(f.opened(),1);assert.equal(f.reads(),1);
 await f.send(TouchType.Up,620);assert.equal(f.opened(),1);assert.equal(f.v.reveal,0);
});
test('native bottom arriving midway requires fresh upward travel, cannot switch after fling/layout alone',async()=>{
 const f=fixture();f.edge(false);f.send(TouchType.Down,700);f.send(TouchType.Move,500);f.edge(true);f.set(100);f.send(TouchType.Move,450);f.set(1000);
 assert.equal(f.v.dragArmed,false);await f.send(TouchType.Up,450);assert.equal(f.opened(),0);
});
test('raw finger cancels on slow downward cumulative reversal, second touch, cancel, host hidden, wrong finger, sideways travel, edge loss or missing decoded page',async()=>{
 for(const reason of ['reverse','multitouch','cancel','hidden','wrong-id','horizontal','edge','not-loaded']){
   const f=fixture();f.send(TouchType.Down,700);f.set(100);f.send(TouchType.Move,615);f.set(550);
   assert.equal(f.v.dragArmed,true);
   let y=615,id=1;
   switch(reason){
     case 'reverse':f.send(TouchType.Move,616);f.send(TouchType.Move,617);f.send(TouchType.Move,618);y=618;break;
     case 'multitouch':f.send(TouchType.Down,615,2,2);break;
     case 'cancel':f.send(TouchType.Cancel,615);break;
     case 'hidden':f.v.hostActive=false;f.set(600);f.v.hostActive=true;break;
     case 'wrong-id':id=2;break;
     case 'horizontal':f.send(TouchType.Move,615,1,1,380);break;
     case 'edge':f.edge(false);f.set(600);f.edge(true);break;
     case 'not-loaded':f.v.loaded.delete(1);break;
   }
   f.set(700);await f.send(TouchType.Up,y,id);assert.equal(f.opened(),0,reason);
 }
});
test('tiny back-and-forth jitter cannot accumulate enough fake travel to open next book',async()=>{
 const f=fixture();f.send(TouchType.Down,700);
 for(let i=1;i<120;i++){f.set(i*12);f.send(TouchType.Move,i%2?698:700);}
 f.set(2000);assert.equal(f.v.dragArmed,false);await f.send(TouchType.Up,700);assert.equal(f.opened(),0);
});
test('long continuous fast and slow upward swipes cannot satisfy the stationary hold',async()=>{
 for(const [step,count] of [[18,65],[3.2,100],[0.9,180]]){
   const f=fixture();f.send(TouchType.Down,900);let y=900;
   for(let i=1;i<=count;i++){
     f.set(i*16);y-=step;f.send(TouchType.Move,y);
     assert.equal(f.v.dragArmed,false,'moving at '+step+' vp/frame');
   }
   f.set(count*16+16);await f.send(TouchType.Up,y);assert.equal(f.opened(),0);
 }
});
test('actual stationary hold after upward threshold allows small jitter; repeated release coordinate does not reset it',async()=>{
 const f=fixture();f.send(TouchType.Down,700);f.set(100);f.send(TouchType.Move,624);
 f.set(200);f.send(TouchType.Move,623,1,1,151);
 f.set(300);f.send(TouchType.Move,624,1,1,150);
 f.set(500);f.send(TouchType.Move,623.5,1,1,149);
 f.set(520);assert.equal(f.v.dragArmed,true);
 await f.send(TouchType.Up,623.5,1,1,149);assert.equal(f.opened(),1);
});
test('movement after arming revokes hold, including sideways travel below original-axis rejection',async()=>{
 for(const side of [false,true]){
   const f=fixture();f.send(TouchType.Down,700);f.set(100);f.send(TouchType.Move,610);f.set(550);
   assert.equal(f.v.dragArmed,true);
   f.send(TouchType.Move,side?610:604,1,1,side?157:150);
   assert.equal(f.v.dragArmed,false);f.set(560);
   await f.send(TouchType.Up,side?610:604,1,1,side?157:150);assert.equal(f.opened(),0);
 }
});
test('native end rounding fallback requires the actual visible decoded final item within 2vp, not page ordinal',async()=>{
 for(const [remaining,visible,decoded,expect] of [[1,true,true,true],[3,true,true,false],[1,false,true,false],[1,true,false,false]]){
   const f=fixture();f.edge(false);f.v.layoutHeight=700;f.v.visibleEnd=visible?1:0;
   f.v.scroller.getItemRect=index=>{assert.equal(index,1);return {x:0,y:201+remaining-1,width:360,height:500};};
   if(!decoded)f.v.loaded.delete(1);
   f.send(TouchType.Down,700);f.set(100);f.send(TouchType.Move,610);f.set(600);
   await f.send(TouchType.Up,610);assert.equal(f.opened(),expect?1:0);
   assert.deepEqual(f.pointer,[true,false]);
 }
});
test('inactive prompt has no nodes; visible prompt has no input hit chain; chrome center gap has no overlay',()=>{
 assert.match(component,/\.onTouch\(\(event:TouchEvent\)=>this.onListTouch\(event\)\)/);
 assert.doesNotMatch(component,/parallelGesture\(PanGesture/);
 assert.match(component,/if\(this.nextTitle&&\(this.reveal>0\|\|this.switching\)\)/);
 assert.match(component,/id\('comicNextPrompt'\)/);
 assert.match(component,/\.hitTestBehavior\(HitTestMode.BLOCK_DESCENDANTS\)/);
 assert.match(component,/\.position\(\{left:0,top:this.topInset\}\)/);
 assert.match(component,/\.position\(\{left:'2%',bottom:this.bottomInset\+8\}\)/);
 assert.match(component,/\.position\(\{left:0,bottom:0\}\)/);
 assert.doesNotMatch(component,/\.align\(Alignment\.(Top|Bottom)\)/);
});

test('actual first touch releases initial viewport gate and restarts visible priority without consuming List gesture',async()=>{const f=fixture();let reasons=[],warm=0;f.v.firstViewportReady=false;f.v.finishStartup=reason=>{reasons.push(reason);f.v.firstViewportReady=true;};f.v.warmAdjacent=()=>warm++;await f.send(TouchType.Down,700);assert.deepEqual(reasons,['touch']);assert.equal(warm,1);assert.deepEqual(f.pointer,[true]);await f.send(TouchType.Up,700);assert.deepEqual(f.pointer,[true,false]);});
test('all nine comic viewport areas toggle chrome on one native touch click; no center restriction or repeat',async()=>{
 const f=fixture(),states=[];
 Object.assign(f.v,{chrome:false,nextTitle:'',getUIContext:()=>({animateTo:(_,fn)=>fn()}),onChromeChanged:x=>states.push(x)});
 let clock=0;
 for(const y of [5,350,695])for(const x of [5,180,355]){
   f.set(clock);await f.send(TouchType.Down,y,1,1,x);f.set(clock+80);await f.send(TouchType.Up,y,1,1,x);
   const before=f.v.chrome;f.v.toggleListChrome({source:2,x,y,windowX:x,windowY:y});assert.equal(f.v.chrome,!before);
   f.v.toggleListChrome({source:2,x,y});assert.equal(f.v.chrome,!before,'same touch cannot toggle twice');clock+=150;
 }
 assert.equal(states.length,9);assert.equal(f.opened(),0);
});
test('long press, movement, multi-touch, cancellation and busy or popup clicks never toggle controls',async()=>{
 for(const mode of ['hold','move','multi','cancel','switching','popup','busy','seek','host','stale','reveal']){
   const f=fixture(),states=[];
   Object.assign(f.v,{chrome:false,nextTitle:'',getUIContext:()=>({animateTo:(_,fn)=>fn()}),onChromeChanged:x=>states.push(x)});
   await f.send(TouchType.Down,100,1,1,20);
   f.set(mode==='hold'?600:100);
   if(mode==='move'){await f.send(TouchType.Move,200,1,1,20);await f.send(TouchType.Move,100,1,1,20);}
   if(mode==='multi'){await f.send(TouchType.Down,100,2,2,20);}
   if(mode==='cancel'){await f.send(TouchType.Cancel,100,1,1,20);}
   await f.send(TouchType.Up,100,1,1,20);
   if(mode==='switching')f.v.switching=true;if(mode==='popup')f.v.directoryOpen=true;if(mode==='busy')f.v.navigationBusy=true;
   if(mode==='seek')f.v.seeking=true;if(mode==='host')f.v.hostActive=false;if(mode==='stale')f.v.stillCurrent=()=>false;if(mode==='reveal')f.v.reveal=.5;
   f.v.toggleListChrome({source:2,x:20,y:100});assert.equal(states.length,0,mode);assert.equal(f.opened(),0,mode);
 }
});

test('double tap anchors the tapped row, restores width, and never toggles chrome or commits next-volume hold',async()=>{
 const f=fixture(),anchors=[],states=[];let warmed=0;
 Object.assign(f.v,{layoutWidth:360,layoutHeight:700,center:0,visibleStart:0,visibleEnd:1,zoom:1,zoomOffset:0,firstViewportReady:true,
   finishStartup:()=>{},prefetch:{clear:()=>{}},refreshVisibleExtras:()=>{},warmAdjacent:()=>warmed++,
   getUIContext:()=>({animateTo:(_,fn)=>fn()}),onChromeChanged:x=>states.push(x)});
 f.v.scroller.getItemRect=i=>i===0?{y:-100,height:400}:{y:300,height:600};
 f.v.scroller.scrollToIndex=(...args)=>anchors.push(args);
 f.set(0);await f.send(TouchType.Down,350,1,1,270);f.set(70);await f.send(TouchType.Up,350,1,1,270);
 f.set(160);await f.send(TouchType.Down,350,1,1,270);f.set(230);await f.send(TouchType.Up,350,1,1,270);
 const e={source:2,fingerList:[{localX:270,localY:350}]};
 f.v.zoomAt(e);assert.equal(f.v.zoom,2);assert.equal(f.v.zoomOffset,270);f.fireAnchor();
 assert.equal(anchors[0][0],1);assert.equal(anchors[0][3].extraOffset,-250);
 f.v.toggleListChrome(e);assert.deepEqual(states,[]);
 f.set(300);await f.send(TouchType.Down,700);f.set(400);await f.send(TouchType.Move,610);f.set(900);await f.send(TouchType.Up,610);
 assert.equal(f.opened(),0);
 f.set(1000);await f.send(TouchType.Down,350,1,1,270);f.set(1050);await f.send(TouchType.Up,350,1,1,270);
 f.v.zoomAt(e);assert.equal(f.v.zoom,1);assert.equal(f.v.zoomOffset,0);f.fireAnchor();assert.equal(warmed,2);
});
test('single native tap may wait for exclusive double-tap recognizer without being mistaken for long press',async()=>{
 const f=fixture(),states=[];Object.assign(f.v,{getUIContext:()=>({animateTo:(_,fn)=>fn()}),onChromeChanged:x=>states.push(x)});
 f.send(TouchType.Down,300);f.set(230);await f.send(TouchType.Up,300);f.set(530);
 f.v.toggleListChrome({source:2});assert.equal(states.length,1);
});
