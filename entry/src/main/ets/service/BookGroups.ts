// N50/N148 书架书籍文件夹（旧“分组”）的纯逻辑：解析容错、名称校验、互斥归组与清理。
// 持久化键仍是 bookGroups，旧分组数据会直接作为虚拟书籍文件夹继续使用并清理失效成员。
export const GROUP_NAME_MAX: number = 20;
export const BOOK_GROUPS_SETTING: string = 'bookGroups';
export const MAX_BOOK_GROUPS: number = 50;
// 虚拟书籍文件夹沿用真实文件夹的 Book 形态：id='folder:group:<gid>'，folderUri='group:<gid>'。
// 这两个前缀不会与真实连接文件夹的 file:// URI 冲突，也不会写入 books/folder_books 表。
export const GROUP_FOLDER_BOOK_PREFIX: string = 'folder:group:';
export const GROUP_FOLDER_URI_PREFIX: string = 'group:';

export function groupFolderBookId(groupId: string): string {
  return GROUP_FOLDER_BOOK_PREFIX + String(groupId ?? '');
}

export function groupFolderUri(groupId: string): string {
  return GROUP_FOLDER_URI_PREFIX + String(groupId ?? '');
}

export function groupFolderIdFromBookId(bookId: string): string {
  const value: string = String(bookId ?? '');
  return value.startsWith(GROUP_FOLDER_BOOK_PREFIX) ? value.slice(GROUP_FOLDER_BOOK_PREFIX.length) : '';
}

export function groupFolderIdFromUri(uri: string): string {
  const value: string = String(uri ?? '');
  return value.startsWith(GROUP_FOLDER_URI_PREFIX) ? value.slice(GROUP_FOLDER_URI_PREFIX.length) : '';
}

export function isGroupFolderUri(uri: string): boolean {
  return groupFolderIdFromUri(uri).length > 0;
}

export interface BookGroup {
  id: string;
  name: string;
  bookIds: string[];
}

export interface GroupNameCheck {
  valid: boolean;
  name: string;
  error: string;
}

export function normalizeGroupName(value: string): string {
  return String(value ?? '').replace(/[\u200b-\u200d\ufeff]/g, '').replace(/\s+/g, ' ').trim();
}

function nameLength(value: string): number {
  return Array.from(value).length;
}

function cloneGroups(groups: BookGroup[]): BookGroup[] {
  const result: BookGroup[] = [];
  for (const group of groups || []) {
    if (!group) {
      continue;
    }
    result.push({
      id: String(group.id ?? ''),
      name: String(group.name ?? ''),
      bookIds: (group.bookIds || []).slice()
    } as BookGroup);
  }
  return result;
}

/** 校验书籍文件夹名：非空、1～20 个字符、忽略大小写不重名（editingId 供改名时排除自己）。 */
export function checkGroupName(value: string, groups: BookGroup[], editingId: string = ''): GroupNameCheck {
  const check: GroupNameCheck = { valid: false, name: normalizeGroupName(value), error: '' };
  if (check.name.length === 0) {
    check.error = '请输入文件夹名称';
    return check;
  }
  if (nameLength(check.name) > GROUP_NAME_MAX) {
    check.error = '文件夹名称须为 1～20 个字符';
    return check;
  }
  const lower: string = check.name.toLowerCase();
  for (const group of groups || []) {
    if (!group || group.id === editingId) {
      continue;
    }
    if (normalizeGroupName(group.name).toLowerCase() === lower) {
      check.error = '已存在同名文件夹';
      return check;
    }
  }
  check.valid = true;
  return check;
}

function cleanGroups(groups: BookGroup[]): BookGroup[] {
  const result: BookGroup[] = [];
  const ids: Set<string> = new Set<string>();
  const names: Set<string> = new Set<string>();
  const assigned: Set<string> = new Set<string>();
  for (const group of groups || []) {
    if (!group || typeof group !== 'object' || result.length >= MAX_BOOK_GROUPS) {
      continue;
    }
    const id: string = String(group.id ?? '').trim();
    const name: string = normalizeGroupName(group.name);
    if (id.length === 0 || name.length === 0 || nameLength(name) > GROUP_NAME_MAX) {
      continue;
    }
    const idKey: string = id.toLowerCase();
    const nameKey: string = name.toLowerCase();
    if (ids.has(idKey) || names.has(nameKey)) {
      continue;
    }
    const bookIds: string[] = [];
    for (const raw of Array.isArray(group.bookIds) ? group.bookIds : []) {
      const bookId: string = String(raw ?? '').trim();
      if (bookId.length === 0 || bookIds.includes(bookId) || assigned.has(bookId)) {
        continue;
      }
      bookIds.push(bookId);
    }
    if (bookIds.length === 0) {
      continue;
    }
    ids.add(idKey);
    names.add(nameKey);
    for (const bookId of bookIds) {
      assigned.add(bookId);
    }
    result.push({ id: id, name: name, bookIds: bookIds });
  }
  return result;
}

