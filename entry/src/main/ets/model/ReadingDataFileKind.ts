export type ReadingDataFileKind = 'sqlite' | 'json' | 'invalid';

/** Classify the actual selected bytes. A JSON candidate still requires the
 * complete strict V1/V2/V3/V4 decoder; a SQLite candidate the Duokan schema. */
export function readingDataFileKind(bytes: Uint8Array): ReadingDataFileKind {
  const sqlite: number[] = [83,81,76,105,116,101,32,102,111,114,109,97,116,32,51,0];
  if (bytes.length >= sqlite.length && sqlite.every((v: number, i: number): boolean => bytes[i] === v)) {
    return 'sqlite';
  }
  if (!bytes.length) { return 'invalid'; }
  let i = bytes.length >= 3 && bytes[0] === 239 && bytes[1] === 187 && bytes[2] === 191 ? 3 : 0;
  while (i < bytes.length && (bytes[i] === 32 || bytes[i] === 9 || bytes[i] === 10 || bytes[i] === 13)) { i++; }
  return i === bytes.length || bytes[i] === 123 ? 'json' : 'invalid';
}
