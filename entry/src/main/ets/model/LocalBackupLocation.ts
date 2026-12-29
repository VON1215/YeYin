/** Document manager URI, not a physical path or permission grant.
 * Each export suggests this directory through the standard system picker. */
const PUBLIC_DOWNLOAD_PREFIX: string = 'file://docs/storage/Users/currentUser/Download/';
export const LOCAL_BACKUP_SUBDIRECTORY: string = '备份';
export const DEFAULT_LOCAL_BACKUP_DIRECTORY: string = PUBLIC_DOWNLOAD_PREFIX +
  encodeURIComponent('阅听') + '/' + encodeURIComponent(LOCAL_BACKUP_SUBDIRECTORY);
/** Only a directory returned by official DOWNLOAD for this installed bundle qualifies. */
export function verifiedAppDownloadRoot(uri: string, bundleName: string): string {
  if (!/^[A-Za-z][A-Za-z0-9_]*(?:\.[A-Za-z0-9_]+)+$/.test(bundleName) || bundleName.length > 128) { return ''; }
  const expected = PUBLIC_DOWNLOAD_PREFIX + bundleName;
  return uri === expected || uri === expected + '/' ? expected : '';
}
export function verifiedAppDownloadPath(path: string, bundleName: string): boolean {
  return path.startsWith('/') && path.length <= 4096 && path.endsWith('/Download/' + bundleName) &&
    !path.includes('\\') && !/[\x00-\x1f\x7f?#]/.test(path) && !path.split('/').includes('..') && !path.split('/').includes('.');
}
export function backupDefaultLocationLabel(language: string): string {
  return language === 'en' ? 'My phone / Download / 阅听 / 备份' :
    language === 'zh-Hant' ? '我的手機 / Download / 阅听 / 备份' : '我的手机 / Download / 阅听 / 备份';
}
/** Well-defined path/parameter failures allow a single unhinted retry.
 * An empty selection or an unrelated picker error never reopens. */
export function backupPickerPathError(code: number): boolean {
  return code === 401 || code === 13900002 || code === 13900012;
}
