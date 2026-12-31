import { ReadingDataArchive, ReadingDataPreference, parseReadingDataArchive } from '../model/ReadingDataArchive';
import { preferenceUpdates, preferenceRow, legacyDefaultPreferenceConflict, localPreferenceUpdates } from '../model/ReadingDataPreferences';
import { ReadingDataDomain, ReadingDataDomainAdapter } from './ReadingDataArchiveService';
import { Library } from './Library';
import { AppAppearance } from './AppAppearance';
import { ReadingDataRevisionJournal } from './ReadingDataRevisionJournal';
import { ReadingDataDomainLocalResult } from '../model/ReadingDataValidationTypes';

/** Same typed migration scope for local backup and provider-approved sync.
 * Separate appearance preference/native store requires compensation after a
 * later Library batch failure; any uncertain rollback is a reported failure. */
export class ReadingDataPreferencesV2 implements ReadingDataDomainAdapter {
  domain: ReadingDataDomain = 'preferences';
  private allowLegacyDefault: boolean = false;
  constructor(allowLegacyDefault: boolean = false) { this.allowLegacyDefault = allowLegacyDefault; }

  private clean(archive: ReadingDataArchive): ReadingDataArchive {
    const value = parseReadingDataArchive(JSON.stringify(archive));
    if (value.books.length || value.groups.length || value.memberships.length || value.rules.length || value.globalRulesEnabled.length) {
      throw new Error('Invalid portable preferences scope');
    }
    return value;
  }

  async snapshot(): Promise<ReadingDataArchive> {
    const archive = await Library.snapshotPortablePreferencesV2();
    archive.preferences.push(await AppAppearance.snapshotPortableMode());
    return this.clean(archive);
  }

  async preview(archive: ReadingDataArchive, guard: () => boolean): Promise<number> {
    const incoming = this.clean(archive);
    if (!guard()) { throw new Error('Preference operation canceled'); }
    const local = await this.snapshot();
    if (!guard()) { throw new Error('Preference operation canceled'); }
    return preferenceUpdates(local,incoming,this.allowLegacyDefault).length;
  }

  async previewLocal(archive: ReadingDataArchive, guard:()=>boolean): Promise<ReadingDataDomainLocalResult> {
    const incoming=this.clean(archive);if(!guard()){throw new Error('Preference operation canceled');}
    const local=await this.snapshot();if(!guard()){throw new Error('Preference operation canceled');}
    const plan=localPreferenceUpdates(local,incoming);const result=new ReadingDataDomainLocalResult();result.changes=plan.updates.length;result.conflicts=plan.conflicts;return result;
  }
  async restoreLocal(archive: ReadingDataArchive,guard:()=>boolean): Promise<ReadingDataDomainLocalResult> {
    const result=new ReadingDataDomainLocalResult();result.changes=await this.restore(archive,guard,result);return result;
  }
  async restore(archive: ReadingDataArchive, guard: () => boolean, localReport?: ReadingDataDomainLocalResult): Promise<number> {
    const incoming = this.clean(archive);
    if (!guard()) { throw new Error('Preference operation canceled'); }
    const local = await this.snapshot();
        const appearanceLocal=new ReadingDataArchive();appearanceLocal.preferences=local.preferences.filter(r=>r.key==='appAppearance');
    const appearanceIncoming=new ReadingDataArchive();appearanceIncoming.preferences=incoming.preferences.filter(r=>r.key==='appAppearance');
    const plan=localReport?localPreferenceUpdates(appearanceLocal,appearanceIncoming):undefined;
    if(localReport&&plan){localReport.conflicts+=plan.conflicts;}
    const updates = plan?plan.updates:preferenceUpdates(local,incoming,this.allowLegacyDefault);
    let appearance = updates.find((row: ReadingDataPreference): boolean => row.key === 'appAppearance');
    const previousAppearance = local.preferences.find((row: ReadingDataPreference): boolean => row.key === 'appAppearance');
    const remaining = new ReadingDataArchive();
    remaining.preferences = incoming.preferences.filter((row: ReadingDataPreference): boolean => row.key !== 'appAppearance');
    let appeared = false;
    try {
      if (!guard()) { throw new Error('Preference operation canceled'); }
      if (appearance && previousAppearance) {
        if ((this.allowLegacyDefault||localReport!==undefined) && legacyDefaultPreferenceConflict(previousAppearance,appearance)) {
          appearance = preferenceRow(appearance.key,appearance.value,await ReadingDataRevisionJournal.reserveRevision(Library.db()));
        }
        await AppAppearance.setMode(Library.context,String(appearance.value),appearance,previousAppearance,guard);
        appeared = true;
      }
      if (!guard()) { throw new Error('Preference operation canceled'); }
      const count = remaining.preferences.length ? await Library.restorePortablePreferencesV2(remaining,guard,this.allowLegacyDefault||localReport!==undefined,localReport) : 0;
      return count + (appeared ? 1 : 0);
    } catch (_) {
      if (appeared && appearance && previousAppearance) {
        try {
          // Compare with our exact committed revision; never overwrite a newer
          // user change merely to implement compensation after a failed import.
          await AppAppearance.setMode(Library.context,String(previousAppearance.value),previousAppearance,appearance);
        } catch (_) { throw new Error('Preference restore incomplete; appearance rollback not confirmed'); }
      }
      throw new Error('Portable preferences not restored');
    }
  }
}
