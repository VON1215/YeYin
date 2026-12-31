import { authentication } from '@kit.AccountKit';
import { bundleManager, common } from '@kit.AbilityKit';
import { util } from '@kit.ArkTS';
import { BusinessError, deviceInfo } from '@kit.BasicServicesKit';
import { cryptoFramework } from '@kit.CryptoArchitectureKit';
import { http } from '@kit.NetworkKit';
import { image } from '@kit.ImageKit';
import { fileIo as fs } from '@kit.CoreFileKit';
import { Library } from './Library';
import { GeneratedServiceGate } from './GeneratedServiceGate';
import { HUAWEI_AUTO_PROGRESS_CONSENT_KEY, HUAWEI_AUTO_READING_DATA_CONSENT_KEY, HUAWEI_AUTO_COMPOSITE_V3_CONSENT_KEY, HUAWEI_ACCOUNT_READING_CONSENT_KEY } from './ProgressAutoProvider';
import { HuaweiAccountReadingTransport } from './HuaweiAccountReadingTransport';

export class HuaweiAccountStatus {
  phase: string = 'signedOut';
  profilePhase: string = 'unrequested';
  nickname: string = '';
  avatarUri: string = '';
  message: string = '未登录华为账号';
}

/** Ordinary Account Kit authorization (not phone-number QUICK_LOGIN).
 * No backend is yet associated with this app. A successful native callback
 * proves only that this request completed, not that a product account exists.
 * Raw credentials are discarded. Native identifiers are held only in memory for AccountKit state checks; only explicit recovery intent and a one-way local digest persist. */
export class HuaweiAccount {
  private static current: HuaweiAccountStatus = new HuaweiAccountStatus();
  private static pending: Promise<HuaweiAccountStatus> | undefined;
  private static pendingGeneration: number = -1;
  private static deferred: Promise<HuaweiAccountStatus> | undefined;
  private static deferredGeneration: number = -1;
  private static generation: number = 0;
  private static readonly restoreKey: string = 'huaweiAccountRestoreV1';
  private static restoreBlocked: boolean = false;
  // Separate explicit intent from foreground/native request generations. A
  // confirmation rendered before sign-out may never initiate a fresh login.
  private static intentGeneration: number = 0;
  private static clearingIntent?: Promise<void>;
  private static interactive: boolean = false;
  private static profilePending: boolean = false;
  private static profileNeedsGrant: boolean = false;
  private static profileLoginGeneration: number = -1;
  private static profileLoginJob: Promise<HuaweiAccountStatus> | undefined;
  private static sessionDigest: string = '';
  private static avatarCache: image.PixelMap | undefined;
  private static avatarCacheUri: string = '';
  private static avatarFailedUri: string = '';
  private static avatarJob: Promise<image.PixelMap | undefined> | undefined;
  private static avatarJobUri: string = '';
  private static avatarRequest: http.HttpRequest | undefined;
  // Hold decoded pixels in memory across backgrounding. Only reuse after
  // Account Kit confirms the same account and profile scope again.
  private static suspendedDigest: string = '';
  private static suspendedAvatar: image.PixelMap | undefined;
  private static suspendedAvatarUri: string = '';
  private static retiredAvatar: image.PixelMap | undefined;
  private static avatarTime: number = 0;
  private static suspendedAvatarTime: number = 0;
  private static retryAt: number = 0;
  private static retryDigest: string = '';
  private static cachePath: string = '';
  private static diskQueue: Promise<void> = Promise.resolve();
  private static warming?: Promise<void>;
  private static warmingGeneration: number = -1;
  private static foregroundJob?: Promise<void>;
  private static loginDisplayJob?: Promise<void>;
  private static loginDisplayGeneration: number = -1;
  private static displayRevision: number = 0;

  private static publishDisplay(): void {
    try { AppStorage.setOrCreate('huaweiAccountDisplayRevision', ++HuaweiAccount.displayRevision); } catch (_) {}
  }

  /** UIAbility owns silent recovery, not entry into a Settings route. */
  static refreshInForeground(context: common.UIAbilityContext): Promise<void> {
    if (HuaweiAccount.foregroundJob) { return HuaweiAccount.foregroundJob; }
    const task = HuaweiAccount.restore(context).then(async (status: HuaweiAccountStatus): Promise<void> => {
      const generation = HuaweiAccount.generation;
      if (status.phase === 'authorized') {
        await HuaweiAccount.profile(context, false);
        if (generation === HuaweiAccount.generation) { await HuaweiAccount.warmAvatar(context); }
      }
      HuaweiAccount.publishDisplay();
    }).catch(() => {});
    HuaweiAccount.foregroundJob = task;
    task.finally((): void => { if (HuaweiAccount.foregroundJob === task) { HuaweiAccount.foregroundJob = undefined; } }).catch(() => {});
    return task;
  }

  private static bindCache(context: common.UIAbilityContext): void {
    if (context.cacheDir) { HuaweiAccount.cachePath = context.cacheDir + '/yueting-avatar-v1.bin'; }
  }