/** 容错读取持久化分组；每本书只保留在它出现的第一个组里。 */
export function parseBookGroups(raw: string): BookGroup[] {
  let parsed: Object | null = null;
  try {
    parsed = JSON.parse(String(raw ?? ''));
  } catch (_) {
    return [];
  }
  if (!Array.isArray(parsed)) {
    return [];
  }
  return cleanGroups(parsed as BookGroup[]);
}

export function serializeBookGroups(groups: BookGroup[]): string {
  return JSON.stringify(cleanGroups(groups));
}

export function nextGroupId(groups: BookGroup[]): string {
  let max: number = 0;
  const ids: Set<string> = new Set<string>();
  for (const group of groups || []) {
    if (!group) {
      continue;
    }
    const id: string = String(group.id ?? '');
    ids.add(id);
    const match: RegExpMatchArray | null = /^g(\d+)$/.exec(id);
    if (match) {
      const value: number = parseInt(match[1], 10);
      if (value > max) {
        max = value;
      }
    }
  }
  let n: number = max + 1;
  while (ids.has('g' + n)) {
    n++;
  }
  return 'g' + n;
}

/** 新建书籍文件夹并把选中书籍从其他文件夹移入（互斥），旧空文件夹自动清理。 */
export function createBookGroup(groups: BookGroup[], name: string, bookIds: string[]): BookGroup[] {
  const check: GroupNameCheck = checkGroupName(name, groups);
  const ids: string[] = [];
  for (const raw of bookIds || []) {
    const id: string = String(raw ?? '').trim();
    if (id.length > 0 && !ids.includes(id)) {
      ids.push(id);
    }
  }
  if (!check.valid || ids.length === 0 || (groups || []).length >= MAX_BOOK_GROUPS) {
    return cloneGroups(groups);
  }
  const next: BookGroup[] = removeFromGroups(groups, ids);
  const group: BookGroup = { id: nextGroupId(groups), name: check.name, bookIds: ids };
  next.push(group);
  return cleanGroups(next);
}

/** 把选中书籍加入已有书籍文件夹（从其他文件夹移出）；目标不存在时保持原样。 */
export function assignToGroup(groups: BookGroup[], groupId: string, bookIds: string[]): BookGroup[] {
  const targetId: string = String(groupId ?? '');
  let target: BookGroup | null = null;
  for (const group of groups || []) {
    if (group && group.id === targetId) {
      target = group;
      break;
    }
  }
  if (target === null) {
    return cloneGroups(groups);
  }
  const ids: string[] = [];
  for (const raw of bookIds || []) {
    const id: string = String(raw ?? '').trim();
    if (id.length > 0 && !ids.includes(id)) {
      ids.push(id);
    }
  }
  if (ids.length === 0) {
    return cloneGroups(groups);
  }
  const next: BookGroup[] = [];
  let filled: boolean = false;
  for (const group of groups || []) {
    if (!group) {
      continue;
    }
    const kept: string[] = [];
    if (group.id === targetId) {
      for (const id of group.bookIds || []) {
        if (id.length > 0 && !kept.includes(id)) {
          kept.push(id);
        }
      }
      for (const id of ids) {
        if (!kept.includes(id)) {
          kept.push(id);
        }
      }
      filled = true;
    } else {
      for (const id of group.bookIds || []) {
        if (!ids.includes(id) && !kept.includes(id)) {
          kept.push(id);
        }
      }
      if (kept.length === 0) {
        continue;
      }
    }
    next.push({ id: group.id, name: group.name, bookIds: kept });
  }
  if (!filled && target !== null) {
    next.push({ id: target.id, name: target.name, bookIds: ids.slice() });
  }
  return cleanGroups(next);
}

/** 从所有书籍文件夹移除给定书籍（回到书架根层），并删除变空的文件夹。 */
export function removeFromGroups(groups: BookGroup[], bookIds: string[]): BookGroup[] {
  const removing: Set<string> = new Set<string>();
  for (const raw of bookIds || []) {
    const id: string = String(raw ?? '').trim();
    if (id.length > 0) {
      removing.add(id);
    }
  }
  const result: BookGroup[] = [];
  for (const group of groups || []) {
    if (!group) {
      continue;
    }
    const kept: string[] = [];
    for (const id of group.bookIds || []) {
      if (!removing.has(id) && !kept.includes(id)) {
        kept.push(id);
      }
    }
    if (kept.length === 0) {
      continue;
    }
    result.push({ id: group.id, name: group.name, bookIds: kept });
  }
  return cleanGroups(result);
}

export function bookGroupId(groups: BookGroup[], bookId: string): string {
  for (const group of groups || []) {
    if (group && (group.bookIds || []).includes(bookId)) {
      return group.id;
    }
  }
  return '';
}

export function groupBookIds(groups: BookGroup[], groupId: string): string[] {
  for (const group of groups || []) {
    if (group && group.id === groupId) {
      return (group.bookIds || []).slice();
    }
  }
  return [];
}

