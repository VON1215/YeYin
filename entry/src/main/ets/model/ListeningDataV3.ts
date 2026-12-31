import { ReadingDataRevision, validateReadingDataRevision, compareReadingDataRevision, readingDataBookIdValid, readingDataUtf8Bytes } from './ReadingDataArchive';

export const LISTENING_DATA_V3_FORMAT: string = 'yueting-listening-data';
export const LISTENING_DATA_V3_VERSION: number = 3;
export const LISTENING_DATA_V3_MAX_BYTES: number = 4096;
const MAX_MS: number = 3155760000000;
const MAX_CLOCK_SKEW: number = 7 * 24 * 60 * 60 * 1000;

export class ListeningDataV3Anchor {
  chapter: number = 0; paragraph: number = 0; character: number = 0;
}
export class ListeningDataV3Record {
  bookId: string = ''; ms: number = 0; lastAt: number = 0;
  parserVersion?: number; anchor?: ListeningDataV3Anchor; series?: string;
  revision: ReadingDataRevision = new ReadingDataRevision(); deleted: boolean = false;
}
export class ListeningDataV3Archive {
  format: string = LISTENING_DATA_V3_FORMAT; version: number = LISTENING_DATA_V3_VERSION;
  latest?: ListeningDataV3Record;
}
export class ListeningDataV3Event {
  bookId: string = ''; elapsedMs: number = 0; lastAt: number = 0;
  parserVersion?: number; anchor?: ListeningDataV3Anchor;
}
interface LegacyListeningRecord {
  bookId: string; ms: number; lastAt?: number; chapter?: number; paragraph?: number; character?: number;
}

