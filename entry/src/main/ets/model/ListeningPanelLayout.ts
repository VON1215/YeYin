// N73-C: the listening sheet keeps a scrollable list, while the custom
// highlight color editor uses a shorter card. N84 trims that card again after
// m10082 reported the color wheel sheet was still too large. Keep the geometry
// pure so Node tests and the device script can lock the same measurements.
// N150 (m20700): the list card was 90% of the sheet, so a few role cards left a
// huge blank while four roles still scrolled. It is a fixed 420vp inner card
// now: at 740vp the Reader sheet (card + N147 20vp chrome) starts at 300vp
// (40.5% from the top; the inner card at 308vp = 41.6%), and Player's 420vp
// sheet starts at 320vp (43.2%). The colour editor keeps its 480vp card.
export const LISTENING_PANEL_HEIGHT = 420;
export const LISTENING_COLOR_PANEL_HEIGHT = 480;
export const LISTENING_GUTTER = 16;
export const LISTENING_HIGHLIGHT_SWATCH = 44;
// R2-04 (N101): the visible dots shrink while their 44vp wrappers keep the
// previous touch target and horizontal rhythm.
// N128: the four preset dots and the custom rainbow dot share one 30vp visual
// diameter; the custom core is 14vp so its colour remains legible inside it.
export const LISTENING_HIGHLIGHT_DOT = 30;
export const LISTENING_HIGHLIGHT_CUSTOM_DOT = 30;
export const LISTENING_HIGHLIGHT_CUSTOM_CORE = 14;
export const LISTENING_HIGHLIGHT_GAP = 8;
// Compact two-row highlight card: outer vertical insets and label-to-swatch
// gap only. The 44vp touch wrappers and visible circle sizes do not change.
export const LISTENING_HIGHLIGHT_CARD_ROW_GAP = 2;
export const LISTENING_HIGHLIGHT_CARD_VERTICAL_PADDING = 3;
// Kept for the historical N73-C/N84 geometry tests. The R2 picker is a
// rectangle + vertical bar (see HsvColorLayout.ts), not a circular wheel.
export const COLOR_WHEEL_OUTER_SIZE = 204;
export const COLOR_WHEEL_INNER_SIZE = 186;
export const COLOR_WHEEL_RADIUS = COLOR_WHEEL_INNER_SIZE / 2;
export const COLOR_WHEEL_CENTER = COLOR_WHEEL_OUTER_SIZE / 2;
export const COLOR_WHEEL_THUMB_SIZE = 18;
export const COLOR_WHEEL_PADDING = 8;
export const COLOR_WHEEL_GAP = 8;
export const VOICE_MANAGER_GUTTER = 20;
export const VOICE_CARD_INSET = 6;
export const VOICE_HANDLE_WIDTH = 44;
export const VOICE_ACTION_WIDTH = 44;
export const VOICE_ACTION_GAP = 2;
export const VOICE_TEXT_INSET = 10;

// N150: fixed vertical chrome of the compact list card, in vp. ListeningPanel's
// listView drops a 4vp top / 12vp bottom root inset and a 56vp panelHeader
// around a Scroll with a 4vp top margin; the layoutWeight(1) Scroll gets the
// rest: 420 - 4 - 12 - 56 - 4 = 344vp for the highlight card, status line,
// role cards, explanation and manage button.
export const LISTENING_HEADER_HEIGHT = 56;
export const LISTENING_LIST_TOP_INSET = 4;
export const LISTENING_LIST_BOTTOM_INSET = 12;
export const LISTENING_SCROLL_TOP_MARGIN = 4;

export function listeningListViewportHeight(): number {
  return LISTENING_PANEL_HEIGHT - LISTENING_HEADER_HEIGHT - LISTENING_LIST_TOP_INSET
    - LISTENING_LIST_BOTTOM_INSET - LISTENING_SCROLL_TOP_MARGIN;
}

export function listeningPanelHeight(colorOpen: boolean, chrome: number = 0): number {
  // N147: the floating sheet is transparent with an inset rounded card. The
  // compact colour editor adds the card's vertical chrome so its inner
  // highlightColorSheet keeps its LISTENING_COLOR_PANEL_HEIGHT (480vp).
  // N150: the list card adds the same chrome around its smaller 420vp card.
  return (colorOpen ? LISTENING_COLOR_PANEL_HEIGHT : LISTENING_PANEL_HEIGHT) + chrome;
}

// N150: fraction of the screen above the list sheet's top edge. Reader passes
// READER_FLOATING_SHEET_CHROME (N147); Player embeds the card directly.
export function listeningSheetTopRatio(screenHeightVp: number, chrome: number = 0): number {
  return (screenHeightVp - listeningPanelHeight(false, chrome)) / screenHeightVp;
}

// N73-C: the highlight row used to rely on 5 x 44vp plus a title sharing one
// 320vp phone line. The two-row card keeps four swatches plus the custom
// chooser on their own line; five 44vp targets plus four 8vp gaps must fit.
export function highlightSwatchRowWidth(): number {
  return 5 * LISTENING_HIGHLIGHT_SWATCH + 4 * LISTENING_HIGHLIGHT_GAP;
}

// N73-C: inside the N59 voice card the grip and the text column share the top
// row. Give the text column an explicit viewport budget so the old U-06
// "text column too narrow" regression is measurable at 320vp.
export function voiceCardTextWidth(viewportVp: number): number {
  return viewportVp - 2 * VOICE_MANAGER_GUTTER - 2 * VOICE_CARD_INSET - VOICE_HANDLE_WIDTH - VOICE_TEXT_INSET;
}

export function voiceActionRowWidth(): number {
  return 4 * VOICE_ACTION_WIDTH + 3 * VOICE_ACTION_GAP;
}
