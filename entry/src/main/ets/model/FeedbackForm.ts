// Official classic Feishu survey: published with Everyone (Anonymous), no login,
// a single required feedback field and owner-only notifications. Only its public
// fill URL is shipped; management endpoints, cookies and credentials are not.
export const VERIFIED_FEEDBACK_FORM_URL: string = 'https://wenjuan.feishu.cn/m?t=sxCANXvNkUmj-opzm';

export function feedbackFormUrl(value: string = VERIFIED_FEEDBACK_FORM_URL): string {
  if (value.length > 512 || value.trim() !== value) { return ''; }
  return /^https:\/\/wenjuan\.feishu\.cn\/m\?t=[A-Za-z0-9_-]{1,160}$/.test(value) ? value : '';
}

export function feedbackNavigationAllowed(url: string, mainFrame: boolean, configured: string = VERIFIED_FEEDBACK_FORM_URL): boolean {
  const chosen = feedbackFormUrl(configured);
  if (!chosen || !url || /[\s\\]/.test(url)) { return false; }
  if (mainFrame) { return url === chosen || url.startsWith(chosen + '#'); }
  // Allow secure page assets/API requests. No native bridge or local data.
  return /^https:\/\//i.test(url);
}
