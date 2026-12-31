/** Local-only legacy annotation history. The opaque identity is not a book
 * content ID and cannot grant access to or invent a book or reading anchor. */
export const UNRESOLVED_ANNOTATION_FORMAT: string = 'yueting-unresolved-annotation-sidecar';
export const UNRESOLVED_ANNOTATION_VERSION: number = 1;
export const UNRESOLVED_ANNOTATION_MAX_BYTES: number = 16 * 1024 * 1024;
export const UNRESOLVED_ANNOTATION_MAX_RECORDS: number = 10000;
export const UNRESOLVED_ANNOTATION_MAX_RECORD_BYTES: number = 256 * 1024;
const SOURCE: string = 'duokan.android.bookshelf';
const REASONS: string[] = [
  'ambiguous-epub-global-sample','offset-not-character-boundary','sample-ambiguous',
  'sample-mismatch-at-offset','source-file-unavailable','source-size-mismatch',
  'source-unreadable-or-parser-rejected','unmatched-source-book',
  'missing-or-short-sample','ambiguous-epub-sample','epub-sample-not-found',
  'unverified-chapter-identity','ambiguous-chapter','ambiguous-or-unverified-chapter-index',
  'unverified-epub-global-sample','invalid-epub-range','invalid-range','invalid-destination-anchor',
  'invalid-annotation-content','historical-epub-v4-current-anchor-unverified',
  'historical-epub-v4-current-anchor-disagreement'
];

export class UnresolvedAnnotationBook {
  name: string = ''; author: string = ''; format: string = ''; size: number = 0;
}
export class UnresolvedAnnotationRecord {
  legacyIdentity: string = ''; source: string = SOURCE;
  sourceRecordId: number = 0; sourceBookId: number = 0; sourceAnnotationUuid: string = '';
  type: string = ''; book: UnresolvedAnnotationBook | null = null;
  addedDate: number = 0; modifiedDate: number = 0;
  originalRange: string = ''; originalSample: string = ''; originalBody: string | null = null;
  reason: string = '';
}
export class UnresolvedAnnotationArchive {
  format: string = UNRESOLVED_ANNOTATION_FORMAT; version: number = UNRESOLVED_ANNOTATION_VERSION;
  records: UnresolvedAnnotationRecord[] = [];
}
function invalid(): Error { return new Error('Invalid or incompatible unresolved annotation archive'); }
function conflict(): Error { return new Error('Unresolved annotation conflict: explicit resolution required'); }
function keys(raw: Object,required: string[],optional: string[] = []): void {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) { throw invalid(); }
  const actual: string[] = Object.keys(raw);
  if (!required.every((k: string):boolean => actual.includes(k)) ||
    actual.some((k: string):boolean => !required.includes(k) && !optional.includes(k))) { throw invalid(); }
}
function integer(value: number): number {
  if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < 0) { throw invalid(); }
  return value;
}
/** Count UTF-8 bytes without runtime file access or allocating a copy.
 * Reject lone UTF-16 surrogates, even if escaped in input JSON. */
