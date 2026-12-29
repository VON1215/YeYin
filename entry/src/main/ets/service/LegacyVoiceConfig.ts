import { applyDeclaredVoiceMetadata } from './VoiceManagement';
import { Voice } from '../model/Voice';

export class LegacyVoiceTemplate {
  endpoint: string = '';
  method: string = 'GET';
  query: string = '';
  body: string = '';
  contentType: string = '';
  authRequired: boolean = false;
  userAgent: string = '';
  referer: string = '';
}
export class LegacyVoiceImportRow {
  voice: Voice = new Voice();
  template?: LegacyVoiceTemplate;
  authorization: string = '';
}
class LegacyInput {
  id?: number; name?: string; url?: string; endpoint?: string; model?: string; voiceId?: string;
  gender?: string; sex?: string; ages?: string[]; age?: string; description?: string; features?: string; characteristics?: string;
  contentType?: string; concurrentRate?: string; header?: string; loginUrl?: string; loginUi?: string;
  loginCheckJs?: string; jsLib?: string; jsEngine?: string; enabledCookieJar?: boolean; enabled?: boolean;
}
class LegacyPostOptions { method?: string; body?: string; }
class LegacyPostBody {
  model?: string; voice?: string; speed?: number; input?: string; response_format?: string; style?: string;
}
class LegacyHeaders { Authorization?: string; 'User-Agent'?: string; Referer?: string; }
export class LegacyVoiceRequest {
  url: string = ''; method: string = ''; body: string = ''; expectedFormat: string = '';
  headers: Record<string,string> = {};
}
function fail(message: string): never { throw new Error(message); }
function stringValue(value: string | undefined,max: number): string {
  if(value === undefined) { return ''; }
  if(typeof value !== 'string' || value.length>max || /[\u0000-\u001f\u007f]/.test(value)) { fail('音色配置包含无效字段'); }
  return value;
}
function ownKeys(value: Object,allow: string[]): boolean {
  return Object.keys(value).every((key: string): boolean=>allow.includes(key));
}
export function legacyEndpoint(raw: string): string {
  const m=/^https:\/\/([a-z0-9](?:[a-z0-9.-]{0,251}[a-z0-9])?)(?::443)?(\/[A-Za-z0-9._~/-]{1,512})$/i.exec(raw);
  if(!m||!m[1].includes('.')||m[1].includes('..')||/^\d+(?:\.\d+)+$/.test(m[1])||
    /(?:^|\.)(?:localhost|local|internal|lan|home|test)$/.test(m[1].toLowerCase())||
    m[2].split('/').some((p:string):boolean=>p==='.'||p==='..')) { fail('音色需要固定安全 HTTPS 服务地址'); }
  return 'https://'+m[1].toLowerCase()+m[2];
}
/** Dedicated cleartext compatibility: fixed public DNS name, HTTP port 80
 * and literal path only. Runtime must pin a validated public resolved address;
 * parsing this URI does not itself establish safe DNS. */
