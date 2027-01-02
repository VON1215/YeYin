// N50 批量导出/删除的纯逻辑。自包含，便于 Node 单元测试。
export class BatchBook {
  id: string = '';
  title: string = '';
  author: string = '';
  format: string = '';
  folderUri: string = '';
}

export class BatchRule {
  from: string = '';
  to: string = '';
}

export class ExportChapter {
  title: string = '';
  paragraphs: string[] = [];
}

export class BatchDeleteCopy {
  title: string = '';
  message: string = '';
  confirm: string = '';
  checkbox: string = '';
  readingCheckbox: string = '';
  note: string = '';
  localOption: boolean = false;
  readingOption: boolean = false;
}

export const EXPORT_BASE_MAX: number = 48;

function cleanBase(value: string): string {
  let name: string = String(value ?? '')
    .replace(/[\\/:*?"<>|\u0000-\u001f\u007f]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  name = name.replace(/^[.\s]+|[.\s]+$/g, '');
  const chars: string[] = Array.from(name);
  if (chars.length > EXPORT_BASE_MAX) {
    name = chars.slice(0, EXPORT_BASE_MAX).join('').trim();
  }
  return name.replace(/[.\s]+$/g, '');
}

/** 把书名转成安全的 TXT 基础文件名（不含扩展名）。 */
export function exportBaseName(title: string, fallback: string = '未命名'): string {
  const name: string = cleanBase(title);
  if (name.length > 0) {
    return name;
  }
  const safeFallback: string = cleanBase(fallback);
  return safeFallback.length > 0 ? safeFallback : '未命名';
}

export function exportFileName(book: BatchBook, fallback: string = '未命名'): string {
  return exportBaseName(book ? book.title : '', fallback) + '.txt';
}

/**
 * 为一组书生成不重名（忽略大小写）的 .txt 文件名。
 * taken 可传入目标目录中已存在的文件名，避免覆盖。
 */
export function uniqueExportNames(books: BatchBook[], taken: string[] = []): string[] {
  const used: Set<string> = new Set<string>();
  for (const name of taken || []) {
    const key: string = String(name ?? '').trim().toLowerCase();
    if (key.length > 0) {
      used.add(key);
    }
  }
  const result: string[] = [];
  for (const book of books || []) {
    const base: string = exportBaseName(book ? book.title : '');
    let candidate: string = base + '.txt';
    let serial: number = 2;
    while (used.has(candidate.toLowerCase())) {
      candidate = base + ' (' + serial + ').txt';
      serial++;
    }
    used.add(candidate.toLowerCase());
    result.push(candidate);
  }
  return result;
}

/** 按顺序应用字面替换规则（与阅读器替换语义一致：非正则、空 from 跳过）。 */
export function applyExportRules(text: string, rules: BatchRule[] = []): string {
  let output: string = String(text ?? '');
  for (const rule of rules || []) {
    if (!rule || !rule.from) {
      continue;
    }
    const found=output.indexOf(rule.from);
    if(found<0){continue;}
    const replacement=rule.to??'';
    // A rule expansion can otherwise exceed the VM string limit before
    // the app can report the failed export. Never silently truncate it.
    const growth=replacement.length-rule.from.length;
    const maxChars=64*1024*1024;
    if(growth>0 && output.length + Math.floor(output.length/rule.from.length)*growth > maxChars){
      let projected=output.length;let next=found;
      while(next>=0){
        projected+=growth;
        if(projected>maxChars){throw new Error('Replacement expansion exceeds supported paragraph size');}
        next=output.indexOf(rule.from,next+rule.from.length);
      }
    }
    // Function replacement treats dollar sequences literally, just like split/join.
    output=output.replaceAll(rule.from,():string=>replacement);
  }
  return output;
}

/** 生成单本 TXT：书名、作者（有才写）、逐章标题与正文；正文应用导出规则。 */
export function buildExportContent(book: BatchBook, chapters: ExportChapter[], rules: BatchRule[] = []): string {
  const lines: string[] = [];
  const title: string = String(book && book.title ? book.title : '').trim() || '未命名';
  lines.push('《' + title + '》');
  const author: string = String(book && book.author ? book.author : '').trim();
  if (author.length > 0) {
    lines.push('作者：' + author);
  }
  for (const chapter of chapters || []) {
    const chapterTitle: string = String(chapter && chapter.title ? chapter.title : '').trim();
    if (chapterTitle.length > 0) {
      lines.push('');
      lines.push(chapterTitle);
    }
    for (const paragraph of (chapter ? chapter.paragraphs : []) || []) {
      const raw: string = String(paragraph ?? '').trim();
      if (raw.length === 0) {
        continue;
      }
      const text: string = applyExportRules(raw, rules).trim();
      if (text.length === 0) {
        continue;
      }
      lines.push('');
      lines.push(text);
    }
  }
  while (lines.length > 0 && lines[lines.length - 1] === '') {
    lines.pop();
  }
  return lines.join('\n') + '\n';
}

/** 批量删除确认弹层文案；本地文件删除永远默认关闭，仅对直接书籍提供选项。 */
export function batchDeleteCopy(bookCount: number, folderCount: number, removeLocal: boolean, clearReadingData: boolean = false, realFolderCount: number = folderCount, language: string = 'zh-Hans'): BatchDeleteCopy {
  const books: number = Math.max(0, Math.floor(bookCount || 0));
  const folders: number = Math.max(0, Math.floor(folderCount || 0));
  const total: number = books + folders;
  const local: boolean = !!removeLocal && books > 0;
  const readingAllowed:boolean=books>0||realFolderCount>0;
  const reading: boolean = !!clearReadingData && readingAllowed;
  const copy: BatchDeleteCopy = new BatchDeleteCopy();
  copy.title = books === 1 && folders === 0 ? '删除书籍？' : '删除选中的 ' + total + ' 项？';
  copy.localOption = books > 0;
  copy.readingOption = readingAllowed;
  copy.checkbox = books > 0 ? '同时删除本地文件' : '';
  copy.readingCheckbox = readingAllowed ? '同时删除阅读进度、书签和笔记' : '';
  copy.confirm = '删除';
  copy.message = local && reading ? '本地文件和勾选的阅读数据删除后不可恢复。' : local ? '本地文件删除后不可恢复。' : reading ? '勾选的阅读数据删除后不可恢复。' : '';
  copy.note = folders > 0 ? '原文件保留，阅读数据选项仅适用于实际移出书架的书籍。' : '';
  if (language === 'en') {
    copy.title = books === 1 && folders === 0 ? 'Delete book?' : 'Delete ' + total + ' selected items?';
    copy.checkbox = books > 0 ? 'Also delete local files' : '';
    copy.readingCheckbox = readingAllowed ? 'Also delete reading progress, bookmarks and notes' : '';
    copy.confirm = 'Delete';
    copy.message = local && reading ? 'Deleting local files and selected reading data cannot be undone.' : local ? 'Deleting local files cannot be undone.' : reading ? 'Deleting selected reading data cannot be undone.' : '';
    copy.note = folders > 0 ? 'Original files are kept. Reading data options apply only to books removed from the shelf.' : '';
  }
  return copy;
}
function decodePart(value: string): string {
  try {
    return decodeURIComponent(value);
  } catch (_) {
    return value;
  }
}

function uriToPath(uri: string): string {
  let value: string = String(uri ?? '').trim();
  if (value.length === 0) {
    return '';
  }
  value = value.split('#')[0].split('?')[0];
  if (/^file:\/\//i.test(value)) {
    value = value.replace(/^file:\/\//i, '');
    if (!value.startsWith('/')) {
      value = '/' + value;
    }
    value = decodePart(value);
  } else if (value.startsWith('/')) {
    value = decodePart(value);
  }
  return value.replace(/\/+$/g, '');
}

/** 导出目录显示名：完整解码后的目录路径。 */
export function exportFolderLabel(uri: string): string {
  const path: string = uriToPath(uri);
  return path.length > 0 ? path : '';
}

/** 已保存文件 URI 的所在目录；多目录时用“第一个 等”概括。 */
export function exportLocationLabel(uris: string[]): string {
  const dirs: string[] = [];
  for (const uri of uris || []) {
    const path: string = uriToPath(uri);
    if (path.length === 0) {
      continue;
    }
    const slash: number = path.lastIndexOf('/');
    const dir: string = slash < 0 ? path : (slash === 0 ? '/' : path.slice(0, slash));
    if (dir.length > 0 && !dirs.includes(dir)) {
      dirs.push(dir);
    }
  }
  if (dirs.length === 0) {
    return '';
  }
  return dirs.length > 1 ? dirs[0] + ' 等' : dirs[0];
}

export function exportResultMessage(count: number, failed: number, location: string, language: string = 'zh-Hans'): string {
  const ok: number = Math.max(0, Math.floor(count || 0));
  const bad: number = Math.max(0, Math.floor(failed || 0));
  const where: string = String(location ?? '').trim();
  if (language === 'en') { return (ok === 0 ? 'No books exported' : 'Exported ' + ok + (ok === 1 ? ' book' : ' books') + (where ? ' to ' + where : '')) + (bad > 0 ? '; ' + bad + ' failed' : ''); }
  if (ok === 0) {
    return '未导出任何书籍' + (bad > 0 ? '，' + bad + ' 本失败' : '');
  }
  return '已导出 ' + ok + ' 本' + (where.length > 0 ? '至 ' + where : '') + (bad > 0 ? '；' + bad + ' 本失败' : '');
}

export function deleteResultMessage(removed: number, failedLocal: number, failedRemove: number, language: string = 'zh-Hans'): string {
  const ok: number = Math.max(0, Math.floor(removed || 0));
  const localBad: number = Math.max(0, Math.floor(failedLocal || 0));
  const removeBad: number = Math.max(0, Math.floor(failedRemove || 0));
  if (language === 'en') {
    if (ok === 0 && localBad === 0 && removeBad === 0) { return 'No items removed'; }
    return 'Removed ' + ok + (ok === 1 ? ' item' : ' items') +
      (localBad ? '; ' + localBad + ' local files could not be deleted, the corresponding books were kept' : '') +
      (removeBad ? '; ' + removeBad + ' items could not be removed' : '');
  }
  if (ok === 0 && localBad === 0 && removeBad === 0) {
    return '未移除任何项目';
  }
  let message: string = '已移出 ' + ok + ' 项';
  if (localBad > 0) {
    message += '；' + localBad + ' 个本地文件未能删除，相关书籍已保留';
  }
  if (removeBad > 0) {
    message += '；' + removeBad + ' 项移除失败';
  }
  return message;
}

// Keep the output streaming form byte-for-byte identical to buildExportContent.
export function exportTitleLine(book: BatchBook): string {
  return '《'+(String(book && book.title ? book.title : '').trim()||'未命名')+'》\n';
}
export function exportAuthorLine(book: BatchBook): string {
  const author=String(book && book.author?book.author:'').trim();
  return author?'作者：'+author+'\n':'';
}
export function exportSectionLine(title:string):string {
  const text=String(title??'').trim();return text?'\n'+text+'\n':'';
}
export function exportParagraphLine(paragraph:string,rules:BatchRule[]):string {
  const raw=String(paragraph??'').trim();
  if(!raw){return '';}
  const output=applyExportRules(raw,rules).trim();
  return output?'\n'+output+'\n':'';
}