export function unresolvedAnnotationUtf8Bytes(value: string,limit: number = UNRESOLVED_ANNOTATION_MAX_BYTES): number {
  if (typeof value !== 'string' || value.length > limit) { throw invalid(); }
  let bytes = 0;
  for (let i = 0; i < value.length; i++) {
    const code = value.charCodeAt(i);
    if (code >= 0xd800 && code <= 0xdbff) {
      if (i+1 >= value.length) { throw invalid(); }
      const low = value.charCodeAt(++i);
      if (low < 0xdc00 || low > 0xdfff) { throw invalid(); }
      bytes += 4;
    } else if (code >= 0xdc00 && code <= 0xdfff) { throw invalid(); }
    else { bytes += code < 0x80 ? 1 : code < 0x800 ? 2 : 3; }
    if (bytes > limit) { throw invalid(); }
  }
  return bytes;
}
function text(value: string,maximum: number): string {
  if (typeof value !== 'string' || /\u0000/.test(value)) { throw invalid(); }
  unresolvedAnnotationUtf8Bytes(value,maximum); return value;
}
function label(value: string,maximum: number): string {
  const safe = text(value,maximum);
  if (/[\u0000-\u001f\u007f]|^[a-z][a-z0-9+.-]*:\/\/|^\/|^[a-z]:[\\/]|^\\\\/i.test(safe)) { throw invalid(); }
  return safe;
}
function metadata(raw: UnresolvedAnnotationBook): UnresolvedAnnotationBook {
  keys(raw,['name','author','format','size']);
  const out = new UnresolvedAnnotationBook();
  out.name = label(raw.name,4096); out.author = label(raw.author,2048);
  if (raw.format !== 'TXT' && raw.format !== 'EPUB') { throw invalid(); }
  out.format = raw.format; out.size = integer(raw.size);
  return out;
}
function validate(raw: UnresolvedAnnotationRecord): UnresolvedAnnotationRecord {
  keys(raw,['legacyIdentity','source','sourceRecordId','sourceBookId','sourceAnnotationUuid','type',
    'addedDate','modifiedDate','originalRange','originalSample','originalBody','reason'],['book']);
  if (typeof raw.legacyIdentity !== 'string' || !/^[a-f0-9]{64}$/.test(raw.legacyIdentity) ||
    raw.source !== SOURCE || (raw.type !== 'BOOKMARK' && raw.type !== 'COMMENT') ||
    typeof raw.reason !== 'string' || !REASONS.includes(raw.reason)) { throw invalid(); }
  const out = new UnresolvedAnnotationRecord(); out.legacyIdentity = raw.legacyIdentity;
  out.sourceRecordId = integer(raw.sourceRecordId); out.sourceBookId = integer(raw.sourceBookId);
  out.sourceAnnotationUuid = text(raw.sourceAnnotationUuid,256);
  if (!/^[A-Za-z0-9_.-]*$/.test(out.sourceAnnotationUuid)) { throw invalid(); }
  out.type = raw.type;
  if (raw.book !== undefined && raw.book !== null) { out.book = metadata(raw.book); }
  out.addedDate = integer(raw.addedDate); out.modifiedDate = integer(raw.modifiedDate);
  // Never parse or execute an imported range. It is retained as opaque text.
  out.originalRange = text(raw.originalRange,65536); out.originalSample = text(raw.originalSample,65536);
  out.originalBody = raw.originalBody === null ? null : text(raw.originalBody,131072);
  out.reason = raw.reason;
  unresolvedAnnotationUtf8Bytes(JSON.stringify(out),UNRESOLVED_ANNOTATION_MAX_RECORD_BYTES);
  return out;
}
export function parseUnresolvedAnnotationRecord(raw: string): UnresolvedAnnotationRecord {
  unresolvedAnnotationUtf8Bytes(raw,UNRESOLVED_ANNOTATION_MAX_RECORD_BYTES);
  let parsed: UnresolvedAnnotationRecord;
  try { parsed = JSON.parse(raw) as UnresolvedAnnotationRecord; } catch (_) { throw invalid(); }
  return validate(parsed);
}
function add(records: Map<string,UnresolvedAnnotationRecord>,next: UnresolvedAnnotationRecord): void {
  const current = records.get(next.legacyIdentity);
  if (current !== undefined) {
    if (JSON.stringify(current) !== JSON.stringify(next)) { throw conflict(); }
    return;
  }
  if (records.size >= UNRESOLVED_ANNOTATION_MAX_RECORDS) { throw invalid(); }
  records.set(next.legacyIdentity,next);
}
function result(records: Map<string,UnresolvedAnnotationRecord>): UnresolvedAnnotationArchive {
  const out = new UnresolvedAnnotationArchive();
  out.records = Array.from(records.values()).sort((a: UnresolvedAnnotationRecord,b: UnresolvedAnnotationRecord):number =>
    a.legacyIdentity === b.legacyIdentity ? 0 : a.legacyIdentity < b.legacyIdentity ? -1 : 1);
  unresolvedAnnotationUtf8Bytes(JSON.stringify(out),UNRESOLVED_ANNOTATION_MAX_BYTES);
  return out;
}
export function parseUnresolvedAnnotationArchive(raw: string): UnresolvedAnnotationArchive {
  unresolvedAnnotationUtf8Bytes(raw);
  let parsed: UnresolvedAnnotationArchive;
  try { parsed = JSON.parse(raw) as UnresolvedAnnotationArchive; } catch (_) { throw invalid(); }
  keys(parsed,['format','version','records']);
  if (parsed.format !== UNRESOLVED_ANNOTATION_FORMAT || parsed.version !== UNRESOLVED_ANNOTATION_VERSION ||
    !Array.isArray(parsed.records) || parsed.records.length > UNRESOLVED_ANNOTATION_MAX_RECORDS) { throw invalid(); }
  const records = new Map<string,UnresolvedAnnotationRecord>();
  for (const row of parsed.records) { add(records,validate(row)); }
  return result(records);
}
export function mergeUnresolvedAnnotationArchives(a: UnresolvedAnnotationArchive,b: UnresolvedAnnotationArchive): UnresolvedAnnotationArchive {
  const left = parseUnresolvedAnnotationArchive(JSON.stringify(a));
  const right = parseUnresolvedAnnotationArchive(JSON.stringify(b));
  const records = new Map<string,UnresolvedAnnotationRecord>();
  for (const row of left.records) { add(records,row); }
  for (const row of right.records) { add(records,row); }
  return result(records);
}

