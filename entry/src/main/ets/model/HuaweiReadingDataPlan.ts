import { ReadingDataArchive, ReadingDataEntityFragment, READING_DATA_MAX_ENTITY_COUNT, READING_DATA_MAX_ENTITY_BYTES,
  READING_DATA_MAX_FRAGMENT_BYTES, assembleReadingDataEntityFragments, readingDataEntityFragments,
  readingDataUtf8Bytes, parseReadingDataArchive, mergeReadingDataArchives } from './ReadingDataArchive';

// Planning only. NOT registered with current Huawei development/production
// schema or the progress-only fixture. Provider encrypted-field limit must
// be proved separately using the newly approved real synthetic fixture.
export const HUAWEI_READING_DATA_RECORD_TYPE: string = 'readingArchive';
const CLOUD_ENTITY_FORMAT: string = 'yueting-huawei-reading-data';
export type HuaweiReadingDataKeyer = (writer: string, entityKey: string) => Promise<string>;
export class HuaweiReadingDataRow {
  recordKey: string = '';
  payload: string = '';
}
class HuaweiReadingDataEnvelope {
  format: string = CLOUD_ENTITY_FORMAT;
  version: number = 2;
  writer: string = '';
  entityKey: string = '';
  fragment: string = '';
}
class HuaweiReadingDataDecoded {
  archive: ReadingDataArchive = new ReadingDataArchive();
  records: Map<string, HuaweiReadingDataEnvelope> = new Map();
}
export class HuaweiReadingDataPlan {
  writes: HuaweiReadingDataRow[] = [];
  merged: ReadingDataArchive = new ReadingDataArchive();
}
function invalidHuaweiData(): Error { return new Error('Invalid Huawei reading data entity'); }
function validWriter(writer: string): boolean { return /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(writer); }
function validCloudKey(key: string): boolean { return /^[a-f0-9]{64}$/.test(key); }
function validateProviderLimit(limit: number): void {
  if (!Number.isSafeInteger(limit) || limit <= 0 || limit > READING_DATA_MAX_ENTITY_BYTES) { throw invalidHuaweiData(); }
}
function exactKeys(value: Object, expected: string[]): boolean {
  return !!value && typeof value === 'object' && !Array.isArray(value) &&
    Object.keys(value).length === expected.length && expected.every((key: string): boolean => Object.keys(value).includes(key));
}
function fragmentForKey(archive: ReadingDataArchive, key: string): ReadingDataEntityFragment {
  const f = readingDataEntityFragments(archive).find((item: ReadingDataEntityFragment): boolean => item.key === key);
  if (!f) { throw invalidHuaweiData(); } return f;
}
function mapFragments(archive: ReadingDataArchive): Map<string, ReadingDataEntityFragment> {
  const out = new Map<string, ReadingDataEntityFragment>();
  for (const f of readingDataEntityFragments(archive)) { out.set(f.key, f); }
  return out;
}
export async function encodeHuaweiReadingDataRow(writer: string, fragment: ReadingDataEntityFragment,
  keyFor: HuaweiReadingDataKeyer, providerLimit: number): Promise<HuaweiReadingDataRow> {
  validateProviderLimit(providerLimit); if (!validWriter(writer)) { throw invalidHuaweiData(); }
  const checked = fragmentForKey(assembleReadingDataEntityFragments([fragment]),fragment.key);
  const row = new HuaweiReadingDataRow(); row.recordKey = await keyFor(writer, checked.key);
  if (!validCloudKey(row.recordKey)) { throw invalidHuaweiData(); }
  const env = new HuaweiReadingDataEnvelope(); env.writer = writer; env.entityKey = checked.key; env.fragment = checked.payload;
  row.payload = JSON.stringify(env); readingDataUtf8Bytes(row.payload,providerLimit);
  return row;
}
export async function decodeHuaweiReadingDataRows(rows: HuaweiReadingDataRow[], keyFor: HuaweiReadingDataKeyer,
  providerLimit: number): Promise<HuaweiReadingDataDecoded> {
  validateProviderLimit(providerLimit);
  if (!Array.isArray(rows) || rows.length > READING_DATA_MAX_ENTITY_COUNT) { throw invalidHuaweiData(); }
  const out = new HuaweiReadingDataDecoded(); const byWriter = new Map<string, ReadingDataEntityFragment[]>(); let bytes = 0;
  for (const row of rows) {
    if (!exactKeys(row,['recordKey','payload']) || !validCloudKey(row.recordKey) || out.records.has(row.recordKey)) { throw invalidHuaweiData(); }
    bytes += readingDataUtf8Bytes(row.payload,providerLimit);
    if (bytes > READING_DATA_MAX_FRAGMENT_BYTES) { throw invalidHuaweiData(); }
    const env = JSON.parse(row.payload) as HuaweiReadingDataEnvelope;
    if (!exactKeys(env,['format','version','writer','entityKey','fragment']) || env.format !== CLOUD_ENTITY_FORMAT ||
        env.version !== 2 || !validWriter(env.writer) || typeof env.entityKey !== 'string' || typeof env.fragment !== 'string' ||
        await keyFor(env.writer,env.entityKey) !== row.recordKey) { throw invalidHuaweiData(); }
    const f = new ReadingDataEntityFragment(); f.key = env.entityKey; f.payload = env.fragment;
    // A complete entity is independently checked before any mixed archive can
    // become visible; no partial note/rule fragments or opaque arbitrary data.
    const checked = fragmentForKey(assembleReadingDataEntityFragments([f]), f.key);
    if (checked.payload !== env.fragment) { throw invalidHuaweiData(); }
    const list = byWriter.get(env.writer) || []; list.push(checked); byWriter.set(env.writer,list);
    out.records.set(row.recordKey,env);
  }
  const writers = Array.from(byWriter.keys()).sort();
  for (const writer of writers) { out.archive = mergeReadingDataArchives(out.archive,assembleReadingDataEntityFragments(byWriter.get(writer) || [])); }
  return out;
}
/** Plan per-writer changed contributions only. Remote-only records, identical
 * merged values and stale local records are never copied into this writer.
 * The caller must prove a newly consented scope, actual local mutation
 * provenance and provider size before dispatch; this plan performs no I/O. */