/** 所有已放入书籍文件夹的书籍 id（互斥，去重，保持首次出现顺序）。 */
export function groupedBookIds(groups: BookGroup[]): string[] {
  const result: string[] = [];
  const seen: Set<string> = new Set<string>();
  for (const group of groups || []) {
    if (!group) {
      continue;
    }
    for (const raw of group.bookIds || []) {
      const id: string = String(raw ?? '').trim();
      if (id.length > 0 && !seen.has(id)) {
        seen.add(id);
        result.push(id);
      }
    }
  }
  return result;
}

/** 旧分组迁移/数据清理：只保留仍然可见的书籍；移除空文件夹并保持书籍互斥。 */
export function pruneBookGroups(groups: BookGroup[], visibleBookIds: string[]): BookGroup[] {
  const visible: Set<string> = new Set<string>();
  for (const raw of visibleBookIds || []) {
    const id: string = String(raw ?? '').trim();
    if (id.length > 0) {
      visible.add(id);
    }
  }
  const assigned: Set<string> = new Set<string>();
  const result: BookGroup[] = [];
  for (const group of groups || []) {
    if (!group) {
      continue;
    }
    const id: string = String(group.id ?? '').trim();
    const name: string = normalizeGroupName(group.name);
    if (id.length === 0 || name.length === 0) {
      continue;
    }
    const kept: string[] = [];
    for (const raw of group.bookIds || []) {
      const bookId: string = String(raw ?? '').trim();
      if (bookId.length > 0 && visible.has(bookId) && !assigned.has(bookId) && !kept.includes(bookId)) {
        kept.push(bookId);
      }
    }
    if (kept.length === 0) {
      continue;
    }
    for (const bookId of kept) {
      assigned.add(bookId);
    }
    result.push({ id: id, name: name, bookIds: kept });
  }
  return result;
}

/** 解散书籍文件夹：只删除文件夹记录，书籍自然回到书架根层，不删书目/进度/文件。 */
export function removeGroupFolders(groups: BookGroup[], groupIds: string[]): BookGroup[] {
  const removing: Set<string> = new Set<string>();
  for (const raw of groupIds || []) {
    const id: string = String(raw ?? '').trim();
    if (id.length > 0) {
      removing.add(id);
    }
  }
  const result: BookGroup[] = [];
  for (const group of groups || []) {
    if (!group || removing.has(String(group.id ?? ''))) {
      continue;
    }
    result.push({ id: group.id, name: group.name, bookIds: (group.bookIds || []).slice() });
  }
  return cleanGroups(result);
}

/** 重命名书籍文件夹；名称不合法或目标不存在时保持原样。 */
export function renameGroupFolder(groups: BookGroup[], groupId: string, name: string): BookGroup[] {
  const target: string = String(groupId ?? '');
  let found: boolean = false;
  for (const group of groups || []) {
    if (group && group.id === target) {
      found = true;
      break;
    }
  }
  if (!found) {
    return cloneGroups(groups);
  }
  const check: GroupNameCheck = checkGroupName(name, groups, target);
  if (!check.valid) {
    return cloneGroups(groups);
  }
  const next: BookGroup[] = [];
  for (const group of groups || []) {
    if (!group) {
      continue;
    }
    next.push({ id: group.id, name: group.id === target ? check.name : group.name, bookIds: (group.bookIds || []).slice() });
  }
  return cleanGroups(next);
}

export interface GroupFolderDeleteCopy {
  title: string;
  message: string;
  confirm: string;
}

/** 解散虚拟书籍文件夹的确认文案：强调书籍回到根层、原文件与进度安全。 */
export function groupFolderDeleteCopy(count: number): GroupFolderDeleteCopy {
  const total: number = count > 0 && count < 100000 ? Math.floor(count) : 1;
  return {
    title: total === 1 ? '解散文件夹？' : '解散选中的 ' + total + ' 个文件夹？',
    message: '仅解散书架上的书籍文件夹，里面的书会回到书架；原文件、阅读进度、书签和笔记均保留。',
    confirm: '解散文件夹'
  };
}

export interface GroupMoveCopy {
  title: string;
  hint: string;
}

/** “移动图书到文件夹…”目标选择界面的标题与已选数量/文件夹跳过提示（纯文案，便于测试）。 */
export function moveGroupCopy(bookCount: number, folderCount: number = 0, language: string = 'zh-Hans'): GroupMoveCopy {
  const count: number = bookCount > 0 && bookCount < 100000 ? Math.floor(bookCount) : 0;
  const folders: number = folderCount > 0 && folderCount < 100000 ? Math.floor(folderCount) : 0;
  if (language === 'en') {
    return { title: 'Move books to folder…', hint: (count > 0 ? 'Selected ' + count + (count === 1 ? ' book' : ' books') : 'Select books to move') + (folders > 0 ? ' · Will skip ' + folders + (folders === 1 ? ' folder' : ' folders') : '') };
  }
  let hint: string = count > 0 ? '已选 ' + count + ' 本图书' : '请选择要移动的图书';
  if (folders > 0) {
    hint += ' · 文件夹不参与移动，将跳过 ' + folders + ' 个';
  }
  return {
    title: '移动图书到文件夹…',
    hint: hint
  };
}
