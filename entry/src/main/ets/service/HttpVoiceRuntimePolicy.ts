import type { LegacyVoiceRequest } from './LegacyVoiceConfig';

export class HttpVoiceTarget {
  endpoint: string = '';
  host: string = '';
  path: string = '';
}
export interface HttpVoiceDnsAnswer {
  address: string;
  family?: number;
  port?: number;
}
export class PinnedHttpVoiceRequest {
  url: string = '';
  headers: Record<string,string> = {};
}
const ACCEPT='audio/mpeg, audio/wav, audio/mp3';
const QUERY_KEYS=['tex','t','text','spd','per','cuid','idx','cod','lan','ctp','pdt','vol','aue','pit','_res_tag_','v','source'];
const TEXT_KEYS=['tex','t','text'];
function deny():never { throw new Error('HTTP 音色服务地址或请求不符合安全限制'); }

/** Reject the complete IANA IPv4 special-purpose registry, in addition to
 * multicast and any noncanonical IPv4. Do not interpret IPv6, octal, shortened
 * decimal or hexadecimal numeric syntax. Conservative: special-purpose
 * globally-routable exceptions are not accepted as ordinary speech hosts.
 * https://www.iana.org/assignments/iana-ipv4-special-registry/ */
export function publicHttpIpv4(value:string):boolean {
  if(typeof value!=='string'||! /^(?:0|[1-9][0-9]{0,2})(?:\.(?:0|[1-9][0-9]{0,2})){3}$/.test(value))return false;
  const parts=value.split('.').map((part:string):number=>Number(part));
  if(parts.some((n:number):boolean=>n>255)||parts.join('.')!==value)return false;
  const a=parts[0],b=parts[1],c=parts[2];
  if(a===0||a===10||a===127||a>=224||a===100&&b>=64&&b<=127||a===169&&b===254||a===172&&b>=16&&b<=31)return false;
  if(a===192&&(b===168||b===0&&(c===0||c===2)||b===31&&c===196||b===52&&c===193||b===88&&c===99||b===175&&c===48))return false;
  if(a===198&&(b===18||b===19||b===51&&c===100)||a===203&&b===0&&c===113)return false;
  return true;
}

/** Strict canonical endpoint: fixed port 80 only; no credentials, dynamic paths,
 * IP literals, fragments, dot segments or ambiguous hostname representations. */
export function parseHttpVoiceTarget(endpoint:string):HttpVoiceTarget {
  if(typeof endpoint!=='string'||endpoint.length>1024)return deny();
  const m=/^http:\/\/([a-z0-9.-]+)(\/[A-Za-z0-9._~/-]{1,512})$/.exec(endpoint);
  if(!m||!m[1].includes('.')||m[1].length>253||m[1].includes('..')||m[2].includes('//')||
    m[2].split('/').some((part:string):boolean=>part==='.'||part==='..'))return deny();
  const labels=m[1].split('.');
  if(labels.some((label:string):boolean=>! /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(label))||
    !/^[a-z][a-z0-9-]*[a-z0-9]$/.test(labels[labels.length-1])||
    /(?:^|\.)(?:localhost|local|internal|lan|home|test|invalid|example|onion|arpa)$/.test(m[1]))return deny();
  const target=new HttpVoiceTarget();target.endpoint=endpoint;target.host=m[1];target.path=m[2];return target;
}

/** Defense in depth at the final sending boundary. The imported template has
 * already been independently authorized and interpreted without script execution.
 * Never trust headers or a destination handed back by the template layer. */
export function pinHttpVoiceRequest(target:HttpVoiceTarget,request:LegacyVoiceRequest,answers:HttpVoiceDnsAnswer[]):PinnedHttpVoiceRequest {
  const checked=parseHttpVoiceTarget(target.endpoint);
  if(checked.host!==target.host||checked.path!==target.path||request.method!=='GET'||request.body!==''||
    typeof request.url!=='string'||request.url.length>16384||!request.url.startsWith(checked.endpoint+'?')||
    !request.headers||Object.keys(request.headers).some((key:string):boolean=>key!=='Accept')||
    request.headers['Accept']!==ACCEPT)return deny();
  const query=request.url.substring(checked.endpoint.length+1);
  if(!query||/[#?@\s\u0000-\u001f\u007f]/.test(query)||/%(?![0-9A-Fa-f]{2})/.test(query))return deny();
  const keys:string[]=[];let textCount=0;
  for(const field of query.split('&')){
    const eq=field.indexOf('=');const key=field.substring(0,eq),value=field.substring(eq+1);
    if(eq<1||!QUERY_KEYS.includes(key)||keys.includes(key)||! /^[A-Za-z0-9._~!'()*%-]*$/.test(value))return deny();
    try{decodeURIComponent(value);}catch(_){return deny();}
    keys.push(key);if(TEXT_KEYS.includes(key))textCount++;
  }
  if(textCount!==1||!Array.isArray(answers)||!answers.length||answers.length>64||
    answers.some((item:HttpVoiceDnsAnswer):boolean=>!item||!publicHttpIpv4(item.address)||
      item.family!==undefined&&item.family!==1||item.port!==undefined&&item.port!==0))return deny();
  // No DNS lookup can select another address after the authorization check:
  // the URL contains only one vetted canonical numerical IPv4 destination.
  // Host is synthesized exclusively from the authorized, fixed domain.
  const pinned=new PinnedHttpVoiceRequest();
  pinned.url='http://'+answers[0].address+checked.path+'?'+query;
  pinned.headers={'Host':checked.host,'Accept':ACCEPT,'Connection':'close'};
  return pinned;
}

/** No HTML/JSON/text responses may masquerade as audio even if their bytes start
 * with a magic signature. A missing header or generic binary is accepted only
 * after the caller independently validates the actual MP3/WAV byte signature. */
export function validateHttpVoiceContentType(headers:Record<string,string|string[]>|undefined,format:string):void {
  if(format!=='wav'&&format!=='mp3')throw new Error('HTTP 音色返回的音频格式无效');
  if(headers===undefined)return;
  if(!headers||typeof headers!=='object'||Array.isArray(headers))throw new Error('HTTP 音色响应头无效');
  const matching=Object.keys(headers).filter((key:string):boolean=>key.toLowerCase()==='content-type');
  if(!matching.length)return;
  if(matching.length!==1)throw new Error('HTTP 音色响应类型无效');
  const raw=headers[matching[0]];
  const value=Array.isArray(raw)&&raw.length===1?raw[0]:raw;
  if(typeof value!=='string'||/[\u0000-\u001f\u007f,]/.test(value))throw new Error('HTTP 音色响应类型无效');
  const type=value.split(';')[0].trim().toLowerCase();
  const allowed=type==='application/octet-stream'||(format==='mp3'&&['audio/mpeg','audio/mp3','audio/x-mp3'].includes(type))||
    (format==='wav'&&['audio/wav','audio/x-wav','audio/wave','audio/vnd.wave'].includes(type));
  if(!allowed)throw new Error('HTTP 音色响应类型与音频不匹配');
}