function invalid(): Error { return new Error('Invalid or incompatible listening data V3'); }
function conflict(): Error { return new Error('Listening data conflict requires explicit resolution'); }
function keys(raw: Object, required: string[], optional: string[] = []): void {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) { throw invalid(); }
  const actual = Object.keys(raw);
  if (!required.every((key: string): boolean => actual.includes(key)) ||
      actual.some((key: string): boolean => !required.includes(key) && !optional.includes(key))) { throw invalid(); }
}
function integer(raw: number, min: number, max: number): number {
  if (!Number.isSafeInteger(raw) || raw < min || raw > max) { throw invalid(); } return raw;
}
function timestamp(raw: number): number { return integer(raw, 1, Date.now() + MAX_CLOCK_SKEW); }
function uuid(raw: string): string {
  if (typeof raw !== 'string' || !/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(raw)) { throw invalid(); }
  return raw;
}
function anchorValue(raw: ListeningDataV3Anchor): ListeningDataV3Anchor {
  keys(raw,['chapter','paragraph','character']);
  const a = new ListeningDataV3Anchor(); a.chapter = integer(raw.chapter,0,1000000);
  a.paragraph = integer(raw.paragraph,0,100000000); a.character = integer(raw.character,0,100000000); return a;
}
function recordValue(raw: ListeningDataV3Record): ListeningDataV3Record {
  keys(raw,['bookId','ms','lastAt','revision','deleted'],['parserVersion','anchor','series']);
  const out = new ListeningDataV3Record(); out.revision = validateReadingDataRevision(raw.revision);
  if (typeof raw.deleted !== 'boolean') { throw invalid(); }
  out.deleted = raw.deleted;
  if (out.deleted) {
    if (raw.bookId !== '' || raw.ms !== 0 || raw.lastAt !== 0 || raw.parserVersion !== undefined || raw.anchor !== undefined ||
        raw.series !== undefined || out.revision.counter === 0) { throw invalid(); }
    return out;
  }
  if (!readingDataBookIdValid(raw.bookId)) { throw invalid(); }
  out.bookId = raw.bookId; out.ms = integer(raw.ms,1,MAX_MS); out.lastAt = out.revision.counter > 0 ? timestamp(raw.lastAt) : integer(raw.lastAt,0,Date.now() + MAX_CLOCK_SKEW);
  if (raw.parserVersion !== undefined) { out.parserVersion = integer(raw.parserVersion,0,1000000); }
  if (raw.anchor !== undefined) {
    if (out.parserVersion === undefined) { throw invalid(); }
    out.anchor = anchorValue(raw.anchor);
  }
  if (out.revision.counter > 0) {
    if (raw.series === undefined || out.revision.time < out.lastAt) { throw invalid(); }
    out.series = uuid(raw.series);
  } else if (raw.series !== undefined || raw.parserVersion !== undefined || raw.anchor !== undefined) {
    // Old records had no parser epoch or trustworthy revision.
    throw invalid();
  }
  return out;
}
export function parseListeningDataV3(rawText: string): ListeningDataV3Archive {
  if (!rawText || !readingDataUtf8Bytes(rawText,LISTENING_DATA_V3_MAX_BYTES)) { throw invalid(); }
  let raw: ListeningDataV3Archive;
  try { raw = JSON.parse(rawText) as ListeningDataV3Archive; } catch (_) { throw invalid(); }
  keys(raw,['format','version'],['latest']);
  if (raw.format !== LISTENING_DATA_V3_FORMAT || raw.version !== LISTENING_DATA_V3_VERSION) { throw invalid(); }
  const out = new ListeningDataV3Archive(); if (raw.latest !== undefined) { out.latest = recordValue(raw.latest); }
  readingDataUtf8Bytes(JSON.stringify(out),LISTENING_DATA_V3_MAX_BYTES); return out;
}
export function canonicalListeningDataV3(value: ListeningDataV3Archive): string { return JSON.stringify(parseListeningDataV3(JSON.stringify(value))); }
function single(value: ListeningDataV3Record): ListeningDataV3Archive {
  const a = new ListeningDataV3Archive(); a.latest = value; return parseListeningDataV3(JSON.stringify(a));
}
export function migrateLegacyListeningRecord(rawText: string): ListeningDataV3Archive {
  if (!rawText) { return new ListeningDataV3Archive(); }
  readingDataUtf8Bytes(rawText,LISTENING_DATA_V3_MAX_BYTES);
  const raw = JSON.parse(rawText) as LegacyListeningRecord;
  keys(raw,['bookId','ms'],['lastAt','chapter','paragraph','character']);
  if (raw.bookId === '' && raw.ms === 0) { return new ListeningDataV3Archive(); }
  if (!readingDataBookIdValid(raw.bookId)) { throw invalid(); }
  const out = new ListeningDataV3Record(); out.bookId = raw.bookId;
  out.ms = integer(raw.ms,1,MAX_MS); out.lastAt = integer(raw.lastAt === undefined ? 0 : raw.lastAt,0,Date.now() + MAX_CLOCK_SKEW);
  // No parserVersion in the legacy schema: preserve the real time/duration,
  // never certify a plausible-looking chapter/paragraph as the old parser's.
  return single(out);
}
function effectiveTime(a: ListeningDataV3Record): number { return a.revision.counter > 0 ? a.revision.time : a.lastAt; }
/** N127 is one latest slot, not listening history. Select the entire winning
 * revision (including duration and anchor). Mixing old-series max durations
 * is not associative when another session intervenes and invents a record
 * never actually written. Local audible intervals accumulate in advance().
 * Legacy unversioned summaries compete by actual lastAt, not fake revisions. */
export function mergeListeningDataV3(local: ListeningDataV3Archive, remote: ListeningDataV3Archive): ListeningDataV3Archive {
  const a = parseListeningDataV3(JSON.stringify(local)); const b = parseListeningDataV3(JSON.stringify(remote));
  if (!a.latest) { return b; } if (!b.latest) { return a; }
  const x = a.latest; const y = b.latest;
  const revisionOrder = compareReadingDataRevision(x.revision,y.revision);
  const order = effectiveTime(x) - effectiveTime(y) || revisionOrder;
  if (order === 0 && JSON.stringify(x) !== JSON.stringify(y)) { throw conflict(); }
  return single(order >= 0 ? x : y);
}
/** Explicit local backup only: the latest slot is atomic. Preserve it on
 * ambiguous divergent time/revision, never combine durations or anchors. */
