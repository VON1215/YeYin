import { http, connection } from '@kit.NetworkKit';
import { deviceInfo } from '@kit.BasicServicesKit';
import { Voice, AudioResult } from '../model/Listening';
import { RemoteSpeechConsent } from './RemoteSpeechConsent';
import { HttpVoiceConsent } from './HttpVoiceConsent';
import { CustomVoiceImport } from './CustomVoiceImport';
import { legacyAudioFormat } from './LegacyVoiceConfig';
import { voiceResponseDiagnostic, voiceResponseMessage, permanentVoiceResponseFailure } from './VoiceResponseDiagnostic';
import { parseHttpVoiceTarget, pinHttpVoiceRequest, validateHttpVoiceContentType, PinnedHttpVoiceRequest } from './HttpVoiceRuntimePolicy';

/** API26 offers explicit cookie disabling, API23 supports IPv4-only DNS and
 * maxRedirects=0. Never fall back to an ordinary unpinned domain HTTP request.
 * https://developer.huawei.com/consumer/cn/doc/harmonyos-references/js-apis-http/
 * https://developer.huawei.com/consumer/cn/doc/harmonyos-references/js-apis-net-connection/ */
export function httpVoiceTransportSupported():boolean { return deviceInfo.sdkApiVersion>=26; }
export async function requireHttpVoiceConsent(voice:Voice):Promise<string>{
  if(!httpVoiceTransportSupported())throw new Error('当前系统不支持安全限制 HTTP 音色连接，请使用 HTTPS');
  parseHttpVoiceTarget(voice.endpoint);
  // The global networking switch remains mandatory. A
  // separate HTTP source grant never turns on any unrelated network service.
  await RemoteSpeechConsent.requireNetworkEnabled();
  return await HttpVoiceConsent.require(voice);
}

export async function requestHttpVoice(voice:Voice,text:string,stillValid:()=>boolean,clients:Set<http.HttpRequest>,disableFailure:(valid:()=>boolean)=>Promise<boolean>=async ():Promise<boolean>=>false):Promise<AudioResult>{
  const globalGeneration=RemoteSpeechConsent.generation();
  const grantGeneration=HttpVoiceConsent.generation();
  const valid=():boolean=>stillValid()&&RemoteSpeechConsent.current(globalGeneration)&&HttpVoiceConsent.currentGeneration(grantGeneration);
  if(!stillValid())throw new Error('Speech request cancelled');
  const proof=await requireHttpVoiceConsent(voice);
  const current=async():Promise<boolean>=>valid()&&await HttpVoiceConsent.current(voice,proof)&&valid();
  if(!await current())throw new Error('Speech request cancelled');
  const target=parseHttpVoiceTarget(voice.endpoint);
  const request=await CustomVoiceImport.buildHttpRequest(voice,text,proof);
  if(!await current())throw new Error('Speech request cancelled');
  // Fetch only A records. The pin function rejects ALL returned non-public/
  // malformed addresses rather than selecting a public one from a mixed answer.
  let answers: connection.NetAddress[];
  try{answers=await connection.getAddressesByNameWithOptions(target.host,{family:connection.FamilyType.FAMILY_TYPE_IPV4});}
  catch(_){console.warn('JYVOICE_HTTP stage=dns');throw new Error('HTTP 音色服务器无法安全解析');}
  let pinned: PinnedHttpVoiceRequest;
  try{pinned=pinHttpVoiceRequest(target,request,answers);}
  catch(_){console.warn('JYVOICE_HTTP stage=pin');throw new Error('HTTP 音色地址未通过安全检查');}
  if(!await current())throw new Error('Speech request cancelled');
  const client=http.createHttp();clients.add(client);
  let destroyed=false;
  const destroy=():void=>{if(!destroyed){destroyed=true;clients.delete(client);try{client.destroy();}catch(_){}}};
  let unsubscribeGrant:()=>void=():void=>{};
  let unsubscribeGlobal:()=>void=():void=>{};
  let responseStatus=0;
  let responseDiagnostic='';
  let stage='request';
  try{
    unsubscribeGrant=HttpVoiceConsent.subscribeChanged(destroy);
    unsubscribeGlobal=RemoteSpeechConsent.subscribeNetworkDisabled(destroy);
    // No awaited operation between the final generation check and request.
    if(!valid()||destroyed)throw new Error('Speech request cancelled');
    client.enableAutoCookie(false);
    const response=await client.request(pinned.url,{
      method:http.RequestMethod.GET,header:pinned.headers,
      expectDataType:http.HttpDataType.ARRAY_BUFFER,usingProtocol:http.HttpProtocol.HTTP1_1,
      usingProxy:false,usingCache:false,connectTimeout:12000,readTimeout:45000,
      maxLimit:5242880,maxRedirects:0
    });
    if(destroyed||!await current())throw new Error('Speech request cancelled');
    responseStatus=response.responseCode;stage='response';
    responseDiagnostic=voiceResponseDiagnostic(responseStatus,response.result);
    console.info('JYVOICE_HTTP stage=response '+responseDiagnostic);
    if(response.responseCode!==200||!(response.result instanceof ArrayBuffer))throw new Error('HTTP 音色服务没有返回成功音频');
    stage='signature';
    const result=new AudioResult();result.bytes=new Uint8Array(response.result);result.outputFormat=legacyAudioFormat(result.bytes,request.expectedFormat);
    stage='content-type';
    const headers=response.header===undefined?undefined:JSON.parse(JSON.stringify(response.header)) as Record<string,string|string[]>;
    validateHttpVoiceContentType(headers,result.outputFormat);
    return result;
  }catch(_){
    if(!valid()||destroyed)throw new Error('Speech request cancelled');
    console.warn('JYVOICE_HTTP stage='+stage+' failure');
    if(permanentVoiceResponseFailure(responseStatus,responseDiagnostic,target.host)&&await disableFailure(valid))throw new Error('音色服务异常，已自动停用');
    throw new Error(stage==='request'?'第三方 HTTP 音色网络请求失败':voiceResponseMessage(responseStatus,responseDiagnostic,target.host));
  }
  finally{unsubscribeGrant();unsubscribeGlobal();destroy();}
}