  // Bounded private image bytes plus verified account digest and timestamp.
  // Never store signed URL, credentials, nickname, or include in backups.
  private static async readDiskAvatar(digest: string, uri: string, generation: number): Promise<void> {
    const path = HuaweiAccount.cachePath;
    if (!path || !digest) { return; }
    await HuaweiAccount.diskQueue;
    if (!HuaweiAccount.avatarCurrent(uri, generation)) { return; }
    let file: fs.File | undefined;
    let source: image.ImageSource | undefined;
    let pixels: image.PixelMap | undefined;
    try {
      file = await fs.open(path, fs.OpenMode.READ_ONLY);
      const size = (await fs.stat(file.fd)).size;
      if (size <= 77 || size > 2 * 1024 * 1024 + 77) { return; }
      const bytes = new ArrayBuffer(size);
      if (await fs.read(file.fd, bytes) !== size) { return; }
      const view = new Uint8Array(bytes);
      for (let i = 0; i < 64; i++) { if (view[i] !== digest.charCodeAt(i)) { return; } }
      let stamp = '';
      for (let i = 64; i < 77; i++) { stamp += String.fromCharCode(view[i]); }
      const time = Number(stamp);
      if (!/^[0-9]{13}$/.test(stamp) || time > Date.now() || time <= 0) { return; }
      source = image.createImageSource(bytes.slice(77));
      const info = await source.getImageInfo();
      if (info.size.width <= 0 || info.size.height <= 0 || info.size.width > 4096 || info.size.height > 4096) { return; }
      const scale = Math.min(1, 128 / info.size.width, 128 / info.size.height);
      pixels = await source.createPixelMap({ desiredSize: { width: Math.max(1, Math.round(info.size.width * scale)), height: Math.max(1, Math.round(info.size.height * scale)) } });
      if (!HuaweiAccount.avatarCurrent(uri, generation) || HuaweiAccount.avatarCache) { return; }
      HuaweiAccount.avatarCache = pixels; HuaweiAccount.avatarCacheUri = uri; HuaweiAccount.avatarTime = time;
      pixels = undefined; HuaweiAccount.publishDisplay();
    } catch (_) {} finally {
      if (file) { await fs.close(file).catch(() => {}); }
      await pixels?.release(); await source?.release();
    }
  }

  private static saveDiskAvatar(digest: string, uri: string, generation: number, raw: ArrayBuffer, time: number): void {
    const path = HuaweiAccount.cachePath;
    if (!path || !/^[a-f0-9]{64}$/.test(digest)) { return; }
    HuaweiAccount.diskQueue = HuaweiAccount.diskQueue.then(async (): Promise<void> => {
      if (!HuaweiAccount.avatarCurrent(uri, generation)) { return; }
      const temp = path + '.tmp';
      let file: fs.File | undefined;
      try {
        const header = new util.TextEncoder().encodeInto(digest + String(time));
        if (header.byteLength !== 77) { return; }
        const data = new Uint8Array(77 + raw.byteLength);
        data.set(header); data.set(new Uint8Array(raw), 77);
        file = await fs.open(temp, fs.OpenMode.CREATE | fs.OpenMode.WRITE_ONLY | fs.OpenMode.TRUNC);
        if (await fs.write(file.fd, data.buffer) !== data.byteLength) { return; }
        await fs.close(file); file = undefined;
        if (!HuaweiAccount.avatarCurrent(uri, generation)) { return; }
        await fs.rename(temp, path);
      } catch (_) {} finally {
        if (file) { await fs.close(file).catch(() => {}); }
        await fs.unlink(temp).catch(() => {});
      }
    }).catch(() => {});
  }

  private static clearDiskAvatar(): Promise<void> {
    const path = HuaweiAccount.cachePath;
    HuaweiAccount.retryAt = 0; HuaweiAccount.retryDigest = '';
    if (!path) { return Promise.resolve(); }
    HuaweiAccount.diskQueue = HuaweiAccount.diskQueue.then(async (): Promise<void> => {
      await fs.unlink(path).catch(() => {});
      await fs.unlink(path + '.tmp').catch(() => {});
    }).catch(() => {});
    return HuaweiAccount.diskQueue;
  }

  /** Account identity and native profile grant are confirmed before cache use.
   * Signed URLs can rotate per authorization; revalidate once per day, back
   * off failed retrieval for 15 minutes without periodic retries. */
  static warmAvatar(context: common.UIAbilityContext, force: boolean = false): Promise<void> {
    HuaweiAccount.bindCache(context);
    const generation = HuaweiAccount.generation;
    const uri = HuaweiAccount.current.avatarUri;
    const digest = HuaweiAccount.sessionDigest;
    if (!HuaweiAccount.avatarCurrent(uri, generation) || HuaweiAccount.current.profilePhase !== 'available') { return Promise.resolve(); }
    if (HuaweiAccount.warming && HuaweiAccount.warmingGeneration === generation) { return HuaweiAccount.warming; }
    const task = Promise.resolve().then(async (): Promise<void> => {
      if (!HuaweiAccount.avatarCache) { await HuaweiAccount.readDiskAvatar(digest, uri, generation); }
      if (!HuaweiAccount.avatarCurrent(uri, generation)) { return; }
      if (HuaweiAccount.avatarCache) { HuaweiAccount.publishDisplay(); }
      if (!force && HuaweiAccount.avatarCache && Date.now() - HuaweiAccount.avatarTime < 86400000) {
        HuaweiAccount.avatarCacheUri = uri; HuaweiAccount.publishDisplay(); return;
      }
      if (!force && HuaweiAccount.retryDigest === digest && Date.now() < HuaweiAccount.retryAt) { return; }
      HuaweiAccount.retryAt = Date.now() + 900000; HuaweiAccount.retryDigest = digest;
      HuaweiAccount.avatarFailedUri = '';
      if (HuaweiAccount.avatarCacheUri === uri) { HuaweiAccount.avatarCacheUri = ''; }
      await HuaweiAccount.loadAvatar(uri, generation);
      if (HuaweiAccount.avatarCurrent(uri, generation)) { HuaweiAccount.publishDisplay(); }
    }).catch(() => {});
    HuaweiAccount.warming = task; HuaweiAccount.warmingGeneration = generation;
    task.finally((): void => { if (HuaweiAccount.warming === task) { HuaweiAccount.warming = undefined; } }).catch(() => {});
    return task;
  }

  static status(): HuaweiAccountStatus {
    const snapshot = new HuaweiAccountStatus();
    snapshot.phase = HuaweiAccount.current.phase;
    snapshot.message = HuaweiAccount.current.message;
    snapshot.profilePhase = HuaweiAccount.current.profilePhase;
    snapshot.nickname = HuaweiAccount.current.nickname;
    snapshot.avatarUri = HuaweiAccount.current.avatarUri;
    return snapshot;
  }

