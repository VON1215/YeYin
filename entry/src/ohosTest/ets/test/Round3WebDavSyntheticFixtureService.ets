import { common } from '@kit.AbilityKit';
import { preferences } from '@kit.ArkData';
import { deviceInfo } from '@kit.BasicServicesKit';
import { http } from '@kit.NetworkKit';
import { util } from '@kit.ArkTS';
import { SecureStore } from '../../../main/ets/service/SecureStore';
import { normalizeWebDavEndpoint, validWebDavCredentials, webDavHeader,
  webDavStrongETag, validateWebDavDownload, webDavUploadComplete,
  webDavProgressEndpoint, webDavReadingDataEndpoint } from '../../../main/ets/model/WebDav';

class WebDavFixtureAuth {
  endpoint: string = '';
  configId: string = '';
  username: string = '';
  password: string = '';
}
class WebDavFixturePayload {
  format: string = 'yueting-webdav-synthetic-test';
  version: number = 1;
  nonce: string = '';
  marker: string = 'Original invented test record; no user data';
}

class WebDavFixtureReadDiagnostic {
  resultKind: string = 'unknown';
  expectedBytes: number = 0;
  actualBytes: number = 0;
  bytesMatch: boolean = false;
  length: string = 'unknown';
  encoding: string = 'unknown';
  etag: string = 'unknown';
  summary(): string {
    return ' resultKind='+this.resultKind+' expectedBytes='+this.expectedBytes+' actualBytes='+this.actualBytes+
      ' bytesMatch='+(this.bytesMatch ? 1 : 0)+' length='+this.length+' encoding='+this.encoding+' etag='+this.etag;
  }
}
/** Test-only transport. Never uses regular app data, normal backup/auto-sync,
 * database, book sources, or user records. Every request is constrained to
 * exactly one new random sibling derived from the persisted HTTPS file URL. */
