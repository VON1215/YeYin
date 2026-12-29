import { compareNaturalTitle } from '../service/ShelfSort';

/** Only deliberate extra upward travel, then a stationary hold at the end,
 * can arm a switch. Reaching the end by fling/initial layout/seek never commits. */
export const NEXT_DRAG_DISTANCE:number=76;
export const NEXT_HOLD_MS:number=420;
const NEXT_HOLD_JITTER:number=3;
export const COMIC_PAGE_WINDOW_RADIUS:number=2;
export class ComicBookOrderEntry {
  id:string='';title:string='';format:string='';
}
export class FixedBookOrderNeighbors {
  previous?:ComicBookOrderEntry;
  next?:ComicBookOrderEntry;
}
export function sameFixedBookKind(a:string,b:string):boolean {
  return (a==='pdf'&&b==='pdf')||((a==='zip'||a==='cbz')&&(b==='zip'||b==='cbz'));
}
export function orderedFixedBooks(rows:ComicBookOrderEntry[],format:string,
  compareText:(a:string,b:string)=>number):ComicBookOrderEntry[]{
  const seen=new Set<string>();
  return rows.filter((row:ComicBookOrderEntry):boolean=>{
    if(!row.id||seen.has(row.id)||!sameFixedBookKind(row.format,format)){return false;}seen.add(row.id);
    return true;
  }).sort((a:ComicBookOrderEntry,b:ComicBookOrderEntry):number=>{
    return compareFixedBookOrder(a,b,compareText);
  });
}
function compareFixedBookOrder(a:ComicBookOrderEntry,b:ComicBookOrderEntry,compareText:(a:string,b:string)=>number):number {
  const order=compareNaturalTitle(a.title,b.title,compareText);return order!==0?order:a.id===b.id?0:a.id<b.id?-1:1;
}
// Initial view needs only its predecessor/successor, not a sorted catalogue.
export function fixedBookNeighborsLinear(rows:ComicBookOrderEntry[],current:string,format:string,
  compareText:(a:string,b:string)=>number):FixedBookOrderNeighbors{
  const result=new FixedBookOrderNeighbors();
  const anchor=rows.find((row:ComicBookOrderEntry):boolean=>row.id===current&&sameFixedBookKind(row.format,format));
  if(!anchor)return result;
  const seen=new Set<string>();
  for(const row of rows){
    if(!row.id||seen.has(row.id)||!sameFixedBookKind(row.format,format))continue;
    seen.add(row.id);
    const order=compareFixedBookOrder(row,anchor,compareText);
    if(order<0&&(!result.previous||compareFixedBookOrder(row,result.previous,compareText)>0)){result.previous=row;}
    if(order>0&&(!result.next||compareFixedBookOrder(row,result.next,compareText)<0)){result.next=row;}
  }
  return result;
}
export function fixedBookNeighbors(rows:ComicBookOrderEntry[],current:string,format:string,
  compareText:(a:string,b:string)=>number):FixedBookOrderNeighbors{
  const result=new FixedBookOrderNeighbors();
  const sorted=orderedFixedBooks(rows,format,compareText);
  const index=sorted.findIndex((row:ComicBookOrderEntry):boolean=>row.id===current);
  if(index<0)return result;
  if(index>0)result.previous=sorted[index-1];
  if(index+1<sorted.length)result.next=sorted[index+1];
  return result;
}
export const COMIC_DIRECTORY_ROW_HEIGHT:number=48;
export function comicDirectoryWidth(viewport:number):number{
  return viewport>32?Math.max(1,Math.min(420,viewport*0.82,viewport-24)):280;
}
export function comicDirectoryHeight(count:number,viewport:number,top:number,bottom:number):number{
  const safe=Math.max(1,viewport-Math.max(0,top)-Math.max(0,bottom)-100);
  return Math.max(1,Math.min(count*(COMIC_DIRECTORY_ROW_HEIGHT+2)-2,viewport*0.60,safe));
}
export function nextComicInFolder(rows:ComicBookOrderEntry[],current:string,compareText:(a:string,b:string)=>number):ComicBookOrderEntry|undefined{
  return fixedBookNeighbors(rows,current,'zip',compareText).next;
}
export function comicWindowContains(index:number,center:number,count:number):boolean{
  return Number.isSafeInteger(index)&&index>=0&&index<count&&Math.abs(index-center)<=COMIC_PAGE_WINDOW_RADIUS;
}
export function comicPageHeight(width:number,viewport:number,ratio:number):number{
  const natural=width>0&&Number.isFinite(ratio)&&ratio>0?width*ratio:viewport;
  // The real aspect owns the row, including short landscape strips. Only
  // unknown rows reserve a viewport; never insert artificial vertical gutters.
  return Math.max(1,Math.min(Math.max(1,viewport)*12,natural));
}

