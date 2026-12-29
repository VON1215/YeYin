import { ReadingDataPreference } from '../model/ReadingDataArchive';
import { preferenceBaseline, preferenceRow, parsePreferenceJournal, replacePreferenceRow } from '../model/ReadingDataPreferences';
import { ReadingDataRevisionJournal } from './ReadingDataRevisionJournal';
import { Library } from './Library';
import { common, Configuration, ConfigurationConstant, systemConfiguration } from '@kit.AbilityKit';
import { preferences } from '@kit.ArkData';
import { deviceInfo } from '@kit.BasicServicesKit';
import { APP_APPEARANCE_DEFAULT, APP_UI_APPEARANCE_STORAGE_KEY, APP_UI_RESOLVED_STORAGE_KEY,
  normalizeAppAppearance, resolveAppAppearance, AppAppearanceQueue } from '../model/AppAppearanceState';

export class AppAppearance {
  private static mode: string = APP_APPEARANCE_DEFAULT;
  private static pref: preferences.Preferences | undefined;
  private static context: common.UIAbilityContext | undefined;
  private static ready: boolean = false;
  private static pending: number = 0;
  private static generation: number = 0;
  private static systemDark: boolean = false;
  private static systemKnown: boolean = false;
  private static systemListener: systemConfiguration.UpdatedCallback | undefined;
  private static queue: AppAppearanceQueue = new AppAppearanceQueue((mode: string): void => {
    AppAppearance.mode = mode;
    AppAppearance.publish();
  }, (): string => AppAppearance.mode);

  static async init(context: common.UIAbilityContext): Promise<void> {
    AppAppearance.context = context;
    AppAppearance.readEffective(context);
    try {
      AppAppearance.pref = await preferences.getPreferences(context, { name: 'uiAppearance' });
      AppAppearance.mode = normalizeAppAppearance(String(await AppAppearance.pref.get('mode', APP_APPEARANCE_DEFAULT)));
    } catch (_) {
      AppAppearance.mode = APP_APPEARANCE_DEFAULT;
    }
    AppAppearance.readEffective(context);
    AppAppearance.publish();
  }

  static windowReady(context: common.UIAbilityContext): boolean {
    let nativeApplied: boolean = true;
    AppAppearance.ready = true;
    AppAppearance.context = context;
    // Manual overrides last only for this process. On a cold system-follow launch
    // the effective context already describes the real system; don't force a mode.
    if (AppAppearance.mode !== 'system') {
      try { AppAppearance.applyNative(context, AppAppearance.mode); }
      catch (_) {
        nativeApplied = false;
        AppAppearance.mode = 'system';
        AppAppearance.readEffective(context);
        AppAppearance.publish();
      }
    }
    AppAppearance.registerSystemObserver(context);
    AppAppearance.refresh(context);
    return nativeApplied;
  }

  private static publish(): void {
    AppStorage.setOrCreate(APP_UI_APPEARANCE_STORAGE_KEY, AppAppearance.mode);
    AppStorage.setOrCreate(APP_UI_RESOLVED_STORAGE_KEY, resolveAppAppearance(AppAppearance.mode, AppAppearance.systemDark));
  }

  private static readEffective(context: common.UIAbilityContext): void {
    const color = context.config?.colorMode;
    if (color === ConfigurationConstant.ColorMode.COLOR_MODE_DARK ||
        color === ConfigurationConstant.ColorMode.COLOR_MODE_LIGHT) {
      AppAppearance.systemDark = color === ConfigurationConstant.ColorMode.COLOR_MODE_DARK;
    }
  }

  static configurationChanged(config: Configuration): void {
    if (AppAppearance.mode !== 'system' || AppAppearance.pending > 0) { return; }
    if (config.colorMode !== ConfigurationConstant.ColorMode.COLOR_MODE_DARK &&
        config.colorMode !== ConfigurationConstant.ColorMode.COLOR_MODE_LIGHT) { return; }
    if (AppAppearance.systemKnown) {
      // Independent system observer is authoritative during a manual->system reset.
      // Reconcile the effective config after queued native config callbacks settle.
      const context = AppAppearance.context;
      const generation = AppAppearance.generation;
      if (context && AppAppearance.systemDark !== (config.colorMode === ConfigurationConstant.ColorMode.COLOR_MODE_DARK)) {
        setTimeout((): void => {
          if (AppAppearance.ready && AppAppearance.generation === generation) { AppAppearance.refresh(context, true); }
        }, 80);
      }
      return;
    }
    AppAppearance.systemDark = config.colorMode === ConfigurationConstant.ColorMode.COLOR_MODE_DARK;
    AppAppearance.publish();
  }

  static refresh(context: common.UIAbilityContext, foreground: boolean = false): void {
    if (AppAppearance.mode !== 'system' || AppAppearance.pending > 0) { return; }
    if (foreground || !AppAppearance.systemKnown) { AppAppearance.readEffective(context); }
    AppAppearance.publish();
  }

