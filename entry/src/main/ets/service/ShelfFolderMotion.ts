// N85: pure timing / direction for the shelf <-> folder page transition.
// The shelf fades and slides out first, then the destination fades in from the
// opposite direction. Keeping the numbers here lets Node tests cover them
// without a device.

export const SHELF_FOLDER_EXIT_MS: number = 120;
export const SHELF_FOLDER_ENTER_MS: number = 200;
export const SHELF_FOLDER_MOTION_MS: number = SHELF_FOLDER_EXIT_MS + SHELF_FOLDER_ENTER_MS;
export const SHELF_FOLDER_SHIFT: number = 10;

export type ShelfFolderTarget = 'folder' | 'shelf';

/** Horizontal offset the leaving page travels from its resting position. */
export function shelfFolderExitShift(target: ShelfFolderTarget): number {
  return target === 'folder' ? -SHELF_FOLDER_SHIFT : SHELF_FOLDER_SHIFT;
}

/** Horizontal offset the destination page starts from before sliding to 0. */
export function shelfFolderEnterShift(target: ShelfFolderTarget): number {
  return target === 'folder' ? SHELF_FOLDER_SHIFT : -SHELF_FOLDER_SHIFT;
}

// N120: opening a folder now zooms the destination page out of the tapped
// folder card instead of fading the shelf to an empty frame first. The return
// path keeps the N85 exit/enter strategy above.
export const SHELF_FOLDER_ZOOM_MS: number = 260;
export const SHELF_FOLDER_ZOOM_START: number = 0.24;

export interface ShelfFolderZoomOrigin {
  x: number;
  y: number;
}

/**
 * Scale anchor for the folder zoom: the center of the tapped folder card in
 * window coordinates (vp), which are also relative to the full-page root.
 * Non-finite or empty rectangles collapse safely to the window origin.
 */
export function shelfFolderZoomOrigin(cardX: number, cardY: number, cardWidth: number, cardHeight: number): ShelfFolderZoomOrigin {
  const x: number = Number.isFinite(cardX) ? cardX : 0;
  const y: number = Number.isFinite(cardY) ? cardY : 0;
  const width: number = Number.isFinite(cardWidth) && cardWidth > 0 ? cardWidth : 0;
  const height: number = Number.isFinite(cardHeight) && cardHeight > 0 ? cardHeight : 0;
  return { x: Math.max(0, x + width / 2), y: Math.max(0, y + height / 2) };
}

// Round 3: short overlap-free motion; the destination is ready before the
// outgoing phase begins, so an I/O wait cannot strand the screen at small scale.
// Kept equal to SettingsMotion.READER_TOOLBAR_MS (Round 3 timing test).
export const SHELF_REVEAL_MS: number = 120;
export const SHELF_REVEAL_OFFSET: number = 10;
export class ShelfFolderTransitionPlan {
  outMs: number = 60;
  inMs: number = 120;
  scale: number = 0.96;
  opacity: number = 0.78;
  shift: number = 10;
}
export function shelfFolderTransitionPlan(): ShelfFolderTransitionPlan {
  return new ShelfFolderTransitionPlan();
}
// Retain a small folder snapshot only if its metadata is reasonably bounded.
export function shelfCacheFolder(count: number, chapterCount: number): boolean {
  return count <= 64 && chapterCount <= 1600;
}
/** Cache projected shelf rows by actual serialized UTF-8 bytes and row count,
 * not the discarded full chapter index. This is a serialized-memory budget;
 * the separate row cap also bounds per-object overhead. Legacy full-index
 * fallback retains its old much smaller chapter/count budget. */
export const SHELF_PROJECTED_FOLDER_MAX_BOOKS:number=2048;
export const SHELF_PROJECTED_FOLDER_MAX_BYTES:number=4*1024*1024;
export interface ShelfProjectedFolderRow {
  shelfChapterCount?:number; chapters:Object[]; toc?:Object[]; pdfOutline?:Object[]; folderPreview?:Object[];
}
export function shelfProjectedFolderBytes(rows:ShelfProjectedFolderRow[],remaining:number=SHELF_PROJECTED_FOLDER_MAX_BYTES):number{
  if(rows.length>SHELF_PROJECTED_FOLDER_MAX_BOOKS||remaining<0)return -1;
  let bytes=0;
  for(const row of rows){
    if(!Number.isSafeInteger(row.shelfChapterCount)||Number(row.shelfChapterCount)<0||!Array.isArray(row.chapters)||row.chapters.length||
      (row.toc?.length||0)>0||(row.pdfOutline?.length||0)>0||(row.folderPreview?.length||0)>0){return -1;}
    const raw=JSON.stringify(row);
    for(let i=0;i<raw.length;i++){
      const c=raw.charCodeAt(i);
      if(c<128){bytes++;}else if(c<2048){bytes+=2;}else if(c>=0xd800&&c<=0xdbff&&i+1<raw.length&&raw.charCodeAt(i+1)>=0xdc00&&raw.charCodeAt(i+1)<=0xdfff){bytes+=4;i++;}else{bytes+=3;}
      if(bytes>remaining)return -1;
    }
    bytes+=1;if(bytes>remaining)return -1;
  }
  return bytes;
}
// R3 folder follow-up: only the independent folder shell changes geometry.
// Root shelf, its data source and scroll position never participate in a transform.
export interface ShelfFolderRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface ShelfFolderOverlayPlan {
  source: ShelfFolderRect;
  target: ShelfFolderRect;
  useSource: boolean;
  durationMs: number;
  contentFadeMs: number;
  contentDelayMs: number;
  sourceRadius: number;
  targetRadius: number;
}

