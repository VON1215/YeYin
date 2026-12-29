export const READER_TOOLBAR_HEIGHT = 52;

// Reader chrome is a temporary overlay. It never reserves layout space and
// never changes the page header or body geometry: tapping the centre of the
// page only reveals controls above the existing reading page.
export function readerHeaderOpacity(): number {
  return 0.5;
}
