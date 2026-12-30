
/** Pure request/response planning only. No runtime registration, sockets or
 * provider credentials. Integration must enforce account+network+exact route
 * scope before fetching credentials and before HTTP dispatch. */
export class OfficialVoiceRoute {
  adapter: string = '';
  region: string = '';
  voiceId: string = '';
  locale?: string;
  projectId?: string;
}
export class OfficialVoiceRequest {
  url: string = '';
  method: string = 'GET';
  headers: Record<string,string> = {};
  body: string = '';
}
export class AzureCatalogRow {
  voiceId: string = '';
  locale: string = '';
  name: string = '';
  gender: string = 'unknown';
  styles: string[] = [];
}
class AzureWireVoice {
  ShortName?: string; Locale?: string; DisplayName?: string; LocalName?: string;
  VoiceType?: string; Status?: string; Gender?: string; StyleList?: string[];
}
class SisWireResult { data?: string; }
class SisWireResponse { result?: SisWireResult; error_code?: string; error_msg?: string; }

const AZURE_REGIONS: string[] = ['australiaeast','brazilsouth','canadacentral','canadaeast','centralus',
  'eastasia','eastus','eastus2','francecentral','germanywestcentral','centralindia','italynorth','japaneast','japanwest',
  'koreacentral','northcentralus','northeurope','norwayeast','qatarcentral','southafricanorth','southcentralus',
  'southeastasia','swedencentral','switzerlandnorth','switzerlandwest','uaenorth','uksouth','ukwest',
  'westcentralus','westeurope','westus','westus2','westus3'];
