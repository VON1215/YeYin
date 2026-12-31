import { applyDeclaredVoiceMetadata } from './VoiceManagement';
import { Voice } from '../model/Voice';
import { PendingVoiceCatalog, parsePendingVoiceCatalog } from './PendingVoiceCatalog';
import { NativeVoiceInput, nativeVoiceItems, parseNativeVoice, validateNativeMp3, isOfficialOpenAiSpeechVoice } from './NativeVoiceConfig';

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
  id?: number; name?: string; provider?: string; url?: string; endpoint?: string; model?: string; voiceId?: string;
  gender?: string; sex?: string; ages?: string[]; age?: string; description?: string; features?: string; characteristics?: string;
  contentType?: string; concurrentRate?: string; header?: string; loginUrl?: string; loginUi?: string;
  loginCheckJs?: string; jsLib?: string; jsEngine?: string; enabledCookieJar?: boolean; enabled?: boolean;
}
class LegacyPostOptions { method?: string; body?: string | LegacyPostBody; }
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
    !/^[a-z][a-z0-9-]{1,62}$/i.test(m[1].split('.').pop()||'') ||
    m[1].split('.').some((part:string):boolean=>!(/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/i).test(part)) ||
    m[2].includes('//') || m[2].split('/').some((p:string):boolean=>p==='.'||p==='..')) { fail('音色需要固定安全 HTTPS 服务地址'); }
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
// Fixed speech metadata shared by several documented static HTTPS service shapes.
// This is deliberately not a generic arbitrary query whitelist, and cannot be
// used by the cleartext compatibility path. These values are never evaluated
// as code; credentials remain in the existing separately stored auth header.
const HTTPS_STATIC_PARAMS=['language_code','speaker','speaking_rate','volume'];
function validHttpsStaticValue(key:string,value:string):boolean {
  if(key==='language_code')return value.length<=32&&/^[A-Za-z]{2,3}(?:-[A-Za-z0-9]{2,8}){0,3}$/.test(value);
  if(key==='speaker')return /^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/.test(value)&&
    !(/^[A-Za-z0-9]{24,}$/i.test(value)&&/[0-9]/.test(value)&&/[A-Za-z]/.test(value));
  if(!/^\d{1,3}(?:\.\d{1,3})?$/.test(value))return false;
  const n=Number(value);
  return Number.isFinite(n)&&(key==='speaking_rate'?n>=0.5&&n<=2:key==='volume'&&n>=0&&n<=100);
}
function queryRequest(query:string,text:string,speakSpeed:number,allowHttpsStatic:boolean=false):string {
  if(!query||query.length>2048){fail('不支持此 GET 音色模板');}
  let count=0;const keys:string[]=[];
  const rendered=query.split('&').map((field:string):string => {
    const eq=field.indexOf('=');const key=field.substring(0,eq);
    const httpsStatic=allowHttpsStatic&&HTTPS_STATIC_PARAMS.includes(key);
    if(eq<1||(!PARAMS.includes(key)&&!httpsStatic)||keys.includes(key)){fail('不支持此 GET 音色参数');}
    keys.push(key);const value=field.substring(eq+1);let out:string='';
    if(value==='{{java.encodeURI(speakText)}}'||value==='{{speakText}}'||value==='{{encodeURIComponent(speakText)}}'){
      if(!['tex','t','text'].includes(key)){fail('不支持此文字占位符');}
      count++;out=text;
    }else if(key==='spd'&&value==='{{~~((speakSpeed - 10) / 2 + 5)}}'){out=String(Math.trunc((speakSpeed-10)/2+5));}
    else if(key==='spd'&&value==='{{~~(speakSpeed / 2 + 2)}}'){out=String(Math.trunc(speakSpeed/2+2));}
    else {
      if(!/^[A-Za-z0-9._~%-]{0,256}$/.test(value)){fail('不支持此 GET 音色模板');}
      try{out=decodeURIComponent(value);}catch(_){fail('音色参数编码无效');}
      if(httpsStatic&&!validHttpsStaticValue(key,out)||!httpsStatic&&!/^[A-Za-z0-9._~-]{0,256}$/.test(out)){fail('音色参数编码无效');}
    }
    return key+'='+encodeURIComponent(out);
  });
  if(count!==1){fail('音色模板需要一个文字占位符');}return rendered.join('&');
}
/** Model may be an OpenAI-compatible namespace/model ID, but only in
 * the serialized JSON body. Preserve the old non-namespaced model character
 * set and length. No URI/path, arbitrary extra segments or non-string IDs. */
