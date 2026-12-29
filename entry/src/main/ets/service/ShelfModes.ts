// Shelf presentation modes and their shared, testable rules.
// Pure TypeScript (no HarmonyOS imports) so the layout contract can be checked under Node.

export type ShelfMode = 'classic' | 'list' | 'simple' | 'compact';

export interface ShelfModeInfo {
  id: ShelfMode;
  label: string;
  hint: string;
  columns: number;
  showsRecent: boolean;
  showsAuthor: boolean;
  showsProgress: boolean;
}

export const DEFAULT_SHELF_MODE: ShelfMode = 'classic';

export const SHELF_MODES: ShelfModeInfo[] = [
  { id: 'classic', label: '经典', hint: '最近书架 · 三列封面', columns: 3, showsRecent: true, showsAuthor: false, showsProgress: false },
  { id: 'list', label: '列表', hint: '左封面右信息 · 显示作者', columns: 1, showsRecent: false, showsAuthor: true, showsProgress: true },
  { id: 'simple', label: '简约', hint: '三列封面 · 仅书名', columns: 3, showsRecent: false, showsAuthor: false, showsProgress: false },
  { id: 'compact', label: '紧凑', hint: '四列小封面 · 一屏更多', columns: 4, showsRecent: false, showsAuthor: false, showsProgress: false }
];

// Accepts the two legacy preferences (grid / large) as aliases for the new classic mode.
export function normalizeShelfMode(value: string): ShelfMode {
  if (value === 'list' || value === 'simple' || value === 'compact' || value === 'classic') { return value; }
  return DEFAULT_SHELF_MODE;
}

export function shelfModeInfo(value: string): ShelfModeInfo {
  const id: ShelfMode = normalizeShelfMode(value);
  for (let i = 0; i < SHELF_MODES.length; i++) {
    if (SHELF_MODES[i].id === id) { return SHELF_MODES[i]; }
  }
  return SHELF_MODES[0];
}

export function shelfModeLabel(value: string): string {
  return shelfModeInfo(value).label;
}

export function shelfModeHint(value: string): string {
  return shelfModeInfo(value).hint;
}

export function shelfModeShowsRecent(value: string): boolean {
  return shelfModeInfo(value).showsRecent;
}

export function shelfModeShowsAuthor(value: string): boolean {
  return shelfModeInfo(value).showsAuthor;
}

export function shelfModeShowsProgress(value: string): boolean {
  return shelfModeInfo(value).showsProgress;
}

export function shelfModeUsesList(value: string): boolean {
  return normalizeShelfMode(value) === 'list';
}

export function shelfGridColumns(value: string): string {
  const columns: number = shelfModeInfo(value).columns;
  if (columns === 4) { return '1fr 1fr 1fr 1fr'; }
  if (columns === 3) { return '1fr 1fr 1fr'; }
  return '1fr';
}

// User's phone-portrait reference: three covers (~24% of width each),
// two ~9% gaps, and ~5.4% outside margins. Keep four-column mode unchanged.
function shelfViewport(viewport: number): number {
  return Number.isFinite(viewport) && viewport > 0 ? viewport : 360;
}
export function shelfGridGap(value: string, viewport: number = 360): number {
  const mode = normalizeShelfMode(value);
  if (mode === 'compact') { return 14; }
  if (mode === 'list') { return 24; }
  return Math.round(shelfViewport(viewport) * 0.09);
}
export function shelfGridRowGap(value: string, viewport: number = 360, classicRoot: boolean = false, folderPage: boolean = false): number {
  const mode = normalizeShelfMode(value);
  if (mode === 'compact' || mode === 'list') { return 16; }
  // Match the reference breathing room below a one-line title while keeping
  // a fixed two-line frame (all next-row cover baselines stay aligned).
  if ((classicRoot || folderPage) && mode === 'classic') {
    // Reference 951px wide: adjacent cover top positions 692 and 1198.
    const width: number = shelfViewport(viewport);
    const cover: number = Math.max(0, (width - 2 * shelfGridGutter(mode, width) - 2 * shelfGridGap(mode, width)) / 3);
    return Math.max(folderPage ? 10 : 16, Math.min(folderPage ? 44 : 36, Math.round(width * (1198 - 692) / 951 - cover / shelfGridCoverAspect(mode, folderPage) -
      shelfGridTitleGap(mode, folderPage) - shelfTitleFrameHeight(mode, true))));
  }
  return Math.max(20, Math.min(30, Math.round(shelfViewport(viewport) * 0.07)));
}
export function shelfGridGutter(value: string, viewport: number = 360): number {
  const mode = normalizeShelfMode(value);
  if (mode === 'compact') { return 20; }
  if (mode === 'list') { return 24; }
  return Math.round(shelfViewport(viewport) * 0.054);
}

export function shelfGridCoverAspect(value: string, folderPage: boolean = false): number {
  return folderPage && normalizeShelfMode(value) === 'classic' ? 0.679 : 0.69;
}

export function shelfGridTitleGap(value: string, folderPage: boolean = false): number {
  // Small, consistent gap between a cover and its title block.
  if (folderPage && normalizeShelfMode(value) === 'classic') { return 10; }
  return normalizeShelfMode(value) === 'compact' ? 6 : 8;
}

export function shelfTitleLineHeight(value: string, classicRoot: boolean = false): number {
  if (classicRoot && normalizeShelfMode(value) === 'classic') { return 18; }
  return normalizeShelfMode(value) === 'compact' ? 17 : 20;
}

export function shelfTitleFontSize(value: string): number {
  return normalizeShelfMode(value) === 'compact' ? 12 : 14;
}

export function shelfTitleFrameHeight(value: string, classicRoot: boolean = false): number {
  if (classicRoot && normalizeShelfMode(value) === 'classic') { return 36; }
  return normalizeShelfMode(value) === 'compact' ? 34 : 40;
}