const REVIEWED_AZURE_HD: string[] = [
  'zh-CN-Xiaoxiao2:DragonHDFlashLatestNeural',
  'zh-CN-Xiaoxiao:DragonHDFlashLatestNeural',
  'zh-CN-Xiaochen:DragonHDFlashLatestNeural',
  'zh-CN-Xiaoyi:DragonHDFlashLatestNeural',
  'zh-CN-Xiaohan:DragonHDFlashLatestNeural',
  'zh-CN-Xiaoyou:DragonHDFlashLatestNeural',
  'zh-CN-Yunxi:DragonHDFlashLatestNeural',
  'zh-CN-Yunxia:DragonHDFlashLatestNeural',
  'zh-CN-Yunhan:DragonHDFlashLatestNeural',
  'zh-CN-Yunfan:DragonHDFlashLatestNeural',
  'zh-CN-Bo:MAI-Voice-2',
  'zh-CN-Mei:MAI-Voice-2',
  'zh-CN-Lan:MAI-Voice-2',
  'zh-CN-Wei:MAI-Voice-2',
  'zh-CN-Bo:MAI-Voice-2-Flash',
  'zh-CN-Mei:MAI-Voice-2-Flash'
];
const REVIEWED_AZURE_STANDARD: string[] = [
  'zh-CN-YunxiNeural','zh-CN-YunjianNeural','zh-CN-YunyangNeural','zh-CN-YunfengNeural','zh-CN-YunhaoNeural',
  'zh-CN-YunyeNeural','zh-CN-YunxiaNeural','zh-CN-XiaoxiaoNeural','zh-CN-XiaoyiNeural','zh-CN-XiaoshuangNeural'
];
const AZURE_CHINA_STANDARD_REGIONS: string[] = ['chinaeast2','chinanorth2','chinanorth3'];
// Microsoft HD Flash regional documentation explicitly names China North 3
// and these nine source catalogue IDs; no MAI or unlisted Yunfan is inferred.
const REVIEWED_AZURE_CHINA_HD: string[] = [
  'zh-CN-Xiaoxiao2:DragonHDFlashLatestNeural','zh-CN-Xiaoxiao:DragonHDFlashLatestNeural',
  'zh-CN-Xiaochen:DragonHDFlashLatestNeural','zh-CN-Xiaoyi:DragonHDFlashLatestNeural',
  'zh-CN-Xiaohan:DragonHDFlashLatestNeural','zh-CN-Xiaoyou:DragonHDFlashLatestNeural',
  'zh-CN-Yunxi:DragonHDFlashLatestNeural','zh-CN-Yunxia:DragonHDFlashLatestNeural','zh-CN-Yunhan:DragonHDFlashLatestNeural'
];
const SIS_REGIONS: string[] = ['cn-north-4','cn-east-3'];
const B64: string = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
function officialInvalid(): never { throw new Error('Official voice configuration or response invalid'); }
export function azureHost(region:string):string{
  if(AZURE_CHINA_STANDARD_REGIONS.includes(region))return 'https://'+region+'.tts.speech.azure.cn';
  if(!AZURE_REGIONS.includes(region))officialInvalid();
  return 'https://'+region+'.tts.speech.microsoft.com';
}
function azureVoiceId(id:string,locale:string):void{
  if(typeof id!=='string'||typeof locale!=='string'||locale.length>24||id.length>128||
     !/^[a-z]{2,3}(?:-[A-Za-z0-9]{2,8}){1,3}$/.test(locale)||
     (!/^[A-Za-z0-9-]+Neural$/.test(id)&&!REVIEWED_AZURE_HD.includes(id))||!id.startsWith(locale+'-'))officialInvalid();
}
function checkedSecret(key:string,max:number):string{
  if(typeof key!=='string'||key.length<1||key.length>max||/[\u0000-\u0020\u007f-\uFFFF]/.test(key))officialInvalid();
  return key;
}
function textSafe(text:string,max:number):void {
  if(typeof text!=='string'||!text.trim()||text.length>max||/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/.test(text))officialInvalid();
  // XML and JSON must not silently replace unpaired surrogate halves.
  for(let i=0;i<text.length;i++){
    const c=text.charCodeAt(i);if(c>=0xd800&&c<=0xdbff){const d=text.charCodeAt(++i);if(!(d>=0xdc00&&d<=0xdfff))officialInvalid();}
    else if(c>=0xdc00&&c<=0xdfff)officialInvalid();
  }
}
function xml(text:string):string{
  return text.replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;').replace(/'/g,'&apos;');
}
export function officialVoiceIdentity(route:OfficialVoiceRoute):string{
  if(route.adapter==='azure-speech-v1'){
    azureHost(route.region);azureVoiceId(route.voiceId,route.locale||'');
    if(AZURE_CHINA_STANDARD_REGIONS.includes(route.region)&&!REVIEWED_AZURE_STANDARD.includes(route.voiceId)&&!azureQualifiedVoiceInRegion(route.voiceId,route.region))officialInvalid();
    if(route.projectId!==undefined)officialInvalid();
    return JSON.stringify([route.adapter,route.region,route.voiceId,route.locale]);
  }
  if(route.adapter==='huawei-sis-v1'){
    if(!SIS_REGIONS.includes(route.region)||!(/^[a-fA-F0-9]{32}$/).test(route.projectId||'')||route.locale!==undefined||
      !/^[a-z][a-z0-9]{1,15}_[a-z0-9]{1,40}_[a-z0-9]{1,24}$/.test(route.voiceId))officialInvalid();
    return JSON.stringify([route.adapter,route.region,route.projectId,route.voiceId]);
  }
  return officialInvalid();
}
export function azureQualifiedVoice(id:string):boolean { return REVIEWED_AZURE_HD.includes(id); }
export function azureQualifiedRegion(region:string):boolean { return ['eastus','westeurope','southeastasia'].includes(region); }
/** Explicit sovereign cloud and suffix must match the reviewed region. China
 * endpoints are allowed only for explicitly reviewed region/voice pairs. */