  private static update(phase: string, message: string, preserveSuspended: boolean = false): HuaweiAccountStatus {
    // Ordinary background/silent restoration invalidates UI/cloud scope, not a
    // live generation grant which independently checks native account identity.
    if (phase !== 'authorized' && !preserveSuspended) { GeneratedServiceGate.revoke(); }
    const previous = HuaweiAccount.current;
    const next = new HuaweiAccountStatus(); next.phase = phase; next.message = message;
    HuaweiAccount.current = next;
    HuaweiAccount.profileNeedsGrant = false;
    if (phase !== 'authorized') {
      HuaweiAccount.sessionDigest = ''; Library.clearAccountReadingScope();
      HuaweiAccountReadingTransport.cancel().catch(() => {});
      HuaweiAccount.clearAvatarCache(); if (!preserveSuspended) { HuaweiAccount.clearSuspendedDisplay(); }
    }
    if (!preserveSuspended && (previous.phase !== next.phase || previous.message !== next.message ||
      previous.nickname !== next.nickname || previous.avatarUri !== next.avatarUri || previous.profilePhase !== next.profilePhase)) {
      HuaweiAccount.publishDisplay();
    }
    return HuaweiAccount.status();
  }

  private static async clientConfigured(): Promise<boolean> {
    // Read only our installed entry module's metadata. No debug/production
    // ID is invented or embedded here; the real app registration provides it.
    try {
      const flags = bundleManager.BundleFlag.GET_BUNDLE_INFO_WITH_HAP_MODULE | bundleManager.BundleFlag.GET_BUNDLE_INFO_WITH_METADATA;
      const info = await bundleManager.getBundleInfoForSelf(flags);
      const entry = info.hapModulesInfo.find((item: bundleManager.HapModuleInfo) => item.type === bundleManager.ModuleType.ENTRY);
      if (!entry) { return false; }
      const values = entry.metadata.filter((item: bundleManager.Metadata) => item.name === 'client_id');
      if (values.length !== 1) { return false; }
      const value = values[0].value.trim();
      return value.length > 0 && value.length <= 256 && !/\s|[<>{}$]/.test(value) && !/^(?:x+|your[_-]?.*|replace[_-]?.*|placeholder|example|null|undefined|0+)$/i.test(value);
    } catch (_) { return false; }
  }

  static sessionGeneration(): number { return HuaweiAccount.generation; }
  static currentSyncScope(): string {
    return HuaweiAccount.current.phase === 'authorized' && /^[a-f0-9]{64}$/.test(HuaweiAccount.sessionDigest) ? HuaweiAccount.sessionDigest : '';
  }

  /** A system account can change while this app is out of the foreground.
   * A native interactive login may itself open UI, so let that request finish,
   * but invalidate an existing session or silent request immediately. */
  static suspend(): void {
    if (HuaweiAccount.interactive && HuaweiAccount.pending && HuaweiAccount.pendingGeneration === HuaweiAccount.generation) { return; }
    if (HuaweiAccount.current.phase === 'authorized' && HuaweiAccount.sessionDigest && HuaweiAccount.avatarCache) {
      HuaweiAccount.clearSuspendedDisplay(); HuaweiAccount.suspendedDigest = HuaweiAccount.sessionDigest;
      HuaweiAccount.suspendedAvatar = HuaweiAccount.avatarCache; HuaweiAccount.suspendedAvatarUri = HuaweiAccount.avatarCacheUri; HuaweiAccount.suspendedAvatarTime = HuaweiAccount.avatarTime;
      HuaweiAccount.avatarCache = undefined; HuaweiAccount.avatarCacheUri = '';
    }
    HuaweiAccount.foregroundJob = undefined;
    ++HuaweiAccount.generation;
    if (HuaweiAccount.current.phase !== 'clearFailed') {
      HuaweiAccount.update('signedOut', '未登录华为账号', true);
    }
  }

  /** Validate existing explicit account consent; never open an interactive login.
   * The UI may separately request login only after a new affirmative action. */
  static async ensureGenerationLogin(context: common.UIAbilityContext): Promise<boolean> {
    const intent = HuaweiAccount.intentGeneration;
    if (HuaweiAccount.restoreBlocked) { return false; }
    try {
      await GeneratedServiceGate.require();
      return intent === HuaweiAccount.intentGeneration && !HuaweiAccount.restoreBlocked;
    } catch (_) {}
    if (intent !== HuaweiAccount.intentGeneration || HuaweiAccount.restoreBlocked) { return false; }
    const restored = await HuaweiAccount.restore(context);
    if (intent !== HuaweiAccount.intentGeneration || HuaweiAccount.restoreBlocked || restored.phase !== 'authorized') { return false; }
    try {
      await GeneratedServiceGate.require();
      return intent === HuaweiAccount.intentGeneration && !HuaweiAccount.restoreBlocked;
    } catch (_) { return false; }
  }

  static loginIntentGeneration(): number { return HuaweiAccount.intentGeneration; }

  static async login(context: common.UIAbilityContext, expectedIntent: number = HuaweiAccount.intentGeneration): Promise<HuaweiAccountStatus> {
    if (expectedIntent !== HuaweiAccount.intentGeneration) { return HuaweiAccount.staleLoginStatus(); }
    // Wait until the old recovery intent, cloud grant and avatar cleanup have
    // settled, so a new explicit login cannot be overwritten by late logout I/O.
    const clearing = HuaweiAccount.clearingIntent;
    if (clearing) {
      try { await clearing; } catch (_) { return HuaweiAccount.staleLoginStatus(); }
      if (expectedIntent !== HuaweiAccount.intentGeneration) { return HuaweiAccount.staleLoginStatus(); }
    }
    const status = await HuaweiAccount.start(context, true);
    return expectedIntent === HuaweiAccount.intentGeneration ? status : HuaweiAccount.staleLoginStatus();
  }

