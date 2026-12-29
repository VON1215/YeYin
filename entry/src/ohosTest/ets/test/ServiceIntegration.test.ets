import { describe, it, expect, beforeAll } from '@ohos/hypium';
import { abilityDelegatorRegistry } from '@kit.TestKit';
import { fileIo as fs } from '@kit.CoreFileKit';
import { util } from '@kit.ArkTS';
import { Library } from '../../../main/ets/service/Library';
import { Speech } from '../../../main/ets/service/Speech';
import { Plugins } from '../../../main/ets/service/Plugins';
import { AnalysisClient } from '../../../main/ets/service/AnalysisClient';
import { AnalysisProfile } from '../../../main/ets/model/Analysis';
import { BookTasks } from '../../../main/ets/service/BookTasks';
import { VoiceLibrary } from '../../../main/ets/service/VoiceLibrary';
import { speechSegments, SpeechSegment } from '../../../main/ets/service/SpeechSegments';
class Bootstrap { key: string = ''; }
export default function serviceIntegrationTest(): void {
  describe('ServiceIntegration', () => {
    beforeAll(async () => {
      const delegator = abilityDelegatorRegistry.getAbilityDelegator(); const monitor: abilityDelegatorRegistry.AbilityMonitor = { abilityName: 'EntryAbility' };
      await delegator.addAbilityMonitor(monitor); await delegator.startAbility({ bundleName: 'com.yueting.reader', abilityName: 'EntryAbility' });
      const ability = await delegator.waitAbilityMonitor(monitor, 10000); await Library.init(ability.context); await delegator.removeAbilityMonitor(monitor);
    });
    it('realDeepSeekAnalysisPreservesSourceAndNamesSpeakers', 0, async () => {
      const path = '/data/storage/el2/base/files/analysis-test-config.json';
      if (fs.accessSync(path)) {
        const file = fs.openSync(path, fs.OpenMode.READ_ONLY); let bootstrap: Bootstrap;
        try { const data = new ArrayBuffer(fs.statSync(file.fd).size); fs.readSync(file.fd, data); bootstrap = JSON.parse(util.TextDecoder.create().decodeToString(new Uint8Array(data))) as Bootstrap; }
        finally { fs.closeSync(file); fs.unlinkSync(path); }
        const profile = new AnalysisProfile(); profile.id = 'deepseek-local'; profile.name = 'DeepSeek'; profile.provider = 'deepseek'; profile.baseUrl = 'https://api.deepseek.com'; profile.model = 'deepseek-flash'; await AnalysisClient.save(profile, bootstrap.key); bootstrap.key = '';
      }
      const profile = await AnalysisClient.active(); expect(profile.model).assertEqual('deepseek-flash');
      const source = '第一章 书店\n小雨推开书店的门。\n小雨说：“你好，我来还书。”\n陈叔回答：“欢迎，小雨，把书放在桌上吧。”';
      const fixture = Library.context.filesDir + '/role-test.txt'; const file = fs.openSync(fixture, fs.OpenMode.CREATE | fs.OpenMode.READ_WRITE | fs.OpenMode.TRUNC);
      try { fs.writeSync(file.fd, new util.TextEncoder().encodeInto(source).buffer); } finally { fs.closeSync(file); }
      const book = await Library.import(fixture); book.chapter = 0;
      const before = speechSegments(await BookTasks.chapter(book, 0)); const cast = await Speech.analyze(book, (_: string): void => {});
      const turns = JSON.parse(await Library.setting('turns:' + book.id + ':0', '[]')) as SpeechSegment[];
      expect(turns.map((turn: SpeechSegment) => turn.text).join('')).assertEqual(before.map((turn: SpeechSegment) => turn.text).join(''));
      expect(cast.roles.some((role) => role.name.includes('小雨'))).assertTrue(); expect(cast.roles.some((role) => role.name.includes('陈叔'))).assertTrue();
      expect(turns.find((turn: SpeechSegment) => turn.text.includes('推开书店'))?.role).assertEqual('旁白');
      expect(turns.find((turn: SpeechSegment) => turn.text.includes('小雨说'))?.role).assertEqual('旁白');
      expect(turns.find((turn: SpeechSegment) => turn.text.includes('我来还书'))?.role.includes('小雨')).assertTrue();
      expect(turns.find((turn: SpeechSegment) => turn.text.includes('放在桌上'))?.role.includes('陈叔')).assertTrue();
      const oldName = cast.roles.find((role) => role.name.includes('小雨'))!.name;
      await Speech.renameRole(book, oldName, '小雨测试'); const renamed = JSON.parse(await Library.setting('turns:' + book.id + ':0', '[]')) as SpeechSegment[];
      expect(renamed.some((turn: SpeechSegment) => turn.role === '小雨测试')).assertTrue(); await Speech.renameRole(book, '小雨测试', oldName);
      expect((await AnalysisClient.test(profile)).length > 0).assertTrue();
    });
    it('realPluginReturnsPlayableAudioAndPreviewCanStop', 0, async () => {
      const voices = await Speech.voices(); const voice = voices.find((item) => item.provider === 'plugin' && item.voiceId === 'edge:e_xx');
      expect(!!voice).assertTrue(); if (!voice) { return; }
      const result = await Plugins.synthesize(voice.pluginId, voice.voiceId, '你好，这是简页阅读的声音试听。'); expect(result.bytes.length > 1000).assertTrue();
      expect(result.outputFormat === 'mp3' || result.outputFormat === 'pcm16le' || result.outputFormat === 'wav').assertTrue();
      await Speech.preview(voice); expect(Speech.playing).assertFalse();
      const pending = Speech.preview(voice); await new Promise<void>((resolve) => setTimeout(resolve, 100)); await Speech.stop();
      try { await pending; } catch (_) {} expect(Speech.playing).assertFalse();
    });
    it('voiceSettingsOrderAndVisibilitySurviveReload', 0, async () => {
      const profiles = await Library.setting('voiceProfiles', '[]'); const order = await Library.setting('voiceOrder', '[]');
      try {
        const voices = await Speech.voices(true); const voice = voices[1]; expect(!!voice).assertTrue();
        voice.name = '音色资料回归'; voice.gender = '女'; voice.ages = ['青年', '中年']; voice.description = '温柔叙事'; voice.speed = 1.2; voice.enabled = false;
        await VoiceLibrary.save(voice); await VoiceLibrary.order(voices, voice.id, -1);
        const reloaded = await Speech.voices(true); expect(reloaded[0].id).assertEqual(voice.id); expect(reloaded[0].name).assertEqual('音色资料回归'); expect(reloaded[0].ages.length).assertEqual(2); expect(reloaded[0].speed).assertEqual(1.2);
        expect((await Speech.voices()).some((item) => item.id === voice.id)).assertFalse();
        voice.hidden = true; await VoiceLibrary.save(voice); expect((await Speech.voices(true)).some((item) => item.id === voice.id)).assertFalse();
        await VoiceLibrary.restore(); expect((await Speech.voices(true)).some((item) => item.id === voice.id)).assertTrue();
      } finally { await Library.setSetting('voiceProfiles', profiles); await Library.setSetting('voiceOrder', order); }
    });
    it('epubRecoversFromInterruptedExtractionAndSkipsEmptyCoverPage', 0, async () => {
      const uri = '/data/storage/el2/base/files/cover2.epub'; const root = Library.context.cacheDir + '/epub-regression';
      const first = await BookTasks.index(uri, '封面回归.epub', root); expect(fs.accessSync(first.cover)).assertTrue();
      fs.unlinkSync(first.cache + '/.ready'); fs.unlinkSync(first.chapters[0].path);
      const rebuilt = await BookTasks.index(uri, '封面回归.epub', root);
      expect(fs.accessSync(rebuilt.cover)).assertTrue(); expect((await BookTasks.chapter(rebuilt, 0)).join('').includes('本节没有文字内容')).assertFalse();
      expect((await BookTasks.chapter(rebuilt, 0)).join('').length > 10).assertTrue();
      const paragraphs = await BookTasks.chapter(rebuilt, 0); const query = paragraphs.find((text: string) => text.length >= 4)!.substring(0, 4).trim();
      const hits = await BookTasks.search(rebuilt, 0, query, 20); expect(hits.length > 0).assertTrue();
      expect(paragraphs[hits[0].paragraph].substring(hits[0].character, hits[0].character + hits[0].length)).assertEqual(query);
    });
  });
}
