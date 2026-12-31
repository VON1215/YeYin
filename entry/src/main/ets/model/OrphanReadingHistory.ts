/** Select only content identities already known to local reading storage. Never
 * infer identity from title, path, author, file extension or unresolved history. */
export const ORPHAN_HISTORY_CANDIDATE_SQL: string =
  "SELECT candidate.id FROM (SELECT id FROM books WHERE visible=0 UNION SELECT book_id AS id FROM pending_reading_backup " +
  "UNION SELECT json_extract(entity_key,'$[1]') AS id FROM pending_reading_data_v2 WHERE json_extract(entity_key,'$[0]') IN ('book','mark','note') " +
  "UNION SELECT json_extract(entity_key,'$[1]') AS id FROM reading_data_revision_journal WHERE json_extract(entity_key,'$[0]') IN ('mark','note')) candidate " +
  "WHERE candidate.id IS NOT NULL AND NOT EXISTS(SELECT 1 FROM books activeBook WHERE activeBook.visible=1 AND activeBook.id=candidate.id) ORDER BY candidate.id LIMIT ?";
/** Recheck inside the write transaction. A visible content ID or known
 * fingerprint alias always wins over a hidden row, including cross-source
 * metadata versus source-row aliases. Unknown fingerprints never match. */
export const ORPHAN_HISTORY_PROTECTION_SQL: string =
  "SELECT 1 FROM books visibleBook WHERE visibleBook.visible=1 AND (visibleBook.id=? OR " +
  "(COALESCE(json_extract(visibleBook.metadata,'$.fingerprint'),'')<>'' AND json_extract(visibleBook.metadata,'$.fingerprint')=" +
  "(SELECT json_extract(metadata,'$.fingerprint') FROM books WHERE id=?)) OR " +
  "EXISTS(SELECT 1 FROM sources oldSource JOIN sources activeSource ON oldSource.fingerprint=activeSource.fingerprint " +
  "WHERE oldSource.book_id=? AND activeSource.book_id=visibleBook.id AND oldSource.fingerprint<>'') OR " +
  "EXISTS(SELECT 1 FROM sources oldSource WHERE oldSource.book_id=? AND oldSource.fingerprint<>'' AND oldSource.fingerprint=json_extract(visibleBook.metadata,'$.fingerprint')) OR " +
  "EXISTS(SELECT 1 FROM sources activeSource WHERE activeSource.book_id=visibleBook.id AND activeSource.fingerprint<>'' AND activeSource.fingerprint=(SELECT json_extract(metadata,'$.fingerprint') FROM books WHERE id=?))) LIMIT 1";
export const ORPHAN_HISTORY_MAX_IDS: number = 10000;
