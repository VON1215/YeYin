import { ReadingDataArchive, ReadingDataRule, ReadingDataRuleFlag, readingDataRuleKey,
  parseReadingDataArchive, readingDataBookIdValid } from './ReadingDataArchive';
import { ReplacementRule, normalizeRules } from '../service/Replacements';

export function legacyReplacementScope(bookId: string, rules: ReplacementRule[], flag: string = ''): ReadingDataArchive {
  if (bookId !== '' && !readingDataBookIdValid(bookId)) { throw new Error('Invalid replacement scope'); }
  const a = new ReadingDataArchive();
  const normalized = normalizeRules(rules);
  for (let i = 0; i < normalized.length; i++) {
    const row = new ReadingDataRule(); row.bookId = bookId; row.from = normalized[i].from;
    row.to = normalized[i].to; row.position = i; a.rules.push(row);
  }
  if (flag !== '') {
    if (!bookId || (flag !== 'true' && flag !== 'false')) { throw new Error('Invalid replacement scope flag'); }
    const f = new ReadingDataRuleFlag(); f.bookId = bookId; f.enabled = flag === 'true'; a.globalRulesEnabled.push(f);
  }
  return parseReadingDataArchive(JSON.stringify(a));
}

/** The journal is authoritative once a rule was actually changed or accepted.
 * A stale migration-only preference must not resurrect a tombstone. */
export function overlayReplacementJournal(legacy: ReadingDataArchive, journal: ReadingDataArchive): ReadingDataArchive {
  const out = new ReadingDataArchive(); const rules = new Map<string,ReadingDataRule>(); const flags = new Map<string,ReadingDataRuleFlag>();
  for (const row of legacy.rules) { rules.set(readingDataRuleKey(row),row); }
  for (const row of journal.rules) { rules.set(readingDataRuleKey(row),row); }
  for (const row of legacy.globalRulesEnabled) { flags.set(row.bookId,row); }
  for (const row of journal.globalRulesEnabled) { flags.set(row.bookId,row); }
  rules.forEach((r: ReadingDataRule): void => { out.rules.push(r); });
  flags.forEach((r: ReadingDataRuleFlag): void => { out.globalRulesEnabled.push(r); });
  return parseReadingDataArchive(JSON.stringify(out));
}
export function projectReplacementRules(a: ReadingDataArchive, bookId: string): ReplacementRule[] {
  return a.rules.filter((r: ReadingDataRule): boolean => r.bookId === bookId && !r.deleted)
    .sort((a: ReadingDataRule,b: ReadingDataRule): number => a.position-b.position || (a.from < b.from ? -1 : a.from > b.from ? 1 : 0))
    .map((r: ReadingDataRule): ReplacementRule => { const out = new ReplacementRule(); out.from = r.from; out.to = r.to; return out; });
}
export function replacementRuleDraft(a: ReadingDataArchive, bookId: string, next: ReplacementRule[]): ReadingDataArchive {
  const rows = legacyReplacementScope(bookId,next).rules.sort((a: ReadingDataRule,b: ReadingDataRule): number => a.position-b.position);
  const current = a.rules.filter((r: ReadingDataRule): boolean => r.bookId === bookId && !r.deleted);
  const draft = new ReadingDataArchive();
  for (const row of rows) {
    const old = current.find((r: ReadingDataRule): boolean => r.from === row.from);
    if (!old || old.to !== row.to || old.position !== row.position) { draft.rules.push(row); }
  }
  for (const old of current) {
    if (!rows.some((r: ReadingDataRule): boolean => old.from === r.from)) {
      const tomb = new ReadingDataRule(); tomb.bookId = bookId; tomb.from = old.from; tomb.deleted = true; draft.rules.push(tomb);
    }
  }
  return draft;
}
export function ruleFlagDraft(a: ReadingDataArchive, bookId: string, enabled: boolean): ReadingDataArchive {
  if (!readingDataBookIdValid(bookId)) { throw new Error('Invalid replacement scope'); }
  const draft = new ReadingDataArchive(); const old = a.globalRulesEnabled.find((r: ReadingDataRuleFlag): boolean => r.bookId === bookId);
  if ((old?.enabled || false) !== enabled) { const row = new ReadingDataRuleFlag(); row.bookId = bookId; row.enabled = enabled; draft.globalRulesEnabled.push(row); }
  return draft;
}
