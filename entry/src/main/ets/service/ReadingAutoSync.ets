import { Library } from './Library';
import { HuaweiAccountReadingSync } from './HuaweiAccountReadingSync';
import { HuaweiCloudProgress } from './HuaweiCloudProgress';
import { ProgressAutoProvider, HUAWEI_ACCOUNT_READING_CONSENT_KEY, HUAWEI_AUTO_PROGRESS_CONSENT_KEY,
  HUAWEI_AUTO_READING_DATA_CONSENT_KEY, HUAWEI_AUTO_COMPOSITE_V3_CONSENT_KEY,
  WEBDAV_AUTO_PROGRESS_CONSENT_KEY, WEBDAV_AUTO_READING_DATA_CONSENT_KEY,
  WEBDAV_AUTO_COMPOSITE_V3_CONSENT_KEY, WEBDAV_AUTO_COMPOSITE_V4_CONSENT_KEY } from './ProgressAutoProvider';
import { WebDavAutoCompositeV3 } from './WebDavAutoCompositeV3';
import { WebDavAutoProgress } from './WebDavAutoProgress';
import { WebDavAutoReadingData } from './WebDavAutoReadingData';

let generation: number = 0;

function stopAutomaticSync(): void {
  WebDavAutoProgress.setShelfVisible(false);
  WebDavAutoReadingData.setShelfVisible(false);
  WebDavAutoCompositeV3.setShelfVisible(false);
  HuaweiCloudProgress.setShelfVisible(false);
  HuaweiAccountReadingSync.setShelfVisible(false);
}

/** Read only existing local consent: no account restore, cloud discovery or
 * provider scheduling for an ordinary unconfigured bookshelf. A single
 * destination is selected under the same lock as user grant changes.
 * Provider-side authorization and cancellation remain authoritative. */
async function configuredDestination(active: () => boolean): Promise<string> {
  return ProgressAutoProvider.exclusive(async (): Promise<string> => {
    if (!active()) { return ''; }
    const account = await Library.readSettingsPreference(HUAWEI_ACCOUNT_READING_CONSENT_KEY, '');
    const progress = await Library.readSettingsPreference(HUAWEI_AUTO_PROGRESS_CONSENT_KEY, '');
    const legacyHuawei = await Library.readSettingsPreference(HUAWEI_AUTO_READING_DATA_CONSENT_KEY, '');
    const legacyComposite = await Library.readSettingsPreference(HUAWEI_AUTO_COMPOSITE_V3_CONSENT_KEY, '');
    const oldWebProgress = await Library.readSettingsPreference(WEBDAV_AUTO_PROGRESS_CONSENT_KEY, '');
    const oldWebReading = await Library.readSettingsPreference(WEBDAV_AUTO_READING_DATA_CONSENT_KEY, '');
    const oldWebComposite = await Library.readSettingsPreference(WEBDAV_AUTO_COMPOSITE_V3_CONSENT_KEY, '');
    const web = await Library.readSettingsPreference(WEBDAV_AUTO_COMPOSITE_V4_CONSENT_KEY, '');
    if (!active() || legacyHuawei || legacyComposite || oldWebProgress || oldWebReading || oldWebComposite) { return ''; }
    // An anomalous/corrupt grant or competing destinations must be resolved
    // explicitly in settings. Do not choose either on the user's behalf.
    if ((account && progress) || (web && (account || progress))) { return ''; }
    if (web) { return 'webdav'; }
    if (account) { return /^[a-f0-9]{64}$/.test(account) ? 'account' : ''; }
    return progress === 'enabled' ? 'progress' : '';
  });
}

export function setReadingAutoSync(refresh?: () => void): void {
  const epoch = ++generation;
  stopAutomaticSync();
  if (!refresh) { return; }
  const active = (): boolean => epoch === generation;
  const onApplied = (): void => { if (active()) { refresh(); } };
  configuredDestination(active).then((destination: string): void => {
    if (!active()) { return; }
    if (destination === 'webdav') { WebDavAutoCompositeV3.setShelfVisible(true, onApplied); }
    else if (destination === 'account') { HuaweiAccountReadingSync.setShelfVisible(true, onApplied); }
    else if (destination === 'progress') { HuaweiCloudProgress.setShelfVisible(true, onApplied); }
  }).catch((): void => {
    // Strict preference failure never enables a provider.
    if (active()) { stopAutomaticSync(); }
  });
}
