import { pluginHttpsHost } from './PluginLoginContract';

export type PluginNetworkMatch = 'fixed'|'dynamic'|'none';
/** Uses the same strict HTTPS/default-443 authority parser as the host bridge.
 * Paths, query, credentials and wildcard expressions are never consent origins. */
export function pluginRequestOrigin(url:string):string {
  try { return 'https://'+pluginHttpsHost(url); } catch (_) { return ''; }
}
function declaredHost(domain:string):string {
  if(typeof domain!=='string'||!domain||domain.includes('/')||domain.includes('*')||domain.includes('@')||domain.includes('?')||domain.includes('#')) { return ''; }
  try{return pluginHttpsHost('https://'+domain);}catch(_){return '';}
}
export function pluginNetworkMatch(domains:string[],origin:string):PluginNetworkMatch {
  if(!origin||pluginRequestOrigin(origin)!==origin){return 'none';}
  const host=origin.substring(8);let dynamic=false;
  for(const domain of domains){
    if(typeof domain!=='string'){continue;}
    if(domain.startsWith('*.')){
      const suffix=declaredHost(domain.substring(2));
      if(suffix&&suffix.includes('.')&&host.endsWith('.'+suffix)&&host.length>suffix.length+1){dynamic=true;}
    }else if(declaredHost(domain)===host){return 'fixed';}
  }
  return dynamic?'dynamic':'none';
}
export function pluginFixedConsentOrigins(domains:string[]):string[] {
  const out:string[]=[];
  for(const domain of domains){const host=declaredHost(domain);if(host&&!out.includes('https://'+host)){out.push('https://'+host);}}
  return out;
}
/** Direct evidence from approved Shengqiao v1.1.94 source: Edge voice IDs route
 * through dev.microsofttranslator.com token endpoint; synthesis region is
 * discovered at runtime, never inferred from wildcard or granted wholesale. */
export function pluginVoiceFixedOrigins(id:string,version:string,voiceId:string,domains:string[]):string[] {
  const fixed=pluginFixedConsentOrigins(domains);
  if(id==='io.shengqiao.tts'&&version==='1.1.94'&&voiceId.startsWith('edge:')&&fixed.includes('https://dev.microsofttranslator.com')){
    return ['https://dev.microsofttranslator.com'];
  }
  return fixed;
}
export function pluginKnownEdgeRoute(id:string,version:string,voiceId:string):boolean {
  return id==='io.shengqiao.tts'&&version==='1.1.94'&&voiceId.startsWith('edge:');
}
/** Verified local package's token bootstrap uses a fixed path/query with a
 * literal empty JSON body. Never send sentence data to this bootstrap route.
 * Actual SSML synthesis is allowed only at the discovered Microsoft region,
 * with its separately approved exact bound HTTPS origin. */
export function pluginEdgeRequestAllowed(url:string,method:string,body:string|undefined,bodyBase64:string|undefined):boolean {
  if(method!=='POST'){return false;}
  const origin=pluginRequestOrigin(url);
  if(origin==='https://dev.microsofttranslator.com'){
    return /^https:\/\/dev\.microsofttranslator\.com(?::443)?\/apps\/endpoint\?api-version=1\.0$/i.test(url)&&body==='{}'&&!bodyBase64;
  }
  return /^https:\/\/[a-z0-9.-]+\.tts\.speech\.microsoft\.com(?::443)?\/cognitiveservices\/v1$/i.test(url)&&
    !!origin&&pluginNetworkMatch(['*.tts.speech.microsoft.com'],origin)==='dynamic';
}
/** The only sample allowed without a private-text grant. No caller-provided
 * text or provider payload may replace it. */
