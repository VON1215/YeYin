import { ReadingDataArchive, ReadingDataPreference, parseReadingDataArchive } from '../model/ReadingDataArchive';
import { preferenceUpdates } from '../model/ReadingDataPreferences';
import { ReadingDataDomain, ReadingDataDomainAdapter } from './ReadingDataArchiveService';
import { Library } from './Library';
import { AppAppearance } from './AppAppearance';

/** Same typed migration scope for local backup and provider-approved sync.
 * Separate appearance preference/native store requires compensation after a
 * later Library batch failure; any uncertain rollback is a reported failure. */
export class ReadingDataPreferencesV2 implements ReadingDataDomainAdapter {
  domain: ReadingDataDomain = 'preferences';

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
    return preferenceUpdates(local,incoming).length;
  }

  async restore(archive: ReadingDataArchive, guard: () => boolean): Promise<number> {
    const incoming = this.clean(archive);
    if (!guard()) { throw new Error('Preference operation canceled'); }
    const local = await this.snapshot();
    const updates = preferenceUpdates(local,incoming);
    const appearance = updates.find((row: ReadingDataPreference): boolean => row.key === 'appAppearance');
    const previousAppearance = local.preferences.find((row: ReadingDataPreference): boolean => row.key === 'appAppearance');
    const remaining = new ReadingDataArchive();
    remaining.preferences = incoming.preferences.filter((row: ReadingDataPreference): boolean => row.key !== 'appAppearance');
    let appeared = false;
    try {
      if (!guard()) { throw new Error('Preference operation canceled'); }
      if (appearance && previousAppearance) {
        await AppAppearance.setMode(Library.context,String(appearance.value),appearance,previousAppearance,guard);
        appeared = true;
      }
      if (!guard()) { throw new Error('Preference operation canceled'); }
      const count = remaining.preferences.length ? await Library.restorePortablePreferencesV2(remaining,guard) : 0;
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
