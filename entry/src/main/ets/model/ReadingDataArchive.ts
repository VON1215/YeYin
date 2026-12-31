import { BackupMark, BackupPortableSettings, BackupProgress, parseReadingBackup } from './ReadingBackup';
import { parseProgressSync } from './ProgressSync';

// Shared local/data-storage, WebDAV and future Cloud archive. It contains no
// filesystem grant/source, cache, raw book, provider credentials or device URI.
export const READING_DATA_FORMAT: string = 'yueting-reading-data';
export const READING_DATA_VERSION: number = 2;
export const READING_DATA_MAX_BYTES: number = 32 * 1024 * 1024;
export const READING_DATA_MAX_BOOKS: number = 10000;
export const READING_DATA_MAX_ANNOTATIONS: number = 100000;
const MAX_GROUPS: number = 1000;
const MAX_ACTIVE_GROUPS: number = 50;
const MAX_RULES: number = 100000;
const MAX_ACTIVE_RULES_PER_SCOPE: number = 500;
const MAX_RULES_PER_SCOPE: number = 2000;
const MAX_CLOCK_SKEW: number = 7 * 24 * 60 * 60 * 1000;
const ARCHIVE_KEYS: string[] = ['format','version','books','groups','memberships','rules','globalRulesEnabled','preferences'];