export const TRUSTED_EDGE_SAMPLE_DIGEST:string='0482335d7bf855df3c855837202ba5502937cdae737e5580f558c5511d943570';
export const VOICE_PREVIEW_SAMPLE:string='清晨的风轻轻吹过，书页缓缓翻动。你好，欢迎使用阅听。';
// The reviewed 1.1.94 package uses these exact qualified SSML voice names.
// Colon is legitimate for the model-qualified voices, not a general extension
// to the SSML grammar; bind each qualified name back to its selected voice ID.
const EDGE_SAMPLE_QUALIFIED_NAMES: Record<string,string> = {
  'edge:e_xx2':'zh-CN-Xiaoxiao2:DragonHDFlashLatestNeural',
  'edge:e_xx':'zh-CN-Xiaoxiao:DragonHDFlashLatestNeural',
  'edge:e_xc':'zh-CN-Xiaochen:DragonHDFlashLatestNeural',
  'edge:e_xy':'zh-CN-Xiaoyi:DragonHDFlashLatestNeural',
  'edge:e_xh':'zh-CN-Xiaohan:DragonHDFlashLatestNeural',
  'edge:e_you':'zh-CN-Xiaoyou:DragonHDFlashLatestNeural',
  'edge:e_yx':'zh-CN-Yunxi:DragonHDFlashLatestNeural',
  'edge:e_yxia':'zh-CN-Yunxia:DragonHDFlashLatestNeural',
  'edge:e_yh':'zh-CN-Yunhan:DragonHDFlashLatestNeural',
  'edge:e_yf':'zh-CN-Yunfan:DragonHDFlashLatestNeural',
  'edge:e_mai_bo':'zh-CN-Bo:MAI-Voice-2',
  'edge:e_mai_mei':'zh-CN-Mei:MAI-Voice-2',
  'edge:e_mai_lan':'zh-CN-Lan:MAI-Voice-2',
  'edge:e_mai_wei':'zh-CN-Wei:MAI-Voice-2',
  'edge:e_mai_bo_f':'zh-CN-Bo:MAI-Voice-2-Flash',
  'edge:e_mai_mei_f':'zh-CN-Mei:MAI-Voice-2-Flash'
};
export function pluginEdgeSampleRequestAllowed(url:string,method:string,body:string|undefined,bodyBase64:string|undefined,reviewedVoiceId:string=''):boolean {
  if(!pluginEdgeRequestAllowed(url,method,body,bodyBase64)||bodyBase64){return false;}
  if(pluginRequestOrigin(url)==='https://dev.microsofttranslator.com'){return body==='{}';}
  if(!/^https:\/\/[a-z0-9-]+\.tts\.speech\.microsoft\.com(?::443)?\/cognitiveservices\/v1$/i.test(url)||!body){return false;}
  const match=/^<speak xmlns="http:\/\/www\.w3\.org\/2001\/10\/synthesis" xmlns:mstts="http:\/\/www\.w3\.org\/2001\/mstts" version="1\.0" xml:lang="zh-CN"><voice name="([a-zA-Z0-9-]+(?::[a-zA-Z0-9-]+)?)" parameters="enhancePronunciation=true;temperature=[0-9]+(?:\.[0-9]+)?">([\s\S]*)<\/voice><\/speak>$/.exec(body);
  if(!match){return false;}
  const name=match[1];
  if(name.includes(':')&&EDGE_SAMPLE_QUALIFIED_NAMES[reviewedVoiceId]!==name){return false;}
  let inner=match[2];
  const style=/^<mstts:express-as style="[a-zA-Z0-9-]+">([\s\S]*)<\/mstts:express-as>$/.exec(inner);
  if(style){inner=style[1];}
  const rate=/^<prosody rate="[+-]?[0-9]{1,3}%">([\s\S]*)<\/prosody>$/.exec(inner);
  if(rate){inner=rate[1];}
  return inner===VOICE_PREVIEW_SAMPLE;
}
/** Exact reviewed header names, no caller-chosen headers/redirect controls.
 * The bearer is obtained from fresh token bootstrap, not persisted plugin KV. */
export function pluginEdgeSampleHeadersAllowed(url:string,headers:Record<string,string>):boolean {
  const keys=Object.keys(headers);
  if(pluginRequestOrigin(url)==='https://dev.microsofttranslator.com'){
    return keys.length===8&&headers['Accept-Language']==='zh-Hans'&&headers['X-ClientVersion']==='4.0.530a 5fe1dc6c'&&
      /^[a-f0-9]{16}$/i.test(headers['X-UserId']||'')&&headers['X-HomeGeographicRegion']==='zh-Hans-CN'&&
      /^[a-f0-9]{32}$/i.test(headers['X-ClientTraceId']||'')&&/^MSTranslatorAndroidApp::[A-Za-z0-9+/]{43}=::[A-Za-z0-9,: ]{20,40}GMT::[a-f0-9]{32}$/i.test(headers['X-MT-Signature']||'')&&
      headers['User-Agent']==='okhttp/4.5.0'&&headers['Content-Type']==='application/json; charset=utf-8';
  }
  return keys.length===4&&/^Bearer [A-Za-z0-9._~+\/=-]{20,8192}$/.test(headers['Authorization']||'')&&
    headers['Content-Type']==='application/ssml+xml'&&headers['User-Agent']==='okhttp/4.5.0'&&
    (headers['X-Microsoft-OutputFormat']==='audio-48khz-192kbitrate-mono-mp3'||headers['X-Microsoft-OutputFormat']==='raw-24khz-16bit-mono-pcm');
}
export const PLUGIN_ROUTE_PERMISSION_MESSAGE:string='此音色发现新的服务地址，请在设置中查看并勾选允许联网功能后重试。';
export const PLUGIN_FIXED_PERMISSION_MESSAGE:string='此音色尚未授权，请在设置中查看并勾选允许联网功能后重试。';
export const PLUGIN_INVALID_ROUTE_MESSAGE:string='插件音色的服务地址不安全或未声明，请更换音色。';
export const PLUGIN_UNSUPPORTED_NETWORK_MESSAGE:string='当前系统不支持安全远程朗读，请使用系统离线或本地音色。';
export function pluginPermissionFailure(message:string):boolean {
  return message===PLUGIN_ROUTE_PERMISSION_MESSAGE||message===PLUGIN_FIXED_PERMISSION_MESSAGE||message===PLUGIN_INVALID_ROUTE_MESSAGE||message===PLUGIN_UNSUPPORTED_NETWORK_MESSAGE||/允许联网功能|联网功能已关闭或授权已变更/.test(message);
}