function legacyPostModelId(id:string|undefined):boolean {
  return typeof id==='string'&&id.length<=128&&id!=='.'&&id!=='..'&&
    (/^[A-Za-z0-9._-]{1,128}$/.test(id)||/^[A-Za-z0-9][A-Za-z0-9._-]*\/[A-Za-z0-9][A-Za-z0-9._-]*$/.test(id));
}
function postBody(template:string,text:string,speed:number):string {
  const dynamic=template.split('{{speed}}').length===2;
  if(template.split('{{speed}}').length>2||template.split('{{speakText}}').length!==2){fail('不支持该 POST 音色占位符');}
  const normalized=template.replace(/\{\{speed\}\}/g,'1.23456789');
  let parsed:LegacyPostBody;
  try{parsed=parseUniqueVoiceJson(normalized) as LegacyPostBody;}catch(_){fail('POST 音色模板不是有效 JSON');}
  if(!parsed||Array.isArray(parsed)||typeof parsed!=='object'||!ownKeys(parsed,['model','voice','speed','input','response_format','style'])||
    parsed.input!=='{{speakText}}'||(dynamic?parsed.speed!==1.23456789:parsed.speed!==undefined&&parsed.speed!==1)||
    !legacyPostModelId(parsed.model)||!/^[A-Za-z0-9._-]{1,128}$/.test(parsed.voice||'')||
    parsed.response_format!=='mp3'||(parsed.style!==undefined&&!/^[A-Za-z0-9._-]{1,128}$/.test(parsed.style))){fail('不支持该 POST 音色模板');}
  if(dynamic){parsed.speed=speed;}
  parsed.input=text;return JSON.stringify(parsed);
}
/** A deliberately small form subset. The only dynamic value is the exact
 * encodeURIComponent(speakText) placeholder; no raw interpolation, scripts,
 * credential fields, callback URLs, or inferred form encoding. Literal
 * speech values retain their original ordering and spelling. */
