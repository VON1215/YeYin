import { azureNativeRoute, azureSynthesis, officialVoiceIdentity, azureReviewedEndpointRegion, azureHost, baiduSyncIdentity, baiduSyncSynthesis, BAIDU_SYNC_ENDPOINT, baiduShortIdentity, baiduShortSynthesis, BAIDU_SHORT_ENDPOINT } from './OfficialVoiceAdapters';
import { Voice } from '../model/Voice';
import { util } from '@kit.ArkTS';
import { applyDeclaredVoiceMetadata } from './VoiceManagement';

export const NATIVE_VOICE_FORMAT = 'yueting.native-voices';
export const NATIVE_OPENAI_ADAPTER = 'openai-speech-v1';
export const NATIVE_AZURE_ADAPTER = 'azure-speech-v1';
export const NATIVE_BAIDU_ADAPTER = 'baidu-sync-speech-v1';
export const NATIVE_BAIDU_SHORT_ADAPTER = 'baidu-short-speech-v1';
export const NATIVE_JSON_WAV_ADAPTER = 'json-tts-base64-wav-v1';
export const NATIVE_MULTIPART_PCM_ADAPTER = 'json-tts-multipart-pcm-v1';
export const NATIVE_VOICE_KEY_REQUIRED = '此原生音色需要在音色设置中填写服务密钥';
export class NativeVoiceInput {
  adapter?: string; authentication?: string; name?: string; endpoint?: string; model?: string; voiceId?: string;
  gender?: string; ages?: string[]; description?: string; responseFormat?: string; sampleRate?: number; channels?: number; enabled?: boolean;
}
class NativeVoiceEnvelope { format?: string; version?: number; voices?: NativeVoiceInput[]; }
export class NativeVoiceRequest { url: string = ''; body: string = ''; headers: Record<string, string> = {}; }
function exactKeys(value: Object,allowed: string[]): boolean { return Object.keys(value).every((key: string): boolean=>allowed.includes(key)); }
function invalid(): never { throw new Error('原生音色配置无效或不支持此协议版本'); }
export function nativeVoiceItems(value: Object): NativeVoiceInput[] {
  const doc = value as NativeVoiceEnvelope;
  if (!doc || Array.isArray(doc) || typeof doc !== 'object' || !exactKeys(doc,['format','version','voices']) ||
    doc.format !== NATIVE_VOICE_FORMAT || doc.version !== 1 || !Array.isArray(doc.voices) || doc.voices.length<1 || doc.voices.length>100) { invalid(); }
  return doc.voices;
}
function boundedText(value: string | undefined,limit: number,required: boolean=false): string {
  if (value===undefined&&!required) { return ''; }
  if (typeof value!=='string'||!value.trim()&&required||value.length>limit||/[\u0000-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]/.test(value)) { invalid(); }
  return value.trim();
}
export function canonicalNativeVoiceEndpoint(value: string,jsonWav:boolean=false): string {
  const match=/^https:\/\/([a-z0-9.-]{3,253})(?::443)?(\/[A-Za-z0-9._~/-]{1,512})$/i.exec(value);
  if(!match)invalid();
  const host=match[1].toLowerCase(), path=match[2], labels=host.split('.');
  if(labels.length<2||labels.some((label: string): boolean=>!(/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/).test(label))||
    !/^[a-z][a-z0-9-]{1,62}$/.test(labels[labels.length-1])||/(?:^|\.)(?:localhost|local|internal|lan|home|test|invalid|onion|arpa)$/.test(host)||
    (jsonWav?!path.endsWith('/tts/synthesize/'):!path.endsWith('/audio/speech'))||path.includes('//')||path.split('/').some((part: string): boolean=>part==='.'||part==='..'||
      /(?:^|[-_.])(?:secret|apikey|token|authorization|cookie|password|credential|session|key)(?:$|[-_.])/i.test(part)||
      (/^[a-z0-9]{24,}$/i.test(part)&&/[0-9]/.test(part)&&/[a-z]/i.test(part))))invalid();
  return 'https://'+host+path;
}
function identifier(value: string | undefined): string {
  const id=boundedText(value,128,true);if(!/^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$/.test(id))invalid();return id;
}
/** OpenAI-compatible model IDs are values in the JSON body, not URLs.
 * Support one provider namespace (e.g. organization/model) without widening
 * voice identifiers, endpoint paths, authentication or other adapters. */
function openAiModelIdentifier(value: string | undefined): string {
  const id=boundedText(value,128,true);
  if(!/^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$/.test(id)&&
      !/^[A-Za-z0-9][A-Za-z0-9._-]*\/[A-Za-z0-9][A-Za-z0-9._:-]*$/.test(id))invalid();
  return id;
}
/** Only the exact first-party speech API (or its base URL) has a known
 * mandatory credential; similarly named hosts and compatible proxies do not. */