export class ReadingDataRevision {
  writer: string = ''; counter: number = 0; time: number = 0;
}
interface RevisionedData { revision: ReadingDataRevision; }
export class ReadingDataMetadata implements RevisionedData {
  title: string = ''; author: string = ''; format: string = 'txt'; importOrder: number = 0; visible: boolean = true;
  revision: ReadingDataRevision = new ReadingDataRevision();
}
export class ReadingDataProgress {
  chapter: number = 0; paragraph: number = 0; character: number = 0; lastRead: number = 0; readMs: number = 0; progressBp: number = 0;
}
export class ReadingDataAnnotation implements RevisionedData {
  id: string = ''; chapter: number = 0; paragraph: number = 0; character: number = 0; quote: string = ''; text: string = '';
  revision: ReadingDataRevision = new ReadingDataRevision(); deleted: boolean = false;
}
export class ReadingDataBook {
  id: string = ''; parserVersion: number = 0; metadata?: ReadingDataMetadata; progress?: ReadingDataProgress; progressReset?: ReadingDataRevision;
  marks: ReadingDataAnnotation[] = []; notes: ReadingDataAnnotation[] = [];
}
export class ReadingDataGroup implements RevisionedData {
  id: string = ''; name: string = ''; revision: ReadingDataRevision = new ReadingDataRevision(); deleted: boolean = false;
}
export class ReadingDataMembership implements RevisionedData {
  bookId: string = ''; groupId: string = ''; position: number = 0;
  revision: ReadingDataRevision = new ReadingDataRevision(); deleted: boolean = false;
}
export class ReadingDataRule implements RevisionedData {
  bookId: string = ''; from: string = ''; to: string = ''; position: number = 0;
  revision: ReadingDataRevision = new ReadingDataRevision(); deleted: boolean = false;
}
export class ReadingDataRuleFlag implements RevisionedData {
  bookId: string = ''; enabled: boolean = true; revision: ReadingDataRevision = new ReadingDataRevision();
}
export class ReadingDataPreference implements RevisionedData {
  key: string = ''; value: string | number | boolean = ''; revision: ReadingDataRevision = new ReadingDataRevision();
}
export class ReadingDataArchive {
  format: string = READING_DATA_FORMAT; version: number = READING_DATA_VERSION;
  books: ReadingDataBook[] = []; groups: ReadingDataGroup[] = []; memberships: ReadingDataMembership[] = [];
  rules: ReadingDataRule[] = []; globalRulesEnabled: ReadingDataRuleFlag[] = []; preferences: ReadingDataPreference[] = [];
}
export class ReadingDataArchiveSummary {
  books: number = 0; metadata: number = 0; progress: number = 0; marks: number = 0; notes: number = 0;
  groups: number = 0; memberships: number = 0; rules: number = 0; ruleFlags: number = 0; preferences: number = 0; tombstones: number = 0;
}
export class ReadingDataProjectedGroup {
  id: string = ''; name: string = ''; bookIds: string[] = [];
}
export class ReadingDataProjectedAnnotations {
  marks: ReadingDataAnnotation[] = []; notes: ReadingDataAnnotation[] = [];
}
function invalid(): Error { return new Error('Invalid or incompatible reading data archive'); }
function conflict(): Error { return new Error('Reading data conflict: explicit resolution required'); }
function keys(raw: Object, required: string[], optional: string[] = []): void {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) { throw invalid(); }
  const actual: string[] = Object.keys(raw);
  if (!required.every((key: string): boolean => actual.includes(key)) ||
      actual.some((key: string): boolean => !required.includes(key) && !optional.includes(key))) { throw invalid(); }
}
function bounded(value: number, maximum: number): number {
  if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < 0 || value > maximum) { throw invalid(); }
  return value;
}
function numberIn(value: number, minimum: number, maximum: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < minimum || value > maximum) { throw invalid(); }
  return value;
}
function truth(value: boolean): boolean {
  if (typeof value !== 'boolean') { throw invalid(); } return value;
}
// Avoid platform-specific encoders and count actual UTF-8 bytes. A lone UTF-16
// surrogate is not valid portable text, even when JSON escaped it.
export function readingDataUtf8Bytes(value: string, limit: number = READING_DATA_MAX_BYTES): number {
  if (typeof value !== 'string' || value.length > limit) { throw invalid(); }
  let bytes = 0;
  for (let i = 0; i < value.length; i++) {
    const code = value.charCodeAt(i);
    if (code >= 0xd800 && code <= 0xdbff) {
      if (i + 1 >= value.length) { throw invalid(); }
      const low = value.charCodeAt(++i);
      if (low < 0xdc00 || low > 0xdfff) { throw invalid(); }
      bytes += 4;
    } else if (code >= 0xdc00 && code <= 0xdfff) { throw invalid(); }
    else { bytes += code < 0x80 ? 1 : code < 0x800 ? 2 : 3; }
    if (bytes > limit) { throw invalid(); }
  }
  return bytes;
}
function text(value: string, maximum: number): string {
  if (typeof value !== 'string' || value.length > maximum || /\u0000/.test(value)) { throw invalid(); }
  readingDataUtf8Bytes(value, maximum * 4); return value;
}
function label(value: string, maximum: number, nonempty: boolean = false): string {
  const result = text(value, maximum);
  // These are display labels, not paths or resource destinations.
  if ((nonempty && !result.trim()) || /[\u0000-\u001f\u007f]|^[a-z][a-z0-9+.-]*:\/\/|^\/|^[a-z]:[\\/]|^\\\\/i.test(result)) { throw invalid(); }
  return result;
}
export function readingDataBookIdValid(value: string): boolean { return typeof value === 'string' && /^[a-f0-9]{64}$/.test(value); }
function bookId(value: string, globalAllowed: boolean = false): string {
  if (!(globalAllowed && value === '') && !readingDataBookIdValid(value)) { throw invalid(); }
  return value;
}
function groupId(value: string): string {
  if (typeof value !== 'string' || !/^[A-Za-z0-9_-]{1,80}$/.test(value)) { throw invalid(); }
  return value;
}
function time(value: number): number { return bounded(value, Date.now() + MAX_CLOCK_SKEW); }
function lexical(a: string, b: string): number { return a === b ? 0 : a < b ? -1 : 1; }
function unique(seen: Set<string>, key: string): void { if (seen.has(key)) { throw invalid(); } seen.add(key); }
export function validateReadingDataRevision(raw: ReadingDataRevision): ReadingDataRevision {
  keys(raw, ['writer','counter','time']);
  const r = new ReadingDataRevision();
  r.writer = text(raw.writer, 36); r.counter = bounded(raw.counter, Number.MAX_SAFE_INTEGER); r.time = time(raw.time);
  if (r.writer === '') { if (r.counter !== 0 || r.time !== 0) { throw invalid(); } }
  else if (!/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(r.writer) || r.counter < 1 || r.time < 1) { throw invalid(); }
  return r;
}
function deletion(revision: ReadingDataRevision, deleted: boolean): boolean {
  if (truth(deleted) && revision.counter === 0) { throw invalid(); } return deleted;
}
function metadata(raw: ReadingDataMetadata): ReadingDataMetadata {
  keys(raw, ['title','author','format','importOrder','visible','revision']);
  const m = new ReadingDataMetadata(); m.title = label(raw.title, 512); m.author = label(raw.author, 256);
  if (!['txt','epub','pdf','cbz','zip','mobi','azw3'].includes(raw.format)) { throw invalid(); } m.format = raw.format;
  m.importOrder = bounded(raw.importOrder, Number.MAX_SAFE_INTEGER); m.visible = truth(raw.visible);
  m.revision = validateReadingDataRevision(raw.revision); return m;
}
function progress(raw: ReadingDataProgress): ReadingDataProgress {
  keys(raw, ['chapter','paragraph','character','lastRead','readMs','progressBp']);
  const p = new ReadingDataProgress(); p.chapter = bounded(raw.chapter, 1000000); p.paragraph = bounded(raw.paragraph, 100000000);
  p.character = numberIn(raw.character, 0, 100000000); p.lastRead = time(raw.lastRead);
  p.readMs = bounded(raw.readMs, 3155760000000); p.progressBp = bounded(raw.progressBp, 10000); return p;
}
function annotation(raw: ReadingDataAnnotation, owner: string, mark: boolean): ReadingDataAnnotation {
  keys(raw, ['id','chapter','paragraph','character','quote','text','revision','deleted']);
  const a = new ReadingDataAnnotation(); a.id = text(raw.id, 160);
  if (!a.id.startsWith(owner + ':') || !/^[a-f0-9]{64}:[A-Za-z0-9:_.-]+$/.test(a.id)) { throw invalid(); }
  a.chapter = bounded(raw.chapter, 1000000); a.paragraph = bounded(raw.paragraph, 100000000); a.character = numberIn(raw.character, 0, 100000000);
  a.quote = text(raw.quote, 200); a.text = text(raw.text, 4000); if (mark && a.text) { throw invalid(); }
  a.revision = validateReadingDataRevision(raw.revision); a.deleted = deletion(a.revision, raw.deleted);
  if (a.deleted && (a.chapter || a.paragraph || a.character || a.quote || a.text)) { throw invalid(); } return a;
}
export function readingDataBookKey(b: ReadingDataBook): string { return b.id + ':' + String(b.parserVersion); }
export function readingDataRuleKey(r: ReadingDataRule): string { return JSON.stringify([r.bookId,r.from]); }
function compareBooks(a: ReadingDataBook, b: ReadingDataBook): number { return lexical(a.id,b.id) || a.parserVersion - b.parserVersion; }
function compareAnnotations(a: ReadingDataAnnotation, b: ReadingDataAnnotation): number { return lexical(a.id,b.id); }
function book(raw: ReadingDataBook): ReadingDataBook {
  keys(raw, ['id','parserVersion','marks','notes'], ['metadata','progress','progressReset']);
  if (!Array.isArray(raw.marks) || !Array.isArray(raw.notes) || raw.marks.length + raw.notes.length > READING_DATA_MAX_ANNOTATIONS) { throw invalid(); }
  const b = new ReadingDataBook(); b.id = bookId(raw.id); b.parserVersion = bounded(raw.parserVersion, 1000000);
  if (raw.metadata !== undefined) { b.metadata = metadata(raw.metadata); }
  if (raw.progress !== undefined) { b.progress = progress(raw.progress); }
  if (raw.progressReset !== undefined) { b.progressReset = validateReadingDataRevision(raw.progressReset); if (!b.progressReset.counter) { throw invalid(); } }
  if (b.progress && b.progressReset) { b.progress = resetReadingDataProgress(b.progress,b.progressReset); }
  const marks = new Set<string>(); const notes = new Set<string>();
  for (const row of raw.marks) { const a = annotation(row,b.id,true); unique(marks,a.id); b.marks.push(a); }
  for (const row of raw.notes) { const a = annotation(row,b.id,false); unique(notes,a.id); b.notes.push(a); }
  b.marks.sort(compareAnnotations); b.notes.sort(compareAnnotations); return b;
}
function group(raw: ReadingDataGroup): ReadingDataGroup {
  keys(raw,['id','name','revision','deleted']); const g = new ReadingDataGroup(); g.id = groupId(raw.id);
  g.revision = validateReadingDataRevision(raw.revision); g.deleted = deletion(g.revision,raw.deleted);
  g.name = label(raw.name,40,!g.deleted);
  if (g.deleted ? !!g.name : Array.from(g.name).length > 20 || g.name.trim().replace(/\s+/g,' ') !== g.name || /[\u200b-\u200d\ufeff]/.test(g.name)) { throw invalid(); }
  return g;
}
function membership(raw: ReadingDataMembership): ReadingDataMembership {
  keys(raw,['bookId','groupId','position','revision','deleted']); const m = new ReadingDataMembership(); m.bookId = bookId(raw.bookId);
  m.revision = validateReadingDataRevision(raw.revision); m.deleted = deletion(m.revision,raw.deleted); m.position = bounded(raw.position,1000000);
  m.groupId = m.deleted ? text(raw.groupId,0) : groupId(raw.groupId);
  if (m.deleted && m.position !== 0) { throw invalid(); } return m;
}
function rule(raw: ReadingDataRule): ReadingDataRule {
  keys(raw,['bookId','from','to','position','revision','deleted']); const r = new ReadingDataRule(); r.bookId = bookId(raw.bookId,true);
  r.from = text(raw.from,200); if (!r.from.length) { throw invalid(); } r.to = text(raw.to,200); r.position = bounded(raw.position,1000000);
  r.revision = validateReadingDataRevision(raw.revision); r.deleted = deletion(r.revision,raw.deleted);
  if (r.deleted && (r.to || r.position !== 0)) { throw invalid(); } return r;
}
function flag(raw: ReadingDataRuleFlag): ReadingDataRuleFlag {
  keys(raw,['bookId','enabled','revision']); const f = new ReadingDataRuleFlag(); f.bookId = bookId(raw.bookId);
  f.enabled = truth(raw.enabled); f.revision = validateReadingDataRevision(raw.revision); return f;
}
export const READING_DATA_PREFERENCE_KEYS: string[] = [
  'shelfType','mixAudio','volumePages','screenTimeout','animation','fontSize','letterSpacing','lineSpacing','paragraphSpacing',
  'horizontalMargin','verticalMargin','headerMargin','footerMargin','hideReadingStatusBar','traditional','bottomAlign',
  'theme','fontFamily','appLanguage','appAppearance','shelfSort:root','speechHighlight'
];
function enumValue(value: string | number | boolean, values: string[]): string {
  if (typeof value !== 'string' || !values.includes(value)) { throw invalid(); } return value;
}
export function readingDataPreferenceValue(key: string, value: string | number | boolean): string | number | boolean {
  if (!READING_DATA_PREFERENCE_KEYS.includes(key)) { throw invalid(); }
  switch (key) {
    case 'shelfType': return enumValue(value,['classic','list','simple','compact']);
    case 'mixAudio': case 'volumePages': case 'hideReadingStatusBar': case 'traditional': case 'bottomAlign': return truth(value as boolean);
    case 'screenTimeout': if (typeof value !== 'number' || ![60,120,300,600,0].includes(value)) { throw invalid(); } return value;
    case 'animation': return enumValue(value,['cover','curl','slide','fade','scroll','none']);
    case 'fontSize': return numberIn(value as number,14,40);
    case 'letterSpacing': return numberIn(value as number,0,8);
    case 'lineSpacing': return numberIn(value as number,0,32);
    case 'paragraphSpacing': return numberIn(value as number,0,40);
    case 'horizontalMargin': return numberIn(value as number,8,64);
    case 'verticalMargin': case 'headerMargin': case 'footerMargin': return numberIn(value as number,0,60);
    case 'theme':
      if (typeof value === 'string' && /^custom:#[a-fA-F0-9]{6}$/.test(value)) { return value.toLowerCase(); }
      return enumValue(value,['paper','white','green','night','sand','gray','blue','rose','mint','beige','lavender','texture-linen','texture-grain','texture-fiber','texture-wave','texture-plaid','texture-leaf']);
    case 'fontFamily': return enumValue(value,['','JYReadNeoZhiSong','JYReadNeoXiHei','JYReadWenKai','JYReadZhuqueFangsong','JYReadZhenKai']);
    case 'appLanguage': return enumValue(value,['system','zh-Hans','zh-Hant','en']);
    case 'appAppearance': return enumValue(value,['system','light','dark']);
    case 'shelfSort:root': return enumValue(value,['title','title-desc','recent','imported']);
    case 'speechHighlight': if (typeof value !== 'string' || !/^#[a-fA-F0-9]{6}$/.test(value)) { throw invalid(); } return value.toLowerCase();
    default: throw invalid();
  }
}
function preference(raw: ReadingDataPreference): ReadingDataPreference {
  keys(raw,['key','value','revision']); const p = new ReadingDataPreference(); p.key = text(raw.key,40);
  p.value = readingDataPreferenceValue(p.key,raw.value); p.revision = validateReadingDataRevision(raw.revision); return p;
}
export function parseReadingDataArchive(rawText: string): ReadingDataArchive {
  if (!rawText || readingDataUtf8Bytes(rawText) === 0) { throw invalid(); }
  let raw: ReadingDataArchive;
  try { raw = JSON.parse(rawText) as ReadingDataArchive; } catch (_) { throw invalid(); }
  keys(raw,ARCHIVE_KEYS);
  if (raw.format !== READING_DATA_FORMAT || raw.version !== READING_DATA_VERSION ||
      !Array.isArray(raw.books) || raw.books.length > READING_DATA_MAX_BOOKS ||
      !Array.isArray(raw.groups) || raw.groups.length > MAX_GROUPS ||
      !Array.isArray(raw.memberships) || raw.memberships.length > READING_DATA_MAX_BOOKS ||
      !Array.isArray(raw.rules) || raw.rules.length > MAX_RULES ||
      !Array.isArray(raw.globalRulesEnabled) || raw.globalRulesEnabled.length > READING_DATA_MAX_BOOKS ||
      !Array.isArray(raw.preferences) || raw.preferences.length > READING_DATA_PREFERENCE_KEYS.length) { throw invalid(); }
  const out = new ReadingDataArchive(); let seen = new Set<string>(); let count = 0;
  for (const row of raw.books) { const b = book(row); unique(seen,readingDataBookKey(b)); count += b.marks.length+b.notes.length; if (count > READING_DATA_MAX_ANNOTATIONS) { throw invalid(); } out.books.push(b); }
  seen = new Set<string>(); let liveGroups = 0;
  for (const row of raw.groups) { const g = group(row); unique(seen,g.id); if (!g.deleted && ++liveGroups > MAX_ACTIVE_GROUPS) { throw invalid(); } out.groups.push(g); }
  seen = new Set<string>();
  for (const row of raw.memberships) { const m = membership(row); unique(seen,m.bookId); out.memberships.push(m); }
  seen = new Set<string>(); const live = new Map<string,number>(); const all = new Map<string,number>();
  for (const row of raw.rules) {
    const r = rule(row); unique(seen,readingDataRuleKey(r)); const n = (all.get(r.bookId)||0)+1; all.set(r.bookId,n);
    if (n > MAX_RULES_PER_SCOPE) { throw invalid(); }
    if (!r.deleted) { const active = (live.get(r.bookId)||0)+1; live.set(r.bookId,active); if (active > MAX_ACTIVE_RULES_PER_SCOPE) { throw invalid(); } } out.rules.push(r);
  }
  seen = new Set<string>(); for (const row of raw.globalRulesEnabled) { const f = flag(row); unique(seen,f.bookId); out.globalRulesEnabled.push(f); }
  seen = new Set<string>(); for (const row of raw.preferences) { const p = preference(row); unique(seen,p.key); out.preferences.push(p); }
  out.books.sort(compareBooks); out.groups.sort((a: ReadingDataGroup,b: ReadingDataGroup): number => lexical(a.id,b.id));
  out.memberships.sort((a: ReadingDataMembership,b: ReadingDataMembership): number => lexical(a.bookId,b.bookId));
  out.rules.sort((a: ReadingDataRule,b: ReadingDataRule): number => lexical(a.bookId,b.bookId)||lexical(a.from,b.from));
  out.globalRulesEnabled.sort((a: ReadingDataRuleFlag,b: ReadingDataRuleFlag): number => lexical(a.bookId,b.bookId));
  out.preferences.sort((a: ReadingDataPreference,b: ReadingDataPreference): number => lexical(a.key,b.key));
  // The fresh, canonical representation is itself within the transport budget.
  readingDataUtf8Bytes(JSON.stringify(out)); return out;
}
export function canonicalReadingDataArchive(value: ReadingDataArchive): string { return JSON.stringify(parseReadingDataArchive(JSON.stringify(value))); }

// Total order across actual mutations. Unversioned divergent baseline values,
// or a reused writer/counter with conflicting payload, are not guessed.
export function compareReadingDataRevision(a: ReadingDataRevision,b: ReadingDataRevision): number {
  if (a.writer && a.writer === b.writer && a.counter === b.counter && a.time !== b.time) { throw conflict(); }
  return a.time-b.time || a.counter-b.counter || lexical(a.writer,b.writer);
}
/** Only an explicitly confirmed local-file merge supplies this accumulator.
 * Never used by WebDAV/Cloud/automatic merge paths. */
export class ReadingDataLocalMergeConflicts { conflicts: number = 0; }
function samePayload<T extends RevisionedData>(a: T,b: T): boolean {
  // Both values are strictly parsed private canonical copies; compare payload
  // without changing either revision in the resulting archive.
  const original = b.revision; b.revision = a.revision;
  try { return JSON.stringify(a) === JSON.stringify(b); } finally { b.revision = original; }
}
function choose<T extends RevisionedData>(a: T,b: T,local?: ReadingDataLocalMergeConflicts): T {
  if (local && a.revision.writer && a.revision.writer === b.revision.writer &&
      a.revision.counter === b.revision.counter && a.revision.time !== b.revision.time) {
    // Reused writer/counter with a contradictory timestamp is ambiguous.
    local.conflicts++; return a;
  }
  const compare = compareReadingDataRevision(a.revision,b.revision);
  // Exact same revision includes the legacy all-zero baseline. Independent
  // writers at the same time also cannot establish a newer payload locally;
  // same-writer distinct counters retain the existing chronological order.
  if (local && (compare === 0 ||
      (a.revision.time === b.revision.time && a.revision.writer !== b.revision.writer))) {
    if (!samePayload(a,b)) { local.conflicts++; }
    return a;
  }
  if (compare === 0 && JSON.stringify(a) !== JSON.stringify(b)) { throw conflict(); }
  return compare >= 0 ? a : b;
}
function registers<T extends RevisionedData>(a: T[],b: T[],key: (item: T)=>string,local?: ReadingDataLocalMergeConflicts): T[] {
  const map = new Map<string,T>(); const out: T[] = [];
  for (const row of a) { map.set(key(row),row); }
  for (const row of b) { const previous = map.get(key(row)); map.set(key(row),previous === undefined ? row : choose(previous,row,local)); }
  map.forEach((row: T): void => { out.push(row); }); return out;
}
export function mergeReadingDataProgress(a: ReadingDataProgress,b: ReadingDataProgress): ReadingDataProgress {
  const compare = a.lastRead-b.lastRead || a.progressBp-b.progressBp || a.chapter-b.chapter || a.paragraph-b.paragraph || a.character-b.character;
  const next = compare >= 0 ? a : b; const out = new ReadingDataProgress(); out.chapter = next.chapter; out.paragraph = next.paragraph;
  out.character = next.character; out.lastRead = next.lastRead; out.progressBp = next.progressBp; out.readMs = Math.max(a.readMs,b.readMs); return out;
}
export function resetReadingDataProgress(p: ReadingDataProgress, reset: ReadingDataRevision): ReadingDataProgress {
  if (p.lastRead > reset.time) { return p; }
  const cleared = new ReadingDataProgress(); cleared.readMs = p.readMs; return cleared;
}
function mergeBook(a: ReadingDataBook,b: ReadingDataBook,local?: ReadingDataLocalMergeConflicts): ReadingDataBook {
  const out = new ReadingDataBook(); out.id = a.id; out.parserVersion = a.parserVersion;
  out.metadata = a.metadata && b.metadata ? choose(a.metadata,b.metadata,local) : a.metadata || b.metadata;
  if (local && a.progress && b.progress && a.progress.lastRead === b.progress.lastRead &&
    (a.progress.chapter !== b.progress.chapter || a.progress.paragraph !== b.progress.paragraph ||
      a.progress.character !== b.progress.character || a.progress.progressBp !== b.progress.progressBp)) {
    local.conflicts++; out.progress = mergeReadingDataProgress(a.progress,a.progress); out.progress.readMs = Math.max(a.progress.readMs,b.progress.readMs);
  } else { out.progress = a.progress && b.progress ? mergeReadingDataProgress(a.progress,b.progress) : a.progress || b.progress; }
  if (local && a.progressReset && b.progressReset && a.progressReset.writer === b.progressReset.writer &&
      a.progressReset.counter === b.progressReset.counter && a.progressReset.time !== b.progressReset.time) {
    local.conflicts++; out.progressReset = a.progressReset;
  } else { out.progressReset = a.progressReset && b.progressReset ? (compareReadingDataRevision(a.progressReset,b.progressReset) >= 0 ? a.progressReset : b.progressReset) : a.progressReset || b.progressReset; }
  // A new reset at the exact time of an existing different live position has
  // no provable order. Keep the local position instead of clearing it.
  if (local && b.progressReset && out.progressReset === b.progressReset && a.progress &&
      a.progress.lastRead === b.progressReset.time && (!a.progressReset || a.progressReset.time < b.progressReset.time)) {
    local.conflicts++; out.progressReset = a.progressReset;
  }
  if (out.progress && out.progressReset) { out.progress = resetReadingDataProgress(out.progress,out.progressReset); }
  out.marks = registers(a.marks,b.marks,(r: ReadingDataAnnotation): string => r.id,local);
  out.notes = registers(a.notes,b.notes,(r: ReadingDataAnnotation): string => r.id,local); return out;
}
/** Internal merge: both inputs were freshly validated and canonicalized.
 * The result is also strictly parsed, preserving intermediate and final caps. */
function mergeCanonicalArchives(a:ReadingDataArchive,b:ReadingDataArchive,local?:ReadingDataLocalMergeConflicts):ReadingDataArchive {
  const out = new ReadingDataArchive(); const map = new Map<string,ReadingDataBook>();
  for (const item of a.books) { map.set(readingDataBookKey(item),item); }
  for (const item of b.books) { const key = readingDataBookKey(item); const previous = map.get(key); map.set(key,previous ? mergeBook(previous,item,local) : item); }
  map.forEach((row: ReadingDataBook): void => { out.books.push(row); });
  out.groups = registers(a.groups,b.groups,(r: ReadingDataGroup): string => r.id,local);
  out.memberships = registers(a.memberships,b.memberships,(r: ReadingDataMembership): string => r.bookId,local);
  out.rules = registers(a.rules,b.rules,readingDataRuleKey,local);
  out.globalRulesEnabled = registers(a.globalRulesEnabled,b.globalRulesEnabled,(r: ReadingDataRuleFlag): string => r.bookId,local);
  out.preferences = registers(a.preferences,b.preferences,(r: ReadingDataPreference): string => r.key,local);
  return parseReadingDataArchive(JSON.stringify(out));
}
export function mergeReadingDataArchives(local:ReadingDataArchive,remote:ReadingDataArchive,conflicts?:ReadingDataLocalMergeConflicts):ReadingDataArchive {
  return mergeCanonicalArchives(parseReadingDataArchive(JSON.stringify(local)),parseReadingDataArchive(JSON.stringify(remote)),conflicts);
}
/** Same ordered local+canonical journal+incoming merge, with the strictly
 * parsed intermediate reused directly instead of serializing/parsing it twice. */
export function mergeReadingDataArchiveTriple(local:ReadingDataArchive,journal:ReadingDataArchive,incoming:ReadingDataArchive,conflicts?:ReadingDataLocalMergeConflicts):ReadingDataArchive {
  const before=mergeCanonicalArchives(parseReadingDataArchive(JSON.stringify(local)),parseReadingDataArchive(JSON.stringify(journal)));
  return mergeCanonicalArchives(before,parseReadingDataArchive(JSON.stringify(incoming)),conflicts);
}
/** Projection only: retain canonical alias identities/tombstones in the archive,
 * dedup display/application by existing bookmark/note semantics. */
export function projectReadingDataAnnotations(source: ReadingDataBook): ReadingDataProjectedAnnotations {
  const b = book(source); const out = new ReadingDataProjectedAnnotations(); const marks = new Set<string>(); const notes = new Set<string>();
  for (const m of b.marks) { const k = JSON.stringify([m.chapter,m.paragraph,m.character]); if (!m.deleted && !marks.has(k)) { marks.add(k); out.marks.push(m); } }
  for (const n of b.notes) { const k = JSON.stringify([n.chapter,n.paragraph,n.character,n.quote,n.text]); if (!n.deleted && !notes.has(k)) { notes.add(k); out.notes.push(n); } }
  return out;
}
/** Missing/deleted group never deletes the membership entity; it simply cannot
 * appear until a matching live group exists. Name collisions are projection
 * suffixes only, deterministic across devices, not mutations to source names. */
export function projectReadingDataGroups(archive: ReadingDataArchive): ReadingDataProjectedGroup[] {
  const clean = parseReadingDataArchive(JSON.stringify(archive)); const result: ReadingDataProjectedGroup[] = []; const used = new Set<string>();
  const memberships = clean.memberships.filter((m: ReadingDataMembership): boolean => !m.deleted);
  memberships.sort((a: ReadingDataMembership,b: ReadingDataMembership): number => a.position-b.position || lexical(a.bookId,b.bookId));
  const byGroup = new Map<string,string[]>();
  for (const m of memberships) { const list = byGroup.get(m.groupId) || []; list.push(m.bookId); byGroup.set(m.groupId,list); }
  for (const g of clean.groups) {
    if (g.deleted) { continue; }
    const item = new ReadingDataProjectedGroup(); item.id = g.id; item.name = g.name; let counter = 2;
    while (used.has(item.name.toLowerCase())) {
      const suffix = ' ('+String(counter++)+')'; item.name = Array.from(g.name).slice(0,20-suffix.length).join('')+suffix;
    }
    used.add(item.name.toLowerCase()); item.bookIds = byGroup.get(g.id)||[]; result.push(item);
  }
  return result;
}
export function summarizeReadingDataArchive(archive: ReadingDataArchive): ReadingDataArchiveSummary {
  const a = parseReadingDataArchive(JSON.stringify(archive)); const s = new ReadingDataArchiveSummary();
  s.books = a.books.length; s.preferences = a.preferences.length; s.ruleFlags = a.globalRulesEnabled.length;
  for (const b of a.books) { if (b.metadata) { s.metadata++; } if (b.progress) { s.progress++; } if (b.progressReset) { s.tombstones++; }
    const projected = projectReadingDataAnnotations(b); s.marks += projected.marks.length; s.notes += projected.notes.length;
    for (const m of b.marks) { if (m.deleted) { s.tombstones++; } }
    for (const n of b.notes) { if (n.deleted) { s.tombstones++; } } }
  for (const g of a.groups) { if (g.deleted) { s.tombstones++; } else { s.groups++; } }
  for (const m of a.memberships) { if (m.deleted) { s.tombstones++; } else { s.memberships++; } }
  for (const r of a.rules) { if (r.deleted) { s.tombstones++; } else { s.rules++; } }
  return s;
}
function legacyProgress(p: BackupProgress): ReadingDataProgress {
  const out = new ReadingDataProgress(); out.chapter = p.chapter; out.paragraph = p.paragraph; out.character = p.character;
  out.lastRead = p.lastRead; out.readMs = p.readMs; out.progressBp = p.progressBp; return out;
}
function legacyAnnotation(m: BackupMark): ReadingDataAnnotation {
  const a = new ReadingDataAnnotation(); a.id = m.id; a.chapter = m.chapter; a.paragraph = m.paragraph; a.character = m.character; a.quote = m.quote; return a;
}
function legacyPreference(out: ReadingDataArchive,key: string,value: string | number | boolean): void {
  const p = new ReadingDataPreference(); p.key = key; p.value = value; out.preferences.push(p);
}
function legacySettings(out: ReadingDataArchive,s: BackupPortableSettings): void {
  legacyPreference(out,'shelfType',s.shelfType); legacyPreference(out,'mixAudio',s.mixAudio); legacyPreference(out,'volumePages',s.volumePages);
  legacyPreference(out,'screenTimeout',s.screenTimeout); legacyPreference(out,'animation',s.animation); legacyPreference(out,'fontSize',s.fontSize);
  legacyPreference(out,'letterSpacing',s.letterSpacing); legacyPreference(out,'lineSpacing',s.lineSpacing); legacyPreference(out,'paragraphSpacing',s.paragraphSpacing);
  legacyPreference(out,'horizontalMargin',s.horizontalMargin); legacyPreference(out,'verticalMargin',s.verticalMargin); legacyPreference(out,'headerMargin',s.headerMargin);
  legacyPreference(out,'footerMargin',s.footerMargin); legacyPreference(out,'hideReadingStatusBar',s.hideReadingStatusBar); legacyPreference(out,'traditional',s.traditional);
}
export function migrateReadingBackupV1(textValue: string): ReadingDataArchive {
  readingDataUtf8Bytes(textValue); const old = parseReadingBackup(textValue); const out = new ReadingDataArchive();
  for (const row of old.books) {
    const b = new ReadingDataBook(); b.id = row.id; b.parserVersion = row.parserVersion; b.progress = legacyProgress(row);
    for (const m of row.marks) { b.marks.push(legacyAnnotation(m)); }
    for (const n of row.notes) { const a = legacyAnnotation(n); a.text = n.text; b.notes.push(a); } out.books.push(b);
  }
  if (old.settings) { legacySettings(out,old.settings); }
  return parseReadingDataArchive(JSON.stringify(out));
}
export function migrateProgressSyncV1(textValue: string): ReadingDataArchive {
  readingDataUtf8Bytes(textValue); const old = parseProgressSync(textValue); const out = new ReadingDataArchive();
  for (const row of old.records) { const b = new ReadingDataBook(); b.id = row.id; b.parserVersion = row.parserVersion;
    const p = new ReadingDataProgress(); p.chapter = row.chapter; p.paragraph = row.paragraph; p.character = row.character;
    p.lastRead = row.lastRead; p.readMs = row.readMs; p.progressBp = row.progressBp; b.progress = p; out.books.push(b); }
  return parseReadingDataArchive(JSON.stringify(out));
}
export const READING_DATA_MAX_ENTITY_BYTES: number = 65536;
export const READING_DATA_MAX_ENTITY_COUNT: number = 240000;
export const READING_DATA_MAX_FRAGMENT_BYTES: number = 96 * 1024 * 1024;
export class ReadingDataEntityFragment { key: string = ''; payload: string = ''; }
function fragmentKey(archive: ReadingDataArchive): string {
  const count = archive.books.length+archive.groups.length+archive.memberships.length+archive.rules.length+archive.globalRulesEnabled.length+archive.preferences.length;
  if (count !== 1) { throw invalid(); }
  if (archive.books.length) {
    const b = archive.books[0]; const countAnnotations = b.marks.length+b.notes.length;
    if (!countAnnotations) {
      if (b.progressReset) { if (b.metadata || b.progress) { throw invalid(); } return JSON.stringify(['progressReset',b.id,b.parserVersion]); }
      return JSON.stringify(['book',b.id,b.parserVersion]);
    }
    if (countAnnotations !== 1 || b.metadata || b.progress || b.progressReset) { throw invalid(); }
    return b.marks.length ? JSON.stringify(['mark',b.id,b.parserVersion,b.marks[0].id]) : JSON.stringify(['note',b.id,b.parserVersion,b.notes[0].id]);
  }
  if (archive.groups.length) { return JSON.stringify(['group',archive.groups[0].id]); }
  if (archive.memberships.length) { return JSON.stringify(['membership',archive.memberships[0].bookId]); }
  if (archive.rules.length) { return JSON.stringify(['rule',archive.rules[0].bookId,archive.rules[0].from]); }
  if (archive.globalRulesEnabled.length) { return JSON.stringify(['ruleFlag',archive.globalRulesEnabled[0].bookId]); }
  return JSON.stringify(['preference',archive.preferences[0].key]);
}
function emitFragment(out: ReadingDataEntityFragment[], archive: ReadingDataArchive): void {
  const f = new ReadingDataEntityFragment(); f.key = fragmentKey(archive); f.payload = JSON.stringify(archive);
  readingDataUtf8Bytes(f.key,4096); readingDataUtf8Bytes(f.payload,READING_DATA_MAX_ENTITY_BYTES); out.push(f);
}
function fragmentBook(owner: ReadingDataBook): ReadingDataBook {
  const b = new ReadingDataBook(); b.id = owner.id; b.parserVersion = owner.parserVersion; return b;
}
/** Canonical per-entity fragments (one bounded row each), not a promise of a
 * particular remote provider's maximum field size. */
export function readingDataEntityFragments(value: ReadingDataArchive): ReadingDataEntityFragment[] {
  const clean = parseReadingDataArchive(JSON.stringify(value)); const out: ReadingDataEntityFragment[] = [];
  for (const b of clean.books) {
    const base = fragmentBook(b); base.metadata = b.metadata; base.progress = b.progress;
    let a = new ReadingDataArchive(); a.books = [base]; emitFragment(out,a);
    if (b.progressReset) { const reset = fragmentBook(b); reset.progressReset = b.progressReset; a = new ReadingDataArchive(); a.books = [reset]; emitFragment(out,a); }
    for (const row of b.marks) { const item = fragmentBook(b); item.marks = [row]; a = new ReadingDataArchive(); a.books = [item]; emitFragment(out,a); }
    for (const row of b.notes) { const item = fragmentBook(b); item.notes = [row]; a = new ReadingDataArchive(); a.books = [item]; emitFragment(out,a); }
  }
  for (const g of clean.groups) { const a = new ReadingDataArchive(); a.groups = [g]; emitFragment(out,a); }
  for (const m of clean.memberships) { const a = new ReadingDataArchive(); a.memberships = [m]; emitFragment(out,a); }
  for (const r of clean.rules) { const a = new ReadingDataArchive(); a.rules = [r]; emitFragment(out,a); }
  for (const f of clean.globalRulesEnabled) { const a = new ReadingDataArchive(); a.globalRulesEnabled = [f]; emitFragment(out,a); }
  for (const p of clean.preferences) { const a = new ReadingDataArchive(); a.preferences = [p]; emitFragment(out,a); }
  if (out.length > READING_DATA_MAX_ENTITY_COUNT) { throw invalid(); }
  let bytes = 0;
  for (const f of out) { bytes += readingDataUtf8Bytes(f.key,4096)+readingDataUtf8Bytes(f.payload,READING_DATA_MAX_ENTITY_BYTES); if (bytes > READING_DATA_MAX_FRAGMENT_BYTES) { throw invalid(); } }
  out.sort((a: ReadingDataEntityFragment,b: ReadingDataEntityFragment): number => lexical(a.key,b.key)); return out;
}
/** Reject mismatched/duplicate entity identities before persisting anything.
 * A standalone annotation can arrive before the book's base record. */
export function assembleReadingDataEntityFragments(fragments: ReadingDataEntityFragment[]): ReadingDataArchive {
  if (!Array.isArray(fragments) || fragments.length > READING_DATA_MAX_ENTITY_COUNT) { throw invalid(); }
  const out = new ReadingDataArchive(); const books = new Map<string,ReadingDataBook>(); const seen = new Set<string>(); let bytes = 0;
  for (const f of fragments) {
    keys(f,['key','payload']); bytes += readingDataUtf8Bytes(f.key,4096)+readingDataUtf8Bytes(f.payload,READING_DATA_MAX_ENTITY_BYTES);
    if (bytes > READING_DATA_MAX_FRAGMENT_BYTES) { throw invalid(); }
    unique(seen,f.key); const a = parseReadingDataArchive(f.payload); if (fragmentKey(a) !== f.key) { throw invalid(); }
    if (a.books.length) {
      const b = a.books[0]; const key = readingDataBookKey(b); let previous = books.get(key);
      if (previous === undefined) { previous = fragmentBook(b); books.set(key,previous); }
      if (b.metadata) { previous.metadata = b.metadata; } if (b.progress) { previous.progress = b.progress; } if (b.progressReset) { previous.progressReset = b.progressReset; }
      if (b.marks.length) { previous.marks.push(b.marks[0]); } if (b.notes.length) { previous.notes.push(b.notes[0]); }
    } else if (a.groups.length) { out.groups.push(a.groups[0]); }
    else if (a.memberships.length) { out.memberships.push(a.memberships[0]); }
    else if (a.rules.length) { out.rules.push(a.rules[0]); }
    else if (a.globalRulesEnabled.length) { out.globalRulesEnabled.push(a.globalRulesEnabled[0]); }
    else { out.preferences.push(a.preferences[0]); }
  }
  books.forEach((b: ReadingDataBook): void => { out.books.push(b); });
  return parseReadingDataArchive(JSON.stringify(out));
}
export function readingDataBoundedText(value: string, maximum: number): string {
  let cut = value.substring(0,maximum);
  if (cut.length && cut.charCodeAt(cut.length-1) >= 0xd800 && cut.charCodeAt(cut.length-1) <= 0xdbff) { cut = cut.substring(0,cut.length-1); }
  return text(cut,maximum);
}
function projectedLabel(value: string, maximum: number): string {
  try { return label(readingDataBoundedText((value || '').replace(/[\u0000-\u001f\u007f]/g,' ').trim(),maximum),maximum); }
  catch (_) { return ''; }
}
/** A fresh portable metadata projection, never use the full native Book. */
export function readingDataMetadataProjection(title: string,author: string,format: string,importOrder: number,visible: boolean): ReadingDataMetadata {
  const result = new ReadingDataMetadata();
  result.title = projectedLabel(title,512); result.author = projectedLabel(author,256);
  if (!['txt','epub','pdf','cbz','zip','mobi','azw3'].includes(format)) { throw invalid(); }
  result.format = format;
  result.importOrder = Number.isSafeInteger(importOrder) && importOrder >= 0 ? importOrder : 0; result.visible = visible;
  return result;
}
