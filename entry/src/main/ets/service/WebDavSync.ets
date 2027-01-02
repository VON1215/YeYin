import { ProgressAutoProvider, WEBDAV_AUTO_PROGRESS_CONSENT_KEY, WEBDAV_AUTO_READING_DATA_CONSENT_KEY, WEBDAV_AUTO_COMPOSITE_V3_CONSENT_KEY, WEBDAV_AUTO_COMPOSITE_V4_CONSENT_KEY } from './ProgressAutoProvider';
import { ReadingDataArchive, canonicalReadingDataArchive, mergeReadingDataArchives } from '../model/ReadingDataArchive';
import { ReadingDataArchiveFile, ReadingDataDecoded, READING_DATA_FILE_MAX_BYTES } from './ReadingDataArchiveFile';
import { READING_DATA_COMPOSITE_MAX_BYTES } from '../model/ReadingDataCompositeV3';
import { LocalReadingDataV4 } from '../model/LocalReadingDataV4';
import { SyncDecodedV4, validatedSyncV4, parseSyncV4, canonicalSyncV4, mergeSyncV4, verifySyncV4Identities } from '../model/ReadingDataSyncV4';
import { cryptoFramework } from '@kit.CryptoArchitectureKit';
import { http } from '@kit.NetworkKit';
import { deviceInfo, BusinessError } from '@kit.BasicServicesKit';
import { util } from '@kit.ArkTS';
import { Library } from './Library';
import { SecureStore } from './SecureStore';
import { ReadingBackupStore } from './ReadingBackupStore';
import { PortableSettings } from './PortableSettings';
import { ReadingBackup, BackupSummary, READING_BACKUP_MAX_BYTES, parseReadingBackup, mergeWebDavUpload } from '../model/ReadingBackup';
import { ProgressSyncArchive, PROGRESS_SYNC_MAX_BYTES, parseProgressSync } from '../model/ProgressSync';
import { normalizeWebDavEndpoint, validWebDavCredentials, webDavHeader, webDavStatusMessage,
  webDavUploadCondition, webDavUploadComplete, validateWebDavDownload, WebDavUploadCondition, webDavProgressEndpoint, webDavReadingDataEndpoint, webDavCompositeV3Endpoint, webDavRetryableWeakETag } from '../model/WebDav';

export class WebDavSettings {
  endpoint: string = '';
  username: string = '';
  hasPassword: boolean = false;
}
/** UI receives no password, only an independent profile's display fields. */
export class WebDavProfile {
  id: string = '';
  name: string = '';
  endpoint: string = '';
  username: string = '';
  hasPassword: boolean = false;
}
export class WebDavProfilesState {
  profiles: WebDavProfile[] = [];
  activeId: string = '';
  cleanupPending: boolean = false;
}
export class WebDavUploadPreview {
  token: string = '';
  existing: boolean = false;
  books: number = 0;
  marks: number = 0;
  notes: number = 0;
  bytes: number = 0;
  hasSettings: boolean = false;
}
export class WebDavDownloadPreview {
  token: string = '';
  summary: BackupSummary = new BackupSummary();
  hasSettings: boolean = false;
}
export class WebDavProgressConfiguration {
  key: string = '';
  destination: string = '';
}
export class WebDavProgressRead {
  token: string = '';
  endpoint: string = '';
  archive?: ProgressSyncArchive;
  existing: boolean = false;
}
export class WebDavReadingDataConfiguration {
  key: string = '';
  destination: string = '';
}
export class WebDavReadingDataUploadPreview {
  token: string = '';
  destination: string = '';
  existing: boolean = false;
  needsUpload: boolean = false;
  bytes: number = 0;
  books: number = 0;
  groups: number = 0;
  memberships: number = 0;
  marks: number = 0;
  notes: number = 0;
  rules: number = 0;
  preferences: number = 0;
}
export class WebDavReadingDataDownloadPreview {
  archive: ReadingDataArchive = new ReadingDataArchive();
  token: string = '';
  destination: string = '';
}
export class WebDavReadingDataCommit {
  archive: ReadingDataArchive = new ReadingDataArchive();
  uploaded: boolean = false;
}
export class WebDavCompositeV3UploadPreview {
  token: string = ''; destination: string = ''; existing: boolean = false; needsUpload: boolean = false;
  bytes: number = 0; books: number = 0; groups: number = 0; marks: number = 0; notes: number = 0;
  rules: number = 0; preferences: number = 0;
  listening: boolean = false; systemVoices: boolean = false; toc: boolean = false; shelfSort: boolean = false;
  unresolved:number=0;
  candidate?: LocalReadingDataV4;
}
export class WebDavCompositeV3Commit {
  archive: LocalReadingDataV4 = new LocalReadingDataV4();
  uploaded: boolean = false;
}
export class WebDavCompositeV3DownloadPreview {
  token: string = ''; destination: string = ''; archive: LocalReadingDataV4 = new LocalReadingDataV4();
}
export class WebDavRestoreResult {
  summary: BackupSummary = new BackupSummary();
  settingsStatus: 'preserved' | 'restored' | 'failed' = 'preserved';
}

// Both username and password live in the encrypted Asset Store. Binding the
// secret to the entire normalized file URL makes mismatched writes fail closed.
class WebDavAuth {
  configId: string = '';
  endpoint: string = '';
  username: string = '';
  password: string = '';
}
/** A versioned local-only pointer manifest. Every changed credential is
 * written to a new independent Asset Store alias before the manifest commit.
 * The original V1 asset is referenced in place on migration (no password
 * copy, no changed configId, no change to its existing consent). */
class WebDavProfileRecord {
  id: string = ''; name: string = ''; endpoint: string = ''; configId: string = ''; legacy: boolean = false;
}
class WebDavProfileRegistry {
  version: number = 2; activeId: string = ''; profiles: WebDavProfileRecord[] = []; retired: string[] = [];
}
class PendingUpload {
  token: string = '';
  endpoint: string = '';
  revision: number = 0;
  expiresAt: number = 0;
  condition: WebDavUploadCondition = new WebDavUploadCondition();
  data: ArrayBuffer = new ArrayBuffer(0);
}
class PendingDownload {
  token: string = '';
  endpoint: string = '';
  revision: number = 0;
  expiresAt: number = 0;
  backup: ReadingBackup = new ReadingBackup();
}

class PendingProgress {
  token: string = '';
  endpoint: string = '';
  configId: string = '';
  revision: number = 0;
  expiresAt: number = 0;
  condition: WebDavUploadCondition = new WebDavUploadCondition();
}

class PendingReadingDataUpload {
  token: string = '';
  endpoint: string = '';
  configId: string = '';
  revision: number = 0;
  consentGeneration: number = 0;
  expiresAt: number = 0;
  automatic: boolean = false;
  needsUpload: boolean = false;
  condition: WebDavUploadCondition = new WebDavUploadCondition();
  data: ArrayBuffer = new ArrayBuffer(0);
}
class PendingReadingDataDownload {
  token: string = '';
  endpoint: string = '';
  configId: string = '';
  revision: number = 0;
  expiresAt: number = 0;
  data: ArrayBuffer = new ArrayBuffer(0);
}
class PendingCompositeV3 {
  token: string = ''; endpoint: string = ''; configId: string = ''; revision: number = 0; expiresAt: number = 0;
  upload: boolean = false; needsUpload: boolean = false; automatic: boolean = false; consentGeneration: number = 0;
  condition: WebDavUploadCondition = new WebDavUploadCondition();
  data: ArrayBuffer = new ArrayBuffer(0);
}
export class WebDavSync {
  private static prefKey: string = 'webDavEndpointV1';
  private static secretKey: string = 'webDavCredentialsV1';
  private static registryKey: string = 'webDavProfilesV2';
  private static readonly profileLimit: number = 20;
  private static readonly retiredLimit: number = 64;
  private static busy: boolean = false;
  private static configChanging: boolean = false;
  private static idleWaiters: Array<() => void> = [];
  private static activeProgressKey: string = '';
  private static revision: number = 0;
  private static serial: number = 0;
  private static expiryTimer: number = -1;
  private static pendingUpload: PendingUpload | undefined = undefined;
  private static pendingDownload: PendingDownload | undefined = undefined;
  private static pendingProgress: PendingProgress | undefined = undefined;
  private static pendingReadingData: PendingReadingDataUpload | undefined = undefined;
  private static pendingReadingDataDownload: PendingReadingDataDownload | undefined = undefined;
  private static pendingCompositeV3: PendingCompositeV3 | undefined = undefined;
  private static compositeV3ConsentGeneration: number = 0;
  private static compositeV3Blocked: boolean = false;
  private static compositeV3ConsentQueue: Promise<void> = Promise.resolve();
  private static readingDataConsentGeneration: number = 0;
  private static readingDataBlocked: boolean = false;
  private static readingDataConsentQueue: Promise<void> = Promise.resolve();

