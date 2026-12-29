export const READING_BACKUP_MAX_BYTES: number = 32 * 1024 * 1024;
export const READING_BACKUP_MAX_BOOKS: number = 10000;
export const READING_BACKUP_MAX_ANNOTATIONS: number = 100000;
export const READING_BACKUP_FORMAT: string = 'yueting-reading-backup';
export class BackupMark {
  id: string = ''; chapter: number = 0; paragraph: number = 0; character: number = 0; quote: string = '';
}
export class BackupNote extends BackupMark { text: string = ''; }
export class BackupProgress {
  chapter: number = 0; paragraph: number = 0; character: number = 0; lastRead: number = 0; readMs: number = 0; progressBp: number = 0;
}
export class BackupBook extends BackupProgress {
  id: string = ''; parserVersion: number = 0; marks: BackupMark[] = []; notes: BackupNote[] = [];
}
export class ReadingBackup {
  format: string = READING_BACKUP_FORMAT;
  version: number = 1;
  createdAt: number = 0;
  books: BackupBook[] = [];
  settings?: BackupPortableSettings;
}
export class BackupSummary {
  books: number = 0; matched: number = 0; skipped: number = 0; incompatible: number = 0;
  marks: number = 0; notes: number = 0; addedMarks: number = 0; addedNotes: number = 0; restoredProgress: number = 0;
  skippedMarks: number = 0; skippedNotes: number = 0;
  pendingBooks: number = 0; pendingMarks: number = 0; pendingNotes: number = 0;
}
export interface BackupAnnotations { marks: BackupMark[]; notes: BackupNote[]; }

/** Nonsecret, portable values only; never include account, source paths,
 * API endpoints/keys, consent, downloaded fonts, or background image files. */