export function isOfficialOpenAiSpeechVoice(voice:Voice):boolean {
  return voice.provider==='openai'&&typeof voice.endpoint==='string'&&/^https:\/\/api\.openai\.com(?::443)?(?:\/v1)?(?:\/audio\/speech)?\/?$/i.test(voice.endpoint.trim().replace(/\/+$/,''));
}
export function requiresOfficialVoiceCredential(voice:Voice):boolean {
  return voice.nativeAdapter===NATIVE_AZURE_ADAPTER||voice.nativeAdapter===NATIVE_BAIDU_ADAPTER||voice.nativeAdapter===NATIVE_BAIDU_SHORT_ADAPTER||isOfficialOpenAiSpeechVoice(voice);
}
export function hasNativeVoiceMarker(voice: Voice): boolean { return voice.nativeAdapter!==undefined||voice.nativeAuthentication!==undefined; }
function jsonAudioAdapter(adapter:string|undefined):boolean{
  return adapter===NATIVE_JSON_WAV_ADAPTER||adapter===NATIVE_MULTIPART_PCM_ADAPTER;
}
/** No implicit sample rate or channel inference for a raw byte stream. Legacy
 * and Azure MP3 declarations remain absent so their prior route IDs stay exact. */
function nativeResponseContract(voice:Voice):string {
  if(!jsonAudioAdapter(voice.nativeAdapter)&&voice.nativeResponseFormat===undefined&&voice.nativeSampleRate===undefined&&voice.nativeChannels===undefined)return 'mp3';
  if(voice.nativeAdapter===NATIVE_MULTIPART_PCM_ADAPTER){
    if(voice.nativeResponseFormat!=='multipart-pcm16le'||voice.nativeSampleRate!==16000||voice.nativeChannels!==1)invalid();
    return 'multipart-pcm16le';
  }
  if(voice.nativeAdapter===NATIVE_AZURE_ADAPTER){
    // Azure documents these raw mono PCM formats; they are opt-in, not a
    // new interpretation of the existing MP3 route or implicit audio shape.
    if(voice.nativeResponseFormat!=='pcm16le'||![24000,48000].includes(voice.nativeSampleRate||0)||voice.nativeChannels!==1)invalid();
    return 'pcm16le';
  }
  if((voice.nativeAdapter===NATIVE_JSON_WAV_ADAPTER?voice.nativeResponseFormat!=='base64-wav':voice.nativeAdapter!==NATIVE_OPENAI_ADAPTER||!['pcm16le','wav'].includes(voice.nativeResponseFormat||''))||
    typeof voice.nativeSampleRate!=='number'||![8000,12000,16000,22050,24000,32000,44100,48000].includes(voice.nativeSampleRate)||
    typeof voice.nativeChannels!=='number'||![1,2].includes(voice.nativeChannels))invalid();
  return voice.nativeResponseFormat!;
}
export function nativeVoiceIdentity(voice: Voice): string {
  if(isOfficialOpenAiSpeechVoice(voice)&&(voice.nativeAdapter!==NATIVE_OPENAI_ADAPTER||voice.nativeAuthentication!=='bearer-key')){invalid();}
  const response=nativeResponseContract(voice);
  if(voice.provider==='openai'&&voice.nativeAdapter===NATIVE_AZURE_ADAPTER){
    if(voice.nativeAuthentication!=='azure-resource-key')invalid();
    const route=azureNativeRoute(voice.endpoint,voice.voiceId,voice.model);
    const identity=[NATIVE_AZURE_ADAPTER,voice.nativeAuthentication,voice.endpoint,officialVoiceIdentity(route)];
    if(response!=='mp3')identity.push(response,String(voice.nativeSampleRate),String(voice.nativeChannels));
    return JSON.stringify(identity);
  }
  if(voice.provider==='openai'&&voice.nativeAdapter===NATIVE_BAIDU_SHORT_ADAPTER){
    if(voice.nativeAuthentication!=='baidu-access-token')invalid();
    return JSON.stringify([NATIVE_BAIDU_SHORT_ADAPTER,voice.nativeAuthentication,baiduShortIdentity(voice.endpoint,voice.model,voice.voiceId)]);
  }
  if(voice.provider==='openai'&&voice.nativeAdapter===NATIVE_BAIDU_ADAPTER){
    if(voice.nativeAuthentication!=='baidu-api-key')invalid();
    return JSON.stringify([NATIVE_BAIDU_ADAPTER,voice.nativeAuthentication,baiduSyncIdentity(voice.endpoint,voice.model,voice.voiceId)]);
  }
  if (voice.provider!=='openai'||(voice.nativeAdapter!==NATIVE_OPENAI_ADAPTER&&!jsonAudioAdapter(voice.nativeAdapter))||
      (voice.nativeAuthentication!=='none'&&voice.nativeAuthentication!=='bearer-key')||
      canonicalNativeVoiceEndpoint(voice.endpoint,jsonAudioAdapter(voice.nativeAdapter))!==voice.endpoint||(jsonAudioAdapter(voice.nativeAdapter)?voice.model!=='json-tts':openAiModelIdentifier(voice.model)!==voice.model)||identifier(voice.voiceId)!==voice.voiceId) { invalid(); }
  // Identity includes immutable route and auth policy; never key or utterance.
  const identity=[voice.nativeAdapter,voice.nativeAuthentication,voice.endpoint,voice.model,voice.voiceId];
  if(response!=='mp3')identity.push(response,String(voice.nativeSampleRate),String(voice.nativeChannels));
  return JSON.stringify(identity);
}
export function parseNativeVoice(input: NativeVoiceInput): Voice {
  if(!input||typeof input!=='object'||Array.isArray(input)||!exactKeys(input,
    ['adapter','authentication','name','endpoint','model','voiceId','gender','ages','description','responseFormat','sampleRate','channels','enabled']))invalid();
  if(input.enabled!==undefined&&typeof input.enabled!=='boolean')invalid();
  if(input.adapter!==NATIVE_OPENAI_ADAPTER&&input.adapter!==NATIVE_AZURE_ADAPTER&&input.adapter!==NATIVE_BAIDU_ADAPTER&&input.adapter!==NATIVE_BAIDU_SHORT_ADAPTER&&!jsonAudioAdapter(input.adapter))invalid();
  if((input.adapter===NATIVE_OPENAI_ADAPTER||jsonAudioAdapter(input.adapter))&&!['none','bearer-key'].includes(input.authentication||''))invalid();
  if(input.adapter===NATIVE_AZURE_ADAPTER&&input.authentication!=='azure-resource-key')invalid();
  if(input.adapter===NATIVE_BAIDU_ADAPTER&&input.authentication!=='baidu-api-key')invalid();
  if(input.adapter===NATIVE_BAIDU_SHORT_ADAPTER&&(input.authentication!=='baidu-access-token'||typeof input.voiceId!=='string'||input.voiceId!==input.voiceId.trim()))invalid();
  const out=new Voice();out.name=boundedText(input.name,80,true);out.provider='openai';out.group='自定义';
  out.nativeAdapter=input.adapter;out.nativeAuthentication=input.authentication;out.nativeResponseFormat=input.responseFormat;out.nativeSampleRate=input.sampleRate;out.nativeChannels=input.channels;
  const endpoint=boundedText(input.endpoint,800,true);
  out.endpoint=(input.adapter===NATIVE_AZURE_ADAPTER||input.adapter===NATIVE_BAIDU_ADAPTER||input.adapter===NATIVE_BAIDU_SHORT_ADAPTER)?endpoint:canonicalNativeVoiceEndpoint(endpoint,jsonAudioAdapter(input.adapter));out.model=input.adapter===NATIVE_OPENAI_ADAPTER?openAiModelIdentifier(input.model):identifier(input.model);out.voiceId=identifier(input.voiceId);
  if(input.gender!==undefined&&!['男','女','未知'].includes(input.gender))invalid();
  if(input.ages!==undefined&&(!Array.isArray(input.ages)||input.ages.length>5||input.ages.some((age: string): boolean=>!['儿童','少年','青年','中年','老年'].includes(age))))invalid();
  const description=boundedText(input.description,160);
  applyDeclaredVoiceMetadata(out,input.gender,input.ages,input.description===undefined?undefined:description,undefined);
  // An explicit empty optional description/ages intentionally means unknown,
  // not permission to invent traits from a label.
  const declared=out.metadataDeclared||[];
  if(input.ages!==undefined&&!declared.includes('ages'))declared.push('ages');
  if(input.description!==undefined&&!declared.includes('description'))declared.push('description');
  if(declared.length)out.metadataDeclared=declared;
  // Key-dependent voices do not enter automatic assignment until a user has
  // configured their own credential and explicitly enables the imported row.
  // A validated anonymous audio contract is a normal enabled row unless the
  // source explicitly disables it. Network consent is still independent.
  out.enabled=input.authentication==='none'&&input.enabled!==false;
  nativeVoiceIdentity(out);return out;
}
export function validateNativeVoiceCredential(voice: Voice,key: string,requirePresent: boolean): string {
  // The old direct OpenAI shape has no adapter marker, but this exact official route still needs a bearer key.
  if(!hasNativeVoiceMarker(voice)&&isOfficialOpenAiSpeechVoice(voice)){
    const token=key.trim();if(token.length>1024||/[\u0000-\u0020\u007f-\uFFFF]/.test(token))invalid();
    if(requirePresent&&!token){throw new Error('OpenAI 需要 API Key，请先在音色设置中填写');}return token;
  }
  nativeVoiceIdentity(voice);
  const token=key.trim();
  if(token.length>1024||/[\u0000-\u0020\u007f-\uFFFF]/.test(token))invalid();
  if(voice.nativeAuthentication==='none'&&token)throw new Error('此原生音色不使用密钥，请清空密钥');
  if((voice.nativeAuthentication==='bearer-key'||voice.nativeAuthentication==='azure-resource-key'||voice.nativeAuthentication==='baidu-api-key'||voice.nativeAuthentication==='baidu-access-token')&&requirePresent&&!token)throw new Error(NATIVE_VOICE_KEY_REQUIRED);
  return token;
}
export function buildNativeVoiceRequest(voice: Voice,key: string,text: string): NativeVoiceRequest {
  const token=validateNativeVoiceCredential(voice,key,true);
  if(!text.trim()||text.length>4096)throw new Error('原生音色朗读文字长度无效');
  const req=new NativeVoiceRequest();req.url=voice.endpoint;
  if(voice.nativeAdapter===NATIVE_AZURE_ADAPTER){
    // Called by Speech only after exact persisted route consent + verified
    // AccountKit lease and own locally-entered Azure resource key.
    const route=azureNativeRoute(voice.endpoint,voice.voiceId,voice.model);
    const request=azureSynthesis(route,token,text,true,nativeResponseContract(voice)==='pcm16le'?voice.nativeSampleRate:undefined);
    req.url=request.url;req.headers=request.headers;req.body=request.body;return req;
  }
  if(voice.nativeAdapter===NATIVE_BAIDU_SHORT_ADAPTER){
    if(text.length>500)throw new Error('百度短文本朗读文字过长，未发送');
    const request=baiduShortSynthesis(voice.endpoint,voice.model,voice.voiceId,token,text,voice.id);
    req.url=request.url;req.headers=request.headers;req.body=request.body;return req;
  }
  if(voice.nativeAdapter===NATIVE_BAIDU_ADAPTER){
    if(text.length>500)throw new Error('原生音色朗读文字长度无效');
    const request=baiduSyncSynthesis(voice.endpoint,voice.model,voice.voiceId,token,text);
    req.url=request.url;req.headers=request.headers;req.body=request.body;return req;
  }
  const response=nativeResponseContract(voice);
  if(jsonAudioAdapter(voice.nativeAdapter)){
    if(text.length>500)throw new Error('原生音色朗读文字长度无效');
    req.headers['Content-Type']='application/json';req.headers['Accept']=voice.nativeAdapter===NATIVE_MULTIPART_PCM_ADAPTER?'multipart/mixed':'application/json';
    if(token)req.headers['Authorization']='Bearer '+token;
    req.body=JSON.stringify({text:text,voice:voice.voiceId,speed:1});return req;
  }
  req.headers['Content-Type']='application/json';req.headers['Accept']=response==='pcm16le'?'audio/pcm, application/octet-stream':
    response==='wav'?'audio/wav, audio/x-wav, audio/wave, application/octet-stream':'audio/mpeg';
  if(token)req.headers['Authorization']='Bearer '+token;
  req.body=JSON.stringify({model:voice.model,voice:voice.voiceId,input:text,response_format:response==='pcm16le'?'pcm':response,speed:1});
  return req;
}
/** Bound response bytes; reject HTML/JSON even if HTTP200, and reject ID3-only
 * metadata without a valid MPEG audio frame. MediaKit is still final decoder. */
