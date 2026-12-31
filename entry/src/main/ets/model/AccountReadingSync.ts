import { ProgressSyncArchive, ProgressSyncRecord, mergeProgressRecord, progressSyncIdValid,
  progressSyncRecordChanged, progressSyncRecordKey, validateProgressSyncRecord } from './ProgressSync';

export const ACCOUNT_READING_MAX_ROWS: number = 10000;
export const ACCOUNT_READING_MAX_PAYLOAD: number = 1024;
const MAX_DURATION_MS: number = 3155760000000;
const CONTRIBUTION_KEYS: string[] = ['writer', 'bookId', 'parserVersion', 'baselineMs', 'addedMs', 'position'];

/** One account's contribution from an installation. Time belongs to the book
 * across parser versions. Position belongs to a specific parser version. */
export class AccountReadingContribution {
  writer: string = '';
  bookId: string = '';
  parserVersion: number = 0;
  baselineMs: number = 0;
  addedMs: number = 0;
  position: ProgressSyncRecord | null = null;
}

export class AccountReadingCloudRow {
  recordKey: string = '';
  payload: string = '';
}

export class AccountReadingBookTime {
  bookId: string = '';
  totalMs: number = 0;
}

export class AccountReadingSummary {
  progress: ProgressSyncArchive = new ProgressSyncArchive();
  bookTimes: AccountReadingBookTime[] = [];
  totalMs: number = 0;
}

/** Unknown legacy history is a provisional lower bound, not an additive contribution. */
export class AccountReadingFloor {
  bookId: string = '';
  legacyMs: number = 0; // Before this installation started recording account increments.
  importedMs: number = 0; // Later copied aggregate; may include our own increments.
}
export class AccountReadingLocalSnapshot {
  contributions: AccountReadingContribution[] = [];
  floors: AccountReadingFloor[] = [];
}
export class AccountReadingSettlement extends AccountReadingFloor {
  baselineMs: number = 0;
  addedMs: number = 0;
  capturedAddedMs: number = 0;
}
export class AccountReadingSyncPlan extends AccountReadingSummary {
  writes: AccountReadingCloudRow[] = [];
  contributions: AccountReadingContribution[] = [];
  localTimes: AccountReadingSettlement[] = [];
}

function invalid(): Error { return new Error('Invalid account reading data'); }

export function accountReadingWriterValid(writer: string): boolean {
  return typeof writer === 'string' && /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/.test(writer);
}

function bounded(value: number, max: number): number {
  if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < 0 || value > max) { throw invalid(); }
  return value;
}

export function accountReadingContributionKey(value: AccountReadingContribution): string {
  return value.writer + ':' + value.bookId + ':' + value.parserVersion;
}

export function validateAccountReadingContribution(raw: AccountReadingContribution): AccountReadingContribution {
  if (!raw || typeof raw !== 'object' || !accountReadingWriterValid(raw.writer) || !progressSyncIdValid(raw.bookId)) { throw invalid(); }
  const keys = Object.keys(raw);
  if (keys.length !== CONTRIBUTION_KEYS.length || !keys.every((key: string): boolean => CONTRIBUTION_KEYS.includes(key))) { throw invalid(); }
  const value = new AccountReadingContribution();
  value.writer = raw.writer;
  value.bookId = raw.bookId;
  value.parserVersion = bounded(raw.parserVersion, 1000000);
  value.baselineMs = bounded(raw.baselineMs, MAX_DURATION_MS);
  value.addedMs = bounded(raw.addedMs, MAX_DURATION_MS);
  if (raw.position !== null) {
    const position = validateProgressSyncRecord(raw.position);
    // Downloaded duration never enters the ordinary progress restore.
    if (position.id !== value.bookId || position.parserVersion !== value.parserVersion || position.readMs !== 0) { throw invalid(); }
    value.position = position;
  }
  return value;
}

function mergeContribution(a: AccountReadingContribution, b: AccountReadingContribution): AccountReadingContribution {
  const value = new AccountReadingContribution();
  value.writer = a.writer;
  value.bookId = a.bookId;
  value.parserVersion = a.parserVersion;
  value.baselineMs = Math.max(a.baselineMs, b.baselineMs);
  value.addedMs = Math.max(a.addedMs, b.addedMs);
  value.position = a.position && b.position ? mergeProgressRecord(a.position, b.position) : a.position || b.position;
  return value;
}

function contributionChanged(a: AccountReadingContribution, b: AccountReadingContribution): boolean {
  if (a.baselineMs !== b.baselineMs || a.addedMs !== b.addedMs) { return true; }
  if (a.position && b.position) { return progressSyncRecordChanged(a.position, b.position); }
  return a.position !== b.position;
}

/** Count copied legacy totals once per book. The same writer can report its
 * lifetime book counter on more than one parser revision. Count that once, too. */