export class BackupPortableSettings {
  shelfType: string = 'classic';
  mixAudio: boolean = false;
  volumePages: boolean = false;
  screenTimeout: number = 120;
  animation: string = 'none';
  fontSize: number = 22;
  letterSpacing: number = 0;
  lineSpacing: number = 10;
  paragraphSpacing: number = 14;
  horizontalMargin: number = 24;
  verticalMargin: number = 12;
  headerMargin: number = 16;
  footerMargin: number = 16;
  hideReadingStatusBar: boolean = true;
  traditional: boolean = false;
}
function portableNumeric(value: number, min: number, max: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < min || value > max) { throw invalid(); }
  return value;
}
function portableBoolean(value: boolean): boolean {
  if (typeof value !== 'boolean') { throw invalid(); } return value;
}
export function parseBackupPortableSettings(raw: BackupPortableSettings): BackupPortableSettings {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) { throw invalid(); }
  const out = new BackupPortableSettings();
  if (['classic','list','simple','compact'].indexOf(raw.shelfType) < 0 ||
      [60,120,300,600,0].indexOf(raw.screenTimeout) < 0 ||
      ['cover','curl','slide','fade','scroll','none'].indexOf(raw.animation) < 0) { throw invalid(); }
  out.shelfType = raw.shelfType; out.screenTimeout = raw.screenTimeout; out.animation = raw.animation;
  out.mixAudio = portableBoolean(raw.mixAudio); out.volumePages = portableBoolean(raw.volumePages);
  out.hideReadingStatusBar = portableBoolean(raw.hideReadingStatusBar); out.traditional = portableBoolean(raw.traditional);
  out.fontSize = portableNumeric(raw.fontSize, 14, 40); out.letterSpacing = portableNumeric(raw.letterSpacing, 0, 8);
  out.lineSpacing = portableNumeric(raw.lineSpacing, 0, 32); out.paragraphSpacing = portableNumeric(raw.paragraphSpacing, 0, 40);
  out.horizontalMargin = portableNumeric(raw.horizontalMargin, 8, 64); out.verticalMargin = portableNumeric(raw.verticalMargin, 0, 60);
  out.headerMargin = portableNumeric(raw.headerMargin, 0, 60); out.footerMargin = portableNumeric(raw.footerMargin, 0, 60);
  return out;
}
function invalid(): Error { return new Error('Invalid or incompatible reading backup'); }
function boundedNumber(value: number, maximum: number): number {
  if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < 0 || value > maximum) { throw invalid(); }
  return value;
}
function boundedText(value: string, maximum: number): string {
  if (typeof value !== 'string' || value.length > maximum) { throw invalid(); } return value;
}
export function validBackupBookId(value: string): boolean {
  return typeof value === 'string' && /^[a-f0-9]{64}$/.test(value);
}
function markFrom(raw: BackupMark, bookId: string): BackupMark {
  if (!raw || typeof raw !== 'object') { throw invalid(); }
  const m = new BackupMark();
  m.id = boundedText(raw.id, 160);
  if (!m.id.startsWith(bookId + ':') || !/^[a-f0-9]{64}:[a-zA-Z0-9:_-]+$/.test(m.id)) { throw invalid(); }
  m.chapter = boundedNumber(raw.chapter, 1000000); m.paragraph = boundedNumber(raw.paragraph, 100000000);
  m.character = boundedNumber(raw.character, 100000000); m.quote = boundedText(raw.quote, 200);
  return m;
}
function noteFrom(raw: BackupNote, bookId: string): BackupNote {
  const mark = markFrom(raw, bookId); const note = new BackupNote();
  note.id = mark.id; note.chapter = mark.chapter; note.paragraph = mark.paragraph; note.character = mark.character; note.quote = mark.quote;
  note.text = boundedText(raw.text, 4000); return note;
}
/** Fresh allowlisted objects only: no source paths, book bytes, keys, endpoints or preferences. */
export function parseReadingBackup(text: string): ReadingBackup {
  if (typeof text !== 'string' || !text.length || text.length > READING_BACKUP_MAX_BYTES) { throw invalid(); }
  const raw = JSON.parse(text) as ReadingBackup;
  if (!raw || raw.format !== READING_BACKUP_FORMAT || raw.version !== 1 || !Array.isArray(raw.books) ||
      raw.books.length > READING_BACKUP_MAX_BOOKS) { throw invalid(); }
  const result = new ReadingBackup(); result.createdAt = boundedNumber(raw.createdAt, 8640000000000000);
  if (raw.settings !== undefined) { result.settings = parseBackupPortableSettings(raw.settings); }
  const ids = new Set<string>(); let count = 0; let totalReadingMs = 0;
  for (const row of raw.books) {
    if (!row || !validBackupBookId(row.id) || ids.has(row.id) || !Array.isArray(row.marks) || !Array.isArray(row.notes)) { throw invalid(); }
    ids.add(row.id); count += row.marks.length + row.notes.length;
    if (count > READING_BACKUP_MAX_ANNOTATIONS) { throw invalid(); }
    const b = new BackupBook(); b.id = row.id; b.parserVersion = boundedNumber(row.parserVersion, 1000000);
    b.chapter = boundedNumber(row.chapter, 1000000); b.paragraph = boundedNumber(row.paragraph, 100000000);
    b.character = boundedNumber(row.character, 100000000); b.lastRead = boundedNumber(row.lastRead, 8640000000000000);
    b.readMs = boundedNumber(row.readMs, 3155760000000); b.progressBp = boundedNumber(row.progressBp, 10000);
    totalReadingMs += b.readMs; if (!Number.isSafeInteger(totalReadingMs)) { throw invalid(); }
    const marks = new Set<string>(); const notes = new Set<string>();
    for (const item of row.marks) { const m = markFrom(item, b.id); if (marks.has(m.id)) { throw invalid(); } marks.add(m.id); b.marks.push(m); }
    for (const item of row.notes) { const n = noteFrom(item, b.id); if (notes.has(n.id)) { throw invalid(); } notes.add(n.id); b.notes.push(n); }
    result.books.push(b);
  }
  return result;
}
/** Existing local position and reading time always win; no summing across reimports. */
export function mergeBackupProgress(local: BackupProgress, incoming: BackupProgress): BackupProgress {
  const out = new BackupProgress();
  const hasPosition = local.lastRead > 0 || local.chapter > 0 || local.paragraph > 0 || local.character > 0 || local.progressBp > 0;
  out.chapter = hasPosition ? local.chapter : incoming.chapter; out.paragraph = hasPosition ? local.paragraph : incoming.paragraph;
  out.character = hasPosition ? local.character : incoming.character; out.lastRead = hasPosition ? local.lastRead : incoming.lastRead;
  out.progressBp = hasPosition ? local.progressBp : incoming.progressBp; out.readMs = local.readMs > 0 ? local.readMs : incoming.readMs;
  return out;
}
export function backupProgressChanged(local: BackupProgress, next: BackupProgress): boolean {
  return local.chapter !== next.chapter || local.paragraph !== next.paragraph || local.character !== next.character ||
    local.lastRead !== next.lastRead || local.progressBp !== next.progressBp || local.readMs !== next.readMs;
}
function markKey(m: BackupMark): string { return JSON.stringify([m.chapter,m.paragraph,m.character]); }
function noteKey(m: BackupNote): string { return JSON.stringify([m.chapter,m.paragraph,m.character,m.quote,m.text]); }
export function planBackupAnnotations(incoming: BackupBook, localMarks: BackupMark[], localNotes: BackupNote[]): BackupAnnotations {
  const out: BackupAnnotations = { marks: [], notes: [] };
  const markIds = new Set<string>(localMarks.map((m: BackupMark): string => m.id));
  const noteIds = new Set<string>(localNotes.map((n: BackupNote): string => n.id));
  const markKeys = new Set<string>(localMarks.map(markKey)); const noteKeys = new Set<string>(localNotes.map(noteKey));
  for (const item of incoming.marks) { const key = markKey(item); if (markIds.has(item.id) || markKeys.has(key)) { continue; }
    markIds.add(item.id); markKeys.add(key); out.marks.push(item); }
  for (const item of incoming.notes) { const key = noteKey(item); if (noteIds.has(item.id) || noteKeys.has(key)) { continue; }
    noteIds.add(item.id); noteKeys.add(key); out.notes.push(item); }
  return out;
}

