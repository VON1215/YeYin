/** Local help. Migration uses an explicitly selected database, never bypasses
 * the source app's file permissions. */
export function duokanMigrationGuide(language: string): string {
  if (language === 'en') {
    return '1. Sign in to Duokan Reader to generate the local data file.\n' +
      '2. Find Bookshelf.db in Compatible app data/Android/data/com.duokan.r/files/DuoKan.\n' +
      '3. Tap Import and preview merge and select the file. The app automatically converts it on this device, then imports after preview and confirmation. (Import the corresponding books to the shelf first for precise matching of verified bookmarks, notes and reading records.)';
  }
  if (language === 'zh-Hant') {
    return '1. 在多看閱讀中登入帳號生成本機資料檔案。\n' +
      '2. 在「相容應用資料/Android/data/com.duokan.r/files/DuoKan」目錄下找到 Bookshelf.db 資料檔案。\n' +
      '3. 點擊「匯入並預覽合併」，軟體自動轉換資料，預覽確認後匯入。（匯入前最好先將對應書籍匯入到書架，用於精準匹配書籤、筆記、閱讀記錄等資料。）';
  }
  return '1. 在多看阅读中登录账号生成本地数据文件。\n' +
    '2. 在「兼容应用数据/Android/data/com.duokan.r/files/DuoKan」目录下找到 Bookshelf.db 数据文件。\n' +
    '3. 点击「导入并预览合并」，软件自动转换数据，预览确认后导入。（导入前最好先将对应书籍导入到书架，用于精准匹配书签、笔记、阅读记录等数据。）';
}
