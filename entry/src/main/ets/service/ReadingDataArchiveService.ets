import { ReadingDataArchive, ReadingDataArchiveSummary } from '../model/ReadingDataArchive';
import { ReadingDataArchiveStore, ReadingDataBookStoreSummary } from './ReadingDataArchiveStore';
import { ReadingDataValidationTasks } from './ReadingDataValidationTasks';
import { ReadingDataPreparedDomains } from '../model/ReadingDataValidationTypes';

export type ReadingDataDomain = 'organization' | 'rules' | 'preferences';
export interface ReadingDataDomainAdapter {
  domain: ReadingDataDomain;
  snapshot(): Promise<ReadingDataArchive>;
  preview(archive: ReadingDataArchive, guard: () => boolean): Promise<number>;
  restore(archive: ReadingDataArchive, guard: () => boolean): Promise<number>;
}

export class ReadingDataRestorePreview {
  scope: ReadingDataArchiveSummary = new ReadingDataArchiveSummary();
  books?: ReadingDataBookStoreSummary;
  organizationChanges: number = 0;
  ruleChanges: number = 0;
  preferenceChanges: number = 0;
}
export type ReadingDataApplyStatus = 'empty' | 'applied' | 'preserved' | 'failed' | 'canceled';
export class ReadingDataRestoreResult {
  booksStatus: ReadingDataApplyStatus = 'empty';
  organizationStatus: ReadingDataApplyStatus = 'empty';
  rulesStatus: ReadingDataApplyStatus = 'empty';
  preferencesStatus: ReadingDataApplyStatus = 'preserved';
  books?: ReadingDataBookStoreSummary;
  organizationChanges: number = 0;
  ruleChanges: number = 0;
  preferenceChanges: number = 0;
  complete: boolean = false;
}

/** One portable scope coordinator for local backup, WebDAV and future Huawei
 * adapters. No network or automatic provider grant is granted by this class.
 * Requires all owners' concrete adapters: a partial scope cannot masquerade
 * as a full export or restore. Separate DB/preferences cannot form one native
 * RDB transaction, so each adapter must commit its own atomic domain and the
 * result identifies domains that were already committed when a later fails. */
export class ReadingDataArchiveService {
  private static required(adapters: ReadingDataDomainAdapter[]): Map<string,ReadingDataDomainAdapter> {
    const map = new Map<string,ReadingDataDomainAdapter>();
    if (adapters.length !== 3) { throw new Error('All reading data domains must be available'); }
    for (const adapter of adapters) {
      if ((adapter.domain !== 'organization' && adapter.domain !== 'rules' && adapter.domain !== 'preferences') || map.has(adapter.domain)) {
        throw new Error('Invalid reading data domain adapter');
      }
      map.set(adapter.domain,adapter);
    }
    return map;
  }
  private static adapter(adapters: Map<string,ReadingDataDomainAdapter>, domain: ReadingDataDomain): ReadingDataDomainAdapter {
    const item = adapters.get(domain); if (!item) { throw new Error('Reading data domain is unavailable'); } return item;
  }
  private static assertActive(guard: () => boolean): void {
    if (!guard()) { throw new Error('Reading data operation canceled'); }
  }
  private static count(value: number): number {
    if (!Number.isSafeInteger(value) || value < 0) { throw new Error('Invalid reading data change count'); } return value;
  }
  static async snapshot(adapters: ReadingDataDomainAdapter[], guard: () => boolean = (): boolean => true): Promise<ReadingDataArchive> {
    const map = ReadingDataArchiveService.required(adapters); ReadingDataArchiveService.assertActive(guard);
    // The book projection also contains already retained pending entities.
    const archive = await ReadingDataArchiveStore.snapshotBooks();
    const extras:ReadingDataArchive[]=[];
    const domains: ReadingDataDomain[] = ['organization','rules','preferences'];
    for (const domain of domains) {
      ReadingDataArchiveService.assertActive(guard);
      const extra = await ReadingDataArchiveService.adapter(map,domain).snapshot();
      ReadingDataArchiveService.assertActive(guard);
      extras.push(extra);
    }
    const clean=await ReadingDataValidationTasks.mergeSnapshot(archive,extras);
    ReadingDataArchiveService.assertActive(guard);return clean;
  }