export function summarizeAccountReading(contributions: AccountReadingContribution[]): AccountReadingSummary {
  if (!Array.isArray(contributions) || contributions.length > ACCOUNT_READING_MAX_ROWS) { throw invalid(); }
  const baseline = new Map<string, number>();
  const additions = new Map<string, number>();
  const writerBooks = new Map<string, string>();
  const progress = new Map<string, ProgressSyncRecord>();
  for (const raw of contributions) {
    const value = validateAccountReadingContribution(raw);
    baseline.set(value.bookId, Math.max(baseline.get(value.bookId) || 0, value.baselineMs));
    const writerBook = value.writer + ':' + value.bookId;
    additions.set(writerBook, Math.max(additions.get(writerBook) || 0, value.addedMs));
    writerBooks.set(writerBook, value.bookId);
    if (value.position) {
      const key = progressSyncRecordKey(value.position);
      const previous = progress.get(key);
      progress.set(key, previous ? mergeProgressRecord(previous, value.position) : value.position);
    }
  }
  const result = new AccountReadingSummary();
  const totals = new Map<string,number>();
  baseline.forEach((duration: number,bookId: string): void => { totals.set(bookId,duration); });
  additions.forEach((duration: number,key: string): void => {
    const book = writerBooks.get(key); if (!book) { throw invalid(); }
    totals.set(book,(totals.get(book)||0)+duration);
  });
  totals.forEach((duration: number,bookId: string): void => {
    if (!Number.isSafeInteger(duration)) { throw invalid(); }
    const row = new AccountReadingBookTime(); row.bookId=bookId; row.totalMs=duration; result.bookTimes.push(row);
    result.totalMs += duration;
  });
  result.bookTimes.sort((a: AccountReadingBookTime,b: AccountReadingBookTime): number => a.bookId < b.bookId ? -1 : a.bookId === b.bookId ? 0 : 1);
  if (!Number.isSafeInteger(result.totalMs)) { throw invalid(); }
  progress.forEach((position: ProgressSyncRecord): void => { result.progress.records.push(position); });
  result.progress.records.sort((a: ProgressSyncRecord, b: ProgressSyncRecord): number => {
    if (a.id !== b.id) { return a.id < b.id ? -1 : 1; }
    return a.parserVersion - b.parserVersion;
  });
  return result;
}

/** Fresh local time already represented in an account summary. Baselines are
 * shared across writers and must not be attributed to a specific installation. */
export function accountReadingWriterAddedMs(contributions: AccountReadingContribution[], writer: string): number {
  if (!Array.isArray(contributions) || contributions.length > ACCOUNT_READING_MAX_ROWS || !accountReadingWriterValid(writer)) { throw invalid(); }
  const byBook = new Map<string, number>();
  for (const raw of contributions) {
    const value = validateAccountReadingContribution(raw);
    if (value.writer === writer) {
      byBook.set(value.bookId, Math.max(byBook.get(value.bookId) || 0, value.addedMs));
    }
  }
  let totalMs = 0;
  byBook.forEach((duration: number): void => { totalMs += duration; });
  if (!Number.isSafeInteger(totalMs)) { throw invalid(); }
  return totalMs;
}

function parseCloudContribution(payload: string): AccountReadingContribution {
  try { return validateAccountReadingContribution(JSON.parse(payload) as AccountReadingContribution); }
  catch (_) { throw invalid(); }
}

/** Only local records belonging to this writer can be written back. A cloud
 * row key is derived from the account-scoped writer, content ID and parser
 * revision by the platform adapter. Reject ambiguous cloud identities. */
