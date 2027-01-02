// Typed transport between Settings island owners. Native destinations receive
// their exact section or editor identity before component appearance.
export class SettingsIslandParams {
  section: string = '';
  licenseId: string = '';
  uiLanguage: string = '';
  analysisNew: boolean = false;
  analysisEditId: string = '';
}
export function settingsIslandParams(section: string = '', licenseId: string = '', uiLanguage: string = '', analysisNew: boolean = false, analysisEditId: string = ''): SettingsIslandParams {
  const p = new SettingsIslandParams();
  p.section = section; p.licenseId = licenseId; p.uiLanguage = uiLanguage; p.analysisNew = analysisNew; p.analysisEditId = analysisEditId;
  return p;
}
export function knownSettingsIslandRoute(name: string, params: SettingsIslandParams, feedbackConfigured: boolean = false): boolean {
  if (name === 'Settings') { return ['', 'account', 'appearance', 'language', 'shelf', 'multiRole', 'voices', 'reader', 'other', 'about'].includes(params.section); }
  if (name === 'Feedback') { return params.section === '' && feedbackConfigured; }
  if (name === 'About') { return ['', 'privacy', 'licenses', 'license'].includes(params.section); }
  return ['ReplacementRules', 'DataStorage', 'WebDavSettings', 'VoiceManager', 'CastLibrary', 'AnalysisSettings'].includes(name);
}