  // NetworkKit documents maxRedirects=0 only from API23. On older systems
  // configuration stays local and no credential/data request is attempted.
  static transportSupported(): boolean { return deviceInfo.sdkApiVersion >= 23; }
  private static assertTransportSupported(): void {
    if (!WebDavSync.transportSupported()) { throw new Error('当前系统无法安全禁止网络重定向，暂不支持 WebDAV 同步；仍可使用本地数据备份。'); }
  }
  private static begin(configuration: boolean = false): void {
    if (WebDavSync.busy || (!configuration && WebDavSync.configChanging)) { throw new Error('已有 WebDAV 操作正在进行，请稍后重试。'); }
    WebDavSync.busy = true;
  }
  private static end(): void {
    WebDavSync.busy = false;
    const waiters = WebDavSync.idleWaiters.splice(0, WebDavSync.idleWaiters.length);
    for (const done of waiters) { done(); }
  }
  private static parseAuth(raw: string): WebDavAuth | undefined {
    try {
      const auth = JSON.parse(raw) as WebDavAuth;
      if (!auth || typeof auth.configId !== 'string' || !/^[0-9a-f-]{36}$/i.test(auth.configId) || typeof auth.endpoint !== 'string' || typeof auth.username !== 'string' ||
          typeof auth.password !== 'string' || normalizeWebDavEndpoint(auth.endpoint) !== auth.endpoint ||
          !validWebDavCredentials(auth.username, auth.password)) { return undefined; }
      return auth;
    } catch (_) { return undefined; }
  }
  private static uuid(value: string): boolean { return /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(value); }
  private static profileName(value: string): string {
    const name = value.trim();
    if (!name || name.length > 48 || /[\u0000-\u001f\u007f]/.test(name)) { throw new Error('请输入有效的服务器名称（不超过48个字符）。'); }
    return name;
  }
  private static token(row: WebDavProfileRecord): string { return row.legacy ? 'legacy' : row.configId; }
  private static alias(token: string): string { return token === 'legacy' ? WebDavSync.secretKey : 'webDavProfileCredentialsV2:' + token; }
  private static parseRegistry(raw: string): WebDavProfileRegistry {
    if (raw.length > 65536) { throw new Error('WebDAV 配置列表无法读取。'); }
    try {
      const state = JSON.parse(raw) as WebDavProfileRegistry;
      if (!state || state.version !== 2 || typeof state.activeId !== 'string' || !Array.isArray(state.profiles) ||
          !Array.isArray(state.retired) || state.profiles.length > WebDavSync.profileLimit || state.retired.length > WebDavSync.retiredLimit ||
          Object.keys(state).length !== 4) { throw new Error('invalid'); }
      const ids = new Set<string>(), tokens = new Set<string>(), revisions = new Set<string>();
      for (const row of state.profiles) {
        if (!row || typeof row.id !== 'string' || !WebDavSync.uuid(row.id) || ids.has(row.id) ||
            typeof row.configId !== 'string' || !WebDavSync.uuid(row.configId) || revisions.has(row.configId) ||
            typeof row.name !== 'string' || WebDavSync.profileName(row.name) !== row.name ||
            typeof row.endpoint !== 'string' || !row.endpoint || normalizeWebDavEndpoint(row.endpoint) !== row.endpoint ||
            typeof row.legacy !== 'boolean' || (row.legacy && row.id !== row.configId) || Object.keys(row).length !== 5 ||
            tokens.has(WebDavSync.token(row))) { throw new Error('invalid'); }
        ids.add(row.id); tokens.add(WebDavSync.token(row)); revisions.add(row.configId);
      }
      if (state.activeId && !ids.has(state.activeId)) { throw new Error('invalid'); }
      for (const token of state.retired) {
        if (typeof token !== 'string' || (token !== 'legacy' && !WebDavSync.uuid(token)) || tokens.has(token)) { throw new Error('invalid'); }
        tokens.add(token);
      }
      return state;
    } catch (_) { throw new Error('WebDAV 配置列表无法读取；未启用任何服务器。'); }
  }
  private static async legacyEndpoint(): Promise<string> {
    const endpoint = await Library.readSettingsPreference(WebDavSync.prefKey, '');
    return normalizeWebDavEndpoint(endpoint) === endpoint ? endpoint : '';
  }
  private static async registry(): Promise<WebDavProfileRegistry> {
    const raw = await Library.readSettingsPreference(WebDavSync.registryKey, '');
    // Empty string means this installation has not yet migrated. Even an empty
    // committed V2 registry is nonempty JSON; never fall back after deletion.
    if (raw) { return WebDavSync.parseRegistry(raw); }
    const state = new WebDavProfileRegistry();
    const endpoint = await WebDavSync.legacyEndpoint();
    const legacySecret = await SecureStore.get(WebDavSync.secretKey);
    const auth = WebDavSync.parseAuth(legacySecret);
    if (endpoint && auth && auth.endpoint === endpoint && WebDavSync.uuid(auth.configId)) {
      const row = new WebDavProfileRecord();
      row.id = auth.configId; row.configId = auth.configId; row.name = 'WebDAV'; row.endpoint = endpoint; row.legacy = true;
      state.profiles.push(row); state.activeId = row.id;
    } else if (endpoint || legacySecret) {
      // Invalid partial V1 state must not authorize any request. Retire it only
      // after an explicit mutation commits a replacement registry.
      state.retired.push('legacy');
    }
    return state;
  }
  private static async persistRegistry(state: WebDavProfileRegistry): Promise<void> {
    const checked = WebDavSync.parseRegistry(JSON.stringify(state));
    await Library.saveSettingsPreference(WebDavSync.registryKey, JSON.stringify(checked));
  }
  private static async authFor(row: WebDavProfileRecord): Promise<WebDavAuth | undefined> {
    if (row.legacy && await WebDavSync.legacyEndpoint() !== row.endpoint) { return undefined; }
    const auth = WebDavSync.parseAuth(await SecureStore.get(WebDavSync.alias(WebDavSync.token(row))));
    return auth && auth.endpoint === row.endpoint && auth.configId === row.configId ? auth : undefined;
  }
  private static async configured(): Promise<WebDavAuth> {
    const state = await WebDavSync.registry();
    const row = state.profiles.find((item: WebDavProfileRecord): boolean => item.id === state.activeId);
    const auth = row ? await WebDavSync.authFor(row) : undefined;
    if (!auth) { throw new Error('请先保存完整 HTTPS 文件地址和服务器凭据，并启用一个服务器。'); }
    return auth;
  }
  static async settings(): Promise<WebDavSettings> {
    const state = await WebDavSync.registry(), result = new WebDavSettings();
    const row = state.profiles.find((item: WebDavProfileRecord): boolean => item.id === state.activeId);
    if (row) {
      result.endpoint = row.endpoint;
      const auth = await WebDavSync.authFor(row);
      if (auth) { result.username = auth.username; result.hasPassword = true; }
    }
    return result;
  }
  private static async profileState(state: WebDavProfileRegistry): Promise<WebDavProfilesState> {
    const result = new WebDavProfilesState();
    result.activeId = state.activeId; result.cleanupPending = state.retired.length > 0;
    for (const row of state.profiles) {
      const item = new WebDavProfile(); item.id = row.id; item.name = row.name; item.endpoint = row.endpoint;
      const auth = await WebDavSync.authFor(row);
      if (auth) { item.username = auth.username; item.hasPassword = true; }
      result.profiles.push(item);
    }
    return result;
  }
  static async profiles(): Promise<WebDavProfilesState> {
    let state = await WebDavSync.registry();
    // Previously authorized local deletions may have been interrupted after
    // committing the manifest. Retry only recorded, unreferenced aliases;
    // never remove an uncommitted legacy credential on merely opening the UI.
    if (state.retired.length && !WebDavSync.busy && !WebDavSync.configChanging &&
        await Library.readSettingsPreference(WebDavSync.registryKey, '')) {
      try {
        await WebDavSync.configOperation(async (): Promise<void> => {
          const latest = await WebDavSync.registry(); await WebDavSync.cleanRetired(latest);
        });
        state = await WebDavSync.registry();
      } catch (_) {}
    }
    return WebDavSync.profileState(state);
  }
  private static async configOperation(action: () => Promise<void>): Promise<void> {
    // Freeze all new transport dispatch immediately, even while a previously
    // submitted request is finishing. Its guard cannot start a later phase.
    // The existing request must finish before any active pointer can change.
    if (WebDavSync.configChanging) { throw new Error('已有 WebDAV 配置操作正在进行，请稍后重试。'); }
    WebDavSync.configChanging = true;
    let owned = false;
    try {
      if (WebDavSync.busy) {
        await new Promise<void>((resolve: () => void): void => { WebDavSync.idleWaiters.push(resolve); });
      }
      WebDavSync.begin(true); owned = true;
      await ProgressAutoProvider.exclusive(action);
    } finally {
      WebDavSync.configChanging = false;
      if (owned) { WebDavSync.end(); }
    }
  }
  private static async revokeActive(): Promise<void> {
    WebDavSync.revision++; WebDavSync.activeProgressKey = ''; WebDavSync.clearPreviews(); WebDavSync.pendingProgress = undefined;
    // Set both blocked epochs before any persistence attempt. A failed
    // preference write leaves current target unchanged and stops future work.
    ++WebDavSync.readingDataConsentGeneration; WebDavSync.readingDataBlocked = true;
    ++WebDavSync.compositeV3ConsentGeneration; WebDavSync.compositeV3Blocked = true;
    await Library.saveSettingsPreference(WEBDAV_AUTO_PROGRESS_CONSENT_KEY, '');
    await WebDavSync.clearReadingDataConsent(); await WebDavSync.clearCompositeV3Consent();
  }
  private static retire(state: WebDavProfileRegistry, row: WebDavProfileRecord): void {
    const token = WebDavSync.token(row);
    if (!state.retired.includes(token)) {
      if (state.retired.length >= WebDavSync.retiredLimit) { throw new Error('旧凭据清理未完成，请重新打开设置后重试。'); }
      state.retired.push(token);
    }
  }
  private static async cleanRetired(state: WebDavProfileRegistry): Promise<void> {
    if (!state.retired.length) { return; }
    const remaining: string[] = [];
    for (const token of state.retired) {
      // parseRegistry rejects any retired token still referenced by a profile.
      try {
        await SecureStore.set(WebDavSync.alias(token), '');
        if (await SecureStore.get(WebDavSync.alias(token))) { throw new Error('secret remains'); }
        if (token === 'legacy') { await Library.saveSettingsPreference(WebDavSync.prefKey, ''); }
      } catch (_) { remaining.push(token); }
    }
    if (remaining.length === state.retired.length) { return; }
    state.retired = remaining;
    try { await WebDavSync.persistRegistry(state); } catch (_) {
      // Persistent retired list still exists; subsequent cleanup is idempotent.
    }
  }
  private static async freshId(state: WebDavProfileRegistry): Promise<string> {
    for (let attempt = 0; attempt < 4; attempt++) {
      const id = util.generateRandomUUID();
      if (WebDavSync.uuid(id) && !state.retired.includes(id) &&
          !state.profiles.some((row: WebDavProfileRecord): boolean => row.id === id || row.configId === id) &&
          !await SecureStore.get(WebDavSync.alias(id))) { return id; }
    }
    throw new Error('无法创建独立服务器标识，请重试。');
  }
  private static async saveProfileLocked(state: WebDavProfileRegistry, id: string, nameValue: string, endpointValue: string,
    username: string, password: string): Promise<void> {
    const name = WebDavSync.profileName(nameValue);
    const endpoint = normalizeWebDavEndpoint(endpointValue);
    if (!endpoint) { throw new Error('请输入完整 HTTPS WebDAV 文件地址，不含账号、查询参数或目录末尾斜杠。'); }
    const index = id ? state.profiles.findIndex((row: WebDavProfileRecord): boolean => row.id === id) : -1;
    if (id && index < 0) { throw new Error('服务器配置不存在，请重新打开设置。'); }
    if (!id && state.profiles.length >= WebDavSync.profileLimit) { throw new Error('最多保存20个 WebDAV 服务器。'); }
    const previous = index >= 0 ? state.profiles[index] : undefined;
    const oldAuth = previous ? await WebDavSync.authFor(previous) : undefined;
    const chosenPassword = password || (oldAuth && previous && previous.endpoint === endpoint &&
      oldAuth.username === username ? oldAuth.password : '');
    if (!validWebDavCredentials(username, chosenPassword)) { throw new Error('请输入有效的服务器用户名和密码；更换地址或用户名时需重新输入密码。'); }
    const row = new WebDavProfileRecord(); row.name = name; row.endpoint = endpoint;
    row.id = previous ? previous.id : await WebDavSync.freshId(state);
    const same = !!(oldAuth && previous && oldAuth.endpoint === endpoint && oldAuth.username === username && oldAuth.password === chosenPassword);
    let serialized = ''; let newToken = '';
    if (same && previous) { row.configId = previous.configId; row.legacy = previous.legacy; }
    else {
      row.configId = await WebDavSync.freshId(state);
      if (row.configId === row.id) { throw new Error('无法创建独立服务器标识，请重试。'); }
      const auth = new WebDavAuth(); auth.configId = row.configId; auth.endpoint = endpoint; auth.username = username; auth.password = chosenPassword;
      serialized = JSON.stringify(auth);
      if (new util.TextEncoder().encodeInto(serialized).byteLength > 1024) { throw new Error('地址或服务器凭据超过安全存储大小限制。'); }
      newToken = WebDavSync.token(row);
    }
    const first = state.profiles.length === 0;
    const activeChanged = (previous && state.activeId === previous.id && !same) || first;
    if (activeChanged) { await WebDavSync.revokeActive(); }
    if (newToken) {
      if (state.retired.length >= WebDavSync.retiredLimit) { throw new Error('旧凭据清理未完成，请重新打开设置后重试。'); }
      // Durable staging intent: a crash between writing the new asset and
      // publishing its profile leaves this token retired and unreferenced.
      // The next configuration load cleans it; the old pointer is intact.
      state.retired.push(newToken);
      await WebDavSync.persistRegistry(state);
      await SecureStore.set(WebDavSync.alias(newToken), serialized);
      if (await SecureStore.get(WebDavSync.alias(newToken)) !== serialized) { throw new Error('WebDAV 安全凭据未能保存。'); }
      state.retired.splice(state.retired.indexOf(newToken),1);
      if (previous) { WebDavSync.retire(state, previous); }
    }
    if (index >= 0) { state.profiles[index] = row; } else { state.profiles.push(row); }
    if (first) { state.activeId = row.id; }
    // Commit the pointer and retire old alias in one atomic preference. Do
    // not erase a new alias on an ambiguous flush error: the persisted
    // manifest (old staged or new published) determines safe later cleanup.
    await WebDavSync.persistRegistry(state);
    await WebDavSync.cleanRetired(state);
  }
  static async saveProfile(id: string, name: string, endpoint: string, username: string, password: string): Promise<void> {
    return WebDavSync.configOperation(async (): Promise<void> => {
      const state = await WebDavSync.registry(); await WebDavSync.saveProfileLocked(state,id,name,endpoint,username,password);
    });
  }
  static async activateProfile(id: string): Promise<void> {
    return WebDavSync.configOperation(async (): Promise<void> => {
      const state = await WebDavSync.registry();
      if (id) {
        const row = state.profiles.find((item: WebDavProfileRecord): boolean => item.id === id);
        if (!row || !await WebDavSync.authFor(row)) { throw new Error('请先保存该服务器的完整凭据。'); }
        if (state.activeId === id) { return; }
      }
      // Empty selects no server, even if other saved profiles exist.
      await WebDavSync.revokeActive(); state.activeId = id;
      await WebDavSync.persistRegistry(state); await WebDavSync.cleanRetired(state);
    });
  }
  private static async removeLocked(state: WebDavProfileRegistry, id: string): Promise<void> {
    const index = state.profiles.findIndex((item: WebDavProfileRecord): boolean => item.id === id);
    if (index < 0) { throw new Error('服务器配置不存在，请重新打开设置。'); }
    const row = state.profiles[index]; WebDavSync.retire(state, row);
    if (state.activeId === id) { await WebDavSync.revokeActive(); state.activeId = ''; }
    state.profiles.splice(index, 1);
    // Remove the manifest reference before destroying its credential. A crash
    // cannot make a deleted server active again; encrypted retired aliases
    // are reaped idempotently on the next successful configuration operation.
    await WebDavSync.persistRegistry(state); await WebDavSync.cleanRetired(state);
  }
  static async removeProfile(id: string): Promise<void> {
    return WebDavSync.configOperation(async (): Promise<void> => { await WebDavSync.removeLocked(await WebDavSync.registry(),id); });
  }
  /** Compatibility for historical callers; all writes now use the same
   * selected-profile registry and never overwrite other configurations. */
  static async save(endpoint: string, username: string, password: string): Promise<void> {
    return WebDavSync.configOperation(async (): Promise<void> => {
      const state = await WebDavSync.registry();
      const active = state.profiles.find((row: WebDavProfileRecord): boolean => row.id === state.activeId);
      await WebDavSync.saveProfileLocked(state,active?.id || '',active?.name || 'WebDAV',endpoint,username,password);
    });
  }
  static async clear(): Promise<void> {
    return WebDavSync.configOperation(async (): Promise<void> => {
      const state = await WebDavSync.registry();
      if (state.activeId) { await WebDavSync.removeLocked(state,state.activeId); }
      else { await WebDavSync.revokeActive(); await WebDavSync.persistRegistry(state); await WebDavSync.cleanRetired(state); }
    });
  }
  private static clearTimer(): void {
    if (WebDavSync.expiryTimer >= 0) { clearTimeout(WebDavSync.expiryTimer); WebDavSync.expiryTimer = -1; }
  }
  private static clearPreviews(): void {
    WebDavSync.clearTimer();
    if (WebDavSync.pendingUpload) { new Uint8Array(WebDavSync.pendingUpload.data).fill(0); }
    WebDavSync.pendingUpload = undefined; WebDavSync.pendingDownload = undefined;
    if (WebDavSync.pendingReadingData) { new Uint8Array(WebDavSync.pendingReadingData.data).fill(0); }
    WebDavSync.pendingReadingData = undefined;
    if (WebDavSync.pendingReadingDataDownload) { new Uint8Array(WebDavSync.pendingReadingDataDownload.data).fill(0); }
    WebDavSync.pendingReadingDataDownload = undefined;
    if (WebDavSync.pendingCompositeV3) { new Uint8Array(WebDavSync.pendingCompositeV3.data).fill(0); }
    WebDavSync.pendingCompositeV3 = undefined;
  }
  static discard(token: string): void {
    if ((WebDavSync.pendingUpload && WebDavSync.pendingUpload.token === token) ||
        (WebDavSync.pendingDownload && WebDavSync.pendingDownload.token === token) ||
        (WebDavSync.pendingReadingData && WebDavSync.pendingReadingData.token === token) ||
        (WebDavSync.pendingReadingDataDownload && WebDavSync.pendingReadingDataDownload.token === token) ||
        (WebDavSync.pendingCompositeV3 && WebDavSync.pendingCompositeV3.token === token)) { WebDavSync.clearPreviews(); }
  }
  private static nextToken(kind: string): string {
    return kind + ':' + (++WebDavSync.serial) + ':' + Date.now();
  }
  private static scheduleExpiry(token: string, delay: number = 300000): void {
    WebDavSync.clearTimer();
    WebDavSync.expiryTimer = setTimeout((): void => { WebDavSync.discard(token); }, delay);
  }

