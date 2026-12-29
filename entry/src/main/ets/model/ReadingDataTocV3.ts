import { ReadingDataRevision, validateReadingDataRevision, compareReadingDataRevision, readingDataBookIdValid,
  readingDataUtf8Bytes, READING_DATA_MAX_BOOKS } from './ReadingDataArchive';
import { EpubTocEntry } from './EpubToc';

export const TOC_DATA_V3_FORMAT: string = 'yueting-toc-data';
export const TOC_DATA_V3_VERSION: number = 3;
export const TOC_DATA_V3_MAX_BYTES: number = 8 * 1024 * 1024;
export const TOC_DATA_V3_MAX_RECORDS: number = READING_DATA_MAX_BOOKS;
export const TOC_DATA_V3_MAX_GROUPS: number = 10000;
export class TocDataV3Record {
  bookId: string = ''; parserVersion: number = 0; tocVersion: number = 0;
  collapsed: string[] = []; revision: ReadingDataRevision = new ReadingDataRevision();
}
export class TocDataV3Archive {
  format: string = TOC_DATA_V3_FORMAT; version: number = TOC_DATA_V3_VERSION; records: TocDataV3Record[] = [];
}
function invalid(): Error { return new Error('Invalid or incompatible TOC data V3'); }
function keys(raw: Object, required: string[]): void {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) { throw invalid(); }
  const actual = Object.keys(raw);
  if (actual.length !== required.length || !required.every((key: string): boolean => actual.includes(key))) { throw invalid(); }
}
function epoch(value: number): number {
  if (!Number.isSafeInteger(value) || value < 1 || value > 1000000) { throw invalid(); } return value;
}
export function tocDataV3Key(r: TocDataV3Record): string { return JSON.stringify([r.bookId,r.parserVersion,r.tocVersion]); }
export function tocDataV3Collapsed(values: string[]): string[] {
  if (!Array.isArray(values) || values.length > TOC_DATA_V3_MAX_GROUPS) { throw invalid(); }
  const seen = new Set<string>(); const out: string[] = [];
  for (const id of values) {
    if (typeof id !== 'string' || !/^toc_(0|[1-9][0-9]{0,5})$/.test(id) || seen.has(id)) { throw invalid(); }
    seen.add(id); out.push(id);
  }
  return out.sort((a: string,b: string): number => Number(a.substring(4))-Number(b.substring(4)));
}
export function tocDataV3Record(raw: TocDataV3Record): TocDataV3Record {
  keys(raw,['bookId','parserVersion','tocVersion','collapsed','revision']);
  if (!readingDataBookIdValid(raw.bookId)) { throw invalid(); }
  const r = new TocDataV3Record(); r.bookId = raw.bookId; r.parserVersion = epoch(raw.parserVersion); r.tocVersion = epoch(raw.tocVersion);
  r.collapsed = tocDataV3Collapsed(raw.collapsed); r.revision = validateReadingDataRevision(raw.revision); return r;
}
export function parseTocDataV3(rawText: string): TocDataV3Archive {
  if (!rawText || !readingDataUtf8Bytes(rawText,TOC_DATA_V3_MAX_BYTES)) { throw invalid(); }
  let raw: TocDataV3Archive; try { raw = JSON.parse(rawText) as TocDataV3Archive; } catch (_) { throw invalid(); }
  keys(raw,['format','version','records']);
  if (raw.format !== TOC_DATA_V3_FORMAT || raw.version !== TOC_DATA_V3_VERSION || !Array.isArray(raw.records) || raw.records.length > TOC_DATA_V3_MAX_RECORDS) { throw invalid(); }
  const out = new TocDataV3Archive(); const seen = new Set<string>();
  for (const item of raw.records) {
    const r = tocDataV3Record(item); const key = tocDataV3Key(r);
    if (seen.has(key)) { throw invalid(); } seen.add(key); out.records.push(r);
  }
  out.records.sort((a: TocDataV3Record,b: TocDataV3Record): number => (a.bookId < b.bookId ? -1 : a.bookId > b.bookId ? 1 : 0) || a.parserVersion-b.parserVersion || a.tocVersion-b.tocVersion);
  readingDataUtf8Bytes(JSON.stringify(out),TOC_DATA_V3_MAX_BYTES); return out;
}
export function canonicalTocDataV3(value: TocDataV3Archive): string { return JSON.stringify(parseTocDataV3(JSON.stringify(value))); }
export function mergeTocDataV3(a: TocDataV3Archive,b: TocDataV3Archive): TocDataV3Archive {
  const first = parseTocDataV3(JSON.stringify(a)); const second = parseTocDataV3(JSON.stringify(b));
  const rows = new Map<string,TocDataV3Record>();
  for (const r of first.records) { rows.set(tocDataV3Key(r),r); }
  for (const r of second.records) {
    const key = tocDataV3Key(r); const old = rows.get(key);
    if (!old) { rows.set(key,r); continue; }
    const order = compareReadingDataRevision(r.revision,old.revision);
    if (order === 0 && JSON.stringify(r) !== JSON.stringify(old)) { throw new Error('TOC data conflict requires explicit resolution'); }
    if (order > 0) { rows.set(key,r); }
  }
  const out = new TocDataV3Archive(); rows.forEach((row: TocDataV3Record): void => { out.records.push(row); });
  return parseTocDataV3(JSON.stringify(out));
}
/** A partial intersection could hide the wrong row after a parser change.
 * Typed records are all-or-nothing against the exact indexed group list. */
export function tocDataMatchesGroups(record: TocDataV3Record, entries: EpubTocEntry[]): boolean {
  const groups = new Set<string>();
  for (const entry of entries) { if (entry.group) { groups.add(entry.id); } }
  return record.collapsed.every((id: string): boolean => groups.has(id));
}
