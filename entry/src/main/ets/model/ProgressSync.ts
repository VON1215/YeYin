export const PROGRESS_SYNC_FORMAT: string = 'yueting-reading-progress-sync';
export const PROGRESS_SYNC_MAX_BYTES: number = 4 * 1024 * 1024;
export const PROGRESS_SYNC_MAX_RECORDS: number = 10000;
const MAX_CLOCK_SKEW_MS: number = 7 * 24 * 60 * 60 * 1000;
const ARCHIVE_KEYS: string[] = ['format', 'version', 'records'];
const RECORD_KEYS: string[] = ['id', 'parserVersion', 'chapter', 'paragraph', 'character', 'lastRead', 'readMs', 'progressBp'];

export class ProgressSyncRecord {
  id: string = '';
  parserVersion: number = 0;
  chapter: number = 0;
  paragraph: number = 0;
  character: number = 0;
  lastRead: number = 0;
  readMs: number = 0;
  progressBp: number = 0;
}
export class ProgressSyncArchive {
  format: string = PROGRESS_SYNC_FORMAT;
  version: number = 1;
  records: ProgressSyncRecord[] = [];
}
function invalid(): Error { return new Error('Invalid reading progress sync archive'); }
function bounded(value: number, maximum: number): number {
  if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < 0 || value > maximum) { throw invalid(); }
  return value;
}
function exactKeys(value: Object, expected: string[]): boolean {
  const keys: string[] = Object.keys(value);
  return keys.length === expected.length && keys.every((key: string): boolean => expected.includes(key));
}
export function progressSyncIdValid(id: string): boolean { return typeof id === 'string' && /^[a-f0-9]{64}$/.test(id); }
export function progressSyncRecordKey(record: ProgressSyncRecord): string { return record.id + ':' + record.parserVersion; }
export function validateProgressSyncRecord(raw: ProgressSyncRecord): ProgressSyncRecord {
  if (!raw || typeof raw !== 'object' || !exactKeys(raw, RECORD_KEYS) || !progressSyncIdValid(raw.id)) { throw invalid(); }
  const r = new ProgressSyncRecord();
  r.id = raw.id; r.parserVersion = bounded(raw.parserVersion, 1000000);
  r.chapter = bounded(raw.chapter, 1000000); r.paragraph = bounded(raw.paragraph, 100000000);
  r.character = bounded(raw.character, 100000000);
  // A far-future timestamp could otherwise prevent valid new progress forever.
  r.lastRead = bounded(raw.lastRead, Date.now() + MAX_CLOCK_SKEW_MS);
  r.readMs = bounded(raw.readMs, 3155760000000); r.progressBp = bounded(raw.progressBp, 10000);
  return r;
}
/** Strict dedicated schema. Manual backup and arbitrary fields are NOT accepted. */
export function parseProgressSync(text: string): ProgressSyncArchive {
  if (typeof text !== 'string' || !text.length || text.length > PROGRESS_SYNC_MAX_BYTES) { throw invalid(); }
  const raw = JSON.parse(text) as ProgressSyncArchive;
  if (!raw || typeof raw !== 'object' || !exactKeys(raw, ARCHIVE_KEYS) || raw.format !== PROGRESS_SYNC_FORMAT ||
      raw.version !== 1 || !Array.isArray(raw.records) || raw.records.length > PROGRESS_SYNC_MAX_RECORDS) { throw invalid(); }
  const out = new ProgressSyncArchive(); const keys = new Set<string>();
  for (const value of raw.records) {
    const r = validateProgressSyncRecord(value); const key = progressSyncRecordKey(r);
    if (keys.has(key)) { throw invalid(); }
    keys.add(key); out.records.push(r);
  }
  out.records.sort(compareRecords); return out;
}
function compareRecords(a: ProgressSyncRecord, b: ProgressSyncRecord): number {
  if (a.id !== b.id) { return a.id < b.id ? -1 : 1; }
  return a.parserVersion - b.parserVersion;
}
function laterAnchor(a: ProgressSyncRecord, b: ProgressSyncRecord): ProgressSyncRecord {
  if (a.lastRead !== b.lastRead) { return a.lastRead > b.lastRead ? a : b; }
  // Equal timestamps from two devices: one stable, commutative tie order.
  if (a.progressBp !== b.progressBp) { return a.progressBp > b.progressBp ? a : b; }
  if (a.chapter !== b.chapter) { return a.chapter > b.chapter ? a : b; }
  if (a.paragraph !== b.paragraph) { return a.paragraph > b.paragraph ? a : b; }
  return a.character >= b.character ? a : b;
}
export function mergeProgressRecord(a: ProgressSyncRecord, b: ProgressSyncRecord): ProgressSyncRecord {
  if (progressSyncRecordKey(a) !== progressSyncRecordKey(b)) { throw invalid(); }
  const chosen = laterAnchor(a, b); const out = new ProgressSyncRecord();
  out.id = chosen.id; out.parserVersion = chosen.parserVersion;
  out.chapter = chosen.chapter; out.paragraph = chosen.paragraph; out.character = chosen.character;
  out.lastRead = chosen.lastRead; out.progressBp = chosen.progressBp;
  out.readMs = Math.max(a.readMs, b.readMs); // never sum device time
  return out;
}
export function progressSyncRecordChanged(a: ProgressSyncRecord, b: ProgressSyncRecord): boolean {
  return a.chapter !== b.chapter || a.paragraph !== b.paragraph || a.character !== b.character ||
    a.lastRead !== b.lastRead || a.readMs !== b.readMs || a.progressBp !== b.progressBp;
}
/** Union by content hash + parser revision. Keep unmatched versions in shared
 * file so an older device never erases another device's incompatible record. */
export function mergeProgressSync(local: ProgressSyncArchive, remote: ProgressSyncArchive): ProgressSyncArchive {
  const a = parseProgressSync(JSON.stringify(local)); const b = parseProgressSync(JSON.stringify(remote));
  const byKey = new Map<string, ProgressSyncRecord>();
  for (const r of a.records) { byKey.set(progressSyncRecordKey(r), r); }
  for (const r of b.records) {
    const key = progressSyncRecordKey(r); const present = byKey.get(key);
    byKey.set(key, present ? mergeProgressRecord(present, r) : r);
  }
  if (byKey.size > PROGRESS_SYNC_MAX_RECORDS) { throw invalid(); }
  const out = new ProgressSyncArchive(); byKey.forEach((r: ProgressSyncRecord): void => { out.records.push(r); });
  out.records.sort(compareRecords);
  return parseProgressSync(JSON.stringify(out));
}