/** WebDAV upload preserves remote-only records. Local edits win only for
 * matching IDs/anchors; incompatible parser versions refuse the write. */
export function mergeWebDavUpload(local: ReadingBackup, remote: ReadingBackup): ReadingBackup {
  const a = parseReadingBackup(JSON.stringify(local)); const b = parseReadingBackup(JSON.stringify(remote));
  const result = new ReadingBackup(); result.createdAt = Math.max(a.createdAt, b.createdAt);
  const remoteBooks = new Map<string, BackupBook>();
  for (const item of b.books) { remoteBooks.set(item.id, item); }
  for (const item of a.books) {
    const other = remoteBooks.get(item.id);
    if (!other) { result.books.push(item); continue; }
    if (other.parserVersion !== item.parserVersion) {
      throw new Error('Incompatible parser versions: preserve remote archive and resolve before uploading');
    }
    remoteBooks.delete(item.id);
    const localHasPosition = item.lastRead > 0 || item.chapter > 0 || item.paragraph > 0 || item.character > 0 || item.progressBp > 0;
    const remoteHasPosition = other.lastRead > 0 || other.chapter > 0 || other.paragraph > 0 || other.character > 0 || other.progressBp > 0;
    const latest = remoteHasPosition && (!localHasPosition || other.lastRead > item.lastRead) ? other : item;
    const merged = new BackupBook(); merged.id = item.id; merged.parserVersion = item.parserVersion;
    merged.chapter = latest.chapter; merged.paragraph = latest.paragraph; merged.character = latest.character;
    merged.lastRead = latest.lastRead; merged.progressBp = latest.progressBp; merged.readMs = Math.max(item.readMs, other.readMs);
    const extra = planBackupAnnotations(other, item.marks, item.notes);
    merged.marks = item.marks.concat(extra.marks); merged.notes = item.notes.concat(extra.notes);
    result.books.push(merged);
  }
  for (const item of b.books) { if (remoteBooks.has(item.id)) { result.books.push(item); } }
  if (a.settings) { result.settings = a.settings; } else if (b.settings) { result.settings = b.settings; }
  return parseReadingBackup(JSON.stringify(result));
}