  private static staleLoginStatus(): HuaweiAccountStatus {
    // Never hand an obsolete UI action the new account authorization.
    const result = new HuaweiAccountStatus(); result.message = '登录状态已变更，请重试'; return result;
  }

  static restore(context: common.UIAbilityContext): Promise<HuaweiAccountStatus> {
    if (HuaweiAccount.restoreBlocked || HuaweiAccount.current.phase === 'authorized') { return Promise.resolve(HuaweiAccount.status()); }
    return HuaweiAccount.start(context, false);
  }

  private static start(context: common.UIAbilityContext, interactive: boolean): Promise<HuaweiAccountStatus> {
    HuaweiAccount.bindCache(context);
    if (HuaweiAccount.pending) {
      if (HuaweiAccount.pendingGeneration === HuaweiAccount.generation && (!interactive || HuaweiAccount.interactive)) { return HuaweiAccount.pending; }
      // Account Kit accepts only one native authorization request at a time.
      // A foreground restoration after suspend must not join the invalidated
      // native result, nor start concurrently with native cleanup.
      const desired = HuaweiAccount.generation;
      const intent = HuaweiAccount.intentGeneration;
      if (HuaweiAccount.deferred && HuaweiAccount.deferredGeneration === desired) { return HuaweiAccount.deferred; }
      const task = HuaweiAccount.pending.catch((): HuaweiAccountStatus => HuaweiAccount.status()).then((): Promise<HuaweiAccountStatus> => {
        if (desired !== HuaweiAccount.generation || intent !== HuaweiAccount.intentGeneration || (!interactive && HuaweiAccount.restoreBlocked)) { return Promise.resolve(HuaweiAccount.status()); }
        return HuaweiAccount.start(context, interactive);
      });
      HuaweiAccount.deferred = task; HuaweiAccount.deferredGeneration = desired;
      task.finally((): void => {
        if (HuaweiAccount.deferred === task) { HuaweiAccount.deferred = undefined; HuaweiAccount.deferredGeneration = -1; }
      }).catch(() => {});
      return task;
    }
    const generation = ++HuaweiAccount.generation;
    HuaweiAccount.pendingGeneration = generation;
    HuaweiAccount.interactive = interactive;
    if (interactive) { HuaweiAccount.update('authorizing', '正在请求华为账号授权'); }
    const task = HuaweiAccount.authorize(context, generation, interactive);
    HuaweiAccount.pending = task;
    task.finally((): void => {
      if (HuaweiAccount.pending === task) { HuaweiAccount.pending = undefined; HuaweiAccount.pendingGeneration = -1; HuaweiAccount.interactive = false; }
    }).catch(() => {});
    return task;
  }

  private static async accountDigest(openID: string | undefined): Promise<string> {
    // Use only the identifier returned directly by Account Kit (not claims
    // decoded from an unverified ID token). Newer platform releases may not
    // supply an identifier; no identity equivalence can then be asserted.
    if (!openID || openID.length > 1024 || !openID.trim()) { return ''; }
    const md = cryptoFramework.createMd('SHA256');
    await md.update({ data: new util.TextEncoder().encodeInto('yueting-account-v1:' + openID) });
    return Array.from((await md.digest()).data).map((value: number): string => value.toString(16).padStart(2, '0')).join('');
  }

  private static async clearCloudIntent(): Promise<void> {
    Library.clearAccountReadingScope(true);
    HuaweiAccountReadingTransport.cancel().catch(() => {});
    for (const key of [HUAWEI_ACCOUNT_READING_CONSENT_KEY, HUAWEI_AUTO_PROGRESS_CONSENT_KEY,
      HUAWEI_AUTO_READING_DATA_CONSENT_KEY, HUAWEI_AUTO_COMPOSITE_V3_CONSENT_KEY]) {
      if (await Library.readSettingsPreference(key, '') !== '') { await Library.saveSettingsPreference(key, ''); }
    }
  }

  private static clearStoredIntent(): Promise<void> {
    if (HuaweiAccount.clearingIntent) { return HuaweiAccount.clearingIntent; }
    const task = (async (): Promise<void> => {
      // Persist explicit revocation before potentially slow avatar cache/native
      // cleanup. Library serializes preferences, so an older queued allow can
      // never overwrite this clear after logout returns.
      try { await Library.saveSettingsPreference(HuaweiAccount.restoreKey, ''); }
      finally {
        try { await HuaweiAccount.clearCloudIntent(); }
        finally { await HuaweiAccount.clearDiskAvatar(); }
      }
    })();
    HuaweiAccount.clearingIntent = task;
    task.finally((): void => { if (HuaweiAccount.clearingIntent === task) { HuaweiAccount.clearingIntent = undefined; } }).catch(() => {});
    return task;
  }