export function azureReviewedEndpointRegion(endpoint:string):string {
  const match=/^https:\/\/([a-z0-9]+)\.tts\.speech\.(microsoft\.com|azure\.cn)\/cognitiveservices\/v1$/.exec(endpoint);
  if(!match)return '';
  const region=match[1];
  return (match[2]==='microsoft.com'?azureQualifiedRegion(region):AZURE_CHINA_STANDARD_REGIONS.includes(region))?region:'';
}
export function azureQualifiedVoiceInRegion(id:string,region:string):boolean {
  return azureQualifiedVoice(id)&&(azureQualifiedRegion(region)||(region==='chinanorth3'&&REVIEWED_AZURE_CHINA_HD.includes(id)));
}
export function azureQualifiedRoute(endpoint:string,voiceId:string,model:string):OfficialVoiceRoute {
  const region=azureReviewedEndpointRegion(endpoint);
  if(!region||!azureQualifiedVoiceInRegion(voiceId,region)||model!==voiceId.split(':')[1])officialInvalid();
  const route=new OfficialVoiceRoute();route.adapter='azure-speech-v1';route.region=region;route.voiceId=voiceId;route.locale='zh-CN';
  officialVoiceIdentity(route);return route;
}
/** HD/MAI routes use explicit per-region model qualification. Standard Neural
 * is a separate fixed, reviewed model family and carries the same owned-key
 * and explicit consent requirements, without silently replacing a legacy row. */
export function azureNativeRoute(endpoint:string,voiceId:string,model:string):OfficialVoiceRoute {
  if(model!=='standard-neural')return azureQualifiedRoute(endpoint,voiceId,model);
  const region=azureReviewedEndpointRegion(endpoint);
  if(!region||!REVIEWED_AZURE_STANDARD.includes(voiceId))officialInvalid();
  const route=new OfficialVoiceRoute();route.adapter='azure-speech-v1';route.region=region;route.voiceId=voiceId;route.locale='zh-CN';
  officialVoiceIdentity(route);return route;
}
export function azureSynthesis(route:OfficialVoiceRoute,key:string,text:string,qualifiedAuthorized:boolean=false,pcmRate?:number):OfficialVoiceRequest{
  if(route.adapter!=='azure-speech-v1')officialInvalid();officialVoiceIdentity(route);textSafe(text,4096);
  if(REVIEWED_AZURE_HD.includes(route.voiceId)&&(!qualifiedAuthorized||!azureQualifiedVoiceInRegion(route.voiceId,route.region)))officialInvalid();
  if(pcmRate!==undefined&&pcmRate!==24000&&pcmRate!==48000)officialInvalid();
  const request=new OfficialVoiceRequest();request.method='POST';request.url=azureHost(route.region)+'/cognitiveservices/v1';
  request.headers['Ocp-Apim-Subscription-Key']=checkedSecret(key,1024);
  request.headers['Content-Type']='application/ssml+xml';request.headers['Accept']=pcmRate===undefined?'audio/mpeg':'audio/pcm, application/octet-stream';
  request.headers['X-Microsoft-OutputFormat']=pcmRate===undefined?'audio-24khz-48kbitrate-mono-mp3':pcmRate===24000?'raw-24khz-16bit-mono-pcm':'raw-48khz-16bit-mono-pcm';request.headers['User-Agent']='Yueting';
  request.body='<speak xmlns="http://www.w3.org/2001/10/synthesis" version="1.0" xml:lang="'+route.locale+
    '"><voice name="'+route.voiceId+'">'+xml(text)+'</voice></speak>';
  return request;
}
/** Voice catalog is a separate authorization operation; no text in the call. */
export function azureVoiceList(region:string,key:string):OfficialVoiceRequest{
  const request=new OfficialVoiceRequest();request.url=azureHost(region)+'/cognitiveservices/voices/list';
  request.headers['Ocp-Apim-Subscription-Key']=checkedSecret(key,1024);
  request.headers['Accept']='application/json';return request;
}
function catalogLabel(value:string|undefined):string{
  if(typeof value!=='string'||!value.trim()||value.length>100||/[\u0000-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]/.test(value))return '';
  return value.trim();
}
export function parseAzureCatalog(raw:string,includeReviewedPreview:boolean=false):AzureCatalogRow[]{
  if(typeof raw!=='string'||raw.length>2097152)officialInvalid();
  let incoming:AzureWireVoice[];try{incoming=JSON.parse(raw) as AzureWireVoice[];}catch(_){return officialInvalid();}
  if(!Array.isArray(incoming)||incoming.length>10000)officialInvalid();
  const rows:AzureCatalogRow[]=[],seen:Set<string>=new Set();
  for(const candidate of incoming){
    if(!candidate||typeof candidate!=='object'||candidate.VoiceType!=='Neural'||(candidate.Status!=='GA'&&!(includeReviewedPreview&&candidate.Status==='Preview'&&REVIEWED_AZURE_HD.includes(candidate.ShortName||''))))continue;
    const id=candidate.ShortName||'',locale=candidate.Locale||'';
    try{azureVoiceId(id,locale);}catch(_){continue;}
    if(seen.has(id))continue;
    const row=new AzureCatalogRow();row.voiceId=id;row.locale=locale;
    row.name=catalogLabel(candidate.LocalName)||catalogLabel(candidate.DisplayName)||id;
    row.gender=candidate.Gender==='Male'?'male':candidate.Gender==='Female'?'female':'unknown';
    if(Array.isArray(candidate.StyleList)&&candidate.StyleList.length<=64){
      for(const item of candidate.StyleList){if(typeof item==='string'&&/^[a-z0-9-]{1,50}$/.test(item)&&!row.styles.includes(item))row.styles.push(item);}
    }
    seen.add(id);rows.push(row);
  }
  return rows;
}
export function sisSynthesis(route:OfficialVoiceRoute,iamToken:string,text:string):OfficialVoiceRequest{
  if(route.adapter!=='huawei-sis-v1')officialInvalid();officialVoiceIdentity(route);textSafe(text,500);
  const request=new OfficialVoiceRequest();request.method='POST';
  request.url='https://sis-ext.'+route.region+'.myhuaweicloud.com/v1/'+route.projectId+'/tts';
  request.headers['X-Auth-Token']=checkedSecret(iamToken,16384);
  request.headers['Content-Type']='application/json';request.headers['Accept']='application/json';
  request.body=JSON.stringify({text:text,config:{audio_format:'mp3',sample_rate:'16000',property:route.voiceId,speed:0,pitch:0,volume:50}});
  return request;
}
/** Decode exactly the response shape of RunTts. Never return provider error
 * text or trace identifiers; enforce binary limit before allocation. */
