// N73: one rhythm for every card, control and sheet in the shelf domain.
// Pure constants and arithmetic so Node tests can import this file directly.

export const SHELF_PAGE_GUTTER: number = 24;
export const SHELF_SECTION_GAP: number = 10;
export const SHELF_CHIP_GAP: number = 8;
export const SHELF_MIN_TOUCH: number = 44;
export const SHELF_CONTROL_SIZE: number = 44;
export const SHELF_CTA_HEIGHT: number = 48;
export const SHELF_BATCH_ACTION_HEIGHT: number = 44;
export const SHELF_INPUT_HEIGHT: number = 44;

export const SHELF_SHEET_PADDING: number = 16;
export const SHELF_SHEET_PADDING_BOTTOM: number = 16;
export const SHELF_SHEET_GAP: number = 8;

export const SHELF_CARD_RADIUS: number = 12;
export const SHELF_INSET_RADIUS: number = 10;

export const SHELF_LIST_COVER_WIDTH: number = 54;
export const SHELF_LIST_ROW_PADDING_Y: number = 6;
export const SHELF_LIST_ROW_GAP: number = 10;
export const SHELF_LIST_SPACE: number = 8;

export const SHELF_GRID_COLUMN_GAP: number = 24;
export const SHELF_GRID_ROW_GAP: number = 16;
export const SHELF_GRID_TITLE_GAP: number = 8;

export const SHELF_HEADER_PADDING_Y: number = 10;

// N102: compact circular listening / recent-reading dock, stacked at the right edge.
// Both targets stay above the 44vp touch minimum while taking far less horizontal
// space than the old 76vp helper cards.
export const SHELF_DOCK_CIRCLE_SIZE: number = 60;
export const SHELF_DOCK_CIRCLE_GAP: number = 10;
export const SHELF_DOCK_ICON_SIZE: number = 20;
export const SHELF_DOCK_PADDING_TOP: number = 6;
export const SHELF_DOCK_PADDING_BOTTOM: number = 24;
export const SHELF_READING_HEADER_PADDING_Y: number = 0;
export const SHELF_RECENT_PADDING_TOP: number = 0;
export const SHELF_RECENT_PADDING_BOTTOM: number = 12;
// Reference: highest cover begins just after the 44vp toolbar; board seats the cover.
export const SHELF_RECENT_STACK_EXTRA: number = 8;

/** Inner width of one grid card at a viewport width, never negative. */
export function shelfGridCardWidth(viewport: number, columns: number, gutter: number, gap: number): number {
  if (!Number.isFinite(viewport) || !Number.isFinite(columns) || !Number.isFinite(gutter) || !Number.isFinite(gap)) {
    return 0;
  }
  if (columns < 1 || columns !== Math.floor(columns)) { return 0; }
  const usable = viewport - gutter * 2 - gap * (columns - 1);
  return usable > 0 ? usable / columns : 0;
}

// Round 3 refinement: smaller visible glyphs/discs, separate full-size hit targets.
// Keep cover geometry, grid column counts, list readability and recent stack intact.
export const SHELF_NAV_ICON_SIZE: number = 20;
export const SHELF_SHEET_ICON_SIZE: number = 18;
export const SHELF_SHEET_VISUAL_DISC: number = 32;
export const SHELF_DOCK_VISUAL_DISC: number = 50;
export const SHELF_SELECTION_DISC: number = 20;
export const SHELF_SELECTION_GLYPH: number = 12;
export const SHELF_SORT_SHEET_HEIGHT: number = 310;
export const SHELF_CREATE_SHEET_HEIGHT: number = 280;
export const SHELF_RENAME_SHEET_HEIGHT: number = 290;
export const SHELF_IMPORT_SHEET_HEIGHT: number = 290;
export const SHELF_EXPORT_SHEET_HEIGHT: number = 320;

// A thin physical shelf board. The white light-theme surface meets the book
// bottoms; a quiet dark-theme variant avoids a glaring white stripe.
export const SHELF_RECENT_BOARD_HEIGHT: number = 8;
export class ShelfBoardStyle {
  fill: string = '#FFFFFF';
  backdrop: string = '#E8EFF5';
  backdropMid: string = '#F0F4F7';
  backdropEdge: string = '#F4F7FA';
  shadowOpacity: number = 0.86;
  radius: number = 7;
  offsetY: number = 5;
}
export function shelfBoardStyle(dark: boolean): ShelfBoardStyle {
  const style = new ShelfBoardStyle();
  if (dark) { style.fill = '#41494C'; style.backdrop = '#202A33'; style.backdropMid = '#1B222A'; style.backdropEdge = '#191F25'; style.shadowOpacity = 1; }
  return style;
}

// Responsive reference geometry: the ledge is narrow and its diffuse shade
// occupies only the area below it. Total clearance follows the viewport.
function recentViewport(width: number): number { return Number.isFinite(width) && width > 0 ? width : 360; }
export function recentShelfBoardHeight(width: number): number { return Math.max(4, Math.min(SHELF_RECENT_BOARD_HEIGHT, Math.round(recentViewport(width) * 0.016))); }
export function recentShelfShadowHeight(width: number): number { return Math.max(28, Math.min(48, Math.round(recentViewport(width) * 102 / 951))); }
export function recentShelfBottomPadding(width: number): number { return Math.max(12, Math.min(78, Math.round(recentViewport(width) * 0.152)) - recentShelfShadowHeight(width)); }
// Reference upper backdrop: side edges y371, centre y404, status band ends y100 (951px-wide image).
export function recentShelfBackdropHeight(width: number): number {
  return Math.max(24, recentViewport(width) * 304 / 951 - SHELF_CONTROL_SIZE - 2 * SHELF_READING_HEADER_PADDING_Y);
}
// Broad, shallow quadratic arc. Edges rise ~12.5vp from centre at 360vp.
export function recentShelfBackdropPath(width: number, pxPerVp: number = 1): string {
  const w = recentViewport(width);
  const h = recentShelfBackdropHeight(w);
  const sag = Math.min(h * 0.24, Math.max(8, Math.min(16, w * 33 / 951)));
  const edge = h - sag;
  const density = Number.isFinite(pxPerVp) && pxPerVp > 0 ? pxPerVp : 1;
  return 'M0 0 L' + (w * density) + ' 0 L' + (w * density) + ' ' + (edge * density) + ' Q' + (w / 2 * density) + ' ' + ((h + sag) * density) + ' 0 ' + (edge * density) + ' Z';
}
export function recentShelfBackdropFadeStop(width: number, coverWidth: number): number {
  const viewport = recentViewport(width);
  const height = Math.max(1, coverWidth / 0.69 + SHELF_RECENT_STACK_EXTRA + recentShelfShadowHeight(width) + recentShelfBottomPadding(width));
  const fadeDistance = recentShelfBackdropHeight(viewport);
  return Math.max(0.18, Math.min(0.55, fadeDistance / height));
}
