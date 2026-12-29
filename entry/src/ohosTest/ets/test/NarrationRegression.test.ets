import { describe, it, expect, beforeAll } from '@ohos/hypium';
import { abilityDelegatorRegistry } from '@kit.TestKit';
import { fileIo as fs } from '@kit.CoreFileKit';
import { util } from '@kit.ArkTS';
import { Library } from '../../../main/ets/service/Library';
import { Speech } from '../../../main/ets/service/Speech';
import { BookTasks } from '../../../main/ets/service/BookTasks';
import { Role, Cast } from '../../../main/ets/model/Listening';

export default function narrationRegressionTest(): void {
  describe('NarrationRegression', () => {
    beforeAll(async () => {
      if (Library.context) { return; }
      const delegator = abilityDelegatorRegistry.getAbilityDelegator(); const monitor: abilityDelegatorRegistry.AbilityMonitor = { abilityName: 'EntryAbility' };
      await delegator.addAbilityMonitor(monitor); await delegator.startAbility({ bundleName: 'com.yueting.reader', abilityName: 'EntryAbility' });
      const ability = await delegator.waitAbilityMonitor(monitor, 10000); await Library.init(ability.context); await delegator.removeAbilityMonitor(monitor);
    });
    it('startingMidSentenceReportsTheRequestedCharacterAnchor', 0, async () => {
      const path = Library.context.filesDir + '/start-anchor.txt'; const file = fs.openSync(path, fs.OpenMode.CREATE | fs.OpenMode.READ_WRITE | fs.OpenMode.TRUNC);
      try { fs.writeSync(file.fd, new util.TextEncoder().encodeInto('第一章 山路\n清晨的山路通向远方，书页轻轻翻动，故事还在继续。').buffer); } finally { fs.closeSync(file); }
      const book = await Library.import(path); book.chapter = 0; book.paragraph = (await BookTasks.chapter(book, 0)).findIndex((text: string) => text.includes('清晨')); book.character = 5;
      expect(book.paragraph >= 0).assertTrue(); const cast = new Cast(); const role = new Role(); role.name = '旁白'; cast.roles = [role]; await Speech.saveCast(book.id, cast);
      let first = -1; let failure = ''; Speech.onPosition = (_: number, __: number, character: number): void => { if (first < 0) { first = character; } };
      const pending = Speech.start(book).catch((e: Error) => { failure = e.message; });
      try { const deadline = Date.now() + 10000; while (first < 0 && !failure && Date.now() < deadline) { await new Promise<void>((done) => setTimeout(done, 100)); } expect(failure).assertEqual(''); expect(first).assertEqual(5); }
      finally { Speech.onPosition = undefined; await Speech.stop(); await pending; }
    });
    it('pluginNarrationContinuesAcrossSentencesChaptersAndHome', 0, async () => {
      const voice = (await Speech.voices()).find((v) => v.voiceId === 'celia:cl_14'); expect(!!voice).assertTrue(); if (!voice) { return; }
      const path = Library.context.filesDir + '/continuous-audio.txt';
      const source = '第一章 清晨\n清晨，书店开门了。\n小雨说：“早上好。”\n第二章 午后\n风轻轻吹过窗边。\n陈叔说：“请坐。”\n第三章 傍晚\n' + '书页轻轻翻动，故事还在继续。\n'.repeat(24);
      const file = fs.openSync(path, fs.OpenMode.CREATE | fs.OpenMode.READ_WRITE | fs.OpenMode.TRUNC);
      try { fs.writeSync(file.fd, new util.TextEncoder().encodeInto(source).buffer); } finally { fs.closeSync(file); }
      const book = await Library.import(path); book.chapter = 0; book.paragraph = 0; book.character = 0;
      const cast = new Cast(); const narrator = new Role(); narrator.name = '旁白'; narrator.voice = voice.id; narrator.speed = 1.5; cast.roles = [narrator]; await Speech.saveCast(book.id, cast);
      let failure = ''; const pending = Speech.start(book).catch((e: Error) => { failure = e.message; });
      try {
        const deadline = Date.now() + 55000;
        while (Speech.position.bookId !== book.id || Speech.position.chapter < 1) { if (failure || Date.now() > deadline) { break; } await new Promise<void>((done) => setTimeout(done, 500)); }
        expect(failure).assertEqual(''); expect(Speech.position.chapter >= 1).assertTrue(); expect(Speech.playing).assertTrue();
        const before = Speech.position.chapter * 10000 + Speech.position.paragraph * 100 + Speech.position.character;
        const delegator = abilityDelegatorRegistry.getAbilityDelegator(); await delegator.executeShellCommand('uitest uiInput keyEvent Home', 5000);
        await new Promise<void>((done) => setTimeout(done, 16000));
        const after = Speech.position.chapter * 10000 + Speech.position.paragraph * 100 + Speech.position.character;
        expect(failure).assertEqual(''); expect(Speech.playing).assertTrue(); expect(after > before).assertTrue();
        console.info('JYNARRATION background continued from=' + before + ' to=' + after);
      } finally { await Speech.stop(); await pending; await abilityDelegatorRegistry.getAbilityDelegator().startAbility({ bundleName: 'com.yueting.reader', abilityName: 'EntryAbility' }); }
    });
    it('previewOwnerIsIndependentOfSharedVoiceAndAllPluginProfilesHaveMetadata', 0, async () => {
      const voices = await Speech.voices(); const plugin = voices.filter((v) => v.provider === 'plugin');
      expect(plugin.length > 0).assertTrue(); expect(plugin.every((v) => v.gender !== '未知' && v.ages.length > 0 && v.description.length > 0)).assertTrue();
      const voice = plugin[0]; let failure = ''; const pending = Speech.preview(voice, 1, 'role:旁白').catch((e: Error) => { failure = e.message; });
      await new Promise<void>((done) => setTimeout(done, 300));
      expect(Speech.previewing('role:旁白')).assertTrue(); expect(Speech.previewing('role:妈妈')).assertFalse();
      await Speech.stop(); await pending; expect(failure).assertEqual('');
    });
    it('dialogueBookPlaysForNinetySecondsAndResumes', 0, async () => {
      const voice = (await Speech.voices()).find((item) => item.voiceId === 'celia:cl_14'); expect(!!voice).assertTrue(); if (!voice) { return; }
      const book = await Library.import('/data/storage/el2/base/files/dialogue-regression.txt'); book.chapter = 0; book.paragraph = 0; book.character = 0;
      const cast = new Cast(); const narrator = new Role(); narrator.name = '旁白'; narrator.voice = voice.id; narrator.speed = 1.5; cast.roles = [narrator]; cast.enabled = false;
      await Speech.saveCast(book.id, cast); const positions: Set<string> = new Set(); let failure = '';
      Speech.onPosition = (chapter: number, paragraph: number, character: number): void => { positions.add(chapter + ':' + paragraph + ':' + character); };
      const pending = Speech.start(book).catch((error: Error) => { failure = error.message; }); const started = Date.now(); const delegator = abilityDelegatorRegistry.getAbilityDelegator();
      try {
        while (!failure && Date.now() - started < 95000) {
          await new Promise<void>((done) => setTimeout(done, 1000)); expect(Speech.playing).assertTrue();
          if (Date.now() - started >= 10000 && Date.now() - started < 11000) { await delegator.executeShellCommand('uitest uiInput keyEvent Home', 5000); }
        }
        expect(failure).assertEqual(''); expect(positions.size >= 20).assertTrue();
        await Speech.pause(); expect(Speech.playing).assertFalse();
        const paused = Speech.position.chapter + ':' + Speech.position.paragraph + ':' + Speech.position.character; let first = '';
        Speech.onPosition = (chapter: number, paragraph: number, character: number): void => { if (!first) { first = chapter + ':' + paragraph + ':' + character; } };
        const resumed = Speech.toggle(book).catch((error: Error) => { failure = error.message; }); const deadline = Date.now() + 12000;
        while (!first && !failure && Date.now() < deadline) { await new Promise<void>((done) => setTimeout(done, 100)); }
        expect(failure).assertEqual(''); expect(first).assertEqual(paused); await Speech.stop(); await resumed;
        console.info('JYNARRATION long dialogue elapsedMs=' + (Date.now() - started) + ' positions=' + positions.size + ' resume=ok');
      } finally { Speech.onPosition = undefined; await Speech.stop(); await pending; await delegator.startAbility({ bundleName: 'com.yueting.reader', abilityName: 'EntryAbility' }); }
    });
    it('systemNarrationContinuesWithScreenOffAndPauseCanResume', 0, async () => {
      const voice = (await Speech.voices()).find((v) => v.provider === 'system'); expect(!!voice).assertTrue(); if (!voice) { return; }
      const path = Library.context.filesDir + '/system-continuous-audio.txt';
      const file = fs.openSync(path, fs.OpenMode.CREATE | fs.OpenMode.READ_WRITE | fs.OpenMode.TRUNC);
      try { fs.writeSync(file.fd, new util.TextEncoder().encodeInto('第一章 清晨\n' + '清晨的微风轻轻吹过，山路通向远方。\n'.repeat(30)).buffer); } finally { fs.closeSync(file); }
      const book = await Library.import(path); book.chapter = 0; book.paragraph = 0; book.character = 0;
      const cast = new Cast(); const role = new Role(); role.name = '旁白'; role.voice = voice.id; role.speed = 1.5; cast.roles = [role]; await Speech.saveCast(book.id, cast);
      let failure = ''; const pending = Speech.start(book).catch((e: Error) => { failure = e.message; }); const delegator = abilityDelegatorRegistry.getAbilityDelegator(); let screenOff = false;
      try {
        await new Promise<void>((done) => setTimeout(done, 5000)); expect(failure).assertEqual(''); expect(Speech.playing).assertTrue();
        const before = Speech.position.paragraph * 1000 + Speech.position.character;
        await delegator.executeShellCommand('uitest uiInput keyEvent Power', 5000); screenOff = true;
        await new Promise<void>((done) => setTimeout(done, 12000));
        expect(failure).assertEqual(''); expect(Speech.playing).assertTrue(); expect(Speech.position.paragraph * 1000 + Speech.position.character > before).assertTrue();
        await delegator.executeShellCommand('uitest uiInput keyEvent Power', 5000); screenOff = false;
        await Speech.pause(); expect(Speech.playing).assertFalse(); expect(Speech.activeBookId).assertEqual(book.id);
        const resumed = Speech.toggle(book).catch((e: Error) => { failure = e.message; }); await new Promise<void>((done) => setTimeout(done, 1000));
        expect(Speech.playing).assertTrue(); await Speech.stop(); await resumed; expect(failure).assertEqual('');
      } finally { await Speech.stop(); await pending; if (screenOff) { await delegator.executeShellCommand('uitest uiInput keyEvent Power', 5000); } await delegator.startAbility({ bundleName: 'com.yueting.reader', abilityName: 'EntryAbility' }); }
    });
  });
}