  private static async authorize(context: common.UIAbilityContext, generation: number, interactive: boolean): Promise<HuaweiAccountStatus> {
    let stage: string = 'local-preflight';
    try {
      const saved = await Library.readSettingsPreference(HuaweiAccount.restoreKey, '');
      if (generation !== HuaweiAccount.generation) { return HuaweiAccount.status(); }
      const prior = /^allow:[a-f0-9]{64}$/.test(saved) ? saved.substring(6) : '';
      if (!interactive && (HuaweiAccount.restoreBlocked || (saved !== 'allow' && !prior))) { GeneratedServiceGate.revoke(); HuaweiAccount.clearSuspendedDisplay(); await HuaweiAccount.clearDiskAvatar(); return HuaweiAccount.status(); }
      if (!interactive) { HuaweiAccount.update('authorizing', '正在恢复华为账号授权', true); }
      if (!canIUse('SystemCapability.AuthenticationServices.HuaweiID.Auth')) {
        return HuaweiAccount.update('unavailable', '当前设备不支持华为账号授权');
      }
      const configured = await HuaweiAccount.clientConfigured();
      if (generation !== HuaweiAccount.generation) { return HuaweiAccount.status(); }
      if (!configured) { return HuaweiAccount.update('unavailable', '当前安装包未配置华为账号登录，暂无法授权'); }
      const state = util.generateRandomUUID();
      stage = 'accountkit';
      const provider = new authentication.HuaweiIDProvider();
      const request = provider.createLoginWithHuaweiIDRequest();
      request.forceLogin = interactive;
      request.state = state;
      request.nonce = util.generateRandomUUID();
      const controller = new authentication.AuthenticationController(context);
      const response = await controller.executeRequest(request) as authentication.LoginWithHuaweiIDResponse;
      stage = 'local-completion';
      if (generation !== HuaweiAccount.generation) { return HuaweiAccount.status(); }
      if (response.state !== state || !response.data?.authorizationCode || !response.data.authorizationCode.trim()) {
        return HuaweiAccount.update('signedOut', '华为账号授权校验失败，请重试');
      }
      const digest = await HuaweiAccount.accountDigest(response.data.openID);
      if (generation !== HuaweiAccount.generation) { return HuaweiAccount.status(); }
      // A changed account (or missing stable identity after a previously
      // identifiable account) must not silently inherit the old grant.
      if (!interactive && prior && digest !== prior) {
        ++HuaweiAccount.intentGeneration;
        HuaweiAccount.restoreBlocked = true;
        GeneratedServiceGate.revoke();
        await HuaweiAccount.clearStoredIntent();
        if (generation !== HuaweiAccount.generation) { return HuaweiAccount.status(); }
        return HuaweiAccount.update('signedOut', '华为账号已变化，请重新登录');
      }
      // A prior automatic cloud grant is safe only if the same native account
      // can be established; no raw account/credential leaves this function.
      if (!prior || !digest || prior !== digest) {
        await HuaweiAccount.clearDiskAvatar();
        await HuaweiAccount.clearCloudIntent();
      }
      if (generation !== HuaweiAccount.generation) { return HuaweiAccount.status(); }
      if (interactive) {
        await Library.saveSettingsPreference(HuaweiAccount.restoreKey, digest ? 'allow:' + digest : 'allow');
        if (generation !== HuaweiAccount.generation) { return HuaweiAccount.status(); }
        HuaweiAccount.restoreBlocked = false;
      }
      HuaweiAccount.sessionDigest = digest;
      const openID = response.data.openID || '';
      const unionID = response.data.unionID || '';
      const idValue = openID || unionID;
      const idType = openID ? authentication.IdType.OPEN_ID : authentication.IdType.UNION_ID;
      if (idValue && idValue.length <= 256) {
        // No extra scope or network connection: native state checks the same account.
        GeneratedServiceGate.grant(idValue, async (): Promise<boolean> => {
          const result = await new authentication.HuaweiIDProvider().getHuaweiIDState({ idType: idType, idValue: idValue });
          return result.state === authentication.State.AUTHORIZED;
        });
      } else {
        // Native callback completed, but cannot establish a stable account for
        // background checking. Fail closed rather than borrowing a saved identity.
        GeneratedServiceGate.revoke();
      }
      // This is local authorization display, not a verified backend session.
      if (interactive || digest !== HuaweiAccount.suspendedDigest) { HuaweiAccount.clearSuspendedDisplay(); }
      return HuaweiAccount.update('authorized', '已完成华为账号授权，尚未绑定同步服务');
    } catch (error) {
      if (generation !== HuaweiAccount.generation) { return HuaweiAccount.status(); }
      // Never surface native error.message, response data, or identifiers.
      // The stage separates local storage/config failures from AccountKit.
      if (stage !== 'accountkit') {
        return HuaweiAccount.update('signedOut', stage === 'local-completion' ? '华为账号本地授权处理失败，请重试' : '华为账号本地检查失败，请重试');
      }
      const code = (error as BusinessError)?.code;
      const suffix = typeof code === 'number' && Number.isSafeInteger(code) && code > 0 && code <= 9999999999 ? '（错误码：' + code + '）' : '（账号服务未返回有效错误码）';
      if (!interactive && (code === 1001502001 || code === 1001502002)) {
        ++HuaweiAccount.intentGeneration;
        HuaweiAccount.restoreBlocked = true;
        GeneratedServiceGate.revoke();
        try { await HuaweiAccount.clearStoredIntent(); }
        catch (_) {
          if (generation === HuaweiAccount.generation) { return HuaweiAccount.update('clearFailed', '本地授权清除未保存，请重试'); }
        }
        if (generation !== HuaweiAccount.generation) { return HuaweiAccount.status(); }
      }
      if (code === 1001502012) { return HuaweiAccount.update('signedOut', '已取消华为账号授权' + suffix); }
      if (code === 1001500001) { return HuaweiAccount.update('unavailable', '当前安装包的华为账号签名校验失败' + suffix); }
      if (code === 1001502001) { return HuaweiAccount.update('signedOut', '请在系统设置登录华为账号后重试' + suffix); }
      if (code === 801) { return HuaweiAccount.update('unavailable', '当前设备不支持华为账号授权' + suffix); }
      if (code === 1001500004) { return HuaweiAccount.update('unavailable', '当前华为账号不支持该授权功能' + suffix); }
      if (code === 1001502003) { return HuaweiAccount.update('signedOut', '华为账号授权参数无效，请联系开发者检查配置' + suffix); }
      if (code === 1001502005) { return HuaweiAccount.update('signedOut', '华为账号网络错误，请检查网络后重试' + suffix); }
      if (code === 1001502014) { return HuaweiAccount.update('signedOut', '华为账号授权权限尚未获批或生效' + suffix); }
      return HuaweiAccount.update('signedOut', '华为账号授权失败，请稍后重试' + suffix);
    }
  }

