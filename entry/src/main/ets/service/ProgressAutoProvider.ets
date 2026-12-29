import { Library } from './Library';

export const HUAWEI_AUTO_PROGRESS_CONSENT_KEY: string = 'huaweiCloudProgressConsentV1';
export const WEBDAV_AUTO_PROGRESS_CONSENT_KEY: string = 'webDavAutoProgressConsentV1';
export const HUAWEI_AUTO_READING_DATA_CONSENT_KEY: string = 'huaweiCloudReadingDataConsentV2';
export const HUAWEI_AUTO_COMPOSITE_V3_CONSENT_KEY: string = 'huaweiCloudReadingDataConsentV3';
export const HUAWEI_ACCOUNT_READING_CONSENT_KEY: string = 'huaweiAccountReadingConsentV2';
export const WEBDAV_AUTO_READING_DATA_CONSENT_KEY: string = 'webDavReadingDataConsentV2';
export const WEBDAV_AUTO_COMPOSITE_V3_CONSENT_KEY: string = 'webDavCompositeV3AutoConsent';
export const WEBDAV_AUTO_COMPOSITE_V4_CONSENT_KEY: string = 'webDavCompositeV4AutoConsent';

/** Serialize competing provider opt-ins and explicit WebDAV restore. Keep
 * independent consent keys, but never authorize two automatic destinations. */
export class ProgressAutoProvider {
  private static queue: Promise<void> = Promise.resolve();
  private static legacyRetirement: string = 'none';
  private static legacyV3Conflict: boolean = false;
  private static accountReadingNativeBusy: boolean = false;
  static setAccountReadingNativeBusy(busy: boolean): void { ProgressAutoProvider.accountReadingNativeBusy = busy; }
  static accountReadingInFlight(): boolean { return ProgressAutoProvider.accountReadingNativeBusy; }
  // The public UI no longer exposes earlier automatic WebDAV protocols.
  // Retire only their local grants, never credentials or remote backup files.
  // Reconfirm V3 if inconsistent old+V3 grants existed (no automatic upgrade).
  static async retireLegacyWebDavConsent(): Promise<string> {
    return ProgressAutoProvider.exclusive(async (): Promise<string> => {
      try {
        const progress = await Library.readSettingsPreference(WEBDAV_AUTO_PROGRESS_CONSENT_KEY, '');
        const reading = await Library.readSettingsPreference(WEBDAV_AUTO_READING_DATA_CONSENT_KEY, '');
        const oldV3=await Library.readSettingsPreference(WEBDAV_AUTO_COMPOSITE_V3_CONSENT_KEY,'');
        if (!progress && !reading && !oldV3) {
          if (ProgressAutoProvider.legacyRetirement === 'failed') {
            ProgressAutoProvider.legacyRetirement = ProgressAutoProvider.legacyV3Conflict ? 'reauthorize' : 'none';
          }
          return ProgressAutoProvider.legacyRetirement;
        }
        const composite = await Library.readSettingsPreference(WEBDAV_AUTO_COMPOSITE_V4_CONSENT_KEY, '');
        if (oldV3) { ProgressAutoProvider.legacyV3Conflict=true; }
        if (composite) {
          ProgressAutoProvider.legacyV3Conflict = true;
          // Revoke V3 first: if this fails, old blockers remain in place.
          await Library.saveSettingsPreference(WEBDAV_AUTO_COMPOSITE_V4_CONSENT_KEY, '');
        }
        if (oldV3) { await Library.saveSettingsPreference(WEBDAV_AUTO_COMPOSITE_V3_CONSENT_KEY,''); }
        if (progress) { await Library.saveSettingsPreference(WEBDAV_AUTO_PROGRESS_CONSENT_KEY, ''); }
        if (reading) { await Library.saveSettingsPreference(WEBDAV_AUTO_READING_DATA_CONSENT_KEY, ''); }
        ProgressAutoProvider.legacyRetirement = ProgressAutoProvider.legacyV3Conflict ? 'reauthorize' : 'retired';
      } catch (_) { ProgressAutoProvider.legacyRetirement = 'failed'; }
      return ProgressAutoProvider.legacyRetirement;
    });
  }
  static async huaweiConfigured(): Promise<boolean> {
    return ProgressAutoProvider.accountReadingNativeBusy || !!(await Library.readSettingsPreference(HUAWEI_ACCOUNT_READING_CONSENT_KEY, '')) ||
      (await Library.readSettingsPreference(HUAWEI_AUTO_PROGRESS_CONSENT_KEY, '')) === 'enabled' ||
      !!(await Library.readSettingsPreference(HUAWEI_AUTO_READING_DATA_CONSENT_KEY, '')) ||
      !!(await Library.readSettingsPreference(HUAWEI_AUTO_COMPOSITE_V3_CONSENT_KEY, ''));
  }
  static async webDavConfigured(): Promise<boolean> {
    // A stale configuration is conservatively blocked until explicit off.
    return !!(await Library.readSettingsPreference(WEBDAV_AUTO_PROGRESS_CONSENT_KEY, '')) ||
      !!(await Library.readSettingsPreference(WEBDAV_AUTO_READING_DATA_CONSENT_KEY, '')) ||
      !!(await Library.readSettingsPreference(WEBDAV_AUTO_COMPOSITE_V3_CONSENT_KEY, '')) ||
      !!(await Library.readSettingsPreference(WEBDAV_AUTO_COMPOSITE_V4_CONSENT_KEY, ''));
  }
  static async exclusive<T>(operation: () => Promise<T>): Promise<T> {
    const task = ProgressAutoProvider.queue.then(operation);
    ProgressAutoProvider.queue = task.then((): void => {}).catch((): void => {});
    return task;
  }
}