export function validateNativeMp3(bytes: Uint8Array,headers: Record<string,string>): void {
  let mime='';
  const matching=Object.keys(headers||{}).filter((key:string):boolean=>key.toLowerCase()==='content-type');
  if(matching.length>1)throw new Error('原生音色返回格式无效');
  if(matching.length){
    const value=headers[matching[0]];if(typeof value!=='string'||/[\u0000-\u001f\u007f,]/.test(value))throw new Error('原生音色返回格式无效');
    mime=value.split(';')[0].trim().toLowerCase();if(!mime)throw new Error('原生音色返回格式无效');
  }
  if(!['','audio/mpeg','audio/mp3','audio/x-mp3','application/octet-stream'].includes(mime)||bytes.length<12||bytes.length>5242880)throw new Error('原生音色返回格式无效');
  let offset=0;
  if(bytes[0]===73&&bytes[1]===68&&bytes[2]===51){
    if(bytes[3]<2||bytes[3]>4||bytes[6]>127||bytes[7]>127||bytes[8]>127||bytes[9]>127)throw new Error('原生音色返回格式无效');
    offset=10+(bytes[6]<<21)+(bytes[7]<<14)+(bytes[8]<<7)+bytes[9]+(bytes[3]===4&&(bytes[5]&16)!==0?10:0);
  }
  if(offset+4>bytes.length||bytes[offset]!==255||(bytes[offset+1]&224)!==224||
    (bytes[offset+1]&24)===8||(bytes[offset+1]&6)===0||(bytes[offset+2]&240)===240||
    (bytes[offset+2]&240)===0||(bytes[offset+2]&12)===12)throw new Error('原生音色返回格式无效');
}


