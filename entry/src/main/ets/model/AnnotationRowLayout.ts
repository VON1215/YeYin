// Both annotation surfaces retain 44vp hit regions. Reclaim only unused
// spacing between that region and the weighted quote/note column.
export const ANNOTATION_ACTION_GAP: number = 2;
export const ANNOTATION_ROW_TRAILING: number = 2;
// Records sheet content previously reserved an additional 12vp at right.
export const ANNOTATION_RECORD_SHEET_TRAILING: number = 4;
// Header and empty state keep the original symmetric position.
export const ANNOTATION_RECORD_HEADER_COMPENSATION: number = 12 - ANNOTATION_RECORD_SHEET_TRAILING;
