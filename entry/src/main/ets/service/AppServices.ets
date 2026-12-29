import { common } from '@kit.AbilityKit';
import { Library } from './Library';
import { ProgressAutoProvider, HUAWEI_ACCOUNT_READING_CONSENT_KEY } from './ProgressAutoProvider';

/** The current UIAbility owns startup and the foreground sync lease.
 * A page can wait for the ready store; it cannot start a provider itself.
 * A numeric owner rejects callbacks from a destroyed/replaced shelf. */
export class AppServices {
  private static context?: common.UIAbilityContext;
  private static contextGeneration: number = 0;
  private static readyGeneration: number = -1;
  private static readyTask?: Promise<void>;
  private static foreground: boolean = false;
  private static foregroundGeneration: number = 0;
  private static accountScopeTask?: Promise<void>;
  private static ownerSequence: number = 0;
  private static shelfOwner: number = 0;
  private static shelfRefresh?: () => void;
  private static activeRefresh?: () => void;
  private static leaseGeneration: number = 0;
  private static setAutomaticSync?: (refresh?: () => void) => void;
  private static loadingSync: boolean = false;

  static prepare(context: common.UIAbilityContext): void {
    if (AppServices.context !== context) {
      AppServices.clearShelf();
      AppServices.context = context;
      AppServices.contextGeneration++;
      AppServices.readyGeneration = -1;
      AppServices.readyTask = undefined;
      AppServices.accountScopeTask = undefined;
    }
    Library.setAccountReadingRestore((): Promise<void> => AppServices.restoreLocalAccountScope());
    AppServices.whenReady().catch(() => {});
    if (AppServices.foreground) { AppServices.restoreLocalAccountScope().catch(() => {}); }
  }

  static whenReady(): Promise<void> {
    if (AppServices.readyTask) { return AppServices.readyTask; }
    const context = AppServices.context;
    if (!context) { return Promise.reject(new Error('App services have no ability context')); }
    const generation = AppServices.contextGeneration;
    // Dispatch WindowStage.loadContent in the current turn. The database
    // startup is already asynchronous; do not move UIAbilityContext to TaskPool.
    const task = Promise.resolve().then(async (): Promise<void> => {
      if (generation !== AppServices.contextGeneration) { throw new Error('App services context changed'); }
      await Library.init(context);
      if (generation !== AppServices.contextGeneration) { throw new Error('App services context changed'); }
      await ProgressAutoProvider.retireLegacyWebDavConsent();
      if (generation !== AppServices.contextGeneration) { throw new Error('App services context changed'); }
      AppServices.readyGeneration = generation;
      AppServices.updateAutoSync();
    });
    AppServices.readyTask = task;
    task.catch((): void => {
      if (AppServices.readyTask === task) { AppServices.readyTask = undefined; }
    });
    return task;
  }

  static registerShelf(): number {
    AppServices.clearShelf();
    AppServices.shelfOwner = ++AppServices.ownerSequence;
    return AppServices.shelfOwner;
  }

  static unregisterShelf(owner: number): void {
    if (owner === AppServices.shelfOwner) { AppServices.clearShelf(); }
  }

  /** WindowStage destruction revokes the owner even if a component's own
   * aboutToDisappear callback is not delivered. Local data stays ready. */
  static clearShelf(): void {
    AppServices.shelfOwner = 0;
    AppServices.shelfRefresh = undefined;
    AppServices.updateAutoSync();
  }

  static dispose(): void {
    AppServices.foreground = false;
    AppServices.clearShelf();
    AppServices.contextGeneration++;
    AppServices.readyGeneration = -1;
    AppServices.readyTask = undefined;
    AppServices.context = undefined;
    AppServices.foregroundGeneration++;
    AppServices.accountScopeTask = undefined;
    Library.setAccountReadingRestore(undefined);
  }

  static setForeground(active: boolean): void {
    if (AppServices.foreground !== active) {
      AppServices.foregroundGeneration++;
      AppServices.accountScopeTask = undefined;
    }
    AppServices.foreground = active;
    // Require a fresh report after backgrounding. Never resume a prior shelf
    // while a picker/settings/reader is still above it in the route stack.
    if (!active) { AppServices.shelfRefresh = undefined; }
    AppServices.updateAutoSync();
    if (active) { AppServices.restoreLocalAccountScope().catch(() => {}); }
  }

  /** Rehydrate an already-authorized local account ledger independently of
   * the idle-shelf cloud lease. No previous explicit grant => no Account Kit
   * or cloud provider module load. Ordinary first paint remains local. */
  static restoreLocalAccountScope(): Promise<void> {
    const context = AppServices.context;
    if (!context || !AppServices.foreground) { return Promise.resolve(); }
    if (AppServices.accountScopeTask) { return AppServices.accountScopeTask; }
    const generation = AppServices.contextGeneration;
    const foregroundGeneration = AppServices.foregroundGeneration;
    const current = (): boolean => AppServices.foreground && generation === AppServices.contextGeneration &&
      foregroundGeneration === AppServices.foregroundGeneration;
    const task = Promise.resolve().then(async (): Promise<void> => {
      await AppServices.whenReady();
      if (!current()) { return; }
      const saved = await Library.readSettingsPreference(HUAWEI_ACCOUNT_READING_CONSENT_KEY, '');
      if (!current() || !/^[a-f0-9]{64}$/.test(saved)) { return; }
      const module = await import('./HuaweiAccountReadingSync');
      if (current()) { await module.HuaweiAccountReadingSync.restoreLocalScope(context, current); }
      // Scope verification, provider marker and conflicting consent checks
      // belong to the account provider. This path cannot upload anything.
    }).catch((): void => {
      // A failed local initialization is retryable; native verification is
      // otherwise single-flight for this foreground epoch, not timer polling.
      if (AppServices.accountScopeTask === task && AppServices.readyGeneration !== generation) {
        AppServices.accountScopeTask = undefined;
      }
    });
    AppServices.accountScopeTask = task;
    return task;
  }

  static reportIdleShelf(owner: number, refresh?: () => void): void {
    if (!owner || owner !== AppServices.shelfOwner) { return; }
    AppServices.shelfRefresh = AppServices.foreground ? refresh : undefined;
    AppServices.updateAutoSync();
  }

  private static updateAutoSync(): void {
    const refresh = AppServices.foreground && AppServices.shelfOwner &&
      AppServices.readyGeneration === AppServices.contextGeneration ? AppServices.shelfRefresh : undefined;
    const apply = AppServices.setAutomaticSync;
    if (apply) {
      if (refresh === AppServices.activeRefresh) { return; }
      const lease = ++AppServices.leaseGeneration;
      const owner = AppServices.shelfOwner;
      const previous = AppServices.activeRefresh;
      AppServices.activeRefresh = undefined;
      if (previous) { apply(); }
      if (!refresh) { return; }
      AppServices.activeRefresh = refresh;
      apply((): void => {
        if (lease !== AppServices.leaseGeneration || owner !== AppServices.shelfOwner ||
            !AppServices.foreground || AppServices.shelfRefresh !== refresh ||
            AppServices.activeRefresh !== refresh) { return; }
        refresh();
      });
      return;
    }
    if (!refresh || AppServices.loadingSync) { return; }
    AppServices.loadingSync = true;
    import('./ReadingAutoSync').then((module): void => {
      AppServices.setAutomaticSync = module.setReadingAutoSync;
      AppServices.loadingSync = false;
      // The module may arrive after a new window, a picker or background.
      AppServices.updateAutoSync();
    }).catch((): void => { AppServices.loadingSync = false; });
  }
}
