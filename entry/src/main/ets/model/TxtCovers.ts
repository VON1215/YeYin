// N79: light, low-saturation default cover series for coverless TXT books.
// Only a TXT file without a real embedded/extracted cover and without a folder
// URI is eligible.  EPUB covers, folder previews and custom covers stay on
// their existing paths.

export class TxtCoverTone {
  key: string = '';
  name: string = '';
  asset: string = '';
  background: string = '';
  ink: string = '';

  constructor(key: string, name: string, asset: string, background: string, ink: string) {
    this.key = key;
    this.name = name;
    this.asset = asset;
    this.background = background;
    this.ink = ink;
  }
}

// Order is part of the assignment contract: keep existing tones at the same
// index if a fourth cover is ever added; append new tones instead.
export const TXT_COVER_TONES: TxtCoverTone[] = [
  new TxtCoverTone('moss', '苔笺', 'book_txt_moss_v1.jpg', '#D6E2D1', '#304438'),
  new TxtCoverTone('oat', '米笺', 'book_txt_oat_v1.jpg', '#EDE2CC', '#473D31'),
  new TxtCoverTone('mist', '雾笺', 'book_txt_mist_v1.jpg', '#D7E3E4', '#30464C')
];

export const TXT_COVER_HASH_PREFIX: string = 'jianye-txt-cover-v1:';

// Eligible books are exactly TXT files that have no real cover and do not
// represent a folder.  Keeping this decision in a pure helper makes the
// "do not repaint EPUB/folder/custom-cover books" rule testable.
export function isDefaultTxtCover(format: string, cover: string, folderUri: string): boolean {
  return format === 'txt' && !cover && !folderUri;
}

// Book id is the primary seed so the same book keeps its tone across shelf,
// recent stack, reader records and restarts even when two books share a title.
// Title is the fallback for old/minimal Book objects that have no id yet.
export function txtCoverSeed(title: string, id: string): string {
  const normalizedId = (id || '').trim();
  if (normalizedId.length > 0) { return normalizedId; }
  return (title || '').trim();
}

// Stable, versioned, deterministic 32-bit DJB2-style hash.  No Math.random,
// Date.now, array index or persisted counter is involved.
export function txtCoverToneIndex(title: string, id: string): number {
  const seed = txtCoverSeed(title, id);
  if (!seed) { return 0; }
  const input = TXT_COVER_HASH_PREFIX + seed;
  let hash = 5381;
  for (let index = 0; index < input.length; index++) {
    hash = ((hash * 33) ^ input.charCodeAt(index)) >>> 0;
  }
  return hash % TXT_COVER_TONES.length;
}

export function txtCoverTone(title: string, id: string): TxtCoverTone {
  return TXT_COVER_TONES[txtCoverToneIndex(title, id)];
}

// Short label used by future diagnostics/tests without exposing asset paths
// to the UI.  The current cover UI reads key/background/ink directly.
export function txtCoverKey(title: string, id: string): string {
  return txtCoverTone(title, id).key;
}

// The older palette/hash is retained above only as a historical helper. The
// revised product cover uses one original, neutral-grain blue paper artwork.
export class TxtCoverStyle {
  asset: string = 'book_txt_blue_paper_v2.png';
  background: string = '#477DAD';
  ink: string = '#FFFFFF';
  markerInk: string = '#E0EAF3';
  ruleInk: string = '#C0D7E9';
}
export function txtCoverStyle(): TxtCoverStyle {
  return new TxtCoverStyle();
}

// All title coordinates are percentages of each cover. Full-size titles use
// a single fixed fp size regardless of length; a thumbnail has one smaller
// fixed size. Both use the same two-line limit and a common top anchor.
export class TxtCoverTitleLayout {
  top: number = 26;
  left: number = 14;
  right: number = 14;
  fontSize: number = 10;
  lineHeight: number = 13;
  maxLines: number = 2;
  markerTop: number = 83;
  markerLeft: number = 29;
  markerWidth: number = 42;
  markerFontSize: number = 7;
  markerHeight: number = 10;
  markerGap: number = 2;
  flourishFontSize: number = 7;
}
export function txtCoverTitleLayout(preview: boolean): TxtCoverTitleLayout {
  const layout = new TxtCoverTitleLayout();
  if (preview) {
    layout.fontSize = 5.5;
    layout.lineHeight = 7;
    layout.markerFontSize = 4.5;
    layout.markerHeight = 6;
    layout.markerGap = 1;
    layout.flourishFontSize = 4.5;
  }
  return layout;
}