function formBody(template:string,text:string):string {
  if(!template||template.length>2048)fail('不支持该 POST 表单模板');
  const seen:string[]=[]; let slots=0;
  const result=template.split('&').map((field:string):string=>{
    const eq=field.indexOf('=');const key=field.substring(0,eq),value=field.substring(eq+1);
    if(eq<1||seen.includes(key))fail('不支持该 POST 表单参数');
    seen.push(key);
    if(['text','tex','t'].includes(key)){
      if(value!=='{{encodeURIComponent(speakText)}}')fail('不支持该 POST 表单文字占位符');
      slots++;return key+'='+encodeURIComponent(text);
    }
    if(!['voice','speaker','language_code','speaking_rate','volume'].includes(key)||!validHttpsStaticValue(key==='voice'?'speaker':key,value))fail('不支持该 POST 表单参数');
    return key+'='+value;
  }).join('&');
  if(slots!==1||result.length>16384)fail('POST 表单朗读请求无效');
  return result;
}
function declaredFormAudio(contentType:string):string{
  if(!['audio/wav','audio/mp3','audio/mpeg'].includes(contentType))fail('POST 表单需要明确 MP3 或 WAV 响应');
  return contentType;
}
function allowedContent(value:string):string {
  if(!['','audio/wav','audio/mp3','audio/mpeg'].includes(value)){fail('仅支持 MP3 或 WAV 音色');}
  return value;
}
function parseHeaders(raw:string,template:LegacyVoiceTemplate):string {
  if(!raw.trim()){return '';}
  let headers:Record<string,string>;
  try{headers=parseUniqueVoiceJson(raw) as Record<string,string>;}catch(_){fail('音色请求头不是有效 JSON');}
  if(!headers||Array.isArray(headers)||typeof headers!=='object'){fail('音色包含不支持的请求头');}
  const seen:Set<string>=new Set();let auth='',accept='';
  for(const original of Object.keys(headers)){
    const key=original.toLowerCase();
    if(seen.has(key)||!['authorization','user-agent','referer','content-type','accept'].includes(key)){fail('音色包含不支持的请求头');}
    seen.add(key);
    const value=stringValue(headers[original],key==='authorization'?1024:512);
    if(key==='authorization'){auth=value;if(auth&&!/^Bearer [A-Za-z0-9._~+\/=:-]+$/.test(auth)){fail('只支持固定 Bearer 授权请求头');}}
    else if(key==='user-agent'){template.userAgent=value;}
    else if(key==='referer'){template.referer=value;}
    else if(key==='content-type'){
      if(template.method!=='POST'){fail('不支持该请求内容类型');}
      if(value.toLowerCase()==='application/x-www-form-urlencoded'){template.method='POST-FORM';}
      else if(!/^application\/json(?:; *charset=utf-8)?$/i.test(value)){fail('不支持该请求内容类型');}
    }else{
      accept=value.toLowerCase();
      if(!['audio/mpeg','audio/mp3','audio/wav','audio/mpeg, audio/wav, audio/mp3'].includes(accept)){fail('不支持该响应内容类型');}
    }
  }
  if(template.method==='POST-FORM'&&(seen.has('user-agent')||seen.has('referer')||accept&&accept!==declaredFormAudio(template.contentType)))fail('不支持该 POST 表单请求头');
  if(template.referer&&!/^https:\/\/[a-z0-9.-]+(?:\/[A-Za-z0-9._~/-]*)?$/i.test(template.referer)){fail('Referer 必须是固定 HTTPS 地址');}
  return auth;
}
/** Check original JSON tokens before last-wins parsing can conceal a field.
 * Valid syntax is still determined by JSON.parse. Only actual rows can be
 * isolated; ambiguity in the enclosing document is always fatal. */
