// Minimal qyplugin host. Runs only in a bounded QuickJS background session.
(function () {
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
  function decode64(value) {
    const clean = String(value || '').replace(/[^A-Za-z0-9+/]/g, '');
    const result = []; let bits = 0, count = 0;
    for (const c of clean) { bits = (bits << 6) | alphabet.indexOf(c); count += 6; if (count >= 8) { count -= 8; result.push((bits >> count) & 255); } }
    return new Uint8Array(result);
  }
  function encode64(bytes) {
    let result = '';
    for (let i = 0; i < bytes.length; i += 3) {
      const n = (bytes[i] << 16) | ((bytes[i + 1] || 0) << 8) | (bytes[i + 2] || 0);
      result += alphabet[(n >>> 18) & 63] + alphabet[(n >>> 12) & 63] + (i + 1 < bytes.length ? alphabet[(n >>> 6) & 63] : '=') + (i + 2 < bytes.length ? alphabet[n & 63] : '=');
    }
    return result;
  }
  globalThis.TextEncoder = class { encode(text = '') { const raw = unescape(encodeURIComponent(String(text))); return Uint8Array.from(raw, c => c.charCodeAt(0)); } };
  globalThis.TextDecoder = class { decode(input) { const bytes = input instanceof ArrayBuffer ? new Uint8Array(input) : input; if (!bytes) return ''; let raw = ''; for (const b of bytes) raw += String.fromCharCode(b); return decodeURIComponent(escape(raw)); } };
  globalThis.atob = s => Array.from(decode64(s), b => String.fromCharCode(b)).join('');
  globalThis.btoa = s => encode64(Uint8Array.from(s, c => c.charCodeAt(0)));
  globalThis.URLSearchParams = class {
    constructor(input = '') { this.values = new Map(); for (const pair of String(input).replace(/^\?/, '').split('&')) { const i = pair.indexOf('='); this.values.set(decodeURIComponent((i < 0 ? pair : pair.slice(0, i)).replace(/\+/g, ' ')), decodeURIComponent((i < 0 ? '' : pair.slice(i + 1)).replace(/\+/g, ' '))); } }
    get(key) { return this.values.has(key) ? this.values.get(key) : null; }
    has(key) { return this.values.has(key); }
    set(key, value) { this.values.set(String(key), String(value)); }
    toString() { return Array.from(this.values, ([k,v]) => encodeURIComponent(k) + '=' + encodeURIComponent(v)).join('&'); }
  };
  const call = (name, args) => JSON.parse(__host(name, JSON.stringify(args)) || 'null');
  function request(item) {
    const one = Object.assign({}, item); if (one.body instanceof Uint8Array || one.body instanceof ArrayBuffer) { one.bodyBase64 = encode64(one.body instanceof ArrayBuffer ? new Uint8Array(one.body) : one.body); delete one.body; }
    const response = call('http', one); response.bytes = decode64(response.base64); return response;
  }
  function batch(items) {
    const requests = items.map(item => { const copy = Object.assign({}, item); if (copy.body instanceof Uint8Array || copy.body instanceof ArrayBuffer) { copy.bodyBase64 = encode64(copy.body instanceof ArrayBuffer ? new Uint8Array(copy.body) : copy.body); delete copy.body; } return copy; });
    return call('http.batch', requests).map(response => { response.bytes = decode64(response.base64); return response; });
  }
  globalThis.qingye = {
    http: { request, get: (url, options = {}) => request(Object.assign({}, options, {url,method:'GET'})), post: (url, body, options = {}) => request(Object.assign({}, options, {url,body,method:'POST'})), batch },
    kv: { get: (key, fallback = null) => { const result = call('kv.get',{key}); return result === null ? fallback : result; }, set: (key,value,ttlMs=0) => call('kv.set',{key,value,ttlMs}), delete: key => call('kv.delete',{key}) },
    config: { get: key => call('config.get',{key}), set: (key,value) => call('config.set',{key,value}) },
    secrets: { get: key => call('secrets.get',{key}), set: (key,value) => call('secrets.set',{key,value}) },
    ui: { verifyWeb: options => call('ui.verifyWeb', options), loginWeb: options => call('ui.loginWeb', options) },
    crypto: { base64Encode: encode64, base64Decode: decode64 },
    log: { info: () => {}, warn: () => {}, error: () => {} },
    env: { info: () => ({appName:'阅听',appVersion:'0.2.4',platform:'HarmonyOS'}) },
    cast: { getSummary: () => call('cast.summary', {}), openRoute: route => call('cast.route',{route}), setEnabled: enabled => call('cast.enabled',{enabled}) }
  };
})();
