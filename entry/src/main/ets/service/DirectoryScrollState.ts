/** In-memory reading-session viewport, never a replacement for a reading anchor. */
export class DirectoryScrollPosition {
  bookId: string = '';
  rowId: string = '';
  index: number = -1;
  offset: number = 0;
}
// Restore the stable source row after edits/collapses; if removed, land near the old index.
export function directoryPositionIndex(saved: DirectoryScrollPosition, ids: string[], fallback: number): number {
  if (!ids.length) { return 0; }
  if (saved.index < 0) { return Math.max(0, Math.min(ids.length - 1, fallback)); }
  const match = ids.indexOf(saved.rowId);
  return match >= 0 ? match : Math.max(0, Math.min(ids.length - 1, saved.index));
}