export class Round3WebDavSyntheticFixtureService {
  private static readonly maxBytes: number = 8192;
  private static uuid(value: string): boolean {
    return /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(value);
  }
  private static async configuration(context: common.Context): Promise<WebDavFixtureAuth> {
    // Read one existing preference and the matching AssetStore record. No
    // application database initialization, arbitrary preference enumeration,
    // settings writes or normal foreground/shelf start.
    const pref = await preferences.getPreferences(context,{name:'reading'});
    // This historical fixture approval is for the single V1 destination.
    // A V2 registry may retain an inactive legacy asset: never contact it.
    if (await pref.get('webDavProfilesV2','') !== '') { throw new Error('Legacy fixture configuration is no longer active'); }
    const endpoint = await pref.get('webDavEndpointV1','');
    const secret = await SecureStore.get('webDavCredentialsV1');
    const auth = JSON.parse(secret) as WebDavFixtureAuth;
    if (typeof endpoint !== 'string' || !endpoint || normalizeWebDavEndpoint(endpoint) !== endpoint ||
        !auth || auth.endpoint !== endpoint || !Round3WebDavSyntheticFixtureService.uuid(auth.configId) ||
        !validWebDavCredentials(auth.username,auth.password)) { throw new Error('Invalid fixture configuration'); }
    return auth;
  }
  private static destination(auth: WebDavFixtureAuth, nonce: string): string {
    if (!Round3WebDavSyntheticFixtureService.uuid(nonce) || normalizeWebDavEndpoint(auth.endpoint) !== auth.endpoint) {
      throw new Error('Invalid fixture destination');
    }
    const parent = auth.endpoint.substring(0,auth.endpoint.lastIndexOf('/')+1);
    const target = parent+'yueting-fixture-'+nonce+'.json';
    if (normalizeWebDavEndpoint(target) !== target || target === auth.endpoint ||
        target === webDavProgressEndpoint(auth.endpoint) || target === webDavReadingDataEndpoint(auth.endpoint)) {
      throw new Error('Invalid fixture destination');
    }
    return target;
  }
  private static async request(auth: WebDavFixtureAuth, nonce: string, method: http.RequestMethod,
    body?: Uint8Array, etag: string = ''): Promise<http.HttpResponse> {
    if (deviceInfo.sdkApiVersion < 23 || !validWebDavCredentials(auth.username,auth.password)) { throw new Error('Fixture transport unavailable'); }
    const target = Round3WebDavSyntheticFixtureService.destination(auth,nonce);
    if (method !== http.RequestMethod.HEAD && method !== http.RequestMethod.GET &&
        method !== http.RequestMethod.PUT && method !== http.RequestMethod.DELETE) { throw new Error('Invalid fixture method'); }
    const credentials = new util.TextEncoder().encodeInto(auth.username+':'+auth.password);
    const header: Record<string,string> = {
      'Authorization':'Basic '+new util.Base64Helper().encodeToStringSync(credentials),
      'Accept':'application/json, application/octet-stream','Accept-Encoding':'identity','Cache-Control':'no-cache, no-store'
    };
    credentials.fill(0);
    if (method === http.RequestMethod.PUT) {
      if (!body || !body.byteLength || body.byteLength > Round3WebDavSyntheticFixtureService.maxBytes) { throw new Error('Invalid fixture body'); }
      header['If-None-Match'] = '*'; header['Content-Type'] = 'application/json; charset=utf-8';
    } else if (method === http.RequestMethod.DELETE) {
      if (!etag || webDavStrongETag(etag) !== etag) { throw new Error('Invalid fixture delete condition'); }
      header['If-Match'] = etag;
    }
    const options: http.HttpRequestOptions = {
      method: method, header: header, usingCache:false, usingProxy:false,
      expectDataType:http.HttpDataType.ARRAY_BUFFER,maxRedirects:0,
      maxLimit:Round3WebDavSyntheticFixtureService.maxBytes,connectTimeout:15000,readTimeout:45000
    };
    if (method === http.RequestMethod.PUT && body) { options.extraData = body.buffer as ArrayBuffer; }
    const request = http.createHttp();
    try { return await request.request(target,options); }
    finally { request.destroy(); }
  }
  private static wipe(response: http.HttpResponse): void {
    if (response.result instanceof ArrayBuffer) { new Uint8Array(response.result).fill(0); }
  }
  private static exactRead(response: http.HttpResponse, expected: Uint8Array, diagnostic: WebDavFixtureReadDiagnostic): string {
    diagnostic.resultKind = response.result instanceof ArrayBuffer ? 'buffer' : typeof response.result === 'string' ? 'string' : 'other';
    diagnostic.expectedBytes = expected.byteLength;
    const actual = response.result instanceof ArrayBuffer ? new Uint8Array(response.result) : new Uint8Array(0);
    diagnostic.actualBytes = actual.byteLength;
    try {
      diagnostic.bytesMatch = diagnostic.resultKind === 'buffer' && actual.byteLength === expected.byteLength;
      for (let i=0;diagnostic.bytesMatch && i<actual.byteLength;i++) { if (actual[i] !== expected[i]) { diagnostic.bytesMatch = false; } }
      let headers: Record<string, string | string[]> = {};
      try {
        headers = JSON.parse(JSON.stringify(response.header)) as Record<string, string | string[]>;
        if (!headers || typeof headers !== 'object' || Array.isArray(headers)) { throw new Error('Invalid fixture headers'); }
      } catch (_) { diagnostic.length = 'invalid'; diagnostic.encoding = 'invalid'; diagnostic.etag = 'invalid'; throw new Error('Invalid fixture headers'); }
      let length = ''; let encoding = ''; let etag = '';
      try {
        length = webDavHeader(headers,'content-length');
        diagnostic.length = !length ? 'absent' : /^\d+$/.test(length) && Number(length) === actual.byteLength ? 'match' : 'mismatch';
      } catch (_) { diagnostic.length = 'invalid'; }
      try {
        encoding = webDavHeader(headers,'content-encoding');
        diagnostic.encoding = !encoding ? 'absent' : encoding.toLowerCase() === 'identity' ? 'identity' : 'other';
      } catch (_) { diagnostic.encoding = 'invalid'; }
      try {
        const rawTag = webDavHeader(headers,'etag');
        etag = webDavStrongETag(rawTag);
        diagnostic.etag = !rawTag ? 'absent' : etag ? 'strong' : 'weakOrInvalid';
      } catch (_) { diagnostic.etag = 'invalid'; }
      if (diagnostic.length === 'invalid' || diagnostic.encoding === 'invalid' || diagnostic.etag === 'invalid') { throw new Error('Invalid fixture header'); }
      validateWebDavDownload(response.responseCode,actual.byteLength,length,encoding,Round3WebDavSyntheticFixtureService.maxBytes);
      if (!diagnostic.bytesMatch) { throw new Error('Fixture content mismatch'); }
      if (!etag) { throw new Error('Fixture strong ETag unavailable'); }
      return etag;
    } finally { actual.fill(0); }
  }
  /** One run per explicit authorization. No retry, unconditional DELETE, or
   * clearing remote data on any ambiguity. Error output contains stage,
   * HTTP status, and only a synthetic fixture UUID for targeted follow-up. */
  static async run(context: common.Context): Promise<void> {
    const diagnostic = new WebDavFixtureReadDiagnostic();
    let stage: string = 'config'; let status: number = 0; let nonce: string = '';
    let mayRemain: boolean = false; let body = new Uint8Array(0); let auth: WebDavFixtureAuth | undefined;
    try {
      if (deviceInfo.sdkApiVersion < 23) { throw new Error('Fixture transport unavailable'); }
      auth = await Round3WebDavSyntheticFixtureService.configuration(context);
      nonce = util.generateRandomUUID().toLowerCase();
      Round3WebDavSyntheticFixtureService.destination(auth,nonce);
      const payload = new WebDavFixturePayload(); payload.nonce = nonce;
      body = new util.TextEncoder().encodeInto(JSON.stringify(payload));
      // HEAD avoids inspecting a pre-existing resource if the random name
      // somehow collides. Unsupported/redirect/non-404 is not a write permit.
      stage = 'head'; status = 0;
      const preflight = await Round3WebDavSyntheticFixtureService.request(auth,nonce,http.RequestMethod.HEAD);
      status = preflight.responseCode; Round3WebDavSyntheticFixtureService.wipe(preflight);
      if (status !== 404) { throw new Error('Fixture not proven absent'); }

      // Mark as possibly present before dispatch: a timed-out PUT may have
      // been committed. No cleanup until exact bytes and strong ETag proven.
      stage = 'put'; status = 0; mayRemain = true;
      const put = await Round3WebDavSyntheticFixtureService.request(auth,nonce,http.RequestMethod.PUT,body);
      status = put.responseCode; Round3WebDavSyntheticFixtureService.wipe(put);
      if (!webDavUploadComplete(status)) { throw new Error('Fixture upload unconfirmed'); }

      stage = 'read'; status = 0;
      const get = await Round3WebDavSyntheticFixtureService.request(auth,nonce,http.RequestMethod.GET);
      status = get.responseCode; const etag = Round3WebDavSyntheticFixtureService.exactRead(get,body,diagnostic);

      stage = 'delete'; status = 0;
      const remove = await Round3WebDavSyntheticFixtureService.request(auth,nonce,http.RequestMethod.DELETE,undefined,etag);
      status = remove.responseCode; Round3WebDavSyntheticFixtureService.wipe(remove);
      if (status !== 200 && status !== 204) { throw new Error('Fixture delete unconfirmed'); }

      stage = 'verifyAbsent'; status = 0;
      const final = await Round3WebDavSyntheticFixtureService.request(auth,nonce,http.RequestMethod.GET);
      status = final.responseCode; Round3WebDavSyntheticFixtureService.wipe(final);
      if (status !== 404) { throw new Error('Fixture absence unconfirmed'); }
      mayRemain = false;
    } catch (_) {
      const safeStatus = Number.isInteger(status) && status >= 100 && status <= 599 ? status : 0;
      const syntheticId = mayRemain && Round3WebDavSyntheticFixtureService.uuid(nonce) ? ' fixtureId='+nonce : '';
      throw new Error('WebDAV fixture failed stage='+stage+' status='+safeStatus+' possibleFixtureRemaining='+(mayRemain ? 1 : 0)+syntheticId+(stage === 'read' && safeStatus === 200 ? diagnostic.summary() : ''));
    } finally {
      body.fill(0);
      if (auth) { auth.username = ''; auth.password = ''; }
    }
  }
}
