import { ReadingDataArchive, ReadingDataArchiveSummary } from '../model/ReadingDataArchive';
import { ReadingDataArchiveStore, ReadingDataBookStoreSummary } from './ReadingDataArchiveStore';
import { ReadingDataValidationTasks } from './ReadingDataValidationTasks';
import { ReadingDataPreparedDomains, ReadingDataDomainLocalResult } from '../model/ReadingDataValidationTypes';

export type ReadingDataDomain = 'organization' | 'rules' | 'preferences';
export interface ReadingDataDomainAdapter {
  domain: ReadingDataDomain;
  snapshot(): Promise<ReadingDataArchive>;
  preview(archive: ReadingDataArchive, guard: () => boolean): Promise<number>;
  restore(archive: ReadingDataArchive, guard: () => boolean): Promise<number>;
  previewLocal?(archive: ReadingDataArchive, guard:()=>boolean): Promise<ReadingDataDomainLocalResult>;
  restoreLocal?(archive: ReadingDataArchive, guard:()=>boolean): Promise<ReadingDataDomainLocalResult>;
}

export class ReadingDataRestorePreview {
  scope: ReadingDataArchiveSummary = new ReadingDataArchiveSummary();
  books?: ReadingDataBookStoreSummary;
  organizationChanges: number = 0;
  ruleChanges: number = 0;
  preferenceChanges: number = 0;
  organizationConflicts: number = 0; ruleConflicts: number = 0; preferenceConflicts: number = 0;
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
  organizationConflicts: number = 0; ruleConflicts: number = 0; preferenceConflicts: number = 0;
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
    includePreferences: boolean, guard: () => boolean = (): boolean => true, completeLocalValidation: boolean = false, localImport: boolean = false): Promise<ReadingDataRestorePreview> {
    const map = ReadingDataArchiveService.required(adapters);
    ReadingDataArchiveService.assertActive(guard);
    let p:ReadingDataPreparedDomains;try{p=await ReadingDataValidationTasks.prepare(archive);}catch(e){if(localImport){throw new Error('local-preview-validation');}throw new Error((e as Error).message);}
    ReadingDataArchiveService.assertActive(guard);
    return ReadingDataArchiveService.previewPrepared(p,map,includePreferences,guard,completeLocalValidation,true,localImport);
  }
  private static async previewPrepared(p: ReadingDataPreparedDomains,map: Map<string,ReadingDataDomainAdapter>,
    includePreferences: boolean,guard:()=>boolean,completeLocalValidation:boolean,checkBooks: boolean = true,localImport:boolean=false):Promise<ReadingDataRestorePreview>{
    const out = new ReadingDataRestorePreview(); out.scope = p.scope;
    ReadingDataArchiveService.assertActive(guard);
    if (checkBooks && p.books.books.length) {
      try { out.books = await ReadingDataArchiveStore.previewBooks(p.books,guard,completeLocalValidation,localImport); }
      catch(e){if(localImport){throw new Error('local-preview-books');}throw new Error((e as Error).message);}
    }
    if (p.organization.groups.length || p.organization.memberships.length) {
      ReadingDataArchiveService.assertActive(guard);
      try {
        const adapter=ReadingDataArchiveService.adapter(map,'organization');
        if(localImport&&adapter.previewLocal){const r=await adapter.previewLocal(p.organization,guard);out.organizationChanges=ReadingDataArchiveService.count(r.changes);out.organizationConflicts=ReadingDataArchiveService.count(r.conflicts);}
        else{out.organizationChanges=ReadingDataArchiveService.count(await adapter.preview(p.organization,guard));}
      }catch(e){if(localImport){throw new Error('local-preview-organization');}throw new Error((e as Error).message);}
    }
    if (p.rules.rules.length || p.rules.globalRulesEnabled.length) {
      ReadingDataArchiveService.assertActive(guard);
      try {
        const adapter=ReadingDataArchiveService.adapter(map,'rules');
        if(localImport&&adapter.previewLocal){const r=await adapter.previewLocal(p.rules,guard);out.ruleChanges=ReadingDataArchiveService.count(r.changes);out.ruleConflicts=ReadingDataArchiveService.count(r.conflicts);}
        else{out.ruleChanges=ReadingDataArchiveService.count(await adapter.preview(p.rules,guard));}
      }catch(e){if(localImport){throw new Error('local-preview-rules');}throw new Error((e as Error).message);}
    }
    if (includePreferences && p.preferences.preferences.length) {
      ReadingDataArchiveService.assertActive(guard);
      try {
        const adapter=ReadingDataArchiveService.adapter(map,'preferences');
        if(localImport&&adapter.previewLocal){const r=await adapter.previewLocal(p.preferences,guard);out.preferenceChanges=ReadingDataArchiveService.count(r.changes);out.preferenceConflicts=ReadingDataArchiveService.count(r.conflicts);}
        else{out.preferenceChanges=ReadingDataArchiveService.count(await adapter.preview(p.preferences,guard));}
      }catch(e){if(localImport){throw new Error('local-preview-preferences');}throw new Error((e as Error).message);}
    }
    ReadingDataArchiveService.assertActive(guard); return out;
  }

  static async restore(archive: ReadingDataArchive, adapters: ReadingDataDomainAdapter[],
    restorePreferences: boolean, guard: () => boolean = (): boolean => true, completeLocalValidation: boolean = false, localImport: boolean = false): Promise<ReadingDataRestoreResult> {
    const map = ReadingDataArchiveService.required(adapters);
    ReadingDataArchiveService.assertActive(guard);
    let p:ReadingDataPreparedDomains;try{p=await ReadingDataValidationTasks.prepare(archive);}catch(e){if(localImport){throw new Error('local-preview-validation');}throw new Error((e as Error).message);}
    ReadingDataArchiveService.assertActive(guard);
    // A UI must first obtain explicit confirmation. Revalidate all selected
    // non-book domains before the first write. The book domain is first and
    // owns a fresh IMMEDIATE transaction, full source/anchor validation and
    // rollback on failure; another read-only full-source scan here would be
    // redundant, and would still not authorize its later writes.
    await ReadingDataArchiveService.previewPrepared(p,map,restorePreferences,guard,completeLocalValidation,false,localImport);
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
      try { out.books = await ReadingDataArchiveStore.restoreBooks(p.books,guard,completeLocalValidation,localImport); out.booksStatus = 'applied'; }
      catch (_) { out.booksStatus = guard() ? 'failed' : 'canceled'; return out; }
    }
    if (organization) {
      if (!guard()) { return out; }
      try {
        const adapter=ReadingDataArchiveService.adapter(map,'organization');
        if(localImport&&adapter.restoreLocal){const r=await adapter.restoreLocal(p.organization,guard);out.organizationChanges=ReadingDataArchiveService.count(r.changes);out.organizationConflicts=ReadingDataArchiveService.count(r.conflicts);}
        else{out.organizationChanges=ReadingDataArchiveService.count(await adapter.restore(p.organization,guard));}
        out.organizationStatus = 'applied';
      } catch (_) { out.organizationStatus = guard() ? 'failed' : 'canceled'; return out; }
    }
    if (rules) {
      if (!guard()) { return out; }
      try {
        const adapter=ReadingDataArchiveService.adapter(map,'rules');
        if(localImport&&adapter.restoreLocal){const r=await adapter.restoreLocal(p.rules,guard);out.ruleChanges=ReadingDataArchiveService.count(r.changes);out.ruleConflicts=ReadingDataArchiveService.count(r.conflicts);}
        else{out.ruleChanges=ReadingDataArchiveService.count(await adapter.restore(p.rules,guard));}
        out.rulesStatus = 'applied';
      } catch (_) { out.rulesStatus = guard() ? 'failed' : 'canceled'; return out; }
    }
    if (preferences) {
      if (!guard()) { return out; }
      try {
        const adapter=ReadingDataArchiveService.adapter(map,'preferences');
        if(localImport&&adapter.restoreLocal){const r=await adapter.restoreLocal(p.preferences,guard);out.preferenceChanges=ReadingDataArchiveService.count(r.changes);out.preferenceConflicts=ReadingDataArchiveService.count(r.conflicts);}
        else{out.preferenceChanges=ReadingDataArchiveService.count(await adapter.restore(p.preferences,guard));}
        out.preferencesStatus = 'applied';
      } catch (_) { out.preferencesStatus = guard() ? 'failed' : 'canceled'; return out; }
    }
    out.complete = true; return out;
  }
}
