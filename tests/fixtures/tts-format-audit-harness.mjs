import fs from 'node:fs';
import vm from 'node:vm';
import assert from 'node:assert/strict';
import { stripTypeScriptTypes } from 'node:module';
// Use the real development-baseline parser and request builders, not reimplemented grammar.
// This process has no native transport, network, credentials, files, DB or phone access.
const read=p=>fs.readFileSync(new URL('../../entry/src/main/ets/'+p,import.meta.url),'utf8');
const raw=p=>read(p).replace(/^import[^;]+;/gm,'').replace(/^export /gm,'');
const code=stripTypeScriptTypes(['model/Voice.ts','service/VoiceManagement.ts','service/NativeVoiceConfig.ts','service/LegacyVoiceConfig.ts','service/HttpVoiceRuntimePolicy.ts'].map(raw).join('\n'));
const ctx=vm.createContext({Uint8Array,ArrayBuffer});
export const api=vm.runInContext(code+'\n({selectCompatibleVoiceImport,buildLegacyRequest,buildLegacyHttpRequest,buildNativeVoiceRequest,legacyAudioFormat,validateNativeMp3,validateHttpVoiceContentType,parseHttpVoiceTarget,pinHttpVoiceRequest})',ctx);
export const text='原创测试：甲🙂乙 &x=2 = + ? # % " \\ \n <tag/>';
export const fictionalCuid='01234567-89ab-4cde-8123-456789abcdef';
export function select(configuration,allowHttp){
 try {
   const result=api.selectCompatibleVoiceImport(JSON.stringify(configuration),allowHttp);
   if(result.rows.length===1){const item=result.rows[0];return {state:item.voice.endpoint.startsWith('http://')?'http-disabled':item.voice.nativeAuthentication==='bearer-key'?'https-key-disabled':'https',item};}
   assert.equal(result.rows.length,0);
   assert.equal(result.insecureHttp+result.unsupported,1);
   return {state:result.insecureHttp===1?'http-rejected':'unsupported'};
 } catch(error){ if(error.name==='AssertionError')throw error;return {state:'document-invalid'}; }
}
