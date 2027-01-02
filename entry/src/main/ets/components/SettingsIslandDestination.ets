import { APP_UI_THEME_KEY, appThemeFor } from '../model/AppTheme';
import { FeedbackContent } from '../pages/Feedback';
import { ReplacementRulesContent, ReplacementRulesBackGate } from '../pages/ReplacementRules';
import { AboutContent, AboutParams } from '../pages/About';
import { DataStorageContent } from '../pages/DataStorage';
import { WebDavSettingsContent } from '../pages/WebDavSettings';
import { SettingsIslandParams, settingsIslandParams } from '../model/SettingsIslandRoute';
import { VoiceManagerContent } from '../pages/VoiceManager';
import { CastLibraryContent } from '../pages/CastLibrary';
import { AnalysisSettingsContent, AnalysisRouteParams } from '../pages/AnalysisSettings';

// Each mounted NavDestination has its own gate and visibility. Hidden
// destinations never write native colors or receive a different route's Back.
@Component
export struct SettingsIslandDestination {
  @Prop name: string = '';
  @StorageProp('appUiResolvedThemeKey') uiThemeKey: string = APP_UI_THEME_KEY;
  @Prop params: SettingsIslandParams = new SettingsIslandParams();
  @Prop hostVisible: boolean = false;
  @State private localVisible: boolean = false;
  private gate: ReplacementRulesBackGate = new ReplacementRulesBackGate();
  onActivate: (gate: ReplacementRulesBackGate) => void = (_: ReplacementRulesBackGate): void => {};
  onTerminalHide: (gate: ReplacementRulesBackGate) => void = (_: ReplacementRulesBackGate): void => {};
  onPop: (gate: ReplacementRulesBackGate) => void = (_: ReplacementRulesBackGate): void => {};
  onPopCommitted: (gate: ReplacementRulesBackGate) => void = (_: ReplacementRulesBackGate): void => {};
  onOpen: (gate: ReplacementRulesBackGate, name: string, params: SettingsIslandParams) => void = (_: ReplacementRulesBackGate, __: string, ___: SettingsIslandParams): void => {};
  onOpenReader: (gate: ReplacementRulesBackGate) => Promise<void> = async (_: ReplacementRulesBackGate): Promise<void> => { throw new Error('No reader route host'); };
  private shown(): void { this.localVisible = true; this.onActivate(this.gate); }
  private hidden(): void { this.localVisible = false; this.onTerminalHide(this.gate); }
  private back(): void { if (!this.gate.handle()) { this.onPop(this.gate); } }
  build() {
    NavDestination() {
      if (this.name === 'ReplacementRules') {
        ReplacementRulesContent({ active: this.hostVisible && this.localVisible, backGate: this.gate, onExit: (): void => this.back() })
      } else if (this.name === 'DataStorage') {
        DataStorageContent({ active: this.hostVisible && this.localVisible, backGate: this.gate, onExit: (): void => this.back() })
      } else if (this.name === 'WebDavSettings') {
        WebDavSettingsContent({ active: this.hostVisible && this.localVisible, backGate: this.gate, onExit: (): void => this.back() })
      } else if (this.name === 'VoiceManager') {
        VoiceManagerContent({ active: this.hostVisible && this.localVisible, backGate: this.gate, onExit: (): void => this.back(), onOpenPlugins: (): void => this.onOpen(this.gate, 'Settings', settingsIslandParams('voices')) })
      } else if (this.name === 'CastLibrary') {
        CastLibraryContent({ active: this.hostVisible && this.localVisible, backGate: this.gate, onExit: (): void => this.back(), onOpenAnalysis: (): void => this.onOpen(this.gate, 'AnalysisSettings', settingsIslandParams()), onOpenReader: (): Promise<void> => this.onOpenReader(this.gate) })
      } else if (this.name === 'AnalysisSettings') {
        AnalysisSettingsContent({ active: this.hostVisible && this.localVisible, params: this.params as AnalysisRouteParams, backGate: this.gate,
          onExit: (): void => this.back(), onCommitExit: (): void => this.onPopCommitted(this.gate),
          onOpenEditor: (params: AnalysisRouteParams): void => this.onOpen(this.gate, 'AnalysisSettings', settingsIslandParams('', '', '', params.analysisNew, params.analysisEditId)) })
      } else if (this.name === 'Feedback') {
        FeedbackContent({ active: this.hostVisible && this.localVisible, uiLanguage: this.params.uiLanguage, onExit: (): void => this.back() })
      } else if (this.name === 'About') {
        AboutContent({ active: this.hostVisible && this.localVisible, params: this.params as AboutParams, backGate: this.gate, onExit: (): void => this.back(), onOpen: (params: AboutParams): void => this.onOpen(this.gate, 'About', settingsIslandParams(params.section, params.licenseId, params.uiLanguage)) })
      }
    }.hideTitleBar(true).backgroundColor(appThemeFor(this.uiThemeKey).bg)
      .onWillShow((): void => this.shown()).onShown((): void => this.shown())
      .onWillHide((): void => { this.localVisible = false; })
      .onHidden((): void => this.hidden()).onDisAppear((): void => this.hidden())
      .onBackPressed((): boolean => { this.back(); return true; })
  }
}