  /** Generation/login entry: one background display refresh per native session.
   * Only an already granted optional profile is read. No interactive profile
   * authorization follows the required generation login, and no route owns
   * this global account cache. The account intent/generation owns the job. */
  static refreshDisplayAfterLogin(context: common.UIAbilityContext, generation: number, intent: number): Promise<void> {
    const active = (): boolean => generation === HuaweiAccount.generation &&
      intent === HuaweiAccount.intentGeneration && HuaweiAccount.current.phase === 'authorized' && !HuaweiAccount.restoreBlocked;
    if (!active()) { return Promise.resolve(); }
    if (HuaweiAccount.loginDisplayGeneration === generation) { return HuaweiAccount.loginDisplayJob || Promise.resolve(); }
    HuaweiAccount.loginDisplayGeneration = generation;
    const job = Promise.resolve().then(async (): Promise<void> => {
      if (!active()) { return; }
      await HuaweiAccount.profile(context, false);
      if (!active()) { return; }
      await HuaweiAccount.warmAvatar(context);
    }).catch(() => {});
    HuaweiAccount.loginDisplayJob = job;
    job.finally((): void => { if (HuaweiAccount.loginDisplayJob === job) { HuaweiAccount.loginDisplayJob = undefined; } }).catch(() => {});
    return job;
  }

  /** Only the explicit login completion enters this sequence. Silent profile
   * reads never prompt on their own. Missing native scope may open exactly one
   * system confirmation; cancellations, errors, and granted-but-empty data do
   * not open a second screen. The optional manual retry remains available. */
  static profileAfterLogin(context: common.UIAbilityContext, generation: number, active: () => boolean): Promise<HuaweiAccountStatus> {
    if (generation !== HuaweiAccount.generation || HuaweiAccount.current.phase !== 'authorized' || !active()) {
      return Promise.resolve(HuaweiAccount.status());
    }
    if (HuaweiAccount.profileLoginGeneration === generation) {
      return HuaweiAccount.profileLoginJob || Promise.resolve(HuaweiAccount.status());
    }
    HuaweiAccount.profileLoginGeneration = generation;
    const job = HuaweiAccount.finishLoginProfile(context, generation, active);
    HuaweiAccount.profileLoginJob = job;
    job.finally((): void => {
      if (HuaweiAccount.profileLoginJob === job) { HuaweiAccount.profileLoginJob = undefined; }
    }).catch(() => {});
    return job;
  }
  /** Only a route that owns an explicit login may resume this unconsumed step. */
  static profileAfterLoginPending(generation: number): boolean {
    return generation === HuaweiAccount.generation && HuaweiAccount.current.phase === 'authorized' &&
      !HuaweiAccount.restoreBlocked && HuaweiAccount.profileLoginGeneration !== generation &&
      (HuaweiAccount.profileNeedsGrant || HuaweiAccount.current.profilePhase === 'unrequested' || HuaweiAccount.current.profilePhase === 'requesting');
  }
  private static async finishLoginProfile(context: common.UIAbilityContext, generation: number, active: () => boolean): Promise<HuaweiAccountStatus> {
    await HuaweiAccount.profile(context, false);
    if (generation !== HuaweiAccount.generation || HuaweiAccount.current.phase !== 'authorized' || !HuaweiAccount.profileNeedsGrant) {
      return HuaweiAccount.status();
    }
    // A native UI may temporarily hide the route before the callback. No
    // authorization while hidden; the original route may continue once shown.
    if (!active()) { HuaweiAccount.profileLoginGeneration = -1; return HuaweiAccount.status(); }
    // Native AccountKit owns the actual consent. Do not ask through another
    // app dialog, and never infer a grant from an app-local indicator.
    HuaweiAccount.profileNeedsGrant = false;
    return HuaweiAccount.profile(context, true);
  }

  /** Profile-only native authorization. The platform, not a local flag, determines consent.
   * An explicit action may show the system grant; silent settings refresh never does. */
  static profile(context: common.UIAbilityContext, interactive: boolean = false): Promise<HuaweiAccountStatus> {
    if (HuaweiAccount.current.phase !== 'authorized' || HuaweiAccount.restoreBlocked) { return Promise.resolve(HuaweiAccount.status()); }
    if (HuaweiAccount.pending) {
      if (HuaweiAccount.profilePending && HuaweiAccount.pendingGeneration === HuaweiAccount.generation) { return HuaweiAccount.pending; }
      const generation = HuaweiAccount.generation;
      return HuaweiAccount.pending.catch((): HuaweiAccountStatus => HuaweiAccount.status()).then((): Promise<HuaweiAccountStatus> => {
        return generation === HuaweiAccount.generation ? HuaweiAccount.profile(context, interactive) : Promise.resolve(HuaweiAccount.status());
      });
    }
    if (!interactive && HuaweiAccount.current.profilePhase !== 'unrequested') { return Promise.resolve(HuaweiAccount.status()); }
    const generation = HuaweiAccount.generation;
    HuaweiAccount.pendingGeneration = generation; HuaweiAccount.interactive = interactive; HuaweiAccount.profilePending = true;
    HuaweiAccount.profileResult('requesting');
    const task = HuaweiAccount.authorizeProfile(context, generation, interactive);
    HuaweiAccount.pending = task;
    task.finally((): void => {
      if (HuaweiAccount.pending === task) {
        HuaweiAccount.pending = undefined; HuaweiAccount.pendingGeneration = -1;
        HuaweiAccount.profilePending = false; HuaweiAccount.interactive = false;
      }
    }).catch(() => {});
    return task;
  }