  private static registerSystemObserver(context: common.UIAbilityContext): void {
    // API 24: observes system changes even while our application has a manual
    // light/dark override. API 20 continues through onConfigurationUpdate.
    if (AppAppearance.systemListener || deviceInfo.sdkApiVersion < 24) { return; }
    try {
      const observer: systemConfiguration.UpdatedCallback = {
        onColorModeUpdated: (color: ConfigurationConstant.ColorMode): void => {
          if (color !== ConfigurationConstant.ColorMode.COLOR_MODE_DARK &&
              color !== ConfigurationConstant.ColorMode.COLOR_MODE_LIGHT) { return; }
          AppAppearance.systemKnown = true;
          AppAppearance.systemDark = color === ConfigurationConstant.ColorMode.COLOR_MODE_DARK;
          if (AppAppearance.mode === 'system' && AppAppearance.pending === 0) { AppAppearance.publish(); }
        }
      };
      context.getApplicationContext().onSystemConfigurationUpdated(observer);
      AppAppearance.systemListener = observer;
    } catch (_) { /* support API 20 effective configuration callback */ }
  }

  static dispose(): void {
    AppAppearance.ready = false;
    AppAppearance.generation++;
    const observer = AppAppearance.systemListener;
    const context = AppAppearance.context;
    AppAppearance.systemListener = undefined;
    AppAppearance.systemKnown = false;
    if (observer && context && deviceInfo.sdkApiVersion >= 24) {
      try { context.getApplicationContext().offSystemConfigurationUpdated(observer); } catch (_) {}
    }
  }

  private static applyNative(context: common.UIAbilityContext, value: string): void {
    const mode = value === 'dark' ? ConfigurationConstant.ColorMode.COLOR_MODE_DARK :
      value === 'light' ? ConfigurationConstant.ColorMode.COLOR_MODE_LIGHT : ConfigurationConstant.ColorMode.COLOR_MODE_NOT_SET;
    context.getApplicationContext().setColorMode(mode);
    // A manual override must never overwrite remembered physical system colour.
    if (value === 'system' && !AppAppearance.systemKnown) { AppAppearance.readEffective(context); }
  }

  static async snapshotPortableMode(): Promise<ReadingDataPreference> {
    await AppAppearance.queue.settled();
    const pref = AppAppearance.pref; if (!pref) { throw new Error('Appearance preferences unavailable'); }
    const journal = parsePreferenceJournal(String(await pref.get('readingDataAppearanceV2','')));
    const row = preferenceBaseline('appAppearance',normalizeAppAppearance(String(await pref.get('mode','system'))),journal);
    if (!row) { throw new Error('Appearance preferences unavailable'); }
    return row;
  }

  static async setMode(context: common.UIAbilityContext, value: string, remote?: ReadingDataPreference,
    expected?: ReadingDataPreference, guard: () => boolean = (): boolean => true): Promise<void> {
    if (!AppAppearance.ready) { throw new Error('Appearance is not ready'); }
    if (value !== 'system' && value !== 'light' && value !== 'dark') { throw new Error('Invalid appearance'); }
    AppAppearance.pending++;
    const generation = ++AppAppearance.generation;
    try {
      let previousJournal = ''; let previousMode = 'system'; let previousHadJournal = false; let captured = false; let invoked = false;
      await AppAppearance.queue.request(value, async (next: string): Promise<void> => {
        if (!AppAppearance.pref) { AppAppearance.pref = await preferences.getPreferences(context, { name: 'uiAppearance' }); }
        const pref = AppAppearance.pref;
        if (invoked) {
          if (!captured) { return; }
          await pref.put('mode',previousMode);
          if (previousHadJournal) { await pref.put('readingDataAppearanceV2',previousJournal); }
          else { await pref.delete('readingDataAppearanceV2'); }
          await pref.flush(); return;
        }
        invoked = true;
        if (!guard()) { throw new Error('Preference operation canceled'); }
        previousJournal = String(await pref.get('readingDataAppearanceV2',''));
        previousHadJournal = await pref.has('readingDataAppearanceV2');
        const journal = parsePreferenceJournal(previousJournal);
        previousMode = normalizeAppAppearance(String(await pref.get('mode','system')));
        const prior = preferenceBaseline('appAppearance',previousMode,journal);
        if (!prior || expected && JSON.stringify(prior) !== JSON.stringify(expected)) { throw new Error('Appearance changed during restore'); }
        if (remote) {
          if (remote.key !== 'appAppearance' || remote.value !== next) { throw new Error('Invalid appearance restore'); }
          await ReadingDataRevisionJournal.observeRevision(Library.db(),remote.revision);
          replacePreferenceRow(journal,'appAppearance',remote);
        } else if (next !== prior.value) {
          const revision = await ReadingDataRevisionJournal.reserveRevision(Library.db());
          replacePreferenceRow(journal,'appAppearance',preferenceRow('appAppearance',next,revision));
        }
        if (!guard()) { throw new Error('Preference operation canceled'); }
        captured = true;
        await pref.put('mode',next);
        await pref.put('readingDataAppearanceV2',JSON.stringify(journal));
        await pref.flush();
        if (!guard()) { throw new Error('Preference operation canceled'); }
      }, async (next: string): Promise<void> => { AppAppearance.applyNative(context, next); });
    } finally {
      AppAppearance.pending--;
      if (AppAppearance.pending === 0 && AppAppearance.mode === 'system') {
        AppAppearance.refresh(context);
        // API20 may deliver effective configuration only after setColorMode
        // returns. A bounded follow-up reads the actual context, never stale
        // captured colour, and is cancelled by a newer choice or stage teardown.
        setTimeout((): void => {
          if (AppAppearance.ready && AppAppearance.generation === generation) { AppAppearance.refresh(context); }
        }, 80);
      }
    }
  }
}
