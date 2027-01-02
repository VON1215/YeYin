// Pure WebDAV trust-boundary helpers. No I/O; user supplies one HTTPS file URL.
export class WebDavUploadCondition {
  name: string = '';
  value: string = '';
  existing: boolean = false;
}

export function normalizeWebDavEndpoint(input: string): string {
  const value = (input || '').replace(/^[ \t]+|[ \t]+$/g,'');
  if (!value || value.length > 1024 || /[\u0000-\u0020\u007f\\?#]/.test(value)) { return ''; }
  const match = /^https:\/\/(\[[0-9a-f:.]+\]|[a-z0-9.-]+)(?::(\d{1,5}))?(\/[^?#]+)$/i.exec(value);
  if (!match) { return ''; }
  const host = match[1].toLowerCase();
  if (host.startsWith('[')) {
    if (!host.includes(':')) { return ''; }
  } else {
    const labels = host.split('.');
    if (host.length > 253 || labels.some((label: string): boolean => !/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/i.test(label))) { return ''; }
    // Avoid ambiguous octal/short/hex IPv4 interpretations by URL parsers.
    if (/^[0-9.]+$/.test(host) && (labels.length !== 4 || labels.some((part: string): boolean =>
      !/^(0|[1-9]\d{0,2})$/.test(part) || Number(part) > 255))) { return ''; }
    if (labels.length === 1 && /^0x[0-9a-f]+$/i.test(host)) { return ''; }
  }
  const port = match[2] ? Number(match[2]) : 443;
  if (!Number.isInteger(port) || port < 1 || port > 65535) { return ''; }
  const parts = match[3].slice(1).split('/');
  if (!parts.length) { return ''; }
  const encoded: string[] = [];
  for (const segment of parts) {
    if (!segment) { return ''; } // not a directory, no ambiguous repeated slash
    let decoded: string;
    try { decoded = decodeURIComponent(segment); } catch (_) { return ''; }
    if (!decoded || decoded === '.' || decoded === '..' || /[\/\\?#\u0000-\u001f\u007f]/.test(decoded)) { return ''; }
    // Prevent a server from interpreting nested percent-encoded separators.
    if (/%[0-9a-f]{2}/i.test(decoded)) { return ''; }
    try { encoded.push(encodeURIComponent(decoded)); } catch (_) { return ''; }
  }
  const result = 'https://' + host + (port === 443 ? '' : ':' + port) + '/' + encoded.join('/');
  return result.length <= 1024 ? result : '';
}

export function webDavFileUrl(server: string, filePath: string): string {
  if (!filePath.startsWith('/') || filePath.startsWith('//')) { return ''; }
  return normalizeWebDavEndpoint(server.trim().replace(/\/+$/, '') + filePath);
}

export function validWebDavCredentials(username: string, password: string): boolean {
  return typeof username === 'string' && typeof password === 'string' &&
    username.trim().length > 0 && username.length <= 256 && password.length > 0 && password.length <= 768 &&
    !/[:\u0000-\u001f\u007f]/.test(username) && !/[\u0000-\u001f\u007f]/.test(password);
}

/** A security-critical singleton header must not confuse malformed presence
 * with absence. Some native bridges represent one string as a singleton list. */
export function webDavHeader(headers: Record<string, string | string[]>, name: string): string {
  if (!headers || typeof headers !== 'object' || Array.isArray(headers)) { throw new Error('Invalid WebDAV response headers'); }
  let value: string = '';
  let found: boolean = false;
  for (const key of Object.keys(headers)) {
    if (key.toLowerCase() !== name.toLowerCase()) { continue; }
    if (found) { throw new Error('Ambiguous WebDAV response header'); }
    const raw = headers[key];
    if (Array.isArray(raw)) {
      if (raw.length !== 1 || typeof raw[0] !== 'string') { throw new Error('Invalid WebDAV response header'); }
      value = raw[0];
    } else if (typeof raw === 'string') { value = raw; }
    else { throw new Error('Invalid WebDAV response header'); }
    // Trim HTTP optional whitespace only; never normalize CR/LF/control bytes.
    if (/[\x00-\x08\x0a-\x1f\x7f]/.test(value) || !value.replace(/^[ \t]+|[ \t]+$/g,'')) { throw new Error('Invalid WebDAV response header'); }
    found = true;
  }
  return value.replace(/^[ \t]+|[ \t]+$/g,'');
}
// RFC 9110 strong opaque ETag only. Never turn a weak/missing tag into '*'.
export function webDavStrongETag(input: string): string {
  const value = (input || '').trim();
  return value.length <= 512 && /^"[\x21\x23-\x7e\x80-\xff]*"$/.test(value) ? value : '';
}

/** RFC 9110 weak entity-tag. It is usable only to decide whether a fresh
 * read may obtain a strong validator; never use it in a write condition. */
export function webDavRetryableWeakETag(input: string): boolean {
  return typeof input === 'string' && input.length <= 512 &&
    /^W\/"[\x21\x23-\x7e\x80-\xff]*"$/.test(input);
}

export function webDavStatusMessage(status: number): string {
  if (status >= 300 && status < 400) { return '服务器要求重定向。请配置最终 HTTPS 文件地址后重试。'; }
  if (status === 401 || status === 403) { return '服务器拒绝访问，请检查 WebDAV 用户名、密码及文件权限。'; }
  if (status === 404) { return '远端备份不存在，请核对完整文件地址。'; }
  if (status === 507) { return '服务器存储空间不足，请检查 WebDAV 存储配额。'; }
  if (status === 405 || status === 501) { return '服务器不支持所需 WebDAV 请求，未继续操作。'; }
  if (status === 409 || status === 412 || status === 423 || status === 428) { return '远端备份已变化、被锁定或要求条件校验，请重新读取后确认。'; }
  return '服务器未确认操作成功，请核对服务器和网络后重试。';
}

export function webDavUploadCondition(status: number, etag: string): WebDavUploadCondition {
  const result = new WebDavUploadCondition();
  if (status === 404) { result.name = 'If-None-Match'; result.value = '*'; return result; }
  if (status !== 200) { throw new Error(webDavStatusMessage(status)); }
  const strong = webDavStrongETag(etag);
  if (!strong) { throw new Error('远端已有文件但服务器未提供强 ETag，无法安全覆写。请使用支持条件写入的服务器或新文件路径。'); }
  result.name = 'If-Match'; result.value = strong; result.existing = true;
  return result;
}

export function webDavUploadComplete(status: number): boolean {
  return status === 200 || status === 201 || status === 204;
}

export function validateWebDavDownload(status: number, bytes: number, contentLength: string, contentEncoding: string, maxBytes: number): void {
  if (status !== 200) { throw new Error(webDavStatusMessage(status)); }
  if (contentEncoding && contentEncoding.toLowerCase() !== 'identity') { throw new Error('服务器未返回未压缩备份，无法安全校验大小。'); }
  if (!Number.isInteger(bytes) || bytes <= 0 || bytes > maxBytes ||
      (contentLength.length > 0 && (!/^\d+$/.test(contentLength) || Number(contentLength) !== bytes))) {
    throw new Error('远端备份大小无效或传输不完整。');
  }
}


/** Separate, deterministic sibling for the progress-only exchange. */
export function webDavProgressEndpoint(endpoint: string): string {
  if (normalizeWebDavEndpoint(endpoint) !== endpoint || !endpoint) { return ''; }
  return normalizeWebDavEndpoint(endpoint + '.progress.json');
}

/** Separate v2 full-data resource. Legacy v1 backup/progress remain unchanged. */
export function webDavReadingDataEndpoint(endpoint: string): string {
  if (normalizeWebDavEndpoint(endpoint) !== endpoint || !endpoint) { return ''; }
  return normalizeWebDavEndpoint(endpoint + '.reading-data-v2.json');
}
/** New manual composite scope never aliases a legacy backup or auto resource. */
export function webDavCompositeV3Endpoint(endpoint: string): string {
  if (!endpoint || normalizeWebDavEndpoint(endpoint)!==endpoint) { return ''; }
  return normalizeWebDavEndpoint(endpoint+'.reading-data-v3.json');
}
// Display only the validated HTTPS authority (never userinfo, path, query or password).
export function webDavServerLabel(endpoint: string): string {
  const normalized = normalizeWebDavEndpoint(endpoint);
  return normalized ? normalized.substring(8).split('/')[0] : '';
}

/** Classify only known, exact application-produced errors. Never display
 * raw network exceptions, credentials, paths, response bodies or ETags. */
export function webDavCompositeFailureKind(message: string, stage: string): string {
  if (message === webDavStatusMessage(401)) { return 'auth'; }
  if (message === webDavStatusMessage(412)) { return 'conflict'; }
  if (message === webDavStatusMessage(405)) { return 'method'; }
  if (message === webDavStatusMessage(507)) { return 'quota'; }
  if (message === webDavStatusMessage(302) || message === '服务器要求重定向，请配置最终 HTTPS 文件地址。') { return 'redirect'; }
  if (message === '远端已有文件但服务器未提供强 ETag，无法安全覆写。请使用支持条件写入的服务器或新文件路径。') { return 'validator'; }
  if (stage === 'config') { return 'config'; }
  if (stage === 'snapshot') { return 'snapshot'; }
  if (stage === 'write') { return 'unknown-write'; }
  if (message === '无法安全读取服务器备份，请检查 HTTPS 证书、网络和文件地址。') { return 'network'; }
  return 'remote-data';
}
