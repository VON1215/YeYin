import { ReadingDataArchive, ReadingDataPreference, ReadingDataRevision, READING_DATA_PREFERENCE_KEYS,
  readingDataPreferenceValue, parseReadingDataArchive, compareReadingDataRevision } from './ReadingDataArchive';

export type PortablePreferenceValue = string | number | boolean;
export const READING_DATA_PREFERENCES_JOURNAL = 'readingDataPreferencesV2';

export function portablePreferenceDefault(key: string): PortablePreferenceValue {
  switch (key) {
    case 'shelfType': return 'classic';
    case 'screenTimeout': return 120;
    case 'animation': return 'none';
    case 'fontSize': return 22;
    case 'letterSpacing': return 0;
    case 'lineSpacing': return 10;
    case 'paragraphSpacing': return 14;
    case 'horizontalMargin': return 24;
    case 'verticalMargin': return 12;
    case 'headerMargin': case 'footerMargin': return 8;
    case 'bottomAlign': case 'hideReadingStatusBar': return true;
    case 'mixAudio': case 'volumePages': case 'traditional': return false;
    case 'theme': return 'paper';
    case 'fontFamily': return '';
    case 'appLanguage': case 'appAppearance': return 'system';
    case 'shelfSort:root': return 'title';
    case 'speechHighlight': return '#dce6c9';
    default: throw new Error('Unknown portable preference');
  }
}

/** Only known local storage encodings, never generic string coercion of arbitrary values. */
export function localPortablePreference(key: string, raw: PortablePreferenceValue): PortablePreferenceValue | undefined {
  if (!READING_DATA_PREFERENCE_KEYS.includes(key)) { return undefined; }
  const fallback = portablePreferenceDefault(key);
  let value = raw;
  if (typeof fallback === 'boolean' && typeof raw === 'string' && (raw === 'true' || raw === 'false')) {
    value = raw === 'true';
  } else if (typeof fallback === 'number' && typeof raw === 'string' && /^\d+(?:\.\d+)?$/.test(raw)) {
    value = Number(raw);
  }
  if (key === 'shelfType' && value === 'grid') { value = 'classic'; }
  try { return readingDataPreferenceValue(key, value); } catch (_) { return undefined; }
}
export function storedPortablePreference(key: string, value: PortablePreferenceValue): PortablePreferenceValue {
  const safe = readingDataPreferenceValue(key,value);
  return ['mixAudio','volumePages','screenTimeout'].includes(key) ? String(safe) : safe;
}
export function preferenceRow(key: string, value: PortablePreferenceValue, revision: ReadingDataRevision = new ReadingDataRevision()): ReadingDataPreference {
  const row = new ReadingDataPreference(); row.key = key; row.value = readingDataPreferenceValue(key,value); row.revision = revision;
  return row;
}
export function parsePreferenceJournal(raw: string): ReadingDataArchive {
  if (!raw) { return new ReadingDataArchive(); }
  const archive = parseReadingDataArchive(raw);
  if (archive.books.length || archive.groups.length || archive.memberships.length || archive.rules.length || archive.globalRulesEnabled.length) {
    throw new Error('Invalid portable preference journal');
  }
  return archive;
}
export function replacePreferenceRow(journal: ReadingDataArchive, key: string, row?: ReadingDataPreference): void {
  journal.preferences = journal.preferences.filter((item: ReadingDataPreference): boolean => item.key !== key);
  if (row) { journal.preferences.push(row); }
}
export function preferenceBaseline(key: string, current: PortablePreferenceValue | undefined, journal: ReadingDataArchive): ReadingDataPreference | undefined {
  if (current === undefined) { return undefined; }
  const old = journal.preferences.find((item: ReadingDataPreference): boolean => item.key === key);
  if (old && old.value !== current) { throw new Error('Portable preference revision no longer matches local value'); }
  return old || preferenceRow(key,current);
}
export function preferenceUpdates(local: ReadingDataArchive, incoming: ReadingDataArchive): ReadingDataPreference[] {
  const updates: ReadingDataPreference[] = [];
  for (const row of incoming.preferences) {
    const previous = local.preferences.find((item: ReadingDataPreference): boolean => item.key === row.key);
    if (!previous) { updates.push(row); continue; }
    const order = compareReadingDataRevision(previous.revision,row.revision);
    if (order === 0 && previous.value !== row.value) { throw new Error('Portable preference conflict requires explicit resolution'); }
    if (order < 0) { updates.push(row); }
  }
  return updates;
}