class NativeVoiceWaiter {
  url: string = '';
  active: () => boolean = (): boolean => false;
  admit: (release: () => void) => void = (_: () => void): void => {};
  deny: (error: Error) => void = (_: Error): void => {};
}
/** One native HTTP budget across narration lookahead and audition, not per
 * imported voice. No unlimited queues or provider retry/credential rotation. */
export class NativeVoiceLimiter {
  private static running: number = 0;
  private static waiting: NativeVoiceWaiter[] = [];
  private static cooldowns: Map<string,number> = new Map<string,number>();
  private static origin(url: string): string {
    if(url===BAIDU_SYNC_ENDPOINT)return 'https://aip.baidubce.com';
    if(url===BAIDU_SHORT_ENDPOINT)return 'https://tsn.baidu.com';
    const azure=azureReviewedEndpointRegion(url);
    if(azure)return azureHost(azure);
    return canonicalNativeVoiceEndpoint(url,url.endsWith('/tts/synthesize/')).split('/').slice(0,3).join('/');
  }
  static markRateLimit(url: string): void {
    const origin=NativeVoiceLimiter.origin(url);
    // Short local cooldown only; user must initiate the next real attempt.
    NativeVoiceLimiter.cooldowns.set(origin,Date.now()+5000);
    while(NativeVoiceLimiter.cooldowns.size>64){const oldest=Array.from(NativeVoiceLimiter.cooldowns.keys())[0];NativeVoiceLimiter.cooldowns.delete(oldest);}
  }
  static acquire(url: string,active:()=>boolean): Promise<()=>void> {
    if(NativeVoiceLimiter.waiting.length>=8) { return Promise.reject(new Error('原生音色请求过多，请稍后重试')); }
    return new Promise<()=>void>((resolve,reject)=>{
      const waiter=new NativeVoiceWaiter();waiter.url=url;waiter.active=active;waiter.admit=resolve;waiter.deny=reject;
      NativeVoiceLimiter.waiting.push(waiter);NativeVoiceLimiter.pump();
    });
  }
  private static pump():void{
    while(NativeVoiceLimiter.running<2&&NativeVoiceLimiter.waiting.length){
      const waiter=NativeVoiceLimiter.waiting.shift()!;
      try{
        if(!waiter.active()){waiter.deny(new Error('原生音色授权或配置已变更'));continue;}
        const origin=NativeVoiceLimiter.origin(waiter.url),until=NativeVoiceLimiter.cooldowns.get(origin)||0;
        if(until>Date.now()){waiter.deny(new Error('原生音色服务繁忙，请稍后重试'));continue;}
        if(until){NativeVoiceLimiter.cooldowns.delete(origin);}
      }catch(_){waiter.deny(new Error('原生音色配置无效'));continue;}
      NativeVoiceLimiter.running++;let released=false;
      waiter.admit(()=>{
        if(released){return;}released=true;NativeVoiceLimiter.running--;NativeVoiceLimiter.pump();
      });
    }
  }
}

