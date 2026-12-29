import { describe, it, expect, beforeAll } from '@ohos/hypium';
import { abilityDelegatorRegistry } from '@kit.TestKit';
import { fileIo as fs, fileUri } from '@kit.CoreFileKit';
import { util } from '@kit.ArkTS';
import { Library } from '../../../main/ets/service/Library';
import { BookTasks } from '../../../main/ets/service/BookTasks';
import { ReplacementStore } from '../../../main/ets/service/ReplacementStore';
import { ReplacementRule, replaceText } from '../../../main/ets/service/Replacements';
import { Speech } from '../../../main/ets/service/Speech';
import { Plugins } from '../../../main/ets/service/Plugins';
import { PluginRecord, PluginTts, PluginVoice, Cast, Role } from '../../../main/ets/model/Listening';

function rule(from: string, to: string): ReplacementRule { const result = new ReplacementRule(); result.from = from; result.to = to; return result; }
function write(path: string, text: string): void { const file = fs.openSync(path, fs.OpenMode.CREATE | fs.OpenMode.READ_WRITE | fs.OpenMode.TRUNC); try { fs.writeSync(file.fd, new util.TextEncoder().encodeInto(text).buffer); } finally { fs.closeSync(file); } }
export default function globalReplacementsTest(): void {
  describe('GlobalReplacements', () => {
    beforeAll(async () => {
      if (Library.context) { return; }
      const delegator = abilityDelegatorRegistry.getAbilityDelegator(); const monitor: abilityDelegatorRegistry.AbilityMonitor = { abilityName: 'EntryAbility' };
      await delegator.addAbilityMonitor(monitor); await delegator.startAbility({ bundleName: 'com.yueting.reader', abilityName: 'EntryAbility' });
      const ability = await delegator.waitAbilityMonitor(monitor, 10000); await Library.init(ability.context); await delegator.removeAbilityMonitor(monitor);
    });
    it('defaultOffBookOverridesAndVersionsAreIndependent', 0, async () => {
      const saved = await Library.setting(ReplacementStore.key, '{"version":"0","rules":[]}'); const id = 'global-rules-native'; const source = '小舟看旧书。';
      try {
        await ReplacementStore.enable(id, false); await Library.setSetting('replacements:' + id, JSON.stringify([rule('小舟', '本书人物')]));
        await ReplacementStore.saveGlobal([rule('小舟', '全局人物'), rule('旧书', '新书')]);
        const off = await ReplacementStore.snapshot(id); expect(off.enabled).assertFalse(); expect((await ReplacementStore.snapshot(id + '-new')).enabled).assertFalse();
        expect(replaceText(source, off.rules).text).assertEqual('本书人物看旧书。');
        await ReplacementStore.enable(id, true); const on = await ReplacementStore.snapshot(id);
        expect(replaceText(source, on.rules).text).assertEqual('本书人物看新书。'); expect(on.version !== off.version).assertTrue();
        expect((await ReplacementStore.snapshot(id + '-new')).enabled).assertFalse();
        await ReplacementStore.saveGlobal([rule('旧书', '图书')]); const changed = await ReplacementStore.snapshot(id); expect(changed.version !== on.version).assertTrue();
        const display = replaceText(source, changed.rules); expect(display.text).assertEqual('本书人物看图书。'); expect(display.anchors[display.anchors.length - 1]).assertEqual(source.length);
        await ReplacementStore.enable(id, false); expect(replaceText(source, (await ReplacementStore.snapshot(id)).rules).text).assertEqual('本书人物看旧书。');
      } finally { await Library.setSetting(ReplacementStore.key, saved); await Library.setSetting('replacements:' + id, '[]'); await ReplacementStore.enable(id, false); }
    });
    it('fileImportMergesAndRejectsInvalidWithoutChangingSavedRules', 0, async () => {
      const saved = await Library.setting(ReplacementStore.key, '{"version":"0","rules":[]}'); const path = Library.context.filesDir + '/replacement-import-native.json';
      try {
        await ReplacementStore.saveGlobal([rule('旧书', '旧值'), rule('保留', '原值')]);
        write(path, '\uFEFF[{"from":"旧书","to":"新书"},{"pattern":"广告","replacement":"","isRegex":false}]');
        const merged = await ReplacementStore.importFile(fileUri.getUriFromPath(path)); expect(merged.length).assertEqual(3); expect(merged.find((item: ReplacementRule) => item.from === '旧书')?.to).assertEqual('新书');
        const before = await Library.setting(ReplacementStore.key, '');
        for (const invalid of ['[{"from":"有效","to":"甲"},{"from":"","to":"乙"}]', '[{"pattern":".*","replacement":"","isRegex":true}]', '{}']) {
          write(path, invalid); let rejected = false; try { await ReplacementStore.importFile(path); } catch (_) { rejected = true; }
          expect(rejected).assertTrue(); expect(await Library.setting(ReplacementStore.key, '')).assertEqual(before);
        }
        write(path, '# 测试规则\n新书=>图书\n广告=>'); const fromText = await ReplacementStore.importFile(path); expect(fromText.find((item: ReplacementRule) => item.from === '新书')?.to).assertEqual('图书');
      } finally { await Library.setSetting(ReplacementStore.key, saved); if (fs.accessSync(path)) { fs.unlinkSync(path); } }
    });
    it('prepareUiFixture', 0, async () => {
      await Library.setSetting('globalRulesUiBackup', await Library.setting(ReplacementStore.key, '{"version":"0","rules":[]}'));
      await ReplacementStore.saveGlobal([rule('旧书', '新书')]);
      for (const name of ['全局规则测试甲', '全局规则测试乙']) {
        const path = Library.context.filesDir + '/' + name + '.txt'; write(path, '第一章 规则核对\n小舟带着旧书来到书店。\n小舟说：“这本旧书很有意思。”\n第二章 继续核对\n书店里还有旧书。\n' + name + '的独立测试记录。');
        const book = await Library.import(path); book.chapter = 0; book.paragraph = 0; book.character = 0; await Library.progress(book);
        await Library.setSetting('replacements:' + book.id, JSON.stringify([rule('书店', '阅览室')])); await Library.setSetting('replacementVersion:' + book.id, String(Date.now())); await ReplacementStore.enable(book.id, false);
        expect((await BookTasks.chapter(book, 0)).join('')).assertContain('旧书');
      }
    });
    it('speechUsesEffectiveRulesAndRefreshesFutureAudioWithoutRestart', 0, async () => {
      const saved = await Library.setting(ReplacementStore.key, '{"version":"0","rules":[]}'); const savedPlugins = await Library.setting('plugins', '[]');
      const directory = Library.context.cacheDir + '/replacement-probe'; const path = directory + '/probe.txt'; let bookId = '';
      if (!fs.accessSync(directory)) { fs.mkdirSync(directory); }
      const record = new PluginRecord(); record.directory = directory; record.manifest.id = 'replacement-probe'; record.manifest.name = '替换测试'; record.manifest.permissions = ['tts'];
      record.manifest.contributes.tts = new PluginTts(); const voice = new PluginVoice(); voice.id = 'probe'; voice.name = '测试'; record.manifest.contributes.tts.voices = [voice];
      write(directory + '/bundle.js', 'globalThis.__plugin={synthesize:function(p){var a=qingye.config.get("inputs")||[];a.push(p.text);qingye.config.set("inputs",a);return {__bytes:new Uint8Array(32000),outputFormat:"pcm16le",sampleRate:16000};}};');
      const key = 'plugin:replacement-probe:inputs'; await Library.setSetting(key, '[]');
      let pending: Promise<void> = Promise.resolve(); let failure = '';
      try {
        await Library.setSetting('plugins', JSON.stringify([record])); Plugins.release();
        write(path, '第一章 规则核对\n' + '小舟带着旧书来到书店。\n'.repeat(10)); const book = await Library.import(path); bookId = book.id; book.chapter = 0; book.paragraph = 1; book.character = 0;
        await ReplacementStore.saveGlobal([rule('旧书', '新书')]); await Library.setSetting('replacements:' + book.id, JSON.stringify([rule('书店', '阅览室')])); await ReplacementStore.enable(book.id, false);
        const cast = new Cast(); const narrator = new Role(); narrator.name = '旁白'; narrator.voice = 'replacement-probe:probe'; cast.roles = [narrator]; await Speech.saveCast(book.id, cast);
        pending = Speech.start(book).catch((e: Error) => { failure = e.message; });
        let deadline = Date.now() + 10000; let inputs: string[] = [];
        while (Date.now() < deadline) { inputs = JSON.parse(await Library.setting(key, '[]')) as string[]; if (inputs.length) { break; } await new Promise<void>((done) => setTimeout(done, 100)); }
        expect(failure).assertEqual(''); expect(inputs.length > 0).assertTrue(); expect(inputs[0]).assertEqual('小舟带着旧书来到阅览室。'); const session = Speech.sessionId();
        await ReplacementStore.enable(book.id, true); Speech.refreshReplacements(book.id); deadline = Date.now() + 12000;
        while (Date.now() < deadline) { inputs = JSON.parse(await Library.setting(key, '[]')) as string[]; if (inputs.some((text: string) => text.includes('新书'))) { break; } await new Promise<void>((done) => setTimeout(done, 100)); }
        expect(failure).assertEqual(''); expect(inputs.some((text: string) => text === '小舟带着新书来到阅览室。')).assertTrue(); expect(Speech.sessionId()).assertEqual(session); expect(Speech.playing).assertTrue();
        expect((await BookTasks.chapter(book, 0)).join('')).assertContain('旧书');
      } finally {
        await Speech.stop(); await pending; await Library.setSetting('plugins', savedPlugins); Plugins.release(); await Library.setSetting(ReplacementStore.key, saved);
        if (bookId) { await Speech.clearCast(bookId); const book = await Library.find(bookId); if (book) { await Library.remove(book); } await ReplacementStore.enable(bookId, false); }
        for (const file of [path, directory + '/bundle.js']) { if (fs.accessSync(file)) { fs.unlinkSync(file); } } fs.rmdirSync(directory);
      }
    });
    it('cleanupUiFixture', 0, async () => {
      await Library.setSetting(ReplacementStore.key, await Library.setting('globalRulesUiBackup', '{"version":"0","rules":[]}'));
      for (const name of ['全局规则测试甲', '全局规则测试乙']) { const path = Library.context.filesDir + '/' + name + '.txt'; if (!fs.accessSync(path)) { continue; } const book = await Library.import(path); await Library.remove(book); await ReplacementStore.enable(book.id, false); fs.unlinkSync(path); }
    });
  });
}
