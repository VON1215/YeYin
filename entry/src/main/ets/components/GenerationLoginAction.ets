import { appUiText } from '../service/AppUiText';
import { nativeDialogBackground, nativeDialogBlur } from '../service/NativeDialogAppearance';
import { common } from '@kit.AbilityKit';
import { UIContext } from '@kit.ArkUI';
import { HuaweiAccount } from '../service/HuaweiAccount';
import { GeneratedServiceGate } from '../service/GeneratedServiceGate';

let generationLoginPromptPending: boolean = false;

// Only explicit generation actions call this helper. An existing verified
// grant may be checked/restored, but a fresh app login always needs a visible
// decision, including when the system HUAWEI ID is already signed in.
export async function requestGenerationLogin(ui: UIContext, active: () => boolean,
  report?: (message: string) => void): Promise<boolean> {
  if (!active() || generationLoginPromptPending) { return false; }
  const checkedIntent = HuaweiAccount.loginIntentGeneration();
  let context: common.UIAbilityContext;
  try {
    context = ui.getHostContext() as common.UIAbilityContext;
    if (await HuaweiAccount.ensureGenerationLogin(context)) {
      return active() && HuaweiAccount.loginIntentGeneration() === checkedIntent;
    }
  } catch (_) {
    if (active() && HuaweiAccount.loginIntentGeneration() === checkedIntent && report) { report('华为账号授权失败，请稍后重试'); }
    return false;
  }
  if (!active() || generationLoginPromptPending) { return false; }
  // Silent verification can itself invalidate a changed system account. The
  // new visible decision belongs to the current intent, not that old lease.
  const intent = HuaweiAccount.loginIntentGeneration();
  const current = (): boolean => active() && HuaweiAccount.loginIntentGeneration() === intent;
  // One confirmation/native login at a time across Reader, Player and all
  // audition/analysis fronts. A second tap cannot start another operation.
  generationLoginPromptPending = true;
  try {
    let accepted: boolean = false;
    try {
      const answer = await ui.getPromptAction().showDialog({ backgroundColor: nativeDialogBackground(), backgroundBlurStyle: nativeDialogBlur(),
        title: appUiText('请先登录华为账号'),
        message: appUiText('登录后继续当前操作。'),
        buttons: [{ text: appUiText('取消'), color: $r('app.color.app_dialog_cancel') },
          { text: appUiText('登录'), color: $r('app.color.app_dialog_positive') }]
      });
      accepted = answer.index === 1;
    } catch (_) { return false; }
    if (!accepted || !current()) { return false; }
    // The service rejects an intent invalidated by logout/account change even
    // if the system account can authorize this app without a native dialog.
    const status = await HuaweiAccount.login(context, intent);
    if (status.phase === 'authorized' && HuaweiAccount.loginIntentGeneration() === intent) {
      const generation = HuaweiAccount.sessionGeneration();
      await GeneratedServiceGate.require();
      // The global account display should be ready when Settings opens later.
      // Do not await optional avatar/profile or ask for any new permissions.
      HuaweiAccount.refreshDisplayAfterLogin(context, generation, intent).catch(() => {});
      return current();
    }
    if (!current()) { return false; }
    if (report && status.phase !== 'authorizing' && status.message !== '已取消华为账号授权' && status.message !== '未登录华为账号') {
      report(status.message || '华为账号授权失败，请稍后重试');
    }
    return false;
  } catch (_) {
    if (current() && report) { report('华为账号授权失败，请稍后重试'); }
    return false;
  } finally { generationLoginPromptPending = false; }
}