  private static profileResult(phase: string, nickname: string = '', avatarUri: string = '', needsGrant: boolean = false): HuaweiAccountStatus {
    HuaweiAccount.profileNeedsGrant = needsGrant;
    const keepDisplay = (phase === 'requesting' || phase === 'unavailable') &&
      HuaweiAccount.current.phase === 'authorized' && !!(HuaweiAccount.current.nickname || HuaweiAccount.current.avatarUri);
    if (keepDisplay) { nickname = HuaweiAccount.current.nickname; avatarUri = HuaweiAccount.current.avatarUri; }
    // A new native URI belongs to this already-verified account. Keep its old
    // decoded picture while the replacement loads; denial still clears at once.
    if (phase !== 'requesting') { HuaweiAccount.clearSuspendedDisplay(); }
    if (phase === 'denied' || (!avatarUri && phase !== 'requesting')) { HuaweiAccount.clearAvatarCache(); if (phase === 'denied') { HuaweiAccount.clearDiskAvatar().catch(() => {}); } }
    else if (phase === 'requesting') { HuaweiAccount.avatarFailedUri = ''; }
    const previous = HuaweiAccount.current;
    const next = HuaweiAccount.status(); next.profilePhase = phase; next.nickname = nickname; next.avatarUri = avatarUri;
    HuaweiAccount.current = next;
    // Nickname/scope changes are observable immediately, not gated on the
    // avatar network request (which may be slow or fail entirely).
    if (phase !== 'requesting' && (previous.profilePhase !== next.profilePhase || previous.nickname !== next.nickname ||
      previous.avatarUri !== next.avatarUri)) { HuaweiAccount.publishDisplay(); }
    return HuaweiAccount.status();
  }

