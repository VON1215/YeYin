export function shelfManageLabel(managing: boolean, language: string = 'zh-Hans'): string {
  if (language === 'en') { return managing ? 'Done managing' : 'Manage bookshelf'; }
  if (language === 'zh-Hant') { return managing ? '完成書架管理' : '書架管理'; }
  return managing ? '完成书架管理' : '书架管理';
}