/** Startup measures actual natural rows, not arbitrary full-screen placeholders.
 * Unknown next row counts as one viewport until its decoded dimensions arrive.
 * Only the visible prefix delays revealing; one following page is read ahead.
 * Cap the number of ultra-short strips in this initial gate. */
export const COMIC_FIRST_VIEWPORT_CAP:number=8;
export const COMIC_FIRST_VIEWPORT_WAIT_MS:number=800;
export const COMIC_PREFETCH_SLOTS:number=2;
export class ComicFirstViewport {
  required:number[]=[]; pages:number[]=[];
}
export function comicFirstViewport(anchor:number,count:number,width:number,viewport:number,ratioFor:(page:number)=>number):ComicFirstViewport{
  const plan=new ComicFirstViewport();
  if(!Number.isSafeInteger(anchor)||anchor<0||anchor>=count||width<=0||viewport<=0)return plan;
  let used=0;
  for(let index=anchor;index<count&&plan.required.length<COMIC_FIRST_VIEWPORT_CAP&&used<viewport;index++){
    plan.required.push(index);used+=comicPageHeight(width,viewport,ratioFor(index));
  }
  plan.pages=plan.required.slice();const near=anchor+plan.required.length;
  if(near<count){plan.pages.push(near);}
  return plan;
}
/** Tiny visible strips can occupy more than five rows after exact aspect
 * layout. Keep only genuinely visible extras under a bounded height budget;
 * ordinary full pages still use the five-cell radius and single worker. */
