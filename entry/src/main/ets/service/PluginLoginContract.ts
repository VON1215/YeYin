// Independent host contract; one reviewed Shengqiao loopback callback is intercept-only.
export interface LoginContractSpec {
  url: string;
  callbackUrlPrefix?: string;
  waitForSelector?: string;
  detail?: boolean;
  mode?: string;
  cookieNames?: string[];
  storageKeys?: string[];
}
class LoginAddress {
  scheme: string = '';
  authority: string = '';
  path: string = '';
  suffix: string = '';
}
const SHENGQIAO_LOOPBACK: string = 'http://localhost:9382/callback';
function address(value: string, allowLoopback: boolean = false): LoginAddress {
  if (!value || value.length > 8192 || /[\s\\\x00-\x1f\x7f]/.test(value)) { throw new Error('登录地址无效'); }
  const match = /^([a-z][a-z0-9+.-]{1,30}):\/\/([^/?#]+)([^?#]*)([?#].*)?$/i.exec(value);
  if (!match || /[@%]/.test(match[2])) { throw new Error('登录地址格式不支持'); }
  const result = new LoginAddress(); result.scheme = match[1].toLowerCase();
  if (['javascript', 'data', 'file', 'vbscript', 'about', 'intent'].includes(result.scheme)) { throw new Error('登录回调协议不安全'); }
  if (result.scheme === 'http' && (!allowLoopback ||
    (value !== SHENGQIAO_LOOPBACK && !value.startsWith(SHENGQIAO_LOOPBACK + '?')) || value.includes('#'))) {
    throw new Error('登录回调协议不安全');
  }
  result.authority = match[2].toLowerCase();
  if (result.scheme === 'https') {
    if (!/^[a-z0-9.-]+(?::443)?$/.test(result.authority) || result.authority.startsWith('.') || result.authority.endsWith('.')) { throw new Error('登录域名格式无效'); }
    result.authority = result.authority.replace(/:443$/, '');
    if (result.authority.split('.').some((label: string) => !/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(label))) { throw new Error('登录域名格式无效'); }
  }
  result.path = match[3] || '/'; result.suffix = match[4] || ''; return result;
}
// Parse the same strict HTTPS authority for WebView and network requests.
// Never accept backslash, encoded authority, userinfo or ambiguous host labels.
export function pluginHttpsHost(url: string): string {
  const parsed = address(url);
  if (parsed.scheme !== 'https') { throw new Error('插件只允许 HTTPS 网络请求'); }
  return parsed.authority;
}
function safeCallbackPath(path: string): boolean {
  try {
    for (const segment of path.split('/')) {
      const decoded = decodeURIComponent(segment);
      if (decoded === '.' || decoded === '..' || /[\/\\\x00-\x1f\x7f]/.test(decoded)) { return false; }
    }
    return true;
  } catch (_) { return false; }
}
function queryValue(suffix: string, key: string): string | undefined {
  if (!suffix) { return undefined; }
  if (!suffix.startsWith('?') || suffix.includes('#')) { throw new Error('登录参数无效'); }
  let found: string | undefined;
  for (const pair of suffix.substring(1).split('&')) {
    const equals = pair.indexOf('=');
    const name = decodeURIComponent((equals < 0 ? pair : pair.substring(0, equals)).replace(/\+/g, ' '));
    const value = decodeURIComponent((equals < 0 ? '' : pair.substring(equals + 1)).replace(/\+/g, ' '));
    if (name === key) {
      if (found !== undefined) { throw new Error('重复登录参数'); }
      found = value;
    }
  }
  return found;
}
export function validateLoginContract(spec: LoginContractSpec, reviewedShengqiao: boolean = false): void {
  const start = address(spec.url);
  if (start.scheme !== 'https') { throw new Error('登录页只支持 HTTPS'); }
  const loopback = spec.callbackUrlPrefix === SHENGQIAO_LOOPBACK;
  if (loopback) {
    // The provider redirects to a registered native loopback URI. The host
    // intercepts this one exact address in WebView, never requests it.
    if (!reviewedShengqiao || start.authority !== 'oauth-login.cloud.huawei.com' || start.path !== '/oauth2/v3/authorize' ||
      queryValue(start.suffix, 'redirect_uri') !== SHENGQIAO_LOOPBACK || queryValue(start.suffix, 'response_type') !== 'code') {
      throw new Error('登录回调地址未受支持');
    }
    queryValue(start.suffix, 'state');
  }
  if (spec.callbackUrlPrefix && !safeCallbackPath(address(spec.callbackUrlPrefix, loopback).path)) { throw new Error('登录回调路径无效'); }
  if (spec.waitForSelector) { throw new Error('此插件要求网页元素验证，当前仅支持 OAuth 回调或手动完成'); }
  if (spec.cookieNames?.length || spec.storageKeys?.length) { throw new Error('此插件要求读取网页凭据，当前仅支持 OAuth 回调，不读取 Cookie 或网页存储'); }
}
export function loginCallbackMatches(url: string, prefix: string): boolean {
  if (!prefix) { return false; }
  try {
    const loopback = prefix === SHENGQIAO_LOOPBACK;
    const current = address(url, loopback); const expected = address(prefix, loopback);
    if (current.scheme !== expected.scheme || current.authority !== expected.authority || !safeCallbackPath(current.path) || !safeCallbackPath(expected.path)) { return false; }
    const pathMatches = expected.path.endsWith('/') ? current.path.startsWith(expected.path) : current.path === expected.path;
    return pathMatches && (!expected.suffix || current.suffix.startsWith(expected.suffix));
  } catch (_) { return false; }
}
function callbackCodeUrl(spec: LoginContractSpec, completed: boolean, url: string): string {
  if (!completed || !spec.callbackUrlPrefix || !loginCallbackMatches(url, spec.callbackUrlPrefix)) { return ''; }
  try {
    const reply = address(url, spec.callbackUrlPrefix === SHENGQIAO_LOOPBACK);
    const code = queryValue(reply.suffix, 'code');
    if (!code || !code.trim() || /[\x00-\x1f\x7f]/.test(code) || queryValue(reply.suffix, 'error') !== undefined) { return ''; }
    const state = queryValue(address(spec.url).suffix, 'state');
    if (state !== undefined && (!state || queryValue(reply.suffix, 'state') !== state)) { return ''; }
    return url;
  } catch (_) { return ''; }
}
export function loginContractResult(spec: LoginContractSpec, completed: boolean, url: string = ''): string {
  if (spec.mode === 'login') {
    return JSON.stringify({ completed: completed, cookies: {}, storage: {}, url: completed ? url : undefined });
  }
  if (!spec.detail) { return JSON.stringify(callbackCodeUrl(spec, completed, url)); }
  return JSON.stringify({ completed: completed, html: '', finalUrl: completed ? url : undefined, cookies: {}, cookieNamesSeen: [] });
}
// Only the actual, officially documented Huawei ID redirects observed in this
// reviewed OAuth dialog. This is WebView-navigation compatibility, not a grant
// for plugin HTTP, credential dispatch, TTS or any other provider.
export function reviewedHuaweiLoginPage(spec: LoginContractSpec, url: string): boolean {
  if (spec.mode !== 'verify' || spec.detail || spec.callbackUrlPrefix !== SHENGQIAO_LOOPBACK) { return false; }
  try {
    validateLoginContract(spec, true);
    const target = address(url);
    return target.scheme === 'https' && (target.authority === 'id1.cloud.huawei.com' || target.authority === 'oauth-login1.cloud.huawei.com') && safeCallbackPath(target.path);
  } catch (_) { return false; }
}
// Privacy-safe diagnostic only; never used as a permission or URL parser for dispatch.
export function blockedLoginDiagnostic(url: string, mainFrame: boolean): string {
  const frame = mainFrame ? 'main' : 'sub';
  let scheme: string = 'invalid'; let host: string = 'none'; let port: string = 'none'; let path: string = 'invalid';
  if (url && url.length <= 8192 && !/[\s\\\x00-\x1f\x7f]/.test(url)) {
    const prefix = /^([a-z][a-z0-9+.-]{1,30}):/i.exec(url);
    if (prefix) {
      const candidate = prefix[1].toLowerCase();
      scheme = ['https', 'http', 'about', 'javascript', 'data', 'file', 'intent'].includes(candidate) ? candidate : 'other';
      if (scheme === 'http' || scheme === 'https') {
        const parsed = /^https?:\/\/([a-z0-9.-]+|\[::1\])(?::([0-9]{1,5}))?([^?#]*)/i.exec(url);
        if (parsed && (!parsed[3] || parsed[3].startsWith('/')) && !parsed[1].startsWith('.') && !parsed[1].endsWith('.') &&
          parsed[1].length <= 253 && (parsed[1] === '[::1]' || parsed[1].split('.').every((label: string) => /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/i.test(label)))) {
          const authority = parsed[1].toLowerCase();
          const portValue = parsed[2] ? Number(parsed[2]) : (scheme === 'https' ? 443 : 80);
          port = portValue >= 1 && portValue <= 65535 ? String(portValue) : 'invalid';
          host = 'other';
          if (authority === 'localhost' || authority === '127.0.0.1') { host = authority; }
          else if (authority === '[::1]') { host = 'ipv6-loopback'; }
          else if (['login.cloud.huawei.com', 'login.vmall.com', 'oauth-login.cloud.huawei.com', 'oauth-login.platform.dbankcloud.com',
            'oauth-login.platform.hicloud.com', 'oauth-login1.cloud.huawei.com', 'oauth-login-drcn.platform.dbankcloud.com', 'api.cloud.huawei.com',
            'api.vmall.com', 'oauth-api.cloud.huawei.com', 'oauth-api.platform.dbankcloud.com', 'hwid-drcn.platform.hicloud.com',
            'hwid.platform.hicloud.com', 'setting1.hicloud.com', 'setting.hicloud.com', 'id.cloud.huawei.com', 'account.cloud.huawei.com',
            'account-cn.hicloud.com', 'account-drcn.platform.dbankcloud.com', 'openrealname.cloud.huawei.com', 'realname-drcn.platform.dbankcloud.com'].includes(authority)) { host = authority; }
          else {
            // Limit named diagnostics to provider-family DNS labels; do not
            // leak arbitrary host strings or attacker-supplied token subdomains.
            for (const suffix of ['huawei.com', 'huawei.com.cn', 'hicloud.com', 'dbankcloud.com', 'dbankcloud.cn', 'dbankcdn.com']) {
              if (authority === suffix) { host = suffix; break; }
              if (authority.endsWith('.' + suffix)) {
                const labels = authority.substring(0, authority.length - suffix.length - 1).split('.');
                host = labels.every((label: string) => /^(?:id\d{0,2}|oauth(?:-login|2)?|login(?:-web)?|cloud|account|accounts|auth|idp|passport|sso|www|consumer|api|static|res|resource|cdn|web|hms|app|content)$/.test(label)) ? authority : 'redacted-' + suffix;
                break;
              }
            }
          }
          const pathname = parsed[3] || '/';
          if (!safeCallbackPath(pathname)) { path = 'invalid'; }
          else if (pathname === '/') { path = 'root'; }
          else if (pathname === '/oauth2/v3/authorize') { path = 'authorize'; }
          else if (pathname === '/oauth2/v3/token') { path = 'token'; }
          else if (pathname === '/callback') { path = 'callback'; }
          else if (pathname === '/callback/') { path = 'callback-slash'; }
          else if (pathname.startsWith('/CAS/portal/')) { path = 'cas-portal'; }
          else if (pathname.startsWith('/CAS/')) { path = 'cas'; }
          else if (pathname.startsWith('/AMW/') || pathname.startsWith('/amw/')) { path = 'amw'; }
          else { path = 'other'; }
        }
      }
    }
  }
  return 'frame=' + frame + ' scheme=' + scheme + ' host=' + host + ' port=' + port + ' path=' + path;
}
export function pluginActionExpression(handler: string): string {
  return 'Promise.resolve(__plugin[' + JSON.stringify(handler) + ']()).then(function(value){return JSON.stringify(value===undefined?null:value);})';
}
export function pluginSynthesisExpression(handler: string, payload: string): string {
  return 'Promise.resolve(__plugin[' + JSON.stringify(handler) + '](' + payload + ')).then(function(audio){globalThis.__audio=audio;return JSON.stringify({outputFormat:audio.outputFormat,sampleRate:audio.sampleRate});})';
}
