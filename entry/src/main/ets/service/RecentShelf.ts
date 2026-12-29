export const RECENT_SHELF_LIMIT: number = 4;
export const RECENT_SHELF_COVER_ASPECT: number = 0.73;
export const RECENT_SHELF_COVER_RADIUS: number = 2;
// Keep original four-cover unit and ledge footprint, but eliminate the small
// reference rounding gaps. A 0.75vp overlap prevents physical-pixel seams.
const RECENT_REFERENCE_SPAN: number = 3.379;
const RECENT_CONTACT_OVERLAP: number = 0.75;
export class ShelfPlacement { width: number = 0; x: number = 0; z: number = 0; }
function recentShelfViewport(available: number): number { return Number.isFinite(available) && available > 0 ? available : 360; }
function recentShelfUnit(viewport: number): number {
  return Math.min(Math.min(120,Math.round(viewport * 81 / 360)) / 0.69 * RECENT_SHELF_COVER_ASPECT,
    Math.max(1,viewport * 0.81) / RECENT_REFERENCE_SPAN);
}
export function recentShelfLayout(count: number, available: number): ShelfPlacement[] {
  // Newest is highest, left-of-center; reference order from left: .84, 1, .84, .69.
  const unit=recentShelfUnit(recentShelfViewport(available));
  const widths=[unit,0.84*unit,0.84*unit,0.69*unit];
  const overlap=Math.min(RECENT_CONTACT_OVERLAP,unit*0.01);
  const centers=[0,-(widths[0]+widths[1])/2+overlap,(widths[0]+widths[2])/2-overlap,0];
  centers[3]=centers[2]+(widths[2]+widths[3])/2-overlap;
  const length=Math.max(0,Math.min(RECENT_SHELF_LIMIT,Math.floor(count)));if(!length){return [];}
  let left=0;let right=0;
  for(let i=0;i<length;i++){left=Math.min(left,centers[i]-widths[i]/2);right=Math.max(right,centers[i]+widths[i]/2);}
  const middle=(left+right)/2;const result:ShelfPlacement[]=[];
  for(let i=0;i<length;i++){const item=new ShelfPlacement();item.width=widths[i];item.x=centers[i]-middle;item.z=10-i;result.push(item);}
  return result;
}

/** Keep the established ledge width for every recent count, even when adjacent
 * covers overlap slightly at their contact edge. No layout reflow/board shrink. */
export function recentShelfBoardWidth(_count: number, available: number): number {
  const viewport=recentShelfViewport(available);
  const footprint=recentShelfUnit(viewport)*RECENT_REFERENCE_SPAN;
  return Math.min(viewport*0.877,footprint+2*Math.max(8,Math.min(24,viewport*0.05)));
}

/** Reserve the usual first-cover height even while the classic ledge is empty. */
export function recentShelfCoverFrameWidth(count: number, available: number): number {
  const placements = recentShelfLayout(count >= 1 ? count : 1, available);
  return placements.length ? placements[0].width : 0;
}

// Paint only the inner edge of each lower cover, facing its adjacent higher book.
export function recentShelfSideShadeSide(index: number): string {
  if (index === 1) { return 'right'; }
  if (index === 2 || index === 3) { return 'left'; }
  return 'none';
}
export function recentShelfSideShadeWidth(coverWidth: number): number {
  return Math.max(4, Math.min(10, coverWidth * 0.13));
}