export const COMIC_VISIBLE_EXTRA_CAP:number=32;
export function comicVisibleExtras(start:number,end:number,center:number,count:number,width:number,viewport:number,
  ratioFor:(index:number)=>number):number[]{
  const result:number[]=[];
  if(!Number.isSafeInteger(start)||!Number.isSafeInteger(end)||!Number.isSafeInteger(center)||
    start<0||end<start||center<start||center>end||end>=count||width<=0||viewport<=0)return result;
  let budget=viewport*1.5;
  const unknown:number[]=[];
  for(let distance=COMIC_PAGE_WINDOW_RADIUS+1;distance<=64&&result.length<COMIC_VISIBLE_EXTRA_CAP;distance++){
    for(const index of [center-distance,center+distance]){
      if(index<start||index>end||result.length>=COMIC_VISIBLE_EXTRA_CAP)continue;
      const ratio=ratioFor(index);
      if(ratio<=0||!Number.isFinite(ratio)){
        // A single unknown row at the visible boundary may still be a
        // viewport-sized placeholder. Try only if known strips leave room.
        if(index===start||index===end)unknown.push(index);
        continue;
      }
      const height=comicPageHeight(width,viewport,ratio);
      if(height<=viewport/3&&height<=budget){result.push(index);budget-=height;}
    }
  }
  for(const index of unknown){
    if(result.length>=COMIC_VISIBLE_EXTRA_CAP||budget<viewport)break;
    result.push(index);budget-=viewport;
  }
  return result;
}
export class ComicNextDrag {
  private tracking:boolean=false;
  private boundary:boolean=false;
  private lastOffset:number=0;
  private distance:number=0;
  private reverseTravel:number=0;
  private heldSince:number=-1;
  private holdX:number=0;
  private holdY:number=0;
  private ready:boolean=false;
  begin(offset:number,atEnd:boolean,eligible:boolean):void{
    this.cancel();this.tracking=eligible;this.boundary=atEnd;this.lastOffset=offset;
  }
  update(offset:number,atEnd:boolean,eligible:boolean,now:number,horizontal:number=0):number{
    if(!this.tracking||!eligible||!Number.isFinite(offset)||!Number.isFinite(horizontal)){this.cancel();return 0;}
    const delta=this.lastOffset-offset;this.lastOffset=offset;
    if(!atEnd||!this.boundary){
      this.boundary=atEnd;this.distance=0;this.reverseTravel=0;this.heldSince=-1;this.ready=false;return 0;
    }
    if(delta<0){
      // Do not let frame-coalesced slow reversals stay armed; ignore at most
      // two vp of touch jitter, including several sub-vp samples.
      this.reverseTravel+=-delta;this.distance=Math.max(0,this.distance+delta);
      if(this.reverseTravel>2){this.distance=0;this.heldSince=-1;this.ready=false;return 0;}
    }
    if(delta>0){
      this.reverseTravel=0;
      this.distance=Math.min(NEXT_DRAG_DISTANCE*2,this.distance+delta);
    }
    // A long swipe is not a hold. Start the hold clock only after extra
    // distance is earned; any significant displacement from a fixed anchor
    // restarts it (including cumulative tiny movements and horizontal drift).
    if(this.heldSince>=0&&this.distance<NEXT_DRAG_DISTANCE-2){this.heldSince=-1;this.ready=false;}
    if(this.heldSince>=0||this.distance>=NEXT_DRAG_DISTANCE){
      const dx=horizontal-this.holdX,dy=offset-this.holdY;
      if(this.heldSince<0||dx*dx+dy*dy>NEXT_HOLD_JITTER*NEXT_HOLD_JITTER){
        this.heldSince=now;this.holdX=horizontal;this.holdY=offset;this.ready=false;
      }
    }
    return this.tick(atEnd,eligible,now);
  }
  tick(atEnd:boolean,eligible:boolean,now:number):number{
    if(!this.tracking||!eligible){this.cancel();return 0;}
    if(!atEnd||!this.boundary){this.boundary=false;this.distance=0;this.reverseTravel=0;this.heldSince=-1;this.ready=false;return 0;}
    const drag=this.heldSince>=0?1:Math.min(1,this.distance/NEXT_DRAG_DISTANCE);
    const hold=this.heldSince<0?0:Math.max(0,Math.min(1,(now-this.heldSince)/NEXT_HOLD_MS));
    this.ready=drag===1&&hold===1;
    return drag*0.65+hold*0.35;
  }
  armed():boolean{return this.ready;}
  release(atEnd:boolean,eligible:boolean,now:number):boolean{
    this.tick(atEnd,eligible,now);const commit=this.tracking&&this.ready&&atEnd&&eligible;this.cancel();return commit;
  }
  cancel():void{this.tracking=false;this.boundary=false;this.lastOffset=0;this.distance=0;this.reverseTravel=0;this.heldSince=-1;this.holdX=0;this.holdY=0;this.ready=false;}
}
/** Observe one touchscreen tap without intercepting the List's native click,
 * vertical scroll or next-volume drag recognizers. No spatial zones. */
export class ComicChromeTap {
  private finger:number=-1;private started:number=-1;private ended:number=-1;private x:number=0;private y:number=0;
  begin(id:number,x:number,y:number,now:number):void{
    this.cancel();if(!Number.isFinite(x)||!Number.isFinite(y)||!Number.isFinite(now)||id<0)return;
    this.finger=id;this.started=now;this.x=x;this.y=y;
  }
  observe(id:number,x:number,y:number):void{
    if(this.finger<0||id!==this.finger||!Number.isFinite(x)||!Number.isFinite(y)||
      Math.abs(x-this.x)>12||Math.abs(y-this.y)>12){this.cancel();}
  }
  finish(now:number):void{if(this.finger>=0&&Number.isFinite(now)&&now>=this.started){this.ended=now;}}
  consume(now:number):boolean{
    const end=this.ended>=0?this.ended:now;
    const valid=this.finger>=0&&this.started>=0&&Number.isFinite(now)&&now>=end&&end-this.started<500&&now-end<=400;
    this.cancel();return valid;
  }
  cancel():void{this.finger=-1;this.started=-1;this.ended=-1;}
  id():number{return this.finger;}
}