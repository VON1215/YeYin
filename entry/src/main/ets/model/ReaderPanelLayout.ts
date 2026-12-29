// N45: keep the typography and reading-tools sheets anchored to the bottom
// edge while reclaiming only empty vertical space. These heights leave every
// existing control visible at the reference phone size with a small safety
// margin for the embedded sheet's bottom inset.
// N150: the N147 floating-card padding left a visibly empty band below the
// last row. Trim the outer card to the real content height (header + three
// rows + the sheet's own top/bottom padding) without changing row sizing.
export const READER_STYLE_BASE_HEIGHT = 260;
export const READER_STYLE_CUSTOM_HEIGHT = 412;
// N150: the backgrounds sheet has two extra rows of swatches below the same
// header. Keep its own minimum content height (header + pure colors + two
// textures + padding) so shrinking the typography card cannot clip the
// bottom texture row. 280 leaves a small safety margin inside the embedded
// sheet's rounded card.
export const READER_STYLE_BACKGROUND_HEIGHT = 280;
export const READER_STYLE_FONT_HEIGHT = 412;
// N129: the custom background editor now mirrors the highlight color wheel
// (back/save header, shared HSV picker and a live reader-style preview). Use
// the same expanded height as custom typography so header + preview still fit
// at the largest supported reader font.
export const READER_STYLE_CUSTOM_BACKGROUND_HEIGHT = 426;
// N150: "阅读工具" only has a header and two buttons; 248 left ~108vp of
// unused space. 176 still gives the three 44vp hit targets and gaps room.
export const READER_MORE_PANEL_HEIGHT = 164;

// N147: typography, reading-tools and the other reader sheets float as rounded
// cards like the bottom control bar instead of hugging the screen edges. The
// embedded sheet keeps a strip of the dimmed page visible on every side; the
// panel heights above stay the inner card heights, so the bindings add the
// top/bottom chrome and the card keeps its previous content height and anchor.
// Side = 10 plus the style grid's 12vp gutter leaves 276vp on a 320vp phone.
// 60vp common action columns and four independent 44vp swatches fit the base grid.
export const READER_FLOATING_SHEET_SIDE = 10;
export const READER_FLOATING_SHEET_TOP = 8;
export const READER_FLOATING_SHEET_BOTTOM = 12;
export const READER_FLOATING_SHEET_RADIUS = 20;
export const READER_FLOATING_SHEET_CHROME = READER_FLOATING_SHEET_TOP + READER_FLOATING_SHEET_BOTTOM;
// R3 14:22: directory only, leave the bottom/side insets unchanged.
export const READER_DIRECTORY_HEIGHT_PERCENT: string = '92%';

// N46: icon-only toolbar actions keep a 52vp-tall hit target; their width is
// one quarter of the 92% wide bar, comfortably above the 44vp minimum.
export const READER_FOOTER_ACTION_HEIGHT = 52;
// R3 14:21: trim only the bottom card's vertical whitespace, not touch rows.
export const READER_FOOTER_ROW_GAP = 1;
export const READER_FOOTER_PAD_TOP = 4;
export const READER_FOOTER_PAD_BOTTOM = 4;
// R3 14:55: independent progress and function cards share one stable slot.
export const READER_FOOTER_CARD_PAD = 1;
export const READER_FOOTER_CARD_GAP = 4;
export const READER_FOOTER_BOTTOM_INSET = 4;
// One stable backdrop across all four custom reader panels (20% black).
export const READER_PRIMARY_PANEL_SCRIM: string = '#33000000';
export type ReaderPrimaryPanel = 'none' | 'directory' | 'style' | 'listening' | 'more';
export function readerFooterCardHeight(rowHeight: number): number { return rowHeight + 2 * READER_FOOTER_CARD_PAD; }
export function readerFooterPanelBottom(): number { return READER_FOOTER_BOTTOM_INSET + readerFooterCardHeight(READER_FOOTER_ACTION_HEIGHT) + READER_FOOTER_CARD_GAP; }

export function readerStylePanelHeight(section: number): number {
  if (section === 1) { return READER_STYLE_CUSTOM_HEIGHT; }
  if (section === 2) { return READER_STYLE_BACKGROUND_HEIGHT; }
  if (section === 3) { return READER_STYLE_FONT_HEIGHT; }
  if (section === 4) { return READER_STYLE_CUSTOM_BACKGROUND_HEIGHT; }
  return READER_STYLE_BASE_HEIGHT;
}