export async function planHuaweiReadingData(local: ReadingDataArchive, remoteRows: HuaweiReadingDataRow[],
  writer: string, keyFor: HuaweiReadingDataKeyer, providerLimit: number): Promise<HuaweiReadingDataPlan> {
  validateProviderLimit(providerLimit); if (!validWriter(writer)) { throw invalidHuaweiData(); }
  const clean = parseReadingDataArchive(JSON.stringify(local));
  const remote = await decodeHuaweiReadingDataRows(remoteRows,keyFor,providerLimit);
  const out = new HuaweiReadingDataPlan(); out.merged = mergeReadingDataArchives(remote.archive,clean);
  const remoteByKey = mapFragments(remote.archive); const mergedByKey = mapFragments(out.merged);
  let created = 0; let bytes = 0;
  for (const item of readingDataEntityFragments(clean)) {
    const previousRemote = remoteByKey.get(item.key);
    const merged = mergedByKey.get(item.key);
    if (!merged || (previousRemote && previousRemote.payload === merged.payload)) { continue; }
    const key = await keyFor(writer,item.key); if (!validCloudKey(key)) { throw invalidHuaweiData(); }
    const own = remote.records.get(key); let value = item;
    if (own) {
      if (own.writer !== writer || own.entityKey !== item.key) { throw invalidHuaweiData(); }
      const old = new ReadingDataEntityFragment(); old.key = own.entityKey; old.payload = own.fragment;
      const combined = mergeReadingDataArchives(assembleReadingDataEntityFragments([old]),assembleReadingDataEntityFragments([item]));
      value = fragmentForKey(combined,item.key);
      if (value.payload === own.fragment) { continue; }
    } else if (remoteRows.length + ++created > READING_DATA_MAX_ENTITY_COUNT) { throw invalidHuaweiData(); }
    const row = await encodeHuaweiReadingDataRow(writer,value,keyFor,providerLimit);
    if (row.recordKey !== key) { throw invalidHuaweiData(); }
    bytes += readingDataUtf8Bytes(row.payload,providerLimit);
    if (bytes > READING_DATA_MAX_FRAGMENT_BYTES) { throw invalidHuaweiData(); }
    out.writes.push(row);
  }
  return out;
}