  // The only network boundary. Credentials accompany only the persisted HTTPS
  // file or its deterministic, separately authorized progress sibling.
  // No redirects, insecure TLS, DELETE, PROPFIND, retries or logging.
  private static async request(auth: WebDavAuth, method: http.RequestMethod,
    condition: WebDavUploadCondition | undefined = undefined, content: ArrayBuffer | undefined = undefined,
    target: string = auth.endpoint, guard: (() => boolean) | undefined = undefined, readingData: boolean = false, compositeV3: boolean = false): Promise<http.HttpResponse> {
    WebDavSync.assertTransportSupported();
    if (normalizeWebDavEndpoint(auth.endpoint) !== auth.endpoint || !validWebDavCredentials(auth.username, auth.password)) {
      throw new Error('WebDAV 配置失效，请重新保存服务器地址和凭据。');
    }
    if (readingData && compositeV3) { throw new Error('Ambiguous WebDAV scope'); }
    const progress = !readingData && !compositeV3 && target !== auth.endpoint;
    if (compositeV3) {
      if (!target || target !== webDavCompositeV3Endpoint(auth.endpoint) || !guard || !guard()) { throw new Error('Composite data authorization changed'); }
    } else if (readingData) {
      if (!target || target !== webDavReadingDataEndpoint(auth.endpoint) || !guard || !guard()) { throw new Error('Reading data authorization changed'); }
    } else if (progress && (target !== webDavProgressEndpoint(auth.endpoint) || !target || !guard || !guard())) {
      throw new Error('自动进度同步授权已失效。');
    }
    const limit = compositeV3 ? READING_DATA_COMPOSITE_MAX_BYTES : readingData ? READING_DATA_FILE_MAX_BYTES : (progress ? PROGRESS_SYNC_MAX_BYTES : READING_BACKUP_MAX_BYTES);
    if (method !== http.RequestMethod.GET && method !== http.RequestMethod.PUT) { throw new Error('不支持该同步操作。'); }
    const bytes = new util.TextEncoder().encodeInto(auth.username + ':' + auth.password);
    const header: Record<string, string> = {
      'Authorization': 'Basic ' + new util.Base64Helper().encodeToStringSync(bytes),
      'Accept': 'application/json, application/octet-stream',
      'Accept-Encoding': 'identity',
      'Cache-Control': 'no-cache, no-store'
    };
    bytes.fill(0);
    if (method === http.RequestMethod.PUT) {
      if (!condition || (condition.name !== 'If-Match' && condition.name !== 'If-None-Match') || !condition.value ||
          !content || !content.byteLength || content.byteLength > limit) { throw new Error('缺少安全上传条件或备份数据。'); }
      header[condition.name] = condition.value; header['Content-Type'] = 'application/json; charset=utf-8';
    }
    const options: http.HttpRequestOptions = {
      method: method, header: header, usingCache: false, usingProxy: false,
      expectDataType: http.HttpDataType.ARRAY_BUFFER, maxRedirects: 0,
      maxLimit: limit + 1, connectTimeout: 15000, readTimeout: 45000
    };
    if (content) { options.extraData = content; }
    const request = http.createHttp();
    try {
      if (guard && !guard()) { throw new Error('自动进度同步授权已失效。'); }
      return await request.request(target, options);
    }
    catch (e) {
      if ((e as BusinessError).code === 2300047) { throw new Error('服务器要求重定向，请配置最终 HTTPS 文件地址。'); }
      throw new Error(method === http.RequestMethod.PUT ? '上传结果未能确认，请重新读取远端备份后再操作。' :
        '无法安全读取服务器备份，请检查 HTTPS 证书、网络和文件地址。');
    } finally { request.destroy(); }
  }