export function planAccountReadingSync(local: AccountReadingContribution[], remoteRows: AccountReadingCloudRow[],
  ownKeys: string[], writer: string, floors: AccountReadingFloor[] = []): AccountReadingSyncPlan {
  if (!accountReadingWriterValid(writer) || !Array.isArray(local) || !Array.isArray(ownKeys) || !Array.isArray(remoteRows) ||
      local.length > ACCOUNT_READING_MAX_ROWS || remoteRows.length > ACCOUNT_READING_MAX_ROWS || ownKeys.length !== local.length ||
      !Array.isArray(floors) || floors.length > ACCOUNT_READING_MAX_ROWS) { throw invalid(); }
  const byRow = new Map<string, AccountReadingContribution>();
  const keysByIdentity = new Map<string, string>();
  for (const row of remoteRows) {
    if (!row || !progressSyncIdValid(row.recordKey) || typeof row.payload !== 'string' || !row.payload ||
        row.payload.length > ACCOUNT_READING_MAX_PAYLOAD || byRow.has(row.recordKey)) { throw invalid(); }
    const value = parseCloudContribution(row.payload);
    const identity = accountReadingContributionKey(value);
    if (keysByIdentity.has(identity)) { throw invalid(); }
    byRow.set(row.recordKey, value);
    keysByIdentity.set(identity, row.recordKey);
  }
  const floorByBook = new Map<string, AccountReadingFloor>();
  for (const raw of floors) {
    if (!raw || !progressSyncIdValid(raw.bookId) || floorByBook.has(raw.bookId)) { throw invalid(); }
    const floor = new AccountReadingFloor();
    floor.bookId = raw.bookId; floor.legacyMs = bounded(raw.legacyMs, MAX_DURATION_MS);
    floor.importedMs = bounded(raw.importedMs, MAX_DURATION_MS);
    floorByBook.set(floor.bookId, floor);
  }
  const remoteWriterBooks = new Map<string, AccountReadingContribution>();
  byRow.forEach((value: AccountReadingContribution): void => {
    const key = value.writer + ':' + value.bookId;
    const previous = remoteWriterBooks.get(key);
    if (!previous || previous.addedMs < value.addedMs) { remoteWriterBooks.set(key, value); }
  });
  const externalAdded = new Map<string, number>();
  const ownPublishedAdded = new Map<string, number>();
  remoteWriterBooks.forEach((value: AccountReadingContribution): void => {
    if (value.writer === writer) { ownPublishedAdded.set(value.bookId, value.addedMs); }
    else { externalAdded.set(value.bookId, (externalAdded.get(value.bookId) || 0) + value.addedMs); }
  });
  const capturedAdded = new Map<string, number>();
  for (const value of local) {
    if (!value || !progressSyncIdValid(value.bookId)) { throw invalid(); }
    capturedAdded.set(value.bookId, Math.max(capturedAdded.get(value.bookId) || 0, bounded(value.addedMs, MAX_DURATION_MS)));
  }
  floorByBook.forEach((floor: AccountReadingFloor): void => { if (!capturedAdded.has(floor.bookId)) { throw invalid(); } });
  const result = new AccountReadingSyncPlan();
  const seenOwn = new Set<string>();
  for (let index = 0; index < local.length; index++) {
    const value = validateAccountReadingContribution(local[index]);
    const rowKey = ownKeys[index];
    const identity = accountReadingContributionKey(value);
    const priorKey = keysByIdentity.get(identity);
    if (value.writer !== writer || !progressSyncIdValid(rowKey) || seenOwn.has(rowKey) || (priorKey && priorKey !== rowKey)) { throw invalid(); }
    seenOwn.add(rowKey);
    const floor = floorByBook.get(value.bookId);
    if (floor) {
      // Legacy records without provenance may already have been copied from
      // another device. Only the portion not covered by known contributions
      // is additive history. A later imported aggregate can include our own
      // current increments too. Actual post-activation time is never reduced.
      const other = externalAdded.get(value.bookId) || 0;
      const own = Math.max(ownPublishedAdded.get(value.bookId) || 0, capturedAdded.get(value.bookId) || 0);
      if (!Number.isSafeInteger(other) || !Number.isSafeInteger(other + own)) { throw invalid(); }
      value.baselineMs = Math.max(value.baselineMs, floor.legacyMs - other, floor.importedMs - other - own);
    }
    const previous = byRow.get(rowKey);
    if (previous && accountReadingContributionKey(previous) !== identity) { throw invalid(); }
    const next = previous ? mergeContribution(previous, value) : value;
    if (!previous || contributionChanged(previous, next)) {
      if (!previous && byRow.size >= ACCOUNT_READING_MAX_ROWS) { throw invalid(); }
      const row = new AccountReadingCloudRow();
      row.recordKey = rowKey;
      row.payload = JSON.stringify(next);
      result.writes.push(row);
      byRow.set(rowKey, next);
      keysByIdentity.set(identity, rowKey);
    }
  }
  const settlements = new Map<string, AccountReadingSettlement>();
  byRow.forEach((value: AccountReadingContribution): void => {
    result.contributions.push(value);
    if (value.writer !== writer) { return; }
    let item = settlements.get(value.bookId);
    if (!item) {
      item = new AccountReadingSettlement(); item.bookId = value.bookId;
      item.capturedAddedMs = capturedAdded.get(value.bookId) || 0;
      const floor = floorByBook.get(value.bookId);
      item.legacyMs = floor?.legacyMs || 0; item.importedMs = floor?.importedMs || 0;
      settlements.set(value.bookId, item);
    }
    item.baselineMs = Math.max(item.baselineMs, value.baselineMs);
    item.addedMs = Math.max(item.addedMs, value.addedMs);
  });
  settlements.forEach((item: AccountReadingSettlement): void => { result.localTimes.push(item); });
  const summary = summarizeAccountReading(result.contributions);
  result.progress = summary.progress;
  result.totalMs = summary.totalMs;
  result.bookTimes = summary.bookTimes;
  return result;
}