/** Explicit local backup reconciliation only. Keep strict archive parsing and
 * network merges unchanged; a conflict must never erase the local record. */
export class LocalUnresolvedMerge {
  archive: UnresolvedAnnotationArchive = new UnresolvedAnnotationArchive();
  conflicts: number = 0;
}
export function mergeLocalUnresolvedHistory(a: UnresolvedAnnotationArchive,b: UnresolvedAnnotationArchive): LocalUnresolvedMerge {
  const left = parseUnresolvedAnnotationArchive(JSON.stringify(a));
  const right = parseUnresolvedAnnotationArchive(JSON.stringify(b));
  const records = new Map<string,UnresolvedAnnotationRecord>();
  const out = new LocalUnresolvedMerge();
  for (const row of left.records) { add(records,row); }
  for (const next of right.records) {
    const current = records.get(next.legacyIdentity);
    if (!current) { add(records,next); continue; }
    if (current.source !== next.source || current.sourceRecordId !== next.sourceRecordId || current.sourceBookId !== next.sourceBookId ||
        current.sourceAnnotationUuid !== next.sourceAnnotationUuid || current.type !== next.type || current.addedDate !== next.addedDate) {
      out.conflicts++; continue;
    }
    const sameContent = current.originalRange === next.originalRange && current.originalSample === next.originalSample && current.originalBody === next.originalBody;
    const nextDated = next.modifiedDate > 0 && next.modifiedDate >= next.addedDate;
    const currentDated = current.modifiedDate > 0 && current.modifiedDate >= current.addedDate;
    if (next.modifiedDate > current.modifiedDate && nextDated) {
      // A genuinely newer source revision wins. Missing diagnostic metadata is
      // not a deletion of evidence already retained for this exact identity.
      if (!next.book && current.book) { next.book = current.book; }
      records.set(next.legacyIdentity,next); continue;
    }
    if (current.modifiedDate > next.modifiedDate && currentDated && nextDated) {
      if (!current.book && next.book) { current.book = next.book; }
      continue;
    }
    if (!sameContent) { out.conflicts++; continue; }
    // Same source content: reason is a diagnostic, not a user edit. Enrich only
    // absent metadata; retain existing evidence if both diagnostic copies differ.
    if (!current.book && next.book) { current.book = next.book; }
  }
  out.archive = result(records); return out;
}