  static async preview(archive: ReadingDataArchive, adapters: ReadingDataDomainAdapter[],
    includePreferences: boolean, guard: () => boolean = (): boolean => true, completeLocalValidation: boolean = false): Promise<ReadingDataRestorePreview> {
    const map = ReadingDataArchiveService.required(adapters);
    ReadingDataArchiveService.assertActive(guard);
    const p=await ReadingDataValidationTasks.prepare(archive);
    ReadingDataArchiveService.assertActive(guard);
    return ReadingDataArchiveService.previewPrepared(p,map,includePreferences,guard,completeLocalValidation);
  }
  private static async previewPrepared(p: ReadingDataPreparedDomains,map: Map<string,ReadingDataDomainAdapter>,
    includePreferences: boolean,guard:()=>boolean,completeLocalValidation:boolean,checkBooks: boolean = true):Promise<ReadingDataRestorePreview>{
    const out = new ReadingDataRestorePreview(); out.scope = p.scope;
    ReadingDataArchiveService.assertActive(guard);
    if (checkBooks && p.books.books.length) { out.books = await ReadingDataArchiveStore.previewBooks(p.books,guard,completeLocalValidation); }
    if (p.organization.groups.length || p.organization.memberships.length) {
      ReadingDataArchiveService.assertActive(guard);
      out.organizationChanges = ReadingDataArchiveService.count(await ReadingDataArchiveService.adapter(map,'organization').preview(p.organization,guard));
    }
    if (p.rules.rules.length || p.rules.globalRulesEnabled.length) {
      ReadingDataArchiveService.assertActive(guard);
      out.ruleChanges = ReadingDataArchiveService.count(await ReadingDataArchiveService.adapter(map,'rules').preview(p.rules,guard));
    }
    if (includePreferences && p.preferences.preferences.length) {
      ReadingDataArchiveService.assertActive(guard);
      out.preferenceChanges = ReadingDataArchiveService.count(await ReadingDataArchiveService.adapter(map,'preferences').preview(p.preferences,guard));
    }
    ReadingDataArchiveService.assertActive(guard); return out;
  }

  static async restore(archive: ReadingDataArchive, adapters: ReadingDataDomainAdapter[],
    restorePreferences: boolean, guard: () => boolean = (): boolean => true, completeLocalValidation: boolean = false): Promise<ReadingDataRestoreResult> {
    const map = ReadingDataArchiveService.required(adapters);
    ReadingDataArchiveService.assertActive(guard);
    const p=await ReadingDataValidationTasks.prepare(archive);
    ReadingDataArchiveService.assertActive(guard);
    // A UI must first obtain explicit confirmation. Revalidate all selected
    // non-book domains before the first write. The book domain is first and
    // owns a fresh IMMEDIATE transaction, full source/anchor validation and
    // rollback on failure; another read-only full-source scan here would be
    // redundant, and would still not authorize its later writes.
    await ReadingDataArchiveService.previewPrepared(p,map,restorePreferences,guard,completeLocalValidation,false);
    const out = new ReadingDataRestoreResult();
    const books = p.books.books.length > 0;
    const organization = p.organization.groups.length > 0 || p.organization.memberships.length > 0;
    const rules = p.rules.rules.length > 0 || p.rules.globalRulesEnabled.length > 0;
    const preferences = restorePreferences && p.preferences.preferences.length > 0;
    out.booksStatus = books ? 'canceled' : 'empty';
    out.organizationStatus = organization ? 'canceled' : 'empty';
    out.rulesStatus = rules ? 'canceled' : 'empty';
    out.preferencesStatus = preferences ? 'canceled' : restorePreferences ? 'empty' : 'preserved';
    if (books) {
      if (!guard()) { return out; }
      try { out.books = await ReadingDataArchiveStore.restoreBooks(p.books,guard,completeLocalValidation); out.booksStatus = 'applied'; }
      catch (_) { out.booksStatus = guard() ? 'failed' : 'canceled'; return out; }
    }
    if (organization) {
      if (!guard()) { return out; }
      try {
        out.organizationChanges = ReadingDataArchiveService.count(await ReadingDataArchiveService.adapter(map,'organization').restore(p.organization,guard));
        out.organizationStatus = 'applied';
      } catch (_) { out.organizationStatus = guard() ? 'failed' : 'canceled'; return out; }
    }
    if (rules) {
      if (!guard()) { return out; }
      try {
        out.ruleChanges = ReadingDataArchiveService.count(await ReadingDataArchiveService.adapter(map,'rules').restore(p.rules,guard));
        out.rulesStatus = 'applied';
      } catch (_) { out.rulesStatus = guard() ? 'failed' : 'canceled'; return out; }
    }
    if (preferences) {
      if (!guard()) { return out; }
      try {
        out.preferenceChanges = ReadingDataArchiveService.count(await ReadingDataArchiveService.adapter(map,'preferences').restore(p.preferences,guard));
        out.preferencesStatus = 'applied';
      } catch (_) { out.preferencesStatus = guard() ? 'failed' : 'canceled'; return out; }
    }
    out.complete = true; return out;
  }
}
