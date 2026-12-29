// Shared geometry and the one-time migration for reader header/footer spacing.
export const READER_EDGE_LAYOUT_REVISION: number = 2;
export const READER_EDGE_DEFAULT_MARGIN: number = 8;
export const READER_EDGE_MAX_MARGIN: number = 60;
// R1 placed the default 2vp against the device edge. R2 treats the margin
// as space between the compact edge text and the content viewport.
const READER_EDGE_R1_DEFAULT_MARGIN: number = 2;
export const READER_HEADER_BASE_HEIGHT: number = 22;
export const READER_FOOTER_BASE_HEIGHT: number = 18;

export class ReaderEdgePreferences {
  headerMargin: number = READER_EDGE_DEFAULT_MARGIN;
  footerMargin: number = READER_EDGE_DEFAULT_MARGIN;
  revision: number = READER_EDGE_LAYOUT_REVISION;
  needsSave: boolean = false;
}

function edgeMargin(value: number | null): number {
  if (value === null || !Number.isFinite(value)) { return READER_EDGE_DEFAULT_MARGIN; }
  return Math.max(0, Math.min(READER_EDGE_MAX_MARGIN, value));
}

export function resolveReaderEdgePreferences(revisionValue: number, headerValue: number | null, footerValue: number | null): ReaderEdgePreferences {
  const result = new ReaderEdgePreferences();
  const current = Number.isFinite(revisionValue) && revisionValue >= READER_EDGE_LAYOUT_REVISION;
  result.revision = current ? Math.floor(revisionValue) : READER_EDGE_LAYOUT_REVISION;
  result.headerMargin = edgeMargin(headerValue);
  result.footerMargin = edgeMargin(footerValue);
  if (!current) {
    // R1 saved 2vp even if the user never changed the default. There is
    // no separate explicit-choice flag, so migrate this historical default.
    // Before R1, zero was also the default; a recorded R1 zero is deliberate.
    const beforeR1 = !Number.isFinite(revisionValue) || revisionValue < 1;
    if (headerValue === READER_EDGE_R1_DEFAULT_MARGIN || (beforeR1 && headerValue === 0)) {
      result.headerMargin = READER_EDGE_DEFAULT_MARGIN;
    }
    if (footerValue === READER_EDGE_R1_DEFAULT_MARGIN || (beforeR1 && footerValue === 0)) {
      result.footerMargin = READER_EDGE_DEFAULT_MARGIN;
    }
  }
  result.needsSave = !current || result.headerMargin !== headerValue || result.footerMargin !== footerValue || result.revision !== revisionValue;
  return result;
}