export function parseSisAudio(raw:string,validateAudio:(bytes:Uint8Array,headers:Record<string,string>)=>void):Uint8Array{
  if(typeof raw!=='string'||raw.length>7000000)officialInvalid();
  let parsed:SisWireResponse;try{parsed=JSON.parse(raw) as SisWireResponse;}catch(_){return officialInvalid();}
  if(!parsed||parsed.error_code!==undefined||parsed.error_msg!==undefined||!parsed.result)officialInvalid();
  const value=parsed.result.data;
  if(typeof value!=='string'||value.length<16||value.length>6990508||value.length%4!==0||
      !/^[A-Za-z0-9+/]+={0,2}$/.test(value))officialInvalid();
  const pad=value.endsWith('==')?2:value.endsWith('=')?1:0;
  const length=value.length/4*3-pad;if(length>5242880)officialInvalid();
  const bytes=new Uint8Array(length);let at=0;
  for(let i=0;i<value.length;i+=4){
    const a=B64.indexOf(value[i]),b=B64.indexOf(value[i+1]);
    const c=value[i+2]==='='?0:B64.indexOf(value[i+2]),d=value[i+3]==='='?0:B64.indexOf(value[i+3]);
    if(a<0||b<0||c<0||d<0)officialInvalid();
    if(i===value.length-4&&((pad===2&&(b&15)!==0)||(pad===1&&(c&3)!==0)))officialInvalid();
    bytes[at++]=(a<<2)|(b>>4);if(at<length)bytes[at++]=(b<<4)|(c>>2);if(at<length)bytes[at++]=(c<<6)|d;
  }
  validateAudio(bytes,{'Content-Type':'audio/mpeg'});return bytes;
}