  private static async authorizeProfile(context: common.UIAbilityContext, generation: number, interactive: boolean): Promise<HuaweiAccountStatus> {
    try {
      const state = util.generateRandomUUID();
      const provider = new authentication.HuaweiIDProvider();
      const request = provider.createAuthorizationWithHuaweiIDRequest();
      request.scopes = ['profile']; request.permissions = []; request.forceAuthorization = interactive; request.state = state;
      const controller = new authentication.AuthenticationController(context);
      const response = await controller.executeRequest(request) as authentication.AuthorizationWithHuaweiIDResponse;
      if (generation !== HuaweiAccount.generation || HuaweiAccount.current.phase !== 'authorized') { return HuaweiAccount.status(); }
      if (response.state !== state) { return HuaweiAccount.profileResult('unavailable'); }
      const data = response.data;
      if (!data || !data.authorizedScopes?.includes('profile')) { return HuaweiAccount.profileResult('denied', '', '', !interactive); }
      const digest = await HuaweiAccount.accountDigest(data.openID);
      if (generation !== HuaweiAccount.generation || HuaweiAccount.current.phase !== 'authorized') { return HuaweiAccount.status(); }
      if (HuaweiAccount.sessionDigest && digest !== HuaweiAccount.sessionDigest) {
        if (!digest) { return HuaweiAccount.profileResult('unavailable'); }
        // A verifiable identity mismatch invalidates the old display and cloud grant.
        const invalidatedGeneration = ++HuaweiAccount.generation;
        ++HuaweiAccount.intentGeneration;
        HuaweiAccount.restoreBlocked = true;
        HuaweiAccount.update('signedOut', '华为账号已变化，请重新登录');
        try { await HuaweiAccount.clearStoredIntent(); }
        catch (_) { if (invalidatedGeneration === HuaweiAccount.generation) { return HuaweiAccount.update('clearFailed', '本地授权清理未保存，请重试'); } }
        return HuaweiAccount.status();
      }
      const nickname = typeof data.nickName === 'string' ? data.nickName.trim().replace(/[\u0000-\u001F\u007F]/g, '').substring(0, 80) : '';
      const uri = typeof data.avatarUri === 'string' ? data.avatarUri.trim() : '';
      // Only display an HTTPS avatar delivered by the native profile grant. No credential,
      // URI, nickname or image is stored in our preferences, backup or logs; image cache is private.
      const avatar = uri.length <= 4096 && /^https:\/\/[^\s/@?#]+(?:[/?#][^\s]*)?$/i.test(uri) ? uri : '';
      if (avatar && digest && digest === HuaweiAccount.suspendedDigest && HuaweiAccount.suspendedAvatar) {
        HuaweiAccount.avatarCache = HuaweiAccount.suspendedAvatar;
        HuaweiAccount.avatarCacheUri = HuaweiAccount.suspendedAvatarUri; HuaweiAccount.avatarTime = HuaweiAccount.suspendedAvatarTime;
        HuaweiAccount.suspendedAvatar = undefined;
      }
      return HuaweiAccount.profileResult(nickname || avatar ? 'available' : 'unavailable', nickname, avatar);
    } catch (error) {
      if (generation !== HuaweiAccount.generation || HuaweiAccount.current.phase !== 'authorized') { return HuaweiAccount.status(); }
      const code = (error as BusinessError).code;
      return HuaweiAccount.profileResult(code === 1001502012 || code === 1001502002 || code === 1001502014 ? 'denied' : 'unavailable',
        '', '', !interactive && (code === 1001502002 || code === 1001502014));
    }
  }

  private static clearAvatarCache(): void {
    const request = HuaweiAccount.avatarRequest; HuaweiAccount.avatarRequest = undefined;
    if (request) { try { request.destroy(); } catch (_) {} }
    const previous = HuaweiAccount.avatarCache; HuaweiAccount.avatarCache = undefined; HuaweiAccount.avatarCacheUri = ''; HuaweiAccount.avatarTime = 0;
    if (previous) { previous.release().catch(() => {}); }
    const retired = HuaweiAccount.retiredAvatar; HuaweiAccount.retiredAvatar = undefined;
    if (retired && retired !== previous) { retired.release().catch(() => {}); }
    HuaweiAccount.avatarJob = undefined; HuaweiAccount.avatarJobUri = ''; HuaweiAccount.avatarFailedUri = '';
  }

  private static clearSuspendedDisplay(): void {
    const pixels = HuaweiAccount.suspendedAvatar;
    HuaweiAccount.suspendedDigest = ''; HuaweiAccount.suspendedAvatar = undefined; HuaweiAccount.suspendedAvatarUri = ''; HuaweiAccount.suspendedAvatarTime = 0;
    if (pixels && pixels !== HuaweiAccount.avatarCache) { pixels.release().catch(() => {}); }
  }

  private static avatarCurrent(uri: string, generation: number): boolean {
    return generation === HuaweiAccount.generation && HuaweiAccount.current.phase === 'authorized' &&
      HuaweiAccount.current.profilePhase !== 'denied' && !!uri && HuaweiAccount.current.avatarUri === uri;
  }

  /** Read the already decoded in-memory image synchronously for a route's
   * first frame. Never open the network or return an obsolete session. */
  static cachedAvatar(uri: string, generation: number): image.PixelMap | undefined {
    return HuaweiAccount.avatarCurrent(uri, generation) && HuaweiAccount.avatarCacheUri === uri ? HuaweiAccount.avatarCache : undefined;
  }
  /** Same verified account's last successful picture, including URI refresh failure. */
  static cachedDisplayAvatar(generation: number): image.PixelMap | undefined {
    return generation === HuaweiAccount.generation && HuaweiAccount.current.phase === 'authorized' &&
      HuaweiAccount.current.profilePhase !== 'denied' && !!HuaweiAccount.current.avatarUri ? HuaweiAccount.avatarCache : undefined;
  }

  static loadAvatar(uri: string, generation: number): Promise<image.PixelMap | undefined> {
    if (!HuaweiAccount.avatarCurrent(uri, generation)) { return Promise.resolve(undefined); }
    if (HuaweiAccount.avatarCache && HuaweiAccount.avatarCacheUri === uri) { return Promise.resolve(HuaweiAccount.avatarCache); }
    // maxRedirects=0 was added in API 23. An older device cannot guarantee
    // that this SDK-granted avatar URI stays on the authorized endpoint.
    // Keep native account/profile state and the existing local avatar fallback.
    if (!(deviceInfo.sdkApiVersion >= 23)) { return Promise.resolve(undefined); }
    if (HuaweiAccount.avatarJob && HuaweiAccount.avatarJobUri === uri) { return HuaweiAccount.avatarJob; }
    // A route entry is not a retry gesture. A failed native-granted URI stays
    // a fallback for this session; explicit profile retry/background clears it.
    if (HuaweiAccount.avatarFailedUri === uri) { return Promise.resolve(undefined); }
    const task = HuaweiAccount.downloadAvatar(uri, generation).catch((): image.PixelMap | undefined => undefined);
    HuaweiAccount.avatarJob = task; HuaweiAccount.avatarJobUri = uri;
    task.then((pixels: image.PixelMap | undefined): void => {
      if (!pixels && HuaweiAccount.avatarJob === task && HuaweiAccount.avatarCurrent(uri, generation)) { HuaweiAccount.avatarFailedUri = uri; }
    }).catch(() => {});
    task.finally((): void => {
      if (HuaweiAccount.avatarJob === task) { HuaweiAccount.avatarJob = undefined; HuaweiAccount.avatarJobUri = ''; }
    }).catch(() => {});
    return task;
  }

  private static async downloadAvatar(uri: string, generation: number): Promise<image.PixelMap | undefined> {
    const request = http.createHttp(); HuaweiAccount.avatarRequest = request;
    let source: image.ImageSource | undefined;
    let pixels: image.PixelMap | undefined;
    try {
      const limit = 2 * 1024 * 1024;
      const response = await request.request(uri, {
        method: http.RequestMethod.GET, expectDataType: http.HttpDataType.ARRAY_BUFFER,
        usingCache: false, usingProxy: false, maxRedirects: 0, maxLimit: limit,
        connectTimeout: 5000, readTimeout: 5000
      });
      if (!HuaweiAccount.avatarCurrent(uri, generation) || response.responseCode !== 200 || !(response.result instanceof ArrayBuffer) ||
          response.result.byteLength === 0 || response.result.byteLength > limit) { return undefined; }
      source = image.createImageSource(response.result);
      const info = await source.getImageInfo();
      if (info.size.width <= 0 || info.size.height <= 0 || info.size.width > 4096 || info.size.height > 4096) { return undefined; }
      if (!HuaweiAccount.avatarCurrent(uri, generation)) { return undefined; }
      const scale = Math.min(1, 128 / info.size.width, 128 / info.size.height);
      pixels = await source.createPixelMap({ desiredSize: { width: Math.max(1, Math.round(info.size.width * scale)), height: Math.max(1, Math.round(info.size.height * scale)) } });
      if (!HuaweiAccount.avatarCurrent(uri, generation)) { return undefined; }
      // Keep at most one previous 128px picture for mounted route transitions.
      const retired = HuaweiAccount.retiredAvatar; HuaweiAccount.retiredAvatar = HuaweiAccount.avatarCache;
      if (retired && retired !== HuaweiAccount.retiredAvatar) { retired.release().catch(() => {}); }
      HuaweiAccount.avatarCache = pixels; HuaweiAccount.avatarCacheUri = uri; HuaweiAccount.avatarTime = Date.now();
      HuaweiAccount.saveDiskAvatar(HuaweiAccount.sessionDigest, uri, generation, response.result, HuaweiAccount.avatarTime);
      pixels = undefined; return HuaweiAccount.avatarCache;
    } catch (_) { return undefined; }
    finally {
      if (HuaweiAccount.avatarRequest === request) { HuaweiAccount.avatarRequest = undefined; try { request.destroy(); } catch (_) {} }
      await pixels?.release(); await source?.release();
    }
  }

  /** Clear the local recovery intent immediately and persist its revocation.
   * Does not sign the device out or revoke the actual system authorization. */
  static async logout(): Promise<HuaweiAccountStatus> {
    ++HuaweiAccount.intentGeneration;
    const generation = ++HuaweiAccount.generation;
    HuaweiAccount.restoreBlocked = true;
    GeneratedServiceGate.revoke();
    Library.clearAccountReadingScope(true);
    HuaweiAccount.update('signedOut', '已清除此授权显示');
    try { await HuaweiAccount.clearStoredIntent(); }
    catch (_) {
      if (generation === HuaweiAccount.generation) { return HuaweiAccount.update('clearFailed', '本地授权清除未保存，请重试'); }
    }
    return HuaweiAccount.status();
  }
}