export const SHELF_FOLDER_OVERLAY_MS: number = 200;
export const SHELF_FOLDER_CONTENT_FADE_MS: number = 80;
export const SHELF_FOLDER_CONTENT_DELAY_MS: number = 100;
export const SHELF_FOLDER_TARGET_RADIUS: number = 16;
const SHELF_FOLDER_MIN_VISIBLE_FRACTION: number = 0.4;
const SHELF_FOLDER_MIN_VISIBLE_SIZE: number = 8;

function validFolderRect(rect: ShelfFolderRect): boolean {
  return Number.isFinite(rect.x) && Number.isFinite(rect.y) &&
    Number.isFinite(rect.width) && rect.width > 0 &&
    Number.isFinite(rect.height) && rect.height > 0;
}

// Expand to both sides and the bottom, preserving only the top context band.
export function shelfFolderTargetFrame(viewport: ShelfFolderRect): ShelfFolderRect {
  if (!validFolderRect(viewport)) { return { x: 0, y: 0, width: 0, height: 0 }; }
  const y: number = Math.min(96, viewport.height * 0.10);
  return { x: 0, y: y, width: viewport.width, height: viewport.height - y };
}

// Both inputs use global window coordinates; all output coordinates are relative
// to the measured root viewport. The same two frames are reused in reverse on
// close; no arbitrary device size or unrelated screen-centre origin is invented.
export function shelfFolderOverlayPlan(source: ShelfFolderRect | undefined, viewport: ShelfFolderRect): ShelfFolderOverlayPlan {
  const hasViewport: boolean = validFolderRect(viewport);
  const target: ShelfFolderRect = shelfFolderTargetFrame(viewport);
  const targetRadius: number = Math.min(SHELF_FOLDER_TARGET_RADIUS, target.width / 2, target.height / 2);
  const fallback: ShelfFolderOverlayPlan = {
    source: { x: target.x, y: target.y, width: target.width, height: target.height },
    target: target,
    useSource: false,
    durationMs: SHELF_REVEAL_MS,
    contentFadeMs: SHELF_FOLDER_CONTENT_FADE_MS,
    contentDelayMs: 0,
    sourceRadius: targetRadius,
    targetRadius: targetRadius
  };
  if (!hasViewport || !source || !validFolderRect(source)) { return fallback; }
  // Partially scrolled cards are clipped to the visible region. A tiny sliver
  // is not a reliable continuity cue: use the inset-target fade in that case.
  const left: number = Math.max(source.x, viewport.x);
  const top: number = Math.max(source.y, viewport.y);
  const right: number = Math.min(source.x + source.width, viewport.x + viewport.width);
  const bottom: number = Math.min(source.y + source.height, viewport.y + viewport.height);
  const visibleWidth: number = Math.max(0, right - left);
  const visibleHeight: number = Math.max(0, bottom - top);
  const visibleFraction: number = (visibleWidth / source.width) * (visibleHeight / source.height);
  if (!Number.isFinite(visibleFraction) || visibleWidth < SHELF_FOLDER_MIN_VISIBLE_SIZE ||
    visibleHeight < SHELF_FOLDER_MIN_VISIBLE_SIZE || visibleFraction < SHELF_FOLDER_MIN_VISIBLE_FRACTION) { return fallback; }
  return {
    source: { x: left - viewport.x, y: top - viewport.y, width: visibleWidth, height: visibleHeight },
    target: target,
    useSource: true,
    durationMs: SHELF_FOLDER_OVERLAY_MS,
    contentFadeMs: SHELF_FOLDER_CONTENT_FADE_MS,
    contentDelayMs: SHELF_FOLDER_CONTENT_DELAY_MS,
    sourceRadius: Math.min(6, visibleWidth / 2, visibleHeight / 2),
    targetRadius: targetRadius
  };
}