class VoiceJsonInspection {
  value: Object = {};
  invalidRows: Set<number> = new Set();
}
class VoiceJsonScanner {
  private text: string;
  private pos: number = 0;
  private tokens: number = 0;
  private result: VoiceJsonInspection = new VoiceJsonInspection();
  constructor(text:string){this.text=text;}
  inspect():VoiceJsonInspection{
    this.result.value=JSON.parse(this.text) as Object;
    this.scan(0,-1,true,false);
    return this.result;
  }
  private space():void {
    while(this.pos<this.text.length&&/[ \r\n\t]/.test(this.text.charAt(this.pos)))this.pos++;
  }
  private bad(row:number):void {
    if(row<0)fail('Ambiguous voice JSON');
    this.result.invalidRows.add(row);
  }
  private string(row:number):string {
    const start=this.pos++;
    while(this.pos<this.text.length){
      const ch=this.text.charAt(this.pos++);
      if(ch==='\\'){this.pos++;continue;}
      if(ch==='"')break;
    }
    const value=JSON.parse(this.text.substring(start,this.pos)) as string;
    for(let i=0;i<value.length;i++){
      const c=value.charCodeAt(i);
      if(c>=0xd800&&c<=0xdbff){
        const next=value.charCodeAt(++i);
        if(!(next>=0xdc00&&next<=0xdfff))this.bad(row);
      }else if(c>=0xdc00&&c<=0xdfff)this.bad(row);
    }
    return value;
  }
  private scan(depth:number,row:number,top:boolean,rowsArray:boolean):void {
    if(depth>32||++this.tokens>65536)fail('Voice JSON structure exceeds limits');
    this.space();const ch=this.text.charAt(this.pos);
    if(ch==='"'){this.string(row);return;}
    if(ch==='{'){
      const keys:Set<string>=new Set();this.pos++;this.space();
      while(this.text.charAt(this.pos)!=='}'){
        const key=this.string(row);
        if(keys.has(key))this.bad(row);keys.add(key);
        this.space();this.pos++;
        this.scan(depth+1,row,false,top&&key==='voices');
        this.space();if(this.text.charAt(this.pos)!==',')break;
        this.pos++;this.space();
      }
      this.pos++;return;
    }
    if(ch==='['){
      this.pos++;this.space();let index=0;
      while(this.text.charAt(this.pos)!==']'){
        this.scan(depth+1,top||rowsArray?index:row,false,false);index++;
        this.space();if(this.text.charAt(this.pos)!==',')break;
        this.pos++;this.space();
      }
      this.pos++;return;
    }
    while(this.pos<this.text.length&&!/[ ,\r\n\t}\]]/.test(this.text.charAt(this.pos)))this.pos++;
  }
}
function inspectVoiceJson(raw:string):VoiceJsonInspection {
  if(!raw||raw.length>262144)fail('Voice JSON exceeds limits');
  return new VoiceJsonScanner(raw.replace(/^\uFEFF/,'')).inspect();
}
function parseUniqueVoiceJson(raw:string):Object {
  const inspected=inspectVoiceJson(raw);
  if(inspected.invalidRows.size)fail('Ambiguous voice JSON');
  return inspected.value;
}
class VoiceImportDocument {
  legacy: LegacyInput[] = [];
  native?: NativeVoiceInput[];
  singleLegacy: boolean = false;
}
function parseVoiceInput(inspected:VoiceJsonInspection):VoiceImportDocument {
  const value=inspected.value;
  const doc=new VoiceImportDocument();
  if(Array.isArray(value)){
    if(value.length<1||value.length>100){fail('配置应为 1～100 个音色的数组');}
    doc.legacy=value as LegacyInput[];return doc;
  }
  if(value&&typeof value==='object'){
    const keys=Object.keys(value);
    if(!keys.includes('format')&&!keys.includes('version')&&!keys.includes('voices')&&
      keys.includes('name')&&(keys.includes('url')||keys.includes('endpoint'))){
      doc.singleLegacy=true;doc.legacy=[value as LegacyInput];return doc;
    }
  }
  doc.native=nativeVoiceItems(value);return doc;
}
function parseNativeImportRow(item: NativeVoiceInput): LegacyVoiceImportRow {
  const row=new LegacyVoiceImportRow();row.voice=parseNativeVoice(item);return row;
}
function parseVoiceImportRow(item:LegacyInput,allowHttp:boolean=false):LegacyVoiceImportRow {
    if(!item||typeof item!=='object'||Array.isArray(item)){fail('音色配置无效');}
    if(item.enabled!==undefined&&typeof item.enabled!=='boolean')fail('Invalid voice switch');
    const row=new LegacyVoiceImportRow();
    const name=stringValue(item.name,256).trim();if(!name){fail('音色名称不能为空');}row.voice.name=name.substring(0,80);row.voice.group='自定义';
  applyDeclaredVoiceMetadata(row.voice,item.gender??item.sex,item.ages,item.description??item.features??item.characteristics,item.age);
    if(item.url===undefined){
      if(!ownKeys(item,['id','name','endpoint','model','voiceId','gender','sex','ages','age','description','features','characteristics','enabled','provider','speed','group','lastUpdateTime','customOrder']))fail('不支持该原生音色字段');
      if(item.provider!==undefined&&item.provider!=='openai')fail('不支持该音色提供方');
      if(!item.endpoint||typeof item.endpoint!=='string'||typeof item.voiceId!=='string'||!item.voiceId||typeof item.model!=='string'||!item.model){fail('每个音色需要 name、endpoint、voiceId 和 model');}
      // Preserve existing OpenAI configuration shape without loading credentials from it.
      const base=item.endpoint.trim().replace(/\/+$/,'');if(!/^https:\/\//i.test(base)){fail('请填写 HTTPS 接口地址');}
      legacyEndpoint(base.endsWith('/audio/speech')?base:base+'/audio/speech');
      row.voice.provider='openai';row.voice.endpoint=item.endpoint;row.voice.voiceId=item.voiceId;row.voice.model=item.model;row.voice.enabled=item.enabled!==false&&!isOfficialOpenAiSpeechVoice(row.voice);return row;
    }
    if(!ownKeys(item,['id','name','url','contentType','concurrentRate','header','loginUrl','loginUi','loginCheckJs','jsLib','jsEngine','enabledCookieJar','enabled','lastUpdateTime','customOrder','gender','sex','ages','age','description','features','characteristics']))fail('不支持该音色字段');
    if(item.enabledCookieJar!==undefined&&item.enabledCookieJar!==false)fail('不支持依赖 Cookie 的音色');
    if(stringValue(item.loginUrl,2048)||stringValue(item.loginUi,2048)||stringValue(item.loginCheckJs,2048)||stringValue(item.jsLib,2048)||stringValue(item.jsEngine,128)){
      fail('不支持需要登录脚本或自定义 JavaScript 的音色');
    }
    const template=new LegacyVoiceTemplate();template.contentType=allowedContent(stringValue(item.contentType,64));
    let url=stringValue(item.url,4096);if(url.startsWith('@')){url=url.substring(1);}
    if(/^http:\/\//i.test(url)){
      if(!allowHttp||(item.enabledCookieJar!==undefined&&item.enabledCookieJar!==false))fail('HTTP音色需要独立兼容授权');
      const header=stringValue(item.header,4096).trim();
      if(header){let parsed: Object;try{parsed=parseUniqueVoiceJson(header);}catch(_){fail('HTTP音色不允许自定义请求头或凭据');}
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
      let options:LegacyPostOptions;try{options=parseUniqueVoiceJson(url.substring(comma+1)) as LegacyPostOptions;}catch(_){fail('POST 音色模板无效');}
      if(!options||!ownKeys(options,['method','body'])||options.method!=='POST'||(typeof options.body!=='string'&&(!options.body||typeof options.body!=='object'||Array.isArray(options.body)))){fail('仅支持固定 JSON POST 音色模板');}
      template.method='POST';template.body=typeof options.body==='string'?options.body:JSON.stringify(options.body);
    }else{
      const query=url.indexOf('?');if(query<0){fail('GET 音色模板缺少参数');}
      template.endpoint=legacyEndpoint(url.substring(0,query));template.query=url.substring(query+1);queryRequest(template.query,'sample',10,true);
    }
    row.authorization=parseHeaders(stringValue(item.header,4096),template);template.authRequired=!!row.authorization;
    if(template.method==='POST'){
      postBody(template.body,'sample',1);
      if(template.contentType==='audio/wav'){fail('POST 音色需为 MP3');}
    }else if(template.method==='POST-FORM'){
      declaredFormAudio(template.contentType);formBody(template.body,'sample');
    }
    row.voice.provider='legacy-tts';row.voice.endpoint=template.endpoint;row.voice.voiceId='legacy';
    // Anonymous validated HTTPS follows the source switch. Credential-bearing
    // additions retain explicit activation; the exact route and consent are unchanged.
    const newStaticQuery=template.method==='GET'&&template.query.split('&').some((field:string):boolean=>
      HTTPS_STATIC_PARAMS.includes(field.substring(0,field.indexOf('='))));
    row.voice.enabled=item.enabled!==false&&(!row.authorization||(template.method!=='POST-FORM'&&!newStaticQuery));row.template=template;return row;
}
export function parseVoiceImport(raw:string):LegacyVoiceImportRow[] {
  const inspected=inspectVoiceJson(raw);
  if(inspected.invalidRows.size)fail('Ambiguous voice JSON');
  const doc=parseVoiceInput(inspected);
  if(doc.native){return doc.native.map((item:NativeVoiceInput):LegacyVoiceImportRow=>parseNativeImportRow(item));}
  return doc.legacy.map((item:LegacyInput):LegacyVoiceImportRow=>{
    const row=parseVoiceImportRow(item);if(doc.singleLegacy&&row.authorization)row.voice.enabled=false;return row;
  });
}
export class LegacyVoiceImportSelection {
  rows: LegacyVoiceImportRow[] = [];
  insecureHttp: number = 0;
  unsupported: number = 0;
  pendingCatalog?: PendingVoiceCatalog;
}
/** Validate the array before considering rows independently. Legacy metadata is
 * ignored only for the documented inert fields. Unsupported rows must never
 * enter the validated local import transaction or receive authorization. */
export function selectCompatibleVoiceImport(raw:string,allowHttp:boolean=false):LegacyVoiceImportSelection {
  const result=new LegacyVoiceImportSelection();
  const inspected=inspectVoiceJson(raw);
  // Metadata-only catalogues are exact documents, never executable Voice rows.
  const candidate=inspected.value as PendingVoiceCatalog;
  if(candidate&&candidate.format==='yueting.native-migration-candidate'){
    if(inspected.invalidRows.size)fail('Ambiguous voice catalogue');
    result.pendingCatalog=parsePendingVoiceCatalog(candidate);return result;
  }
  const doc=parseVoiceInput(inspected);
  if(doc.native){
    for(let i=0;i<doc.native.length;i++){
      if(inspected.invalidRows.has(i)){result.unsupported++;continue;}
      try{result.rows.push(parseNativeImportRow(doc.native[i]));}catch(_){result.unsupported++;}
    }
    return result;
  }
  for(let i=0;i<doc.legacy.length;i++){
    if(inspected.invalidRows.has(i)){result.unsupported++;continue;}
    const item=doc.legacy[i];
    if(!item||typeof item!=='object'||Array.isArray(item)){result.unsupported++;continue;}
    // No HTTPS substitution or network probe. A fixed HTTP template is unsafe
    // even without credentials because the reading text would be sent in clear.
    const address=typeof item.url==='string'?item.url:item.url===undefined&&typeof item.endpoint==='string'?item.endpoint:'';
    const http=/^@?http:\/\//i.test(address.trim());
    if(http&&!allowHttp){result.insecureHttp++;continue;}
    if(item.url!==undefined&&!ownKeys(item,['id','name','url','contentType','concurrentRate','header','loginUrl','loginUi','loginCheckJs','jsLib','jsEngine','enabledCookieJar','enabled','lastUpdateTime','customOrder','gender','sex','ages','age','description','features','characteristics'])){
      result.unsupported++;continue;
    }
    try{const row=parseVoiceImportRow(item,allowHttp);if(doc.singleLegacy&&row.authorization)row.voice.enabled=false;result.rows.push(row);}catch(_){if(http)result.insecureHttp++;else result.unsupported++;}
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
      queryRequest(template.query,'sample',10,true);
      query=template.query.split('&').map((field:string):string=>{
        const eq=field.indexOf('='); const value=field.substring(eq+1);
        return field.substring(0,eq+1)+(value.startsWith('{{')?value:encodeURIComponent(decodeURIComponent(value)));
      }).join('&');
    } else if(template.method==='POST'){
      if(template.query||template.contentType==='audio/wav'){return '';}
      const parsed=JSON.parse(postBody(template.body,'sample',1)) as LegacyPostBody;
      body=template.body.includes('{{speed}}')?JSON.stringify([parsed.model,parsed.voice,parsed.response_format,parsed.style||'']):JSON.stringify([parsed.model,parsed.voice,parsed.response_format,parsed.style||'',parsed.speed===undefined?'omitted':'neutral']);
    } else if(template.method==='POST-FORM'){
      if(template.query||template.userAgent||template.referer){return '';}
      declaredFormAudio(template.contentType);formBody(template.body,'sample');body=template.body;
    } else {return '';}
    return JSON.stringify([legacyEndpoint(template.endpoint),template.method,query,body,allowedContent(template.contentType),
      template.authRequired,template.userAgent,template.referer]);
  } catch (_) {return '';}
}
export function buildLegacyRequest(template:LegacyVoiceTemplate,authorization:string,text:string,speed:number=1):LegacyVoiceRequest {
  if(!text||text.length>4096||!Number.isFinite(speed)||speed<0.5||speed>2){fail('朗读文字或语速无效');}
  const result=new LegacyVoiceRequest();result.url=legacyEndpoint(template.endpoint);result.method=template.method==='POST-FORM'?'POST':template.method;
  result.expectedFormat=template.method==='POST'?'audio/mpeg':allowedContent(template.contentType);
  if(template.authRequired&&!authorization){fail('音色授权未保存在本机，请重新导入');}
  if(authorization){if(!/^Bearer [A-Za-z0-9._~+\/=:-]+$/.test(authorization)){fail('音色授权无效');}result.headers['Authorization']=authorization;}
  if(template.userAgent){result.headers['User-Agent']=stringValue(template.userAgent,512);}
  if(template.referer){if(!/^https:\/\/[a-z0-9.-]+(?:\/[A-Za-z0-9._~/-]*)?$/i.test(template.referer)){fail('Referer 必须是固定 HTTPS 地址');}result.headers['Referer']=template.referer;}
  if(template.method==='GET'){result.url+='?'+queryRequest(template.query,text,speed*10,true);if(result.url.length>16384){fail('朗读请求过长');}}
  else if(template.method==='POST'){result.headers['Content-Type']='application/json';result.body=postBody(template.body,text,speed);}
  else if(template.method==='POST-FORM'){
    if(!legacyTemplateComparison(template)||template.authRequired!==!!authorization)fail('POST 表单配置无效');
    result.expectedFormat=declaredFormAudio(template.contentType);
    result.headers['Content-Type']='application/x-www-form-urlencoded';result.body=formBody(template.body,text);
    result.headers['Accept']=result.expectedFormat;return result;
  }
  else{fail('不支持此音色请求方法');}
  result.headers['Accept']='audio/mpeg, audio/wav, audio/mp3';
  return result;
}
function validWavEnvelope(bytes:Uint8Array):boolean {
  if(bytes.length<44||bytes[0]!==82||bytes[1]!==73||bytes[2]!==70||bytes[3]!==70||bytes[8]!==87||bytes[9]!==65||bytes[10]!==86||bytes[11]!==69)return false;
  const view=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);
  const size=view.getUint32(4,true);if(size!==0xFFFFFFFF&&(size<36||size+8>bytes.length))return false;
  const end=size===0xFFFFFFFF?bytes.length:size+8;
  let at=12,fmt=false;
  // Bound chunk count and offsets; allow streaming RIFF/data size sentinel
  // only when the actual byte array contains data, MediaKit is final decoder.
  for(let chunks=0;chunks<256&&at+8<=end;chunks++){
    const dataStart=at+8;let length=view.getUint32(at+4,true);
    const isData=bytes[at]===100&&bytes[at+1]===97&&bytes[at+2]===116&&bytes[at+3]===97;
    if(isData&&length===0xFFFFFFFF)length=end-dataStart;
    if(length>end-dataStart)return false;
    if(bytes[at]===102&&bytes[at+1]===109&&bytes[at+2]===116&&bytes[at+3]===32){
      if(length<16)return false;fmt=true;
    }
    if(isData)return fmt&&length>0;
    at=dataStart+length+(length%2);
  }
  return false;
}
export function legacyAudioFormat(bytes:Uint8Array,expected:string):string {
  if(bytes.length<12||bytes.length>5242880){fail('音色返回的音频大小无效');}
  if((expected===''||expected==='audio/wav')&&validWavEnvelope(bytes))return 'wav';
  if(expected!=='audio/wav'){
    try{validateNativeMp3(bytes,{});return 'mp3';}catch(_){}
  }
  return fail('音色返回的数据不是有效 MP3 或 WAV 音频');
}
