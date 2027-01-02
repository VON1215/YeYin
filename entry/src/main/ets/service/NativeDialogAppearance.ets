import { APP_UI_THEME_KEY, appThemeFor } from '../model/AppTheme';
import { APP_UI_RESOLVED_STORAGE_KEY } from '../model/AppAppearanceState';

// Native promptAction defaults differ across API levels. The default light
// application theme needs an opaque white card, not a blur of the gray page.
// Leave all other themes' native defaults untouched.
function defaultLightDialog(): boolean {
  return (AppStorage.get<string>(APP_UI_RESOLVED_STORAGE_KEY) ?? APP_UI_THEME_KEY) === APP_UI_THEME_KEY;
}
export function nativeDialogBackground(): ResourceColor | undefined {
  return defaultLightDialog() ? appThemeFor(APP_UI_THEME_KEY).surface : undefined;
}
export function nativeDialogBlur(): BlurStyle | undefined {
  return defaultLightDialog() ? BlurStyle.NONE : undefined;
}