export function legacyHttpEndpoint(raw:string):string {
  const m=/^http:\/\/([a-z0-9.-]{3,253})(?::80)?(\/[A-Za-z0-9._~/-]{1,512})$/i.exec(raw);
  if(!m)fail('HTTP音色需要固定公网服务地址');
  const host=m[1].toLowerCase(),labels=host.split('.');
  if(labels.length<2||labels.some((v:string):boolean=>!/^([a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)$/.test(v))||
    !/^[a-z][a-z0-9-]{1,62}$/.test(labels[labels.length-1])||
    /(?:^|\.)(?:localhost|local|internal|lan|home|test|example|invalid|onion|arpa)$/.test(host)||
    m[2].includes('//')||m[2].split('/').some((p:string):boolean=>p==='.'||p==='..'||
      /(?:^|[-_.])(?:token|secret|apikey|auth|authorization|cookie|password|credential|account|session|key)(?:$|[-_.])/i.test(p)||
      (/^[A-Za-z0-9]{24,}$/.test(p)&&/[0-9]/.test(p)&&/[a-z]/i.test(p))))fail('HTTP音色需要固定公网服务地址');
  return 'http://'+host+m[2];
}
export function isLegacyHttpVoice(voice:Voice):boolean {
  if(!voice||voice.provider!=='legacy-tts'||typeof voice.endpoint!=='string')return false;
  try{return legacyHttpEndpoint(voice.endpoint)===voice.endpoint;}catch(_){return false;}
}
const HTTP_CUID='{{yuetingAnonymousCuid}}';
const HTTP_NUMERIC=['spd','per','idx','cod','ctp','pdt','vol','aue','pit'];
/** Fixed GET schema. No carried identifiers, headers, tokens or arbitrary
 * strings; an imported cuid is discarded and replaced by a fresh anonymous ID. */
function canonicalHttpQuery(query:string,importing:boolean):string {
  if(!query||query.length>2048)fail('HTTP音色参数无效');
  queryRequest(query.replace(HTTP_CUID,'anonymous-fixture'),'sample',10);
  const seen:Set<string>=new Set();const fields:string[]=[];
  for(const field of query.split('&')){
    const eq=field.indexOf('='),key=field.substring(0,eq),value=field.substring(eq+1);
    if(seen.has(key))fail('HTTP音色参数无效');seen.add(key);
    if(['tex','t','text'].includes(key)){
      if(value!=='{{java.encodeURI(speakText)}}'&&value!=='{{speakText}}')fail('HTTP音色文字参数无效');
      fields.push(key+'='+value);continue;
    }
    if(key==='cuid'){
      if(importing){
        if(!/^[A-Za-z0-9._~%-]{1,256}$/.test(value))fail('HTTP匿名标识参数无效');
      }else if(value!==HTTP_CUID)fail('HTTP音色标识必须匿名');
      fields.push(key+'='+HTTP_CUID);continue;
    }
    if(key==='spd'&&(value==='{{~~((speakSpeed - 10) / 2 + 5)}}'||value==='{{~~(speakSpeed / 2 + 2)}}')){
      fields.push(key+'='+value);continue;
    }
    let decoded:string;
    try{decoded=decodeURIComponent(value);}catch(_){fail('HTTP音色参数编码无效');}
    if(HTTP_NUMERIC.includes(key)){if(!/^\d{1,6}$/.test(decoded))fail('HTTP音色参数无效');}
    else if(key==='lan'){if(!/^(?:zh|zh-CN|en|en-US)$/i.test(decoded))fail('HTTP音色语言参数无效');}
    else if(key==='_res_tag_'){if(decoded!=='audio')fail('HTTP音色内容参数无效');}
    else fail('HTTP音色包含不支持的参数');
    fields.push(key+'='+encodeURIComponent(decoded));
  }
  return fields.join('&');
}
export function httpTemplateComparison(template:LegacyVoiceTemplate):string {
  if(!template||template.method!=='GET'||template.body!==''||template.authRequired!==false||template.userAgent!==''||template.referer!==''||
    !ownKeys(template,['endpoint','method','query','body','contentType','authRequired','userAgent','referer']))return '';
  try{
    const endpoint=legacyHttpEndpoint(template.endpoint),query=canonicalHttpQuery(template.query,false);
    if(endpoint!==template.endpoint||query!==template.query)return '';
    return JSON.stringify([endpoint,'GET',query,allowedContent(template.contentType)]);
  }catch(_){return '';}
}
export function buildLegacyHttpRequest(template:LegacyVoiceTemplate,text:string,anonymousCuid:string):LegacyVoiceRequest {
  if(!httpTemplateComparison(template)||!text||text.length>4096||!/^[a-f0-9-]{36}$/i.test(anonymousCuid))fail('HTTP音色配置无效');
  const result=new LegacyVoiceRequest();result.method='GET';result.expectedFormat=allowedContent(template.contentType);
  const query=template.query.replace(HTTP_CUID,anonymousCuid);
  result.url=template.endpoint+'?'+queryRequest(query,text,10);
  if(result.url.length>16384)fail('朗读请求过长');
  result.headers['Accept']='audio/mpeg, audio/wav, audio/mp3';return result;
}

const PARAMS=['tex','t','text','spd','per','cuid','idx','cod','lan','ctp','pdt','vol','aue','pit','_res_tag_','v','source'];
function queryRequest(query:string,text:string,speakSpeed:number):string {
  if(!query||query.length>2048){fail('不支持此 GET 音色模板');}
  let count=0;const keys:string[]=[];
  const rendered=query.split('&').map((field:string):string => {
    const eq=field.indexOf('=');const key=field.substring(0,eq);
    if(eq<1||!PARAMS.includes(key)||keys.includes(key)){fail('不支持此 GET 音色参数');}
    keys.push(key);const value=field.substring(eq+1);let out:string='';
    if(value==='{{java.encodeURI(speakText)}}'||value==='{{speakText}}'){
      if(!['tex','t','text'].includes(key)){fail('不支持此文字占位符');}
      count++;out=text;
    }else if(key==='spd'&&value==='{{~~((speakSpeed - 10) / 2 + 5)}}'){out=String(Math.trunc((speakSpeed-10)/2+5));}
    else if(key==='spd'&&value==='{{~~(speakSpeed / 2 + 2)}}'){out=String(Math.trunc(speakSpeed/2+2));}
    else {
      if(!/^[A-Za-z0-9._~%-]{0,256}$/.test(value)){fail('不支持此 GET 音色模板');}
      try{out=decodeURIComponent(value);}catch(_){fail('音色参数编码无效');}
      if(!/^[A-Za-z0-9._~-]{0,256}$/.test(out)){fail('音色参数编码无效');}
    }
    return key+'='+encodeURIComponent(out);
  });
  if(count!==1){fail('音色模板需要一个文字占位符');}return rendered.join('&');
}
function postBody(template:string,text:string,speed:number):string {
  if(template.split('{{speed}}').length!==2||template.split('{{speakText}}').length!==2){fail('不支持此 POST 音色占位符');}
  const normalized=template.replace(/\{\{speed\}\}/g,'1.23456789');
  if(normalized.includes('{{')&&!normalized.includes('{{speakText}}')){fail('不支持此 POST 音色模板');}
  let parsed: LegacyPostBody;
  try{parsed=JSON.parse(normalized) as LegacyPostBody;}catch(_){fail('POST 音色模板不是有效 JSON');}
  if(!parsed||!ownKeys(parsed,['model','voice','speed','input','response_format','style'])||
    parsed.input!=='{{speakText}}'||parsed.speed!==1.23456789||!template.includes('{{speed}}')||
    !/^[A-Za-z0-9._-]{1,128}$/.test(parsed.model||'')||!/^[A-Za-z0-9._-]{1,128}$/.test(parsed.voice||'')||
    parsed.response_format!=='mp3'||(parsed.style!==undefined&&!/^[A-Za-z0-9._-]{1,128}$/.test(parsed.style))){fail('不支持此 POST 音色模板');}
  parsed.speed=speed;parsed.input=text;return JSON.stringify(parsed);
}
function allowedContent(value:string):string {
  if(!['','audio/wav','audio/mp3','audio/mpeg'].includes(value)){fail('仅支持 MP3 或 WAV 音色');}
  return value;
}
function parseHeaders(raw:string,template:LegacyVoiceTemplate):string {
  if(!raw.trim()){return '';}
  let h:LegacyHeaders;
  try{h=JSON.parse(raw) as LegacyHeaders;}catch(_){fail('音色请求头不是有效 JSON');}
  if(!h||Array.isArray(h)||typeof h!=='object'||!ownKeys(h,['Authorization','User-Agent','Referer'])){fail('音色包含不支持的请求头');}
  const auth=stringValue(h.Authorization,1024);
  if(auth&&!/^Bearer [A-Za-z0-9._~+\/=:-]+$/.test(auth)){fail('仅支持固定 Bearer 授权请求头');}
  template.userAgent=stringValue(h['User-Agent'],512);
  template.referer=stringValue(h.Referer,512);
  if(template.referer&&!/^https:\/\/[a-z0-9.-]+(?:\/[A-Za-z0-9._~/-]*)?$/i.test(template.referer)){fail('Referer 必须是固定 HTTPS 地址');}
  return auth;
}
function parseVoiceInput(raw:string):LegacyInput[] {
  if(!raw||raw.length>262144){fail('音色配置文件过大或为空');}
  let items:LegacyInput[];
  try{items=JSON.parse(raw.replace(/^\uFEFF/,'')) as LegacyInput[];}catch(_){fail('音色配置不是有效 JSON');}
  if(!Array.isArray(items)||items.length<1||items.length>100){fail('配置应为 1–100 个音色的数组');}
  return items;
}
function parseVoiceImportRow(item:LegacyInput,allowHttp:boolean=false):LegacyVoiceImportRow {
    if(!item||typeof item!=='object'||Array.isArray(item)){fail('音色配置无效');}
    const row=new LegacyVoiceImportRow();
    const name=stringValue(item.name,256).trim();if(!name){fail('音色名称不能为空');}row.voice.name=name.substring(0,80);row.voice.group='自定义';
  applyDeclaredVoiceMetadata(row.voice,item.gender??item.sex,item.ages,item.description??item.features??item.characteristics,item.age);
    if(item.url===undefined){
      if(!item.endpoint||typeof item.endpoint!=='string'||typeof item.voiceId!=='string'||!item.voiceId||typeof item.model!=='string'||!item.model){fail('每个音色需要 name、endpoint、voiceId 和 model');}
      // Preserve existing OpenAI configuration shape without loading credentials from it.
      const base=item.endpoint.trim().replace(/\/+$/,'');if(!/^https:\/\//i.test(base)){fail('请填写 HTTPS 接口地址');}
      row.voice.provider='openai';row.voice.endpoint=item.endpoint;row.voice.voiceId=item.voiceId;row.voice.model=item.model;return row;
    }
    if(stringValue(item.loginUrl,2048)||stringValue(item.loginUi,2048)||stringValue(item.loginCheckJs,2048)||stringValue(item.jsLib,2048)||stringValue(item.jsEngine,128)){
      fail('不支持需要登录脚本或自定义 JavaScript 的音色');
    }
    const template=new LegacyVoiceTemplate();template.contentType=allowedContent(stringValue(item.contentType,64));
    let url=stringValue(item.url,4096);if(url.startsWith('@')){url=url.substring(1);}
    if(/^http:\/\//i.test(url)){
      if(!allowHttp||(item.enabledCookieJar!==undefined&&item.enabledCookieJar!==false))fail('HTTP音色需要独立兼容授权');
      const header=stringValue(item.header,4096).trim();
      if(header){let parsed: Object;try{parsed=JSON.parse(header) as Object;}catch(_){fail('HTTP音色不允许自定义请求头或凭据');}
        if(!parsed||Array.isArray(parsed)||typeof parsed!=='object'||Object.keys(parsed).length)fail('HTTP音色不允许自定义请求头或凭据');}
      if(url.includes(','))fail('HTTP音色仅支持固定GET模板');
      const query=url.indexOf('?');if(query<0)fail('HTTP音色模板缺少参数');
      template.endpoint=legacyHttpEndpoint(url.substring(0,query));
      template.query=canonicalHttpQuery(url.substring(query+1),true);
      if(!httpTemplateComparison(template))fail('HTTP音色配置无效');
      row.voice.provider='legacy-tts';row.voice.endpoint=template.endpoint;row.voice.voiceId='legacy';
      row.voice.enabled=false;row.template=template;return row;
    }
    const comma=url.indexOf(',');if(comma>=0){
      const endpoint=url.substring(0,comma);template.endpoint=legacyEndpoint(endpoint);
      let options:LegacyPostOptions;try{options=JSON.parse(url.substring(comma+1)) as LegacyPostOptions;}catch(_){fail('POST 音色模板无效');}
      if(!options||!ownKeys(options,['method','body'])||options.method!=='POST'||typeof options.body!=='string'){fail('仅支持固定 JSON POST 音色模板');}
      template.method='POST';template.body=options.body;postBody(template.body,'sample',1);
      if(template.contentType==='audio/wav'){fail('POST 音色需为 MP3');}
    }else{
      const query=url.indexOf('?');if(query<0){fail('GET 音色模板缺少参数');}
      template.endpoint=legacyEndpoint(url.substring(0,query));template.query=url.substring(query+1);queryRequest(template.query,'sample',10);
    }
    row.authorization=parseHeaders(stringValue(item.header,4096),template);template.authRequired=!!row.authorization;
    row.voice.provider='legacy-tts';row.voice.endpoint=template.endpoint;row.voice.voiceId='legacy';
    row.voice.enabled=item.enabled!==false;row.template=template;return row;
}
export function parseVoiceImport(raw:string):LegacyVoiceImportRow[] {
  return parseVoiceInput(raw).map((item:LegacyInput):LegacyVoiceImportRow=>parseVoiceImportRow(item));
}
export class LegacyVoiceImportSelection {
  rows: LegacyVoiceImportRow[] = [];
  insecureHttp: number = 0;
  unsupported: number = 0;
}
/** Validate the array before considering rows independently. Legacy metadata is
 * ignored only for the documented inert fields. Unsupported rows must never
 * enter the validated local import transaction or receive authorization. */
export function selectCompatibleVoiceImport(raw:string,allowHttp:boolean=false):LegacyVoiceImportSelection {
  const items=parseVoiceInput(raw);
  const result=new LegacyVoiceImportSelection();
  for(const item of items){
    if(!item||typeof item!=='object'||Array.isArray(item)){result.unsupported++;continue;}
    // No HTTPS substitution or network probe. A fixed HTTP template is unsafe
    // even without credentials because the reading text would be sent in clear.
    const address=typeof item.url==='string'?item.url:item.url===undefined&&typeof item.endpoint==='string'?item.endpoint:'';
    const http=/^@?http:\/\//i.test(address.trim());
    if(http&&!allowHttp){result.insecureHttp++;continue;}
    if(item.url!==undefined&&!ownKeys(item,['id','name','url','contentType','concurrentRate','header','loginUrl','loginUi','loginCheckJs','jsLib','jsEngine','enabledCookieJar','enabled','lastUpdateTime','customOrder','gender','sex','ages','age','description','features','characteristics'])){
      result.unsupported++;continue;
    }
    try{result.rows.push(parseVoiceImportRow(item,allowHttp));}catch(_){if(http)result.insecureHttp++;else result.unsupported++;}
  }
  return result;
}
/** In-memory comparison only, never exported as a fingerprint or persisted.
 * Preserve query parameter order and dynamic formula identity, while normalizing
 * the same literal encoding/JSON formatting that the validated runtime accepts. */
export function legacyTemplateComparison(template: LegacyVoiceTemplate): string {
  if(template&&typeof template.endpoint==='string'&&template.endpoint.startsWith('http://'))return httpTemplateComparison(template);
  if(!template || typeof template.endpoint!=='string' || typeof template.method!=='string' ||
    typeof template.query!=='string' || typeof template.body!=='string' || typeof template.contentType!=='string' ||
    typeof template.authRequired!=='boolean' || typeof template.userAgent!=='string' || typeof template.referer!=='string' ||
    !ownKeys(template,['endpoint','method','query','body','contentType','authRequired','userAgent','referer'])) { return ''; }
  try {
    let query: string = '', body: string = '';
    if(template.method==='GET'){
      if(template.body){return '';}
      queryRequest(template.query,'sample',10);
      query=template.query.split('&').map((field:string):string=>{
        const eq=field.indexOf('='); const value=field.substring(eq+1);
        return field.substring(0,eq+1)+(value.startsWith('{{')?value:encodeURIComponent(decodeURIComponent(value)));
      }).join('&');
    } else if(template.method==='POST'){
      if(template.query||template.contentType==='audio/wav'){return '';}
      const parsed=JSON.parse(postBody(template.body,'sample',1)) as LegacyPostBody;
      body=JSON.stringify([parsed.model,parsed.voice,parsed.response_format,parsed.style||'']);
    } else {return '';}
    return JSON.stringify([legacyEndpoint(template.endpoint),template.method,query,body,allowedContent(template.contentType),
      template.authRequired,template.userAgent,template.referer]);
  } catch (_) {return '';}
}
export function buildLegacyRequest(template:LegacyVoiceTemplate,authorization:string,text:string,speed:number=1):LegacyVoiceRequest {
  if(!text||text.length>4096||!Number.isFinite(speed)||speed<0.5||speed>2){fail('朗读文字或语速无效');}
  const result=new LegacyVoiceRequest();result.url=legacyEndpoint(template.endpoint);result.method=template.method;
  result.expectedFormat=allowedContent(template.contentType);
  if(template.authRequired&&!authorization){fail('音色授权未保存在本机，请重新导入');}
  if(authorization){if(!/^Bearer [A-Za-z0-9._~+\/=:-]+$/.test(authorization)){fail('音色授权无效');}result.headers['Authorization']=authorization;}
  if(template.userAgent){result.headers['User-Agent']=stringValue(template.userAgent,512);}
  if(template.referer){if(!/^https:\/\/[a-z0-9.-]+(?:\/[A-Za-z0-9._~/-]*)?$/i.test(template.referer)){fail('Referer 必须是固定 HTTPS 地址');}result.headers['Referer']=template.referer;}
  if(template.method==='GET'){result.url+='?'+queryRequest(template.query,text,speed*10);if(result.url.length>16384){fail('朗读请求过长');}}
  else if(template.method==='POST'){result.headers['Content-Type']='application/json';result.body=postBody(template.body,text,speed);}
  else{fail('不支持此音色请求方法');}
  result.headers['Accept']='audio/mpeg, audio/wav, audio/mp3';
  return result;
}
export function legacyAudioFormat(bytes:Uint8Array,expected:string):string {
  if(bytes.length<12||bytes.length>5242880){fail('音色返回的音频大小无效');}
  const wav=bytes[0]===82&&bytes[1]===73&&bytes[2]===70&&bytes[3]===70&&bytes[8]===87&&bytes[9]===65&&bytes[10]===86&&bytes[11]===69;
  const mp3=(bytes[0]===73&&bytes[1]===68&&bytes[2]===51)||(bytes[0]===255&&(bytes[1]&224)===224&&(bytes[1]&6)!==0&&(bytes[2]&240)!==240);
  if(wav&&(expected===''||expected==='audio/wav'))return 'wav';
  if(mp3&&expected!=='audio/wav')return 'mp3';
  return fail('音色返回的内容不是所声明的 MP3 或 WAV 音频');
}