export class ListeningDataLocalMerge {
  archive: ListeningDataV3Archive = new ListeningDataV3Archive();
  conflicts: number = 0;
}
export function mergeLocalListeningDataV3(local: ListeningDataV3Archive, incoming: ListeningDataV3Archive): ListeningDataLocalMerge {
  const a=parseListeningDataV3(JSON.stringify(local)),b=parseListeningDataV3(JSON.stringify(incoming));
  const out=new ListeningDataLocalMerge();out.archive=a;
  const x=a.latest,y=b.latest;
  if(x&&y){
    const reused=!!x.revision.writer&&x.revision.writer===y.revision.writer&&x.revision.counter===y.revision.counter&&x.revision.time!==y.revision.time;
    const ambiguous=effectiveTime(x)===effectiveTime(y)&&
      (x.revision.writer!==y.revision.writer||x.revision.counter===y.revision.counter);
    const same=x.bookId===y.bookId&&x.ms===y.ms&&x.lastAt===y.lastAt&&x.deleted===y.deleted&&x.series===y.series&&x.parserVersion===y.parserVersion&&JSON.stringify(x.anchor)===JSON.stringify(y.anchor);
    if(reused||(ambiguous&&!same)){out.conflicts=1;return out;}
  }
  out.archive=mergeListeningDataV3(a,b);return out;
}
/** One actual persisted audible interval. No source content or network input.
 * Continuing the same book preserves the previous local slot's accumulated
 * duration; a different book begins a new consecutive listening series. */
export function advanceListeningDataV3(previous: ListeningDataV3Archive, event: ListeningDataV3Event,
  revision: ReadingDataRevision, newSeries: string): ListeningDataV3Archive {
  keys(event,['bookId','elapsedMs','lastAt'],['parserVersion','anchor']);
  const prior = parseListeningDataV3(JSON.stringify(previous)).latest;
  const r = validateReadingDataRevision(revision);
  if (!r.counter || !readingDataBookIdValid(event.bookId) || (prior && effectiveTime(prior) > r.time)) { throw invalid(); }
  const out = new ListeningDataV3Record(); out.bookId = event.bookId; out.revision = r;
  out.lastAt = timestamp(event.lastAt); const elapsed = integer(event.elapsedMs,1,MAX_MS);
  if (event.parserVersion !== undefined) { out.parserVersion = integer(event.parserVersion,0,1000000); }
  if (event.anchor !== undefined) { if (out.parserVersion === undefined) { throw invalid(); } out.anchor = anchorValue(event.anchor); }
  const sameBook = !!prior && !prior.deleted && prior.bookId === event.bookId;
  out.ms = integer(elapsed + (sameBook && prior ? prior.ms : 0),1,MAX_MS);
  out.series = sameBook && prior?.series && prior.parserVersion === out.parserVersion ? prior.series : uuid(newSeries);
  return single(out);
}
export function clearListeningDataV3(revision: ReadingDataRevision): ListeningDataV3Archive {
  const out = new ListeningDataV3Record(); out.deleted = true; out.revision = validateReadingDataRevision(revision); return single(out);
}
/** A projection never consumes pending canonical data. Legacy parser-unknown
 * summaries can show duration/time only; known incompatible parser identities
 * remain pending and cannot be displayed against the wrong source. */
export function projectListeningDataV3(value: ListeningDataV3Archive, bookId: string, parserVersion: number,
  anchorVerified: boolean): ListeningDataV3Record | undefined {
  const a = parseListeningDataV3(JSON.stringify(value)); const latest = a.latest;
  if (!latest || latest.deleted || latest.bookId !== bookId || (latest.parserVersion !== undefined && latest.parserVersion !== parserVersion)) { return undefined; }
  const result = recordValue(latest); if (!anchorVerified) { result.anchor = undefined; } return result;
}
