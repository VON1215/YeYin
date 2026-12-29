import { common } from '@kit.AbilityKit';
import { fileIo as fs, fileUri, picker } from '@kit.CoreFileKit';
import { BusinessError } from '@kit.BasicServicesKit';
import { DEFAULT_LOCAL_BACKUP_DIRECTORY, LOCAL_BACKUP_SUBDIRECTORY, backupPickerPathError,
  verifiedAppDownloadRoot, verifiedAppDownloadPath } from '../model/LocalBackupLocation';

/** Called only after the user explicitly chooses the local export location.
 * DOWNLOAD provisions the documented app-owned root, not a data file. Use a
 * separate DEFAULT picker for the actual user-chosen backup destination. */
export class LocalBackupLocationPicker {
  private static async applicationBackupHint(context: common.UIAbilityContext, active: () => boolean): Promise<string> {
    try {
      if (!active() || !canIUse('SystemCapability.FileManagement.UserFileService')) { return ''; }
      const name = context.abilityInfo.bundleName;
      if (!name) { return ''; }
      const request = new picker.DocumentSaveOptions();
      request.pickerMode = picker.DocumentPickerMode.DOWNLOAD;
      const roots = await new picker.DocumentViewPicker(context).save(request);
      if (!active() || roots.length !== 1) { return ''; }
      const root = verifiedAppDownloadRoot(roots[0], name);
      if (!root) { return ''; }
      // Huawei's Download guide explicitly converts the returned directory URI
      // into its granted filesystem path before creating an item underneath it.
      const path = new fileUri.FileUri(root).path;
      if (!verifiedAppDownloadPath(path, name)) { return ''; }
      const rootStat = fs.lstatSync(path);
      if (!rootStat.isDirectory() || rootStat.isSymbolicLink() || !active()) { return ''; }
      const child = path + '/' + LOCAL_BACKUP_SUBDIRECTORY;
      try {
        const stat = fs.lstatSync(child);
        if (!stat.isDirectory() || stat.isSymbolicLink()) { return ''; }
      } catch (e) {
        // Never treat a denied/unknown path as absent or replace a colliding file.
        if ((e as BusinessError).code !== 13900002 || !active()) { return ''; }
        fs.mkdirSync(child);
        const created = fs.lstatSync(child);
        if (!created.isDirectory() || created.isSymbolicLink()) { return ''; }
      }
      return active() ? root + '/' + encodeURIComponent(LOCAL_BACKUP_SUBDIRECTORY) : '';
    } catch (_) { return ''; }
  }

  static async save(context: common.UIAbilityContext, options: picker.DocumentSaveOptions,
    active: () => boolean): Promise<string[]> {
    if (!active()) { return []; }
    const appHint = await LocalBackupLocationPicker.applicationBackupHint(context, active);
    if (!active()) { return []; }
    // Never send archive bytes, filename or suffix through DOWNLOAD mode.
    // A separate normal picker grants exactly the file the user selects.
    options.pickerMode = picker.DocumentPickerMode.DEFAULT;
    if (appHint) {
      options.defaultFilePathUri = appHint;
      try { return await new picker.DocumentViewPicker(context).save(options); }
      catch (e) {
        if (!active() || !backupPickerPathError((e as BusinessError).code)) { throw e as Error; }
      }
    }
    if (!active()) { return []; }
    options.defaultFilePathUri = DEFAULT_LOCAL_BACKUP_DIRECTORY;
    try { return await new picker.DocumentViewPicker(context).save(options); }
    catch (e) {
      if (!active() || !backupPickerPathError((e as BusinessError).code)) { throw e as Error; }
      // Preserve the existing fallback if an ordinary user folder is absent.
      options.defaultFilePathUri = undefined;
      return await new picker.DocumentViewPicker(context).save(options);
    }
  }
}
