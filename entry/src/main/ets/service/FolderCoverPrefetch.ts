import { shelfModeInfo, shelfGridGap, shelfGridGutter, shelfGridCoverAspect, shelfGridTitleGap, shelfTitleFrameHeight, shelfGridRowGap } from './ShelfModes';
import { SHELF_CONTROL_SIZE, SHELF_HEADER_PADDING_Y, SHELF_LIST_COVER_WIDTH, SHELF_LIST_ROW_PADDING_Y, SHELF_LIST_SPACE } from './ShelfRhythm';

export const FOLDER_COVER_WINDOW_MAX:number=48;
export class FolderCoverWindow { first:number=0; end:number=0; }
/** Include a partially visible bottom row plus one adjacent row.
 * Actual native first/last visible indices (inclusive) take precedence over
 * the conservative geometry estimate before the lazy layout's first event. */
export function folderCoverWindow(mode:string,width:number,height:number,total:number,first:number=0,last:number=-1):FolderCoverWindow {
  const result=new FolderCoverWindow();
  if(!Number.isSafeInteger(total)||total<=0){return result;}
  const columns=shelfModeInfo(mode).columns;
  const w=Number.isFinite(width)&&width>0?width:360;
  const h=Number.isFinite(height)&&height>0?height:760;
  const viewport=Math.max(1,h-SHELF_CONTROL_SIZE-2*SHELF_HEADER_PADDING_Y);
  const cell=mode==='list'?SHELF_LIST_COVER_WIDTH/0.69+2*SHELF_LIST_ROW_PADDING_Y+SHELF_LIST_SPACE:
    Math.max(1,(w-2*shelfGridGutter(mode,w)-(columns-1)*shelfGridGap(mode,w))/columns)/shelfGridCoverAspect(mode,true)
      +shelfGridTitleGap(mode,true)+shelfTitleFrameHeight(mode,mode==='classic')+shelfGridRowGap(mode,w,false,true);
  const start=Number.isSafeInteger(first)?Math.min(total-1,Math.max(0,first)):0;
  const row=Math.floor(start/columns)*columns;
  const known=Number.isSafeInteger(last)&&last>=start;
  const visibleEnd=known?Math.min(total,Math.ceil((last+1)/columns)*columns):Math.min(total,row+Math.ceil(viewport/cell)*columns);
  result.first=row;result.end=Math.min(total,row+FOLDER_COVER_WINDOW_MAX,visibleEnd+columns);
  return result;
}

/** The bottom partly revealed row and its successor are most likely to miss
 * the first paint; mount-time native image loading already owns upper rows. */
export function folderCoverWarmOrder(first:number,end:number,columns:number,last:number=-1):number[]{
  const result:number[]=[];
  if(end<=first||columns<1){return result;}
  const bottom=Math.max(first,last>=first?Math.floor(last/columns)*columns:end-columns*2);
  for(let i=bottom;i<Math.min(end,bottom+2*columns);i++){result.push(i);}
  for(let i=first;i<end;i++){if(!result.includes(i)){result.push(i);}}
  return result;
}

/** Sort uses the already measured native visible interval and the actual
 * scrollable child height (not the sheet, recent header or whole window).
 * Before native indices exist, include a potentially partial last row. */
export class SortCoverPlan{
  first:number=0;end:number=0;last:number=-1;priority:number[]=[];bottom:number[]=[];
}
export function sortCoverPlan(mode:string,width:number,viewportHeight:number,total:number,first:number,last:number,folderPage:boolean):SortCoverPlan{
  const plan=new SortCoverPlan();if(!Number.isSafeInteger(total)||total<=0){return plan;}
  const columns=shelfModeInfo(mode).columns,w=width>0?width:360;
  const start=Math.min(total-1,Math.max(0,Number.isSafeInteger(first)?first:0));
  const row=Math.floor(start/columns)*columns;
  const known=Number.isSafeInteger(last)&&last>=start;
  const cell=mode==='list'?SHELF_LIST_COVER_WIDTH/0.69+2*SHELF_LIST_ROW_PADDING_Y+SHELF_LIST_SPACE:
    Math.max(1,(w-2*shelfGridGutter(mode,w)-(columns-1)*shelfGridGap(mode,w))/columns)/shelfGridCoverAspect(mode,folderPage)
    +shelfGridTitleGap(mode,folderPage)+shelfTitleFrameHeight(mode,!folderPage||mode==='classic')+shelfGridRowGap(mode,w,!folderPage,folderPage);
  const estimate=Math.max(1,Math.ceil(Math.max(1,viewportHeight||760)/cell)+(start>0?1:0));
  // Native end is inclusive and includes the clipped bottom row. Preserve
  // it as priority; geometry supplies a bounded fallback when not reported.
  const actualLast=Math.min(total-1,known?last:row+estimate*columns-1);
  const end=Math.min(total,Math.ceil((actualLast+1)/columns)*columns+columns);
  plan.first=Math.max(row,Math.ceil((end-FOLDER_COVER_WINDOW_MAX)/columns)*columns);plan.last=actualLast;
  plan.end=end;
  const bottom=Math.min(plan.end-1,Math.floor(actualLast/columns)*columns);
  for(let i=Math.max(plan.first,bottom);i<Math.min(plan.end,bottom+columns);i++){plan.bottom.push(i);}
  plan.priority=folderCoverWarmOrder(plan.first,plan.end,columns,actualLast);
  return plan;
}
