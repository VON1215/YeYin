import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import {stripTypeScriptTypes} from 'node:module';
// Actual production pure credential/route helpers for extracted Speech/VoiceLibrary VM tests.
const source=readFileSync(new URL('../entry/src/main/ets/service/NativeVoiceConfig.ts',import.meta.url),'utf8').replace(/^import[^;]+;/gm,'').replace(/^export /gm,'');
export const officialOpenAiRouteFixture=vm.runInNewContext(stripTypeScriptTypes(source+'\n({isOfficialOpenAiSpeechVoice,requiresOfficialVoiceCredential,validateNativeVoiceCredential})'));