const NATIVE_AUDIO_LIMIT=5242880;
function invalidNativeAudio():never{throw new Error('Invalid declared native audio response');}
function audioHeader(headers:Record<string,string>,name:string):string {
  const keys=Object.keys(headers||{}).filter((key:string):boolean=>key.toLowerCase()===name);
  if(keys.length>1)invalidNativeAudio();
  if(!keys.length)return '';
  const value=headers[keys[0]];
  if(typeof value!=='string'||!value.trim()||value.length>256||/[\u0000-\u001f\u007f,]/.test(value))invalidNativeAudio();
  return value.trim().toLowerCase();
}
function declaredAudioMime(bytes:Uint8Array,headers:Record<string,string>,format:string,rate:number,channels:number):void {
  const parts=audioHeader(headers,'content-type').split(';').map((part:string):string=>part.trim());
  const accepted=format==='pcm16le'?['audio/pcm','audio/x-pcm','application/octet-stream']:['audio/wav','audio/x-wav','audio/wave','application/octet-stream'];
  if(!accepted.includes(parts[0]))invalidNativeAudio();
  const seen:string[]=[];
  for(let i=1;i<parts.length;i++){
    const match=/^(rate|channels)=([0-9]{1,5})$/.exec(parts[i]);
    if(!match||seen.includes(match[1])||Number(match[2])!==(match[1]==='rate'?rate:channels))invalidNativeAudio();
    seen.push(match[1]);
  }
  const len=audioHeader(headers,'content-length'),encoding=audioHeader(headers,'content-encoding');
  if(len&&(!/^[0-9]{1,8}$/.test(len)||Number(len)!==bytes.length)||encoding&&encoding!=='identity')invalidNativeAudio();
}
function fourcc(bytes:Uint8Array,off:number):string{
  return String.fromCharCode(bytes[off],bytes[off+1],bytes[off+2],bytes[off+3]);
}
function boundedPcm(bytes:Uint8Array,channels:number):void{
  if(bytes.length<32*channels||bytes.length>NATIVE_AUDIO_LIMIT-44||bytes.length%(channels*2)!==0)invalidNativeAudio();
}
function canonicalPcmWav(pcm:Uint8Array,rate:number,channels:number):Uint8Array{
  boundedPcm(pcm,channels);
  const output=new Uint8Array(pcm.length+44),view=new DataView(output.buffer);
  const names=['RIFF','WAVE','fmt ','data'],positions=[0,8,12,36];
  for(let i=0;i<names.length;i++)for(let j=0;j<4;j++)output[positions[i]+j]=names[i].charCodeAt(j);
  view.setUint32(4,pcm.length+36,true);view.setUint32(16,16,true);view.setUint16(20,1,true);view.setUint16(22,channels,true);
  view.setUint32(24,rate,true);view.setUint32(28,rate*channels*2,true);view.setUint16(32,channels*2,true);
  view.setUint16(34,16,true);view.setUint32(40,pcm.length,true);output.set(pcm,44);return output;
}
function rejectDisguisedPcm(bytes:Uint8Array):void{
  // Raw PCM has no header, so only explicit content type + route and sample
  // layout prove this contract. Reject recognizable text/errors and containers.
  let prefix='';
  for(let i=0;i<Math.min(256,bytes.length);i++)prefix+=String.fromCharCode(bytes[i]);
  const trimmed=prefix.replace(/^\xEF\xBB\xBF/,'').trimStart();
  if(/^(?:<\?xml|<!doctype|<html\b|<head\b|<body\b|<script\b|\{\s*"|\{\s*\}|\[\s*[{"\]]|RIFF|RIFX|RF64|ID3|OggS|fLaC|FORM|#!|HTTP\/)/i.test(trimmed)||
    /^[\{\[<][\x09\x0a\x0d\x20-\x7e]{7,}/.test(trimmed))invalidNativeAudio();
}
/** Return canonical RIFF/WAVE bytes for the existing native media pipeline.
 * Fixed PCM16 sample data only; no container guessing or codec fallback.
 * The external server must actually fulfill its declared raw sample layout. */
export function validateNativeDeclaredAudio(voice:Voice,bytes:Uint8Array,headers:Record<string,string>):Uint8Array{
  const format=nativeResponseContract(voice),rate=voice.nativeSampleRate!,channels=voice.nativeChannels!;
  if(format==='mp3'||bytes.length>NATIVE_AUDIO_LIMIT||bytes.length<32)invalidNativeAudio();
  if(format==='multipart-pcm16le')return nativeMultipartPcmWav(bytes,headers,rate,channels);
  if(format==='base64-wav'){
    const wav=jsonBase64Wav(voice,bytes,headers);
    return validateNativePcmWav(wav,rate,channels);
  }
  declaredAudioMime(bytes,headers,format,rate,channels);
  if(format==='pcm16le'){
    boundedPcm(bytes,channels);rejectDisguisedPcm(bytes);return canonicalPcmWav(bytes,rate,channels);
  }
  return validateNativePcmWav(bytes,rate,channels);
}

// RFC 2046 delimiter framing, with a deliberately narrower, declared HTTP
// response contract: multipart/mixed, no preamble/epilogue or nested parts,
// explicit binary PCM16LE mono at 16 kHz, and no response transformations.
function multipartBoundary(headers:Record<string,string>,size:number):string{
  const keys=Object.keys(headers||{}).filter((key:string):boolean=>key.toLowerCase()==='content-type');
  if(keys.length!==1)invalidNativeAudio();
  const value=headers[keys[0]];
  if(typeof value!=='string'||value.length>256||/[^\x20-\x7e\t]/.test(value))invalidNativeAudio();
  // MIME field names/media types are case-insensitive; the boundary itself is
  // case-sensitive. Quoted bchars may include MIME tspecials and internal SP.
  const m=/^multipart\/mixed[ \t]*;[ \t]*boundary[ \t]*=[ \t]*(?:"([A-Za-z0-9'()+_,./:=? -]{1,70})"|([A-Za-z0-9'_.+-]{1,70}))[ \t]*$/i.exec(value.trim());
  if(!m)invalidNativeAudio();
  const boundary=m[1]||m[2];
  if(boundary.endsWith(' '))invalidNativeAudio();
  const len=audioHeader(headers,'content-length'),encoding=audioHeader(headers,'content-encoding');
  if(len&&(!/^[0-9]{1,8}$/.test(len)||Number(len)!==size)||encoding&&encoding!=='identity')invalidNativeAudio();
  return '--'+boundary;
}
function mimeMatches(bytes:Uint8Array,at:number,marker:string):boolean{
  if(at<0||at+marker.length>bytes.length)return false;
  for(let i=0;i<marker.length;i++)if(bytes[at+i]!==marker.charCodeAt(i))return false;
  return true;
}
class NativeMimeDelimiter {
  next:number=0;
  closed:boolean=false;
}
function mimeDelimiter(bytes:Uint8Array,at:number,marker:string):NativeMimeDelimiter{
  if(!mimeMatches(bytes,at,marker))invalidNativeAudio();
  const out=new NativeMimeDelimiter();let pos=at+marker.length;
  if(bytes[pos]===45&&bytes[pos+1]===45){out.closed=true;pos+=2;}
  // Optional MIME transport padding, never part of the PCM payload.
  const padding=pos;
  while(pos<bytes.length&&(bytes[pos]===32||bytes[pos]===9)){if(pos-padding>=128)invalidNativeAudio();pos++;}
  if(out.closed&&pos===bytes.length){out.next=pos;return out;}
  if(bytes[pos]!==13||bytes[pos+1]!==10)invalidNativeAudio();
  out.next=pos+2;
  if(out.closed&&out.next!==bytes.length)invalidNativeAudio();
  return out;
}
class NativeMimePart {
  start:number=0;
  length:number=-1;
}
function multipartPartHeaders(bytes:Uint8Array,at:number):NativeMimePart{
  let end=-1;
  for(let i=at;i+3<bytes.length&&i-at<=2048;i++){
    if(bytes[i]===13&&bytes[i+1]===10&&bytes[i+2]===13&&bytes[i+3]===10){end=i;break;}
  }
  if(end<0||end===at)invalidNativeAudio();
  let text='';
  for(let i=at;i<end;i++){
    const c=bytes[i];if(c!==9&&c!==13&&c!==10&&(c<32||c>126))invalidNativeAudio();
    text+=String.fromCharCode(c);
  }
  const out=new NativeMimePart();out.start=end+4;
  const seen:string[]=[];let contentType='',transfer='';
  for(const line of text.split('\r\n')){
    const m=/^([A-Za-z-]+):[ \t]*([\x20-\x7e\t]+)$/.exec(line);
    if(!m||line.length>512)invalidNativeAudio();
    const key=m[1].toLowerCase(),value=m[2].trim().toLowerCase();
    if(!['content-type','content-transfer-encoding','content-length'].includes(key)||seen.includes(key))invalidNativeAudio();
    seen.push(key);
    if(key==='content-type')contentType=value;
    else if(key==='content-transfer-encoding')transfer=value;
    else{if(!/^[0-9]{1,7}$/.test(value))invalidNativeAudio();out.length=Number(value);}
  }
  const parts=contentType.split(';').map((item:string):string=>item.trim());
  if(transfer!=='binary'||!['audio/pcm','audio/x-pcm'].includes(parts[0])||parts.length!==4)invalidNativeAudio();
  const declared:string[]=[];
  for(let i=1;i<parts.length;i++){
    const m=/^(rate|channels|format)[ \t]*=[ \t]*(16000|1|pcm16le)$/.exec(parts[i]);
    if(!m||declared.includes(m[1])||m[2]!==(m[1]==='rate'?'16000':m[1]==='channels'?'1':'pcm16le'))invalidNativeAudio();
    declared.push(m[1]);
  }
  return out;
}
function nativeMultipartPcmWav(bytes:Uint8Array,headers:Record<string,string>,rate:number,channels:number):Uint8Array{
  if(rate!==16000||channels!==1)invalidNativeAudio();
  const boundary=multipartBoundary(headers,bytes.length);
  let delimiter=mimeDelimiter(bytes,0,boundary),total=0;
  const parts:Uint8Array[]=[];
  while(!delimiter.closed){
    if(parts.length>=128)invalidNativeAudio();
    const header=multipartPartHeaders(bytes,delimiter.next);
    if(mimeMatches(bytes,header.start,boundary))invalidNativeAudio();
    let end=-1;
    // Delimiters are recognized only at CRLF line boundaries. A boundary
    // prefix at that position with an invalid suffix fails closed, as RFC
    // 2046 forbids the boundary from appearing as the prefix of a body line.
    for(let i=header.start;i+2<bytes.length;i++){
      if(bytes[i]===13&&bytes[i+1]===10&&mimeMatches(bytes,i+2,boundary)){end=i;break;}
    }
    if(end<0)invalidNativeAudio();
    const length=end-header.start;
    if(length<=0||length%2!==0||header.length!==-1&&header.length!==length||total+length>NATIVE_AUDIO_LIMIT-44)invalidNativeAudio();
    const part=bytes.subarray(header.start,end);rejectDisguisedPcm(part);parts.push(part);total+=length;
    delimiter=mimeDelimiter(bytes,end+2,boundary);
  }
  if(!parts.length||delimiter.next!==bytes.length)invalidNativeAudio();
  const pcm=new Uint8Array(total);let at=0;
  for(const part of parts){pcm.set(part,at);at+=part.length;}
  rejectDisguisedPcm(pcm);return canonicalPcmWav(pcm,rate,channels);
}
function validateNativePcmWav(bytes:Uint8Array,rate:number,channels:number):Uint8Array{
  if(bytes.length<44||fourcc(bytes,0)!=='RIFF'||fourcc(bytes,8)!=='WAVE')invalidNativeAudio();
  const view=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);
  if(view.getUint32(4,true)!==bytes.length-8)invalidNativeAudio();
  let off=12,seenFmt=false,seenData=false,partCount=0,metadata=0;
  let data:Uint8Array=new Uint8Array(0);
  while(off<bytes.length){
    if(++partCount>32||off+8>bytes.length)invalidNativeAudio();
    const type=fourcc(bytes,off),size=view.getUint32(off+4,true),start=off+8,end=start+size,next=end+(size%2);
    if(next>bytes.length)invalidNativeAudio();
    if(type==='fmt '){
      if(seenFmt||seenData||(size!==16&&size!==18)||size===18&&view.getUint16(start+16,true)!==0||
        view.getUint16(start,true)!==1||view.getUint16(start+2,true)!==channels||view.getUint32(start+4,true)!==rate||
        view.getUint32(start+8,true)!==rate*channels*2||view.getUint16(start+12,true)!==channels*2||view.getUint16(start+14,true)!==16)invalidNativeAudio();
      seenFmt=true;
    }else if(type==='data'){
      if(!seenFmt||seenData)invalidNativeAudio();
      data=bytes.subarray(start,end);boundedPcm(data,channels);seenData=true;
    }else{
      if(!['JUNK','LIST','fact'].includes(type)||type==='fact'&&size!==4)invalidNativeAudio();
      metadata+=size+8;if(metadata>65536)invalidNativeAudio();
    }
    off=next;
  }
  if(!seenFmt||!seenData||off!==bytes.length)invalidNativeAudio();
  return canonicalPcmWav(data,rate,channels);
}

class NativeJsonWavResponse {
  status?:string; voice?:string; mime_type?:string; audio_base64?:string; error?:Object; reason?:Object;
}
/** Exact, explicitly declared JSON audio contract. Never follow URLs, evaluate
 * scripts, guess response fields, or accept JSON errors as audio. Both encoded
 * envelope and decoded bytes are bounded; strict RFC 4648 padding is required. */
function jsonBase64Wav(voice:Voice,bytes:Uint8Array,headers:Record<string,string>):Uint8Array {
  const mime=audioHeader(headers,'content-type');
  if(!/^application\/json(?:;\s*charset\s*=\s*utf-8)?$/.test(mime))invalidNativeAudio();
  const len=audioHeader(headers,'content-length'),encoding=audioHeader(headers,'content-encoding');
  if(len&&(!/^[0-9]{1,8}$/.test(len)||Number(len)!==bytes.length)||encoding&&encoding!=='identity')invalidNativeAudio();
  let parsed:NativeJsonWavResponse;
  try{parsed=JSON.parse(util.TextDecoder.create('utf-8',{fatal:true}).decodeToString(bytes)) as NativeJsonWavResponse;}
  catch(_){return invalidNativeAudio();}
  if(!parsed||Array.isArray(parsed)||typeof parsed!=='object'||parsed.status!=='success'||parsed.voice!==voice.voiceId||
    parsed.mime_type!=='audio/wav'||parsed.error!==undefined||parsed.reason!==undefined||typeof parsed.audio_base64!=='string')invalidNativeAudio();
  const encoded=parsed.audio_base64;
  if(!encoded||encoded.length%4!==0||encoded.length>NATIVE_AUDIO_LIMIT||/[^A-Za-z0-9+/=]/.test(encoded)||!/^[A-Za-z0-9+/]+={0,2}$/.test(encoded))invalidNativeAudio();
  const alphabet='ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
  const padding=encoded.endsWith('==')?2:encoded.endsWith('=')?1:0;
  const size=encoded.length/4*3-padding;
  if(size<44||size>NATIVE_AUDIO_LIMIT)invalidNativeAudio();
  if(padding===2&&(alphabet.indexOf(encoded[encoded.length-3])&15)!==0||
     padding===1&&(alphabet.indexOf(encoded[encoded.length-2])&3)!==0)invalidNativeAudio();
  const output=new Uint8Array(size);let at=0;
  for(let i=0;i<encoded.length;i+=4){
    const a=alphabet.indexOf(encoded[i]),b=alphabet.indexOf(encoded[i+1]),c=Math.max(0,alphabet.indexOf(encoded[i+2])),d=Math.max(0,alphabet.indexOf(encoded[i+3]));
    output[at++]=(a<<2)|(b>>4);if(at<size)output[at++]=(b<<4)|(c>>2);if(at<size)output[at++]=(c<<6)|d;
  }
  return output;
}
