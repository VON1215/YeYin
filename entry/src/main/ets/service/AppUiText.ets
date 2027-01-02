import { i18n } from '@kit.LocalizationKit';
import { localizeText, normalizeUiLanguage, resolveNativeUiLanguage } from './AppLanguage';

// The settings page has already applied the persisted choice to the official
// app language API. Read it for cold-start pages, and use the published value
// when a mounted page receives a new preference from Settings.
export function appUiText(source: string, publishedLanguage: string = '', count: number = -1): string {
  if (publishedLanguage) { return localizeText(source, normalizeUiLanguage(publishedLanguage), count); }
  try {
    const preferred = i18n.System.getAppPreferredLanguage();
    const system = i18n.System.getSystemLanguage();
    return localizeText(source, resolveNativeUiLanguage(preferred, system), count);
  } catch (_) { return source; }
}
