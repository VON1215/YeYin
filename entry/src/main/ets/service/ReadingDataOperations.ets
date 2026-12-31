import { ReadingDataArchive } from '../model/ReadingDataArchive';
import { ReadingDataArchiveService, ReadingDataDomainAdapter, ReadingDataRestorePreview, ReadingDataRestoreResult } from './ReadingDataArchiveService';
import { ReadingDataOrganizationV2 } from './ReadingDataOrganizationV2';
import { ReadingDataReplacementV2 } from './ReadingDataReplacementV2';
import { ReadingDataPreferencesV2 } from './ReadingDataPreferencesV2';
import { ProgressAutoProvider } from './ProgressAutoProvider';
import { Speech } from './Speech';

/** A single production scope for files and both synchronization providers. */
export class ReadingDataOperations {
  static adapters(allowLegacyDefault: boolean = false): ReadingDataDomainAdapter[] {
    return [new ReadingDataOrganizationV2(), new ReadingDataReplacementV2(), new ReadingDataPreferencesV2(allowLegacyDefault)];
  }
  static idle(): boolean { return !Speech.activeBookId && !Speech.playing && !Speech.pausing; }
  static async snapshot(active: () => boolean): Promise<ReadingDataArchive> {
    return ReadingDataArchiveService.snapshot(ReadingDataOperations.adapters(),active);
  }
  static async preview(archive: ReadingDataArchive, preferences: boolean, active: () => boolean, completeLocalValidation: boolean = false, allowLegacyDefault: boolean = false, localImport: boolean = false): Promise<ReadingDataRestorePreview> {
    return ReadingDataArchiveService.preview(archive,ReadingDataOperations.adapters(allowLegacyDefault),preferences,(): boolean => active() && ReadingDataOperations.idle(),completeLocalValidation,localImport);
  }
  static async restoreLocal(archive: ReadingDataArchive, preferences: boolean, active: () => boolean): Promise<ReadingDataRestoreResult> {
    return ProgressAutoProvider.exclusive(async (): Promise<ReadingDataRestoreResult> => {
      if (await ProgressAutoProvider.huaweiConfigured() || await ProgressAutoProvider.webDavConfigured()) {
        throw new Error('Disable automatic synchronization before restoring a local archive');
      }
      return ReadingDataOperations.restore(archive,preferences,active);
    });
  }
  /** Caller owns provider lock and exact destination consent. */
  static async restore(archive: ReadingDataArchive, preferences: boolean, active: () => boolean, completeLocalValidation: boolean = false, allowLegacyDefault: boolean = false, localImport: boolean = false): Promise<ReadingDataRestoreResult> {
    return ReadingDataArchiveService.restore(archive,ReadingDataOperations.adapters(allowLegacyDefault),preferences,(): boolean => active() && ReadingDataOperations.idle(),completeLocalValidation,localImport);
  }
}
