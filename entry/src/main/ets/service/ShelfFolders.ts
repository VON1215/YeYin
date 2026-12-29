export const FOLDER_TITLE_MAX: number = 40;

export class FolderTitleCheck {
  valid: boolean = false;
  title: string = '';
  error: string = '';
}

export function normalizeFolderTitle(value: string): string {
  return String(value || '').trim().replace(/\s+/g, ' ');
}

export function checkFolderTitle(value: string): FolderTitleCheck {
  const result = new FolderTitleCheck();
  const title = normalizeFolderTitle(value);
  result.title = title;
  if (!title) {
    result.error = '请输入文件夹名称';
    return result;
  }
  if (Array.from(title).length > FOLDER_TITLE_MAX) {
    result.error = '文件夹名称须为 1～40 个字符';
    return result;
  }
  result.valid = true;
  return result;
}

export function folderTitleKey(uri: string): string {
  return 'folderTitle:' + uri;
}

export function folderDisplayTitle(original: string, custom: string): string {
  const saved = normalizeFolderTitle(custom);
  return saved || original;
}

export class FolderDeleteCopy {
  title: string = '';
  message: string = '';
  confirm: string = '';
}

export function folderDeleteCopy(count: number): FolderDeleteCopy {
  const result = new FolderDeleteCopy();
  const total = Math.max(1, Math.floor(count));
  result.title = total === 1 ? '删除文件夹？' : '删除选中的 ' + total + ' 个文件夹？';
  result.message = '仅从书架移除文件夹及其中书籍条目，原文件仍保留在设备上。阅读进度、书签和笔记均保留；再次连接原文件夹可恢复。';
  result.confirm = '移除文件夹';
  return result;
}

export function canRenameFolderSelection(selectedCount: number, folderCount: number): boolean {
  return selectedCount === 1 && folderCount === 1;
}

export function canDeleteFolderSelection(selectedCount: number, folderCount: number): boolean {
  return selectedCount > 0 && selectedCount === folderCount;
}
