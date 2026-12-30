import { Voice, isImportedVoice } from '../model/Voice';
import { nativeVoiceIdentity, hasNativeVoiceMarker } from './NativeVoiceConfig';
import { VOICE_PREVIEW_SAMPLE } from './PluginNetworkRoute';

/** An in-memory capability for exactly one UI-selected HTTPS sample request.
 * It is not a RemoteSpeechGrant, and cannot authorize a text segment. */
export function importedSampleIdentity(voice:Voice):string {
  if(!isImportedVoice(voice)||!/^https:\/\//i.test(voice.endpoint||''))throw new Error('试听音色配置无效');
  return JSON.stringify([voice.id,voice.provider,voice.endpoint,voice.model,voice.voiceId,
    hasNativeVoiceMarker(voice)?nativeVoiceIdentity(voice):'']);
}
export class ImportedPreviewScope {
  private consumed:boolean=false;
  private readonly identity:string;
  private readonly requestEndpoint:string;
  private readonly live:()=>boolean;
  constructor(identity:string,requestEndpoint:string,live:()=>boolean){
    this.identity=identity;this.requestEndpoint=requestEndpoint;this.live=live;
  }
  current():boolean { return this.live(); }
  matches(voice:Voice,text:string,endpoint:string):boolean {
    return !this.consumed&&this.current()&&text===VOICE_PREVIEW_SAMPLE&&
      importedSampleIdentity(voice)===this.identity&&endpoint.split('?')[0]===this.requestEndpoint&&endpoint.indexOf('#')<0;
  }
  consume(voice:Voice,text:string,endpoint:string):void {
    if(!this.matches(voice,text,endpoint))throw new Error('试听已取消或音色配置已变更');
    this.consumed=true;
  }
}