/** Official synchronous short-text REST. The historical consumer/HTTP
 * endpoints are never substituted or used. The fixed model is an adapter
 * identifier and the exact voice ID chooses the vendor's tier. */
export const BAIDU_SYNC_ENDPOINT='https://aip.baidubce.com/rest/2.0/speech/publiccloudspeech/v1/tts';
const REVIEWED_BAIDU_SYNC_VOICES:string[]=['0','1','3','4','106','4100','4106'];
export function baiduSyncIdentity(endpoint:string,model:string,voiceId:string):string {
  if(endpoint!==BAIDU_SYNC_ENDPOINT||model!=='baidu-sync'||!REVIEWED_BAIDU_SYNC_VOICES.includes(voiceId))officialInvalid();
  return JSON.stringify(['baidu-sync-speech-v1',endpoint,model,voiceId]);
}
export function baiduSyncSynthesis(endpoint:string,model:string,voiceId:string,key:string,text:string):OfficialVoiceRequest{
  baiduSyncIdentity(endpoint,model,voiceId);
  // Official cap <1024 GBK bytes; 500 UTF-16 code units is conservative for
  // representable text. Do not split, retry or alter pronunciation automatically.
  textSafe(text,500);
  const request=new OfficialVoiceRequest();request.method='POST';request.url=BAIDU_SYNC_ENDPOINT;
  request.headers['Authorization']='Bearer '+checkedSecret(key,1024);
  request.headers['Content-Type']='application/json';request.headers['Accept']='audio/mp3';
  request.body=JSON.stringify({text:text,voice:voiceId,lang:'zh',format:'mp3',sample_rate:16000,speed:1,pitch:0,volume:1});
  return request;
}

/** Official short-text Access Token contract, distinct from the API Key JSON adapter.
 * A random local import UUID is used as an app-scoped pseudonym for this single
 * reviewed voice route. Never read MAC, IMEI, old cuid or account identity. */
export const BAIDU_SHORT_ENDPOINT='https://tsn.baidu.com/text2audio';
export function baiduShortIdentity(endpoint:string,model:string,voiceId:string):string {
  if(endpoint!==BAIDU_SHORT_ENDPOINT||model!=='baidu-short'||!['0','1','3','4','106','4100','4106'].includes(voiceId))officialInvalid();
  return JSON.stringify(['baidu-short-speech-v1',endpoint,model,voiceId]);
}
export function baiduShortSynthesis(endpoint:string,model:string,voiceId:string,token:string,text:string,localId:string):OfficialVoiceRequest {
  baiduShortIdentity(endpoint,model,voiceId);
  if(!/^custom:[a-f0-9-]{36}$/i.test(localId))officialInvalid();
  // Up to 500 BMP UTF-16 units, hence <=1000 GBK bytes when representable.
  // GBK cannot represent supplementary-plane characters. Never drop them.
  if(/[\ud800-\udfff]/.test(text))throw new Error('百度短文本不支持此扩展字符（GBK），未发送文本');
  textSafe(text,500);
  const request=new OfficialVoiceRequest();request.method='POST';request.url=BAIDU_SHORT_ENDPOINT;
  request.headers['Content-Type']='application/x-www-form-urlencoded';request.headers['Accept']='audio/mp3';
  // The official short-text documentation recommends double URL-encoding tex.
  // The Access Token is opaque, encoded once into POST body; never URL/header.
  const encodedText=encodeURIComponent(encodeURIComponent(text));
  const secret=encodeURIComponent(checkedSecret(token,1024));
  request.body='tex='+encodedText+'&tok='+secret+'&cuid='+encodeURIComponent('yueting-'+localId.slice(7))+
    '&ctp=1&lan=zh&per='+voiceId+'&spd=5&pit=5&vol=5&aue=3';
  return request;
}
