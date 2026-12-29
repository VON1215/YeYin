import { describe, it, expect, beforeAll } from '@ohos/hypium';
import { abilityDelegatorRegistry } from '@kit.TestKit';
import { fileIo as fs } from '@kit.CoreFileKit';
import { util } from '@kit.ArkTS';
import { Library } from '../../../main/ets/service/Library';
import { Speech } from '../../../main/ets/service/Speech';
import { VoiceLibrary } from '../../../main/ets/service/VoiceLibrary';
import { Plugins } from '../../../main/ets/service/Plugins';
import { PluginRecord, PluginTts, PluginVoice, Cast, Role } from '../../../main/ets/model/Listening';
import { Book } from '../../../main/ets/model/Books';

const PLUGIN_ID = 'narration-probe';
const INPUT_KEY = 'plugin:narration-probe:inputs';
const VOICE_A = 'narration-probe:a';
const VOICE_B = 'narration-probe:b';
const FIRST = '第1句：小舟带着旧书来到书店。';
const SECOND = '第2句：小舟带着旧书来到书店。';

function write(path: string, text: string): void {
  const file = fs.openSync(path, fs.OpenMode.CREATE | fs.OpenMode.READ_WRITE | fs.OpenMode.TRUNC);
  try { fs.writeSync(file.fd, new util.TextEncoder().encodeInto(text).buffer); } finally { fs.closeSync(file); }
}
function source(): string {
  const lines: string[] = [];
  for (let index = 1; index <= 12; index++) { lines.push('第' + index + '句：小舟带着旧书来到书店。'); }
  return '第一章 配置核对\n' + lines.join('\n');
}
function probeRecord(directory: string): PluginRecord {
  const record = new PluginRecord(); record.directory = directory; record.manifest.id = PLUGIN_ID; record.manifest.name = '朗读配置探针'; record.manifest.permissions = ['tts'];
  record.manifest.contributes.tts = new PluginTts();
  const first = new PluginVoice(); first.id = 'a'; first.name = '甲'; const second = new PluginVoice(); second.id = 'b'; second.name = '乙';
  record.manifest.contributes.tts.voices = [first, second];
  return record;
}
async function waitInputs(check: (inputs: string[]) => boolean, timeoutMs: number = 14000): Promise<string[]> {
  const deadline = Date.now() + timeoutMs; let inputs: string[] = [];
  while (Date.now() < deadline) {
    inputs = JSON.parse(await Library.setting(INPUT_KEY, '[]')) as string[];
    if (check(inputs)) { return inputs; }
    await new Promise<void>((done) => setTimeout(done, 100));
  }
  return inputs;
}
async function waitPosition(paragraph: number, timeoutMs: number = 8000): Promise<boolean> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (Speech.position.paragraph >= paragraph) { return true; }
    await new Promise<void>((done) => setTimeout(done, 100));
  }
  return Speech.position.paragraph >= paragraph;
}
function castWith(voiceId: string, speed: number): Cast {
  const cast = new Cast(); const narrator = new Role(); narrator.name = '旁白'; narrator.voice = voiceId; narrator.speed = speed; cast.roles = [narrator]; return cast;
}
export default function narrationConfigRegressionTest(): void {
  describe('NarrationConfigRegression', () => {
    beforeAll(async () => {
      if (Library.context) { return; }
      const delegator = abilityDelegatorRegistry.getAbilityDelegator(); const monitor: abilityDelegatorRegistry.AbilityMonitor = { abilityName: 'EntryAbility' };
      await delegator.addAbilityMonitor(monitor); await delegator.startAbility({ bundleName: 'com.yueting.reader', abilityName: 'EntryAbility' });
      const ability = await delegator.waitAbilityMonitor(monitor, 10000); await Library.init(ability.context); await delegator.removeAbilityMonitor(monitor);
    });
    it('savingNarratorVoiceRefreshesNextSentenceWithoutRestartingCurrent', 0, async () => {
      const savedPlugins = await Library.setting('plugins', '[]'); const savedInputs = await Library.setting(INPUT_KEY, '[]');
      const directory = Library.context.cacheDir + '/narration-config-probe'; const path = directory + '/probe.txt'; let book: Book | undefined; let pending: Promise<void> = Promise.resolve(); let failure = '';
      if (!fs.accessSync(directory)) { fs.mkdirSync(directory); }
      try {
        write(directory + '/bundle.js', 'globalThis.__plugin={synthesize:function(p){var a=qingye.config.get("inputs")||[];a.push(p.voiceId+"|"+p.text);qingye.config.set("inputs",a);return {__bytes:new Uint8Array(64000),outputFormat:"pcm16le",sampleRate:16000};}};');
        await Library.setSetting('plugins', JSON.stringify([probeRecord(directory)])); Plugins.release(); await Library.setSetting(INPUT_KEY, '[]');
        write(path, source()); book = await Library.import(path); book.chapter = 0; book.paragraph = 1; book.character = 0;
        await Speech.saveCast(book.id, castWith(VOICE_A, 1.2));
        pending = Speech.start(book).catch((error: Error): void => { failure = error.message; });
        let inputs = await waitInputs((list: string[]): boolean => list.includes('a|' + SECOND));
        expect(failure).assertEqual(''); expect(inputs.includes('a|' + FIRST)).assertTrue(); expect(inputs.includes('a|' + SECOND)).assertTrue();
        const session = Speech.sessionId();
        await Speech.saveCast(book.id, castWith(VOICE_B, 1.6));
        inputs = await waitInputs((list: string[]): boolean => list.includes('b|' + SECOND));
        expect(failure).assertEqual(''); expect(inputs.includes('a|' + FIRST)).assertTrue(); expect(inputs.includes('b|' + FIRST)).assertFalse(); expect(inputs.includes('b|' + SECOND)).assertTrue();
        expect(await waitPosition(2)).assertTrue(); expect(Speech.sessionId()).assertEqual(session); expect(Speech.playing).assertTrue();
        console.info('JYSCONFIG voice test session=' + session + ' oldCurrent=1 newNext=1 inputs=' + inputs.length);
      } finally {
        await Speech.stop(); await pending; await Library.setSetting('plugins', savedPlugins); Plugins.release(); await Library.setSetting(INPUT_KEY, savedInputs);
        if (book) { await Speech.clearCast(book.id); await Library.remove(book); }
        for (const file of [path, directory + '/bundle.js']) { if (fs.accessSync(file)) { fs.unlinkSync(file); } }
        if (fs.accessSync(directory)) { fs.rmdirSync(directory); }
      }
    });
    it('speedOnlyChangeRefreshesPrefetchedFutureSentenceInSameSession', 0, async () => {
      const savedPlugins = await Library.setting('plugins', '[]'); const savedInputs = await Library.setting(INPUT_KEY, '[]');
      const directory = Library.context.cacheDir + '/narration-config-probe'; const path = directory + '/probe.txt'; let book: Book | undefined; let pending: Promise<void> = Promise.resolve(); let failure = '';
      if (!fs.accessSync(directory)) { fs.mkdirSync(directory); }
      try {
        write(directory + '/bundle.js', 'globalThis.__plugin={synthesize:function(p){var a=qingye.config.get("inputs")||[];a.push(p.voiceId+"|"+p.text);qingye.config.set("inputs",a);return {__bytes:new Uint8Array(64000),outputFormat:"pcm16le",sampleRate:16000};}};');
        await Library.setSetting('plugins', JSON.stringify([probeRecord(directory)])); Plugins.release(); await Library.setSetting(INPUT_KEY, '[]');
        write(path, source()); book = await Library.import(path); book.chapter = 0; book.paragraph = 1; book.character = 0;
        await Speech.saveCast(book.id, castWith(VOICE_A, 1.0));
        pending = Speech.start(book).catch((error: Error): void => { failure = error.message; });
        let inputs = await waitInputs((list: string[]): boolean => list.includes('a|' + SECOND));
        const session = Speech.sessionId(); expect(inputs.filter((item: string): boolean => item === 'a|' + FIRST).length).assertEqual(1);
        await Speech.saveCast(book.id, castWith(VOICE_A, 2.0));
        inputs = await waitInputs((list: string[]): boolean => list.filter((item: string): boolean => item === 'a|' + SECOND).length >= 2);
        const secondCount = inputs.filter((item: string): boolean => item === 'a|' + SECOND).length;
        const firstCount = inputs.filter((item: string): boolean => item === 'a|' + FIRST).length;
        expect(failure).assertEqual(''); expect(secondCount >= 2).assertTrue(); expect(firstCount).assertEqual(1);
        expect(await waitPosition(2)).assertTrue(); expect(Speech.sessionId()).assertEqual(session); expect(Speech.playing).assertTrue();
        console.info('JYSCONFIG speed test session=' + session + ' secondSynthesis=' + secondCount + ' firstSynthesis=' + firstCount);
      } finally {
        await Speech.stop(); await pending; await Library.setSetting('plugins', savedPlugins); Plugins.release(); await Library.setSetting(INPUT_KEY, savedInputs);
        if (book) { await Speech.clearCast(book.id); await Library.remove(book); }
        for (const file of [path, directory + '/bundle.js']) { if (fs.accessSync(file)) { fs.unlinkSync(file); } }
        if (fs.accessSync(directory)) { fs.rmdirSync(directory); }
      }
    });
    it('globalVoiceProfileChangeRefreshesNextSentenceWithoutRestart', 0, async () => {
      const savedPlugins = await Library.setting('plugins', '[]'); const savedInputs = await Library.setting(INPUT_KEY, '[]'); const savedProfiles = await Library.setting('voiceProfiles', '[]'); const savedOrder = await Library.setting('voiceOrder', '[]');
      const directory = Library.context.cacheDir + '/narration-config-probe'; const path = directory + '/probe.txt'; let book: Book | undefined; let pending: Promise<void> = Promise.resolve(); let failure = '';
      if (!fs.accessSync(directory)) { fs.mkdirSync(directory); }
      try {
        write(directory + '/bundle.js', 'globalThis.__plugin={synthesize:function(p){var a=qingye.config.get("inputs")||[];a.push(p.voiceId+"|"+p.text);qingye.config.set("inputs",a);return {__bytes:new Uint8Array(64000),outputFormat:"pcm16le",sampleRate:16000};}};');
        await Library.setSetting('plugins', JSON.stringify([probeRecord(directory)])); Plugins.release(); await Library.setSetting(INPUT_KEY, '[]');
        await Library.setSetting('voiceOrder', JSON.stringify([VOICE_A, VOICE_B]));
        write(path, source()); book = await Library.import(path); book.chapter = 0; book.paragraph = 1; book.character = 0;
        await Speech.saveCast(book.id, castWith(VOICE_A, 1.2));
        pending = Speech.start(book).catch((error: Error): void => { failure = error.message; });
        let inputs = await waitInputs((list: string[]): boolean => list.includes('a|' + SECOND));
        const session = Speech.sessionId();
        const voices = await Speech.voices(true); const voiceA = voices.find((voice): boolean => voice.id === VOICE_A); expect(!!voiceA).assertTrue(); if (!voiceA) { return; }
        voiceA.enabled = false; voiceA.name = '音色资料已更新'; voiceA.speed = 1.8; await VoiceLibrary.save(voiceA); Speech.refreshVoiceConfig();
        inputs = await waitInputs((list: string[]): boolean => list.includes('b|' + SECOND));
        expect(failure).assertEqual(''); expect(inputs.includes('a|' + SECOND)).assertTrue(); expect(inputs.includes('b|' + FIRST)).assertFalse(); expect(inputs.includes('b|' + SECOND)).assertTrue();
        expect(await waitPosition(2)).assertTrue(); expect(Speech.sessionId()).assertEqual(session); expect(Speech.playing).assertTrue();
        console.info('JYSCONFIG global profile test session=' + session + ' inputs=' + inputs.length);
      } finally {
        await Speech.stop(); await pending; await Library.setSetting('plugins', savedPlugins); Plugins.release(); await Library.setSetting(INPUT_KEY, savedInputs);
        await Library.setSetting('voiceProfiles', savedProfiles); await Library.setSetting('voiceOrder', savedOrder);
        if (book) { await Speech.clearCast(book.id); await Library.remove(book); }
        for (const file of [path, directory + '/bundle.js']) { if (fs.accessSync(file)) { fs.unlinkSync(file); } }
        if (fs.accessSync(directory)) { fs.rmdirSync(directory); }
      }
    });
  });
}