  private static headers(response: http.HttpResponse): Record<string, string | string[]> {
    try {
      const parsed = JSON.parse(JSON.stringify(response.header)) as Record<string, string | string[]>;
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) { throw new Error('Invalid WebDAV response headers'); }
      return parsed;
    } catch (_) { throw new Error('Invalid WebDAV response headers'); }
  }
  private static decode(response: http.HttpResponse): ReadingBackup {
    const headers = WebDavSync.headers(response);
    const bytes = response.result instanceof ArrayBuffer ? new Uint8Array(response.result) : new Uint8Array(0);
    validateWebDavDownload(response.responseCode, bytes.byteLength, webDavHeader(headers, 'content-length'),
      webDavHeader(headers, 'content-encoding'), READING_BACKUP_MAX_BYTES);
    try {
      return parseReadingBackup(util.TextDecoder.create('utf-8', { fatal: true }).decodeToString(bytes));
    } catch (_) { throw new Error('远端备份格式或数据无效，未进行覆盖或合并。'); }
    finally { bytes.fill(0); }
  }

  static async prepareUpload(): Promise<WebDavUploadPreview> {
    WebDavSync.assertTransportSupported(); WebDavSync.begin();
    try {
      WebDavSync.clearPreviews();
      const auth = await WebDavSync.configured();
      // Existing backup must be valid and strongly versioned before union;
      // 404 is the only condition that allows creation rather than overwrite.
      const response = await WebDavSync.request(auth, http.RequestMethod.GET);
      const condition = webDavUploadCondition(response.responseCode, webDavHeader(WebDavSync.headers(response), 'etag'));
      const remote = condition.existing ? WebDavSync.decode(response) : undefined;
      let backup: ReadingBackup;
      let encoded: Uint8Array;
      try {
        const local = await ReadingBackupStore.snapshot();
        local.settings = await PortableSettings.snapshot();
        backup = remote ? mergeWebDavUpload(local, remote) : local;
        encoded = ReadingBackupStore.encode(backup);
      } catch (_) { throw new Error('无法读取或合并备份，请检查本地记录与设置；未上传任何数据。'); }
      const pending = new PendingUpload(); pending.token = WebDavSync.nextToken('upload');
      pending.endpoint = auth.endpoint; pending.revision = WebDavSync.revision;
      pending.expiresAt = Date.now() + 300000; pending.condition = condition; pending.data = encoded.buffer as ArrayBuffer;
      WebDavSync.pendingUpload = pending; WebDavSync.scheduleExpiry(pending.token);
      const preview = new WebDavUploadPreview(); preview.token = pending.token; preview.existing = condition.existing;
      preview.bytes = encoded.byteLength; preview.books = backup.books.length; preview.hasSettings = backup.settings !== undefined;
      for (const book of backup.books) { preview.marks += book.marks.length; preview.notes += book.notes.length; }
      return preview;
    } finally { WebDavSync.end(); }
  }

  static async upload(token: string): Promise<void> {
    WebDavSync.assertTransportSupported(); WebDavSync.begin();
    let pending: PendingUpload | undefined;
    try {
      pending = WebDavSync.pendingUpload;
      if (!pending || pending.token !== token || pending.revision !== WebDavSync.revision || Date.now() >= pending.expiresAt) {
        if (pending && pending.token === token) { WebDavSync.clearPreviews(); }
        throw new Error('上传确认已失效，请重新读取和确认。');
      }
      WebDavSync.pendingUpload = undefined; WebDavSync.clearTimer();
      const auth = await WebDavSync.configured();
      if (auth.endpoint !== pending.endpoint) { throw new Error('服务器配置已更改，请重新读取和确认。'); }
      const response = await WebDavSync.request(auth, http.RequestMethod.PUT, pending.condition, pending.data);
      if (!webDavUploadComplete(response.responseCode)) { throw new Error(webDavStatusMessage(response.responseCode)); }
    } finally {
      // Only consume/zero the confirmed payload, not a different active preview.
      if (pending && pending.token === token) { new Uint8Array(pending.data).fill(0); }
      WebDavSync.end();
    }
  }

  static async prepareDownload(): Promise<WebDavDownloadPreview> {
    WebDavSync.assertTransportSupported(); WebDavSync.begin();
    try {
      WebDavSync.clearPreviews();
      const auth = await WebDavSync.configured();
      const response = await WebDavSync.request(auth, http.RequestMethod.GET);
      const backup = WebDavSync.decode(response);
      const summary = await ReadingBackupStore.preview(backup);
      const pending = new PendingDownload(); pending.token = WebDavSync.nextToken('download');
      pending.endpoint = auth.endpoint; pending.revision = WebDavSync.revision; pending.expiresAt = Date.now() + 300000; pending.backup = backup;
      WebDavSync.pendingDownload = pending; WebDavSync.scheduleExpiry(pending.token);
      const preview = new WebDavDownloadPreview(); preview.token = pending.token; preview.summary = summary;
      preview.hasSettings = backup.settings !== undefined; return preview;
    } finally { WebDavSync.end(); }
  }

  // The consent store persists only this opaque ID (never username/password).
  // A changed endpoint, username or password generates a new ID on save.
  static async progressConfiguration(): Promise<WebDavProgressConfiguration> {
    const result = new WebDavProgressConfiguration();
    if (!WebDavSync.transportSupported() || WebDavSync.configChanging) { return result; }
    const revision = WebDavSync.revision;
    try {
      const auth = await WebDavSync.configured();
      const endpoint = webDavProgressEndpoint(auth.endpoint);
      if (endpoint && !WebDavSync.configChanging && revision === WebDavSync.revision) {
        WebDavSync.activeProgressKey = auth.configId; result.key = auth.configId; result.destination = endpoint;
      }
    } catch (_) { if (revision === WebDavSync.revision && !WebDavSync.configChanging) { WebDavSync.activeProgressKey = ''; } }
    return result;
  }
  static progressConfigurationCurrent(key: string): boolean {
    return !WebDavSync.configChanging && !!key && key === WebDavSync.activeProgressKey;
  }
  static async progressConfigurationKey(): Promise<string> { return (await WebDavSync.progressConfiguration()).key; }
  static async progressEndpoint(): Promise<string> { return (await WebDavSync.progressConfiguration()).destination; }
  static discardProgress(token: string): void {
    if (WebDavSync.pendingProgress && WebDavSync.pendingProgress.token === token) { WebDavSync.pendingProgress = undefined; }
  }

  private static async authorizedProgress(expectedKey: string, guard: () => boolean): Promise<WebDavAuth> {
    if (!expectedKey || !guard()) { throw new Error('自动进度同步授权已失效。'); }
    const auth = await WebDavSync.configured();
    if (auth.configId !== expectedKey || !guard() || !webDavProgressEndpoint(auth.endpoint)) { throw new Error('自动进度同步配置已更改，请重新授权。'); }
    return auth;
  }
  static async readProgress(configKey: string, guard: () => boolean): Promise<WebDavProgressRead> {
    WebDavSync.assertTransportSupported(); WebDavSync.begin();
    try {
      WebDavSync.pendingProgress = undefined;
      const auth = await WebDavSync.authorizedProgress(configKey, guard);
      const endpoint = webDavProgressEndpoint(auth.endpoint);
      const response = await WebDavSync.request(auth, http.RequestMethod.GET, undefined, undefined, endpoint, guard);
      if (!guard()) { throw new Error('自动进度同步授权已失效。'); }
      const headers = WebDavSync.headers(response);
      const condition = webDavUploadCondition(response.responseCode, webDavHeader(headers, 'etag'));
      const result = new WebDavProgressRead(); result.endpoint = endpoint; result.existing = condition.existing;
      if (condition.existing) {
        const bytes = response.result instanceof ArrayBuffer ? new Uint8Array(response.result) : new Uint8Array(0);
        validateWebDavDownload(response.responseCode, bytes.byteLength, webDavHeader(headers, 'content-length'),
          webDavHeader(headers, 'content-encoding'), PROGRESS_SYNC_MAX_BYTES);
        try { result.archive = parseProgressSync(util.TextDecoder.create('utf-8', { fatal: true }).decodeToString(bytes)); }
        catch (_) { throw new Error('远端进度数据格式无效，未应用或上传。'); }
        finally { bytes.fill(0); }
      }
      if (!guard()) { throw new Error('自动进度同步授权已失效。'); }
      const pending = new PendingProgress(); pending.token = WebDavSync.nextToken('progress');
      pending.endpoint = endpoint; pending.configId = auth.configId; pending.revision = WebDavSync.revision;
      pending.condition = condition; pending.expiresAt = Date.now() + 120000;
      WebDavSync.pendingProgress = pending; result.token = pending.token; return result;
    } finally { WebDavSync.end(); }
  }

  static async writeProgress(token: string, archive: ProgressSyncArchive, configKey: string, guard: () => boolean): Promise<void> {
    WebDavSync.assertTransportSupported(); WebDavSync.begin();
    let bytes: Uint8Array = new Uint8Array(0);
    try {
      const pending = WebDavSync.pendingProgress;
      if (!pending || pending.token !== token || pending.configId !== configKey || pending.revision !== WebDavSync.revision ||
          Date.now() >= pending.expiresAt || !guard()) {
        WebDavSync.discardProgress(token); throw new Error('自动进度同步授权或条件已失效。');
      }
      WebDavSync.pendingProgress = undefined;
      const auth = await WebDavSync.authorizedProgress(configKey, guard);
      const endpoint = webDavProgressEndpoint(auth.endpoint);
      if (pending.endpoint !== endpoint) { throw new Error('进度同步地址已变化，请重新读取。'); }
      try { bytes = new util.TextEncoder().encodeInto(JSON.stringify(parseProgressSync(JSON.stringify(archive)))); }
      catch (_) { throw new Error('进度同步数据无效，未发送。'); }
      const response = await WebDavSync.request(auth, http.RequestMethod.PUT, pending.condition, bytes.buffer as ArrayBuffer, endpoint, guard);
      if (!webDavUploadComplete(response.responseCode)) { throw new Error(webDavStatusMessage(response.responseCode)); }
    } finally { bytes.fill(0); WebDavSync.end(); }
  }
  /** V2 transport is not called by legacy progress/backup flows. It uses a
   * distinct exact sibling resource and scope-specific persisted permission. */
  static async readingDataConfiguration(): Promise<WebDavReadingDataConfiguration> {
    const out = new WebDavReadingDataConfiguration();
    if (!WebDavSync.transportSupported() || WebDavSync.configChanging) { return out; }
    const revision = WebDavSync.revision;
    try {
      const auth = await WebDavSync.configured(); const endpoint = webDavReadingDataEndpoint(auth.endpoint);
      if (endpoint && revision === WebDavSync.revision && !WebDavSync.configChanging) {
        WebDavSync.activeProgressKey = auth.configId; out.key = auth.configId; out.destination = endpoint;
      }
    } catch (_) {}
    return out;
  }

  private static async clearReadingDataConsent(): Promise<void> {
    ++WebDavSync.readingDataConsentGeneration;
    WebDavSync.readingDataBlocked = true;
    if (await Library.readSettingsPreference(WEBDAV_AUTO_READING_DATA_CONSENT_KEY, '')) {
      await Library.saveSettingsPreference(WEBDAV_AUTO_READING_DATA_CONSENT_KEY, '');
    }
  }

  /** Invoke true only after distinct V2 disclosure and explicit UI confirmation
   * of the exact destination and credential identity. Legacy permission is
   * never read as permission for full reading data. Disable is immediate. */
  static async setReadingDataAutoConsent(enabled: boolean, expectedDestination: string, expectedKey: string): Promise<boolean> {
    const generation = ++WebDavSync.readingDataConsentGeneration;
    WebDavSync.readingDataBlocked = true;
    if (WebDavSync.pendingReadingData?.automatic) { WebDavSync.discard(WebDavSync.pendingReadingData.token); }
    const task = WebDavSync.readingDataConsentQueue.then(async (): Promise<void> => {
      if (generation !== WebDavSync.readingDataConsentGeneration) { return; }
      if (!enabled) {
        await Library.saveSettingsPreference(WEBDAV_AUTO_READING_DATA_CONSENT_KEY, ''); return;
      }
      await ProgressAutoProvider.exclusive(async (): Promise<void> => {
        if (await ProgressAutoProvider.huaweiConfigured() || await Library.readSettingsPreference(WEBDAV_AUTO_PROGRESS_CONSENT_KEY, '') || await Library.readSettingsPreference(WEBDAV_AUTO_COMPOSITE_V3_CONSENT_KEY, '') || await Library.readSettingsPreference(WEBDAV_AUTO_COMPOSITE_V4_CONSENT_KEY, '')) {
          throw new Error('Disable existing automatic synchronization before authorizing full reading data');
        }
        const configuration = await WebDavSync.readingDataConfiguration();
        if (generation !== WebDavSync.readingDataConsentGeneration || !configuration.key || configuration.key !== expectedKey ||
            !configuration.destination || configuration.destination !== expectedDestination) { throw new Error('Reading data configuration changed'); }
        await Library.saveSettingsPreference(WEBDAV_AUTO_READING_DATA_CONSENT_KEY, configuration.key);
        const current = await WebDavSync.readingDataConfiguration();
        if (generation !== WebDavSync.readingDataConsentGeneration || current.key !== configuration.key || current.destination !== configuration.destination) {
          await Library.saveSettingsPreference(WEBDAV_AUTO_READING_DATA_CONSENT_KEY, '');
          throw new Error('Reading data configuration changed');
        }
        WebDavSync.readingDataBlocked = false;
      });
    });
    WebDavSync.readingDataConsentQueue = task.catch((): void => {});
    await task;
    return enabled && generation === WebDavSync.readingDataConsentGeneration && !WebDavSync.readingDataBlocked;
  }

  static async readingDataAutoEnabled(): Promise<boolean> {
    const current = await WebDavSync.readingDataConfiguration();
    return !WebDavSync.readingDataBlocked && !!current.key && !!current.destination &&
      await Library.readSettingsPreference(WEBDAV_AUTO_READING_DATA_CONSENT_KEY, '') === current.key &&
      !(await Library.readSettingsPreference(WEBDAV_AUTO_PROGRESS_CONSENT_KEY, '')) && !(await Library.readSettingsPreference(WEBDAV_AUTO_COMPOSITE_V3_CONSENT_KEY, '')) && !(await Library.readSettingsPreference(WEBDAV_AUTO_COMPOSITE_V4_CONSENT_KEY, '')) &&
      !(await ProgressAutoProvider.huaweiConfigured());
  }
  static readingDataConfigurationCurrent(key: string): boolean {
    return WebDavSync.progressConfigurationCurrent(key) && !WebDavSync.readingDataBlocked;
  }
  private static async authorizeReadingData(configKey: string, destination: string, guard: () => boolean, automatic: boolean): Promise<WebDavAuth> {
    if (!configKey || !destination || !guard() || WebDavSync.configChanging) { throw new Error('Reading data authorization changed'); }
    const auth = await WebDavSync.configured();
    if (auth.configId !== configKey || webDavReadingDataEndpoint(auth.endpoint) !== destination || !guard()) { throw new Error('Reading data configuration changed'); }
    if (automatic) {
      if (WebDavSync.readingDataBlocked ||
          await Library.readSettingsPreference(WEBDAV_AUTO_READING_DATA_CONSENT_KEY, '') !== configKey ||
          await Library.readSettingsPreference(WEBDAV_AUTO_PROGRESS_CONSENT_KEY, '') || await Library.readSettingsPreference(WEBDAV_AUTO_COMPOSITE_V3_CONSENT_KEY, '') || await Library.readSettingsPreference(WEBDAV_AUTO_COMPOSITE_V4_CONSENT_KEY, '') ||
          await ProgressAutoProvider.huaweiConfigured() || !guard()) {
        throw new Error('Full reading data synchronization requires its own current permission');
      }
    }
    return auth;
  }

  private static decodeReadingData(response: http.HttpResponse): ReadingDataDecoded {
    const headers = WebDavSync.headers(response);
    const bytes = response.result instanceof ArrayBuffer ? new Uint8Array(response.result) : new Uint8Array(0);
    try {
      validateWebDavDownload(response.responseCode, bytes.byteLength, webDavHeader(headers, 'content-length'),
        webDavHeader(headers, 'content-encoding'), READING_DATA_FILE_MAX_BYTES);
      const decoded = ReadingDataArchiveFile.decode(util.TextDecoder.create('utf-8', { fatal: true }).decodeToString(bytes));
      // Legacy archives use their established resources. Never overwrite an
      // unexpectedly formatted v2 sibling, even if the legacy payload is valid.
      if (decoded.legacyKind !== 'none') { throw new Error('Unexpected legacy data at v2 destination'); }
      return decoded;
    } finally { bytes.fill(0); }
  }

  static async readReadingDataDownload(configKey: string, destination: string, requested: () => boolean): Promise<WebDavReadingDataDownloadPreview> {
    WebDavSync.assertTransportSupported(); WebDavSync.begin();
    const revision = WebDavSync.revision;
    const guard = (): boolean => requested() && revision === WebDavSync.revision && !WebDavSync.configChanging;
    try {
      WebDavSync.clearPreviews();
      const auth = await WebDavSync.authorizeReadingData(configKey, destination, guard, false);
      const response = await WebDavSync.request(auth, http.RequestMethod.GET, undefined, undefined, destination, guard, true);
      if (!guard()) { throw new Error('Reading data download canceled'); }
      const candidate = WebDavSync.decodeReadingData(response).archive;
      const bytes = ReadingDataArchiveFile.encode(candidate);
      const pending = new PendingReadingDataDownload(); pending.token = WebDavSync.nextToken('reading-data-download');
      pending.endpoint = destination; pending.configId = configKey; pending.revision = revision;
      pending.expiresAt = Date.now() + 120000; pending.data = bytes.buffer as ArrayBuffer;
      WebDavSync.pendingReadingDataDownload = pending; WebDavSync.scheduleExpiry(pending.token);
      const preview = new WebDavReadingDataDownloadPreview(); preview.token = pending.token;
      preview.destination = destination; preview.archive = candidate; return preview;
    } finally { WebDavSync.end(); }
  }

  /** UI must show a local merge preview and explicit confirmation before
   * calling. Consume sealed candidate under the provider lock; caller's
   * transactional apply receives a current generation guard. No network here. */
  static async applyReadingDataDownload<T>(token: string, configKey: string, destination: string, requested: () => boolean,
    apply: (archive: ReadingDataArchive, guard: () => boolean) => Promise<T>): Promise<T> {
    WebDavSync.begin(); let pending: PendingReadingDataDownload | undefined;
    try {
      pending = WebDavSync.pendingReadingDataDownload;
      if (!pending || pending.token !== token || pending.configId !== configKey || pending.endpoint !== destination ||
          pending.revision !== WebDavSync.revision || Date.now() >= pending.expiresAt || !requested()) {
        WebDavSync.discard(token); throw new Error('Reading data restore ticket expired');
      }
      const revision = pending.revision;
      const guard = (): boolean => requested() && revision === WebDavSync.revision && !WebDavSync.configChanging;
      WebDavSync.pendingReadingDataDownload = undefined; WebDavSync.clearTimer();
      await WebDavSync.authorizeReadingData(configKey, destination, guard, false);
      const archive = ReadingDataArchiveFile.decode(util.TextDecoder.create('utf-8', { fatal: true }).decodeToString(new Uint8Array(pending.data))).archive;
      return await ProgressAutoProvider.exclusive(async (): Promise<T> => {
        if (await ProgressAutoProvider.huaweiConfigured() || await Library.readSettingsPreference(WEBDAV_AUTO_COMPOSITE_V3_CONSENT_KEY, '') || await Library.readSettingsPreference(WEBDAV_AUTO_COMPOSITE_V4_CONSENT_KEY, '') || !guard()) { throw new Error('Disable competing automatic synchronization before restoring WebDAV data'); }
        return await apply(archive, guard);
      });
    } finally { if (pending && pending.token === token) { new Uint8Array(pending.data).fill(0); } WebDavSync.end(); }
  }

  /** GET and strict merge first; freeze exact canonical bytes and conditional
   * ETag in a one-use ticket. Manual confirmation must precede commit; automatic
   * callers must hold the separate V2 grant and safe foreground generation. */
  static async prepareReadingDataUpload(local: ReadingDataArchive, configKey: string, destination: string,
    requested: () => boolean, automatic: boolean): Promise<WebDavReadingDataUploadPreview> {
    WebDavSync.assertTransportSupported(); WebDavSync.begin();
    const revision = WebDavSync.revision;
    const consentGeneration = WebDavSync.readingDataConsentGeneration;
    const guard = (): boolean => requested() && revision === WebDavSync.revision && !WebDavSync.configChanging &&
      (!automatic || (!WebDavSync.readingDataBlocked && consentGeneration === WebDavSync.readingDataConsentGeneration));
    let encoded = new Uint8Array(0); let transferred: boolean = false;
    try {
      WebDavSync.clearPreviews();
      const auth = await WebDavSync.authorizeReadingData(configKey, destination, guard, automatic);
      const response = await WebDavSync.request(auth, http.RequestMethod.GET, undefined, undefined, destination, guard, true);
      if (!guard()) { throw new Error('Reading data synchronization canceled'); }
      const condition = webDavUploadCondition(response.responseCode, webDavHeader(WebDavSync.headers(response), 'etag'));
      const remote = condition.existing ? WebDavSync.decodeReadingData(response).archive : undefined;
      const merged = remote ? mergeReadingDataArchives(local, remote) : local;
      encoded = ReadingDataArchiveFile.encode(merged);
      if (!guard()) { throw new Error('Reading data synchronization canceled'); }
      const preview = new WebDavReadingDataUploadPreview();
      preview.existing = condition.existing; preview.destination = destination; preview.books = merged.books.length;
      preview.groups = merged.groups.length; preview.memberships = merged.memberships.length; preview.rules = merged.rules.length;
      preview.preferences = merged.preferences.length; preview.bytes = encoded.byteLength;
      for (const book of merged.books) { preview.marks += book.marks.length; preview.notes += book.notes.length; }
      preview.needsUpload = remote ? canonicalReadingDataArchive(merged) !== canonicalReadingDataArchive(remote) :
        merged.books.length > 0 || merged.groups.length > 0 || merged.memberships.length > 0 || merged.rules.length > 0 ||
        merged.globalRulesEnabled.length > 0 || merged.preferences.length > 0;
      const pending = new PendingReadingDataUpload(); pending.token = WebDavSync.nextToken('reading-data');
      pending.endpoint = destination; pending.configId = configKey; pending.revision = revision; pending.consentGeneration = consentGeneration;
      pending.expiresAt = Date.now() + 120000; pending.automatic = automatic; pending.condition = condition;
      pending.needsUpload = preview.needsUpload; pending.data = encoded.buffer as ArrayBuffer;
      WebDavSync.pendingReadingData = pending; transferred = true;
      preview.token = pending.token; WebDavSync.scheduleExpiry(pending.token); return preview;
    } finally { if (!transferred) { encoded.fill(0); } WebDavSync.end(); }
  }

  static async commitReadingDataUpload(token: string, configKey: string, destination: string,
    requested: () => boolean, automatic: boolean): Promise<WebDavReadingDataCommit> {
    WebDavSync.assertTransportSupported(); WebDavSync.begin();
    let pending: PendingReadingDataUpload | undefined;
    try {
      pending = WebDavSync.pendingReadingData;
      if (!pending || pending.token !== token || pending.configId !== configKey || pending.endpoint !== destination ||
          pending.revision !== WebDavSync.revision || pending.automatic !== automatic || Date.now() >= pending.expiresAt || !requested()) {
        WebDavSync.discard(token); throw new Error('Reading data upload ticket expired');
      }
      const revision = pending.revision; const consentGeneration = pending.consentGeneration;
      const guard = (): boolean => requested() && revision === WebDavSync.revision && !WebDavSync.configChanging &&
        (!automatic || (!WebDavSync.readingDataBlocked && consentGeneration === WebDavSync.readingDataConsentGeneration));
      WebDavSync.pendingReadingData = undefined; WebDavSync.clearTimer();
      const auth = await WebDavSync.authorizeReadingData(configKey, destination, guard, automatic);
      const result = new WebDavReadingDataCommit();
      if (pending.needsUpload) {
        const response = await WebDavSync.request(auth, http.RequestMethod.PUT, pending.condition, pending.data, destination, guard, true);
        if (!webDavUploadComplete(response.responseCode)) { throw new Error(webDavStatusMessage(response.responseCode)); }
        result.uploaded = true;
      }
      if (!guard()) { throw new Error('Reading data synchronization canceled'); }
      await WebDavSync.authorizeReadingData(configKey, destination, guard, automatic);
      if (!guard()) { throw new Error('Reading data synchronization canceled'); }
      result.archive = ReadingDataArchiveFile.decode(util.TextDecoder.create('utf-8', { fatal: true }).decodeToString(new Uint8Array(pending.data))).archive;
      return result;
    } finally { if (pending && pending.token === token) { new Uint8Array(pending.data).fill(0); } WebDavSync.end(); }
  }

  /** Manual V3 scope has no auto grant or legacy consent path. */
  private static async clearCompositeV3Consent(): Promise<void> {
    ++WebDavSync.compositeV3ConsentGeneration; WebDavSync.compositeV3Blocked=true;
    if(await Library.readSettingsPreference(WEBDAV_AUTO_COMPOSITE_V3_CONSENT_KEY,'')){await Library.saveSettingsPreference(WEBDAV_AUTO_COMPOSITE_V3_CONSENT_KEY,'');}
    if(await Library.readSettingsPreference(WEBDAV_AUTO_COMPOSITE_V4_CONSENT_KEY,'')){
      await Library.saveSettingsPreference(WEBDAV_AUTO_COMPOSITE_V4_CONSENT_KEY,'');
    }
  }
  private static async compositeV3CompetingGrant(): Promise<boolean> {
    return !!(await Library.readSettingsPreference(WEBDAV_AUTO_COMPOSITE_V3_CONSENT_KEY,'')) || !!(await Library.readSettingsPreference(WEBDAV_AUTO_PROGRESS_CONSENT_KEY,'')) ||
      !!(await Library.readSettingsPreference(WEBDAV_AUTO_READING_DATA_CONSENT_KEY,'')) || await ProgressAutoProvider.huaweiConfigured();
  }
  static async setCompositeV3AutoConsent(enabled:boolean,expectedDestination:string='',expectedKey:string=''):Promise<boolean> {
    const generation=++WebDavSync.compositeV3ConsentGeneration;WebDavSync.compositeV3Blocked=true;
    if(WebDavSync.pendingCompositeV3?.automatic){WebDavSync.discard(WebDavSync.pendingCompositeV3.token);}
    const task=WebDavSync.compositeV3ConsentQueue.then(async ():Promise<void>=>{
      if(generation!==WebDavSync.compositeV3ConsentGeneration){return;}
      if(!enabled){await Library.saveSettingsPreference(WEBDAV_AUTO_COMPOSITE_V4_CONSENT_KEY,'');return;}
      await ProgressAutoProvider.exclusive(async ():Promise<void>=>{
        if(await WebDavSync.compositeV3CompetingGrant()){throw new Error('Disable existing automatic synchronization before authorizing V3');}
        const c=await WebDavSync.compositeV3Configuration();
        if(generation!==WebDavSync.compositeV3ConsentGeneration||!c.key||!c.destination||c.key!==expectedKey||c.destination!==expectedDestination){throw new Error('Composite V3 configuration changed');}
        await Library.saveSettingsPreference(WEBDAV_AUTO_COMPOSITE_V4_CONSENT_KEY,c.key);
        const current=await WebDavSync.compositeV3Configuration();
        if(generation!==WebDavSync.compositeV3ConsentGeneration||current.key!==c.key||current.destination!==c.destination){
          await Library.saveSettingsPreference(WEBDAV_AUTO_COMPOSITE_V4_CONSENT_KEY,'');throw new Error('Composite V3 configuration changed');
        }
        WebDavSync.compositeV3Blocked=false;
      });
    });
    WebDavSync.compositeV3ConsentQueue=task.catch(():void=>{});await task;
    return enabled&&generation===WebDavSync.compositeV3ConsentGeneration&&!WebDavSync.compositeV3Blocked;
  }
  static async compositeV3AutoEnabled():Promise<boolean> {
    const c=await WebDavSync.compositeV3Configuration();
    return !WebDavSync.compositeV3Blocked&&!!c.key&&!!c.destination&&
      await Library.readSettingsPreference(WEBDAV_AUTO_COMPOSITE_V4_CONSENT_KEY,'')===c.key&&!(await WebDavSync.compositeV3CompetingGrant());
  }
  static compositeV3AutoGeneration():number { return WebDavSync.compositeV3ConsentGeneration; }
  static compositeV3ConfigurationCurrent(key:string,generation:number):boolean {
    return WebDavSync.progressConfigurationCurrent(key)&&!WebDavSync.compositeV3Blocked&&generation===WebDavSync.compositeV3ConsentGeneration;
  }
  static async compositeV3Configuration(): Promise<WebDavReadingDataConfiguration> {
    const out=new WebDavReadingDataConfiguration();
    if (!WebDavSync.transportSupported()||WebDavSync.configChanging) { return out; }
    const revision=WebDavSync.revision;
    try {
      const auth=await WebDavSync.configured();const destination=webDavCompositeV3Endpoint(auth.endpoint);
      if (destination&&revision===WebDavSync.revision&&!WebDavSync.configChanging) { WebDavSync.activeProgressKey=auth.configId;out.destination=destination;out.key=auth.configId; }
    } catch (_) {}
    return out;
  }
  private static async authorizeCompositeV3(key:string,destination:string,guard:()=>boolean,automatic:boolean=false): Promise<WebDavAuth> {
    if (!key||!destination||!guard()||WebDavSync.configChanging) { throw new Error('Composite data authorization changed'); }
    const auth=await WebDavSync.configured();
    if (!guard()||auth.configId!==key||webDavCompositeV3Endpoint(auth.endpoint)!==destination) { throw new Error('Composite data configuration changed'); }
    if(automatic&&(WebDavSync.compositeV3Blocked||await Library.readSettingsPreference(WEBDAV_AUTO_COMPOSITE_V4_CONSENT_KEY,'')!==key||
      await WebDavSync.compositeV3CompetingGrant()||!guard())){throw new Error('Separate current V3 consent required');}
    return auth;
  }
  static async authorizeCompositeV3Apply(key:string,destination:string,generation:number,requested:()=>boolean):Promise<void> {
    const guard=():boolean=>requested()&&WebDavSync.compositeV3ConfigurationCurrent(key,generation);
    await WebDavSync.authorizeCompositeV3(key,destination,guard,true);
    if(!guard()){throw new Error('V3 authorization changed');}
  }
  private static decodeCompositeV3(response:http.HttpResponse): SyncDecodedV4 {
    const bytes=response.result instanceof ArrayBuffer?new Uint8Array(response.result):new Uint8Array(0);
    try {
      const headers=WebDavSync.headers(response);
      validateWebDavDownload(response.responseCode,bytes.byteLength,webDavHeader(headers,'content-length'),
        webDavHeader(headers,'content-encoding'),READING_DATA_COMPOSITE_MAX_BYTES);
      return parseSyncV4(util.TextDecoder.create('utf-8',{fatal:true}).decodeToString(bytes));
    } finally { bytes.fill(0); }
  }
  private static async verifyCompositeV4(value:LocalReadingDataV4,guard:()=>boolean):Promise<void>{
    await verifySyncV4Identities(value,async (text:string):Promise<string>=>{
      const bytes=new util.TextEncoder().encodeInto(text);
      try{
        const md=cryptoFramework.createMd('SHA256');await md.update({data:bytes});
        return Array.from((await md.digest()).data).map((n:number):string=>n.toString(16).padStart(2,'0')).join('');
      }finally{bytes.fill(0);}
    },guard);
  }
  private static compositeTicket(key:string,destination:string,revision:number,upload:boolean,bytes:Uint8Array,automatic:boolean=false,consentGeneration:number=0): PendingCompositeV3 {
    const p=new PendingCompositeV3();p.token=WebDavSync.nextToken(upload?'composite-v3-upload':'composite-v3-download');
    p.configId=key;p.endpoint=destination;p.revision=revision;p.upload=upload;p.automatic=automatic;p.consentGeneration=consentGeneration;p.data=bytes.buffer as ArrayBuffer;p.expiresAt=Date.now()+120000;
    WebDavSync.pendingCompositeV3=p;WebDavSync.scheduleExpiry(p.token,120000);return p;
  }
  private static consumeCompositeTicket(token:string,key:string,destination:string,upload:boolean,guard:()=>boolean,automatic:boolean=false): PendingCompositeV3 {
    const p=WebDavSync.pendingCompositeV3;
    if (!p||p.token!==token||p.configId!==key||p.endpoint!==destination||p.revision!==WebDavSync.revision||
        p.upload!==upload||p.automatic!==automatic||Date.now()>=p.expiresAt||!guard()) { WebDavSync.discard(token);throw new Error('Composite data ticket expired'); }
    WebDavSync.pendingCompositeV3=undefined;WebDavSync.clearTimer();return p;
  }
  static async prepareCompositeV3Upload(local:LocalReadingDataV4,key:string,destination:string,requested:()=>boolean,automatic:boolean=false): Promise<WebDavCompositeV3UploadPreview> {
    WebDavSync.assertTransportSupported();WebDavSync.begin();const revision=WebDavSync.revision;
    const consentGeneration=WebDavSync.compositeV3ConsentGeneration;
    const guard=():boolean=>requested()&&revision===WebDavSync.revision&&!WebDavSync.configChanging&&(!automatic||(!WebDavSync.compositeV3Blocked&&consentGeneration===WebDavSync.compositeV3ConsentGeneration));
    let encoded=new Uint8Array(0);let sealed=false;
    try {
      WebDavSync.clearPreviews();
      // Validate local data before even attempting a network call.
      const localValue=validatedSyncV4(local.portable,local.unresolved);
      await WebDavSync.verifyCompositeV4(localValue,guard);
      const auth=await WebDavSync.authorizeCompositeV3(key,destination,guard,automatic);
      let response=await WebDavSync.request(auth,http.RequestMethod.GET,undefined,undefined,destination,guard,false,true);
      let condition:WebDavUploadCondition;
      let remote:SyncDecodedV4|undefined;
      try {
        if (!guard()) { throw new Error('Composite data operation canceled'); }
        let etag=webDavHeader(WebDavSync.headers(response),'etag');
        if(response.responseCode===200&&webDavRetryableWeakETag(etag)){
          // Apache can issue a transient weak ETag shortly after a write.
          // Validate this first response, then discard it. Wait once and
          // obtain a new authorized GET: only the second strong validator
          // and its newly read bytes may participate in the preview.
          const first=WebDavSync.decodeCompositeV3(response);
          await WebDavSync.verifyCompositeV4(first.value,guard);
          if(!guard())throw new Error('Composite data operation canceled');
          await new Promise<void>((resolve:()=>void):void=>{setTimeout(resolve,1500);});
          if(!guard())throw new Error('Composite data operation canceled');
          const fresh=await WebDavSync.authorizeCompositeV3(key,destination,guard,automatic);
          if(!guard())throw new Error('Composite data operation canceled');
          response=await WebDavSync.request(fresh,http.RequestMethod.GET,undefined,undefined,destination,guard,false,true);
          // A disappearance or other unexpected response is not permission
          // to recreate an existing backup. Abort this operation.
          if(!guard()||response.responseCode!==200)throw new Error('Composite data operation canceled or remote changed');
          etag=webDavHeader(WebDavSync.headers(response),'etag');
        }
        condition=webDavUploadCondition(response.responseCode,etag);
        remote=condition.existing?WebDavSync.decodeCompositeV3(response):undefined;
        if(remote){await WebDavSync.verifyCompositeV4(remote.value,guard);}
      } finally {
        if(response.result instanceof ArrayBuffer){new Uint8Array(response.result).fill(0);}
      }
      const merged=remote?mergeSyncV4(localValue,remote.value):localValue;
      encoded=new util.TextEncoder().encodeInto(canonicalSyncV4(merged));
      if (!guard()) { throw new Error('Composite data operation canceled'); }
      const preview=new WebDavCompositeV3UploadPreview();preview.destination=destination;preview.existing=condition.existing;
      preview.bytes=encoded.byteLength;preview.books=merged.portable.reading.books.length;preview.groups=merged.portable.reading.groups.length;
      preview.rules=merged.portable.reading.rules.length;preview.preferences=merged.portable.reading.preferences.length;
      for(const book of merged.portable.reading.books){preview.marks+=book.marks.length;preview.notes+=book.notes.length;}
      preview.listening=merged.portable.listening!==undefined;preview.systemVoices=merged.portable.systemVoices!==undefined;
      preview.toc=merged.portable.toc!==undefined;preview.shelfSort=merged.portable.shelfSort!==undefined;
      preview.unresolved=merged.unresolved.records.length;
      preview.needsUpload=remote?(remote.legacyV3||canonicalSyncV4(merged)!==canonicalSyncV4(remote.value)):
        !automatic||preview.unresolved>0||
        preview.books>0||preview.groups>0||preview.rules>0||preview.preferences>0||merged.portable.reading.memberships.length>0||
        merged.portable.reading.globalRulesEnabled.length>0||preview.listening||preview.systemVoices||preview.toc||preview.shelfSort;
      const pending=WebDavSync.compositeTicket(key,destination,revision,true,encoded,automatic,consentGeneration);pending.condition=condition;pending.needsUpload=preview.needsUpload;
      if(automatic){preview.candidate=validatedSyncV4(merged.portable,merged.unresolved);}
      preview.token=pending.token;sealed=true;return preview;
    } finally { if(!sealed){encoded.fill(0);}WebDavSync.end(); }
  }
  static async commitCompositeV3Upload(token:string,key:string,destination:string,requested:()=>boolean): Promise<boolean> {
    return (await WebDavSync.commitCompositeV3(token,key,destination,requested,false)).uploaded;
  }
  static async commitCompositeV3AutoUpload(token:string,key:string,destination:string,requested:()=>boolean):Promise<WebDavCompositeV3Commit> {
    return WebDavSync.commitCompositeV3(token,key,destination,requested,true);
  }
  private static async commitCompositeV3(token:string,key:string,destination:string,requested:()=>boolean,automatic:boolean):Promise<WebDavCompositeV3Commit> {
    WebDavSync.assertTransportSupported();WebDavSync.begin();let pending:PendingCompositeV3|undefined;
    try {
      pending=WebDavSync.consumeCompositeTicket(token,key,destination,true,requested,automatic);
      const revision=pending.revision;const consentGeneration=pending.consentGeneration;
      const guard=():boolean=>requested()&&revision===WebDavSync.revision&&!WebDavSync.configChanging&&(!automatic||(!WebDavSync.compositeV3Blocked&&consentGeneration===WebDavSync.compositeV3ConsentGeneration));
      const auth=await WebDavSync.authorizeCompositeV3(key,destination,guard,automatic);
      const result=new WebDavCompositeV3Commit();
      if(pending.needsUpload){
        const response=await WebDavSync.request(auth,http.RequestMethod.PUT,pending.condition,pending.data,destination,guard,false,true);
        if(!guard()){throw new Error('Composite operation canceled');}
        if(!webDavUploadComplete(response.responseCode)){throw new Error(webDavStatusMessage(response.responseCode));}
        result.uploaded=true;
      }
      if(!guard()){throw new Error('Composite operation canceled');}
      if(automatic){await WebDavSync.authorizeCompositeV3(key,destination,guard,true);}
      if(!guard()){throw new Error('Composite operation canceled');}
      result.archive=parseSyncV4(util.TextDecoder.create('utf-8',{fatal:true}).decodeToString(new Uint8Array(pending.data))).value;
      return result;
    } finally { if(pending){new Uint8Array(pending.data).fill(0);}WebDavSync.end(); }
  }
  static async readCompositeV3Download(key:string,destination:string,requested:()=>boolean): Promise<WebDavCompositeV3DownloadPreview> {
    WebDavSync.assertTransportSupported();WebDavSync.begin();const revision=WebDavSync.revision;
    const guard=():boolean=>requested()&&revision===WebDavSync.revision&&!WebDavSync.configChanging;
    try {
      WebDavSync.clearPreviews();const auth=await WebDavSync.authorizeCompositeV3(key,destination,guard);
      const response=await WebDavSync.request(auth,http.RequestMethod.GET,undefined,undefined,destination,guard,false,true);
      if(!guard()){throw new Error('Composite data operation canceled');}
      const candidate=WebDavSync.decodeCompositeV3(response).value;await WebDavSync.verifyCompositeV4(candidate,guard);
      const bytes=new util.TextEncoder().encodeInto(canonicalSyncV4(candidate));
      const pending=WebDavSync.compositeTicket(key,destination,revision,false,bytes);
      const result=new WebDavCompositeV3DownloadPreview();result.archive=candidate;result.token=pending.token;result.destination=destination;return result;
    } finally { WebDavSync.end(); }
  }
  static async applyCompositeV3Download<T>(token:string,key:string,destination:string,requested:()=>boolean,
    apply:(archive:LocalReadingDataV4,guard:()=>boolean)=>Promise<T>): Promise<T> {
    WebDavSync.begin();let pending:PendingCompositeV3|undefined;
    try {
      pending=WebDavSync.consumeCompositeTicket(token,key,destination,false,requested);
      const revision=pending.revision;const guard=():boolean=>requested()&&revision===WebDavSync.revision&&!WebDavSync.configChanging;
      await WebDavSync.authorizeCompositeV3(key,destination,guard);
      const archive=parseSyncV4(util.TextDecoder.create('utf-8',{fatal:true}).decodeToString(new Uint8Array(pending.data))).value;
      await WebDavSync.verifyCompositeV4(archive,guard);
      return await ProgressAutoProvider.exclusive(async ():Promise<T>=>{
        if (await ProgressAutoProvider.huaweiConfigured()||await ProgressAutoProvider.webDavConfigured()||!guard()) {
          throw new Error('Disable automatic synchronization before restoring composite data');
        }
        return apply(archive,guard);
      });
    } finally { if(pending){new Uint8Array(pending.data).fill(0);}WebDavSync.end(); }
  }
  static async restore(token: string, restoreSettings: boolean = false): Promise<WebDavRestoreResult> {
    WebDavSync.begin();
    try {
      const pending = WebDavSync.pendingDownload;
      if (!pending || pending.token !== token || pending.revision !== WebDavSync.revision || Date.now() >= pending.expiresAt) {
        if (pending && pending.token === token) { WebDavSync.clearPreviews(); }
        throw new Error('下载确认已失效，请重新读取和确认。');
      }
      WebDavSync.pendingDownload = undefined; WebDavSync.clearTimer();
      const auth = await WebDavSync.configured();
      if (auth.endpoint !== pending.endpoint) { throw new Error('服务器配置已更改，请重新读取和确认。'); }
      const backup = pending.backup; const result = new WebDavRestoreResult();
      await ProgressAutoProvider.exclusive(async (): Promise<void> => {
        if (await ProgressAutoProvider.huaweiConfigured() || await Library.readSettingsPreference(WEBDAV_AUTO_COMPOSITE_V4_CONSENT_KEY,'')) { throw new Error('请先关闭华为阅读进度自动同步，再合并 WebDAV 数据'); }
        try { result.summary = await ReadingBackupStore.restore(backup); }
        catch (_) { throw new Error('阅读记录未能合并，本次已回滚，请重试。'); }
      });
      if (restoreSettings && backup.settings) {
        try { await PortableSettings.restore(backup.settings); result.settingsStatus = 'restored'; }
        catch (_) { result.settingsStatus = 'failed'; }
      }
      return result;
    } finally { WebDavSync.end(); }
  }
}
