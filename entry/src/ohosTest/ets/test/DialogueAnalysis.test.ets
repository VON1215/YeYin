import { describe, it, expect, beforeAll } from '@ohos/hypium';
import { abilityDelegatorRegistry } from '@kit.TestKit';
import { fileIo as fs } from '@kit.CoreFileKit';
import { util } from '@kit.ArkTS';
import { Library } from '../../../main/ets/service/Library';
import { Speech } from '../../../main/ets/service/Speech';
import { SpeechSegment, speechSegments, speechCacheMatches } from '../../../main/ets/service/SpeechSegments';
import { BookTasks } from '../../../main/ets/service/BookTasks';
class SpeakerCheck { chapter: number = 0; text: string = ''; role: string = ''; }
class SpeakerAnswers { checks: SpeakerCheck[] = []; }
export default function dialogueAnalysisTest(): void {
  describe('DialogueAnalysis', () => {
    beforeAll(async () => {
      if (Library.context) { return; }
      const delegator = abilityDelegatorRegistry.getAbilityDelegator(); const monitor: abilityDelegatorRegistry.AbilityMonitor = { abilityName: 'EntryAbility' };
      await delegator.addAbilityMonitor(monitor); await delegator.startAbility({ bundleName: 'com.yueting.reader', abilityName: 'EntryAbility' });
      const ability = await delegator.waitAbilityMonitor(monitor, 10000); await Library.init(ability.context); await delegator.removeAbilityMonitor(monitor);
    });
    it('realModelMatchesIndependentDialogueAnswers', 0, async () => {
      const book = await Library.import('/data/storage/el2/base/files/dialogue-regression.txt');
      const file = fs.openSync('/data/storage/el2/base/files/dialogue-roles.json', fs.OpenMode.READ_ONLY); let answers: SpeakerAnswers;
      try { const data = new ArrayBuffer(fs.statSync(file.fd).size); fs.readSync(file.fd, data); answers = JSON.parse(util.TextDecoder.create().decodeToString(new Uint8Array(data))) as SpeakerAnswers; }
      finally { fs.closeSync(file); }
      let matched = 0; let checked = 0; const started = Date.now();
      for (let chapter = 0; chapter < book.chapters.length; chapter++) {
        book.chapter = chapter; const before = speechSegments(await BookTasks.chapter(book, chapter)); await Speech.analyze(book, (): void => {});
        const turns = JSON.parse(await Library.setting('turns:' + book.id + ':' + chapter, '[]')) as SpeechSegment[];
        expect(turns.map((turn) => turn.text).join('')).assertEqual(before.map((turn) => turn.text).join(''));
        for (const check of answers.checks.filter((item) => item.chapter === chapter)) {
          const actual = turns.find((turn) => turn.text.includes(check.text))?.role || '(missing)'; checked++;
          if (actual === check.role) { matched++; } else { console.info('JYDIALOGUE mismatch check=' + checked + ' expected=' + check.role + ' actual=' + actual); }
        }
      }
      console.info('JYDIALOGUE matched=' + matched + '/' + checked + ' elapsedMs=' + (Date.now() - started));
      expect(checked).assertEqual(28); expect(matched).assertEqual(checked);
    });
    it('narrationOnlyChapterFinishesWithoutRemoteAnalysis', 0, async () => {
      const path = Library.context.filesDir + '/纯旁白分析回归.txt';
      const paragraphs: string[] = []; for (let i = 0; i < 672; i++) { paragraphs.push('山间的书店在清晨开门。'); }
      const text = '第一章 清晨\n' + paragraphs.join('\n');
      const file = fs.openSync(path, fs.OpenMode.CREATE | fs.OpenMode.READ_WRITE | fs.OpenMode.TRUNC);
      try { fs.writeSync(file.fd, new util.TextEncoder().encodeInto(text).buffer); } finally { fs.closeSync(file); }
      const book = await Library.import(path); book.chapter = 0;
      try {
        const source = speechSegments(await BookTasks.chapter(book, 0)); const statuses: string[] = []; const started = Date.now();
        await Speech.analyze(book, (status: string): void => { statuses.push(status); });
        const turns = JSON.parse(await Library.setting('turns:' + book.id + ':0', '[]')) as SpeechSegment[];
        expect(speechCacheMatches(source, turns)).assertTrue(); expect(turns.every((turn) => turn.role === '旁白')).assertTrue();
        expect(statuses.includes('本章为旁白，无需在线识别')).assertTrue();
        console.info('JYDIALOGUE narration-only segments=' + turns.length + ' elapsedMs=' + (Date.now() - started));
      } finally { await Speech.clearCast(book.id); await Library.remove(book); fs.unlinkSync(path); }
    });
    it('unanalysedChapterUsesNarratorUntilExplicitAnalysis', 0, async () => {
      const book = await Library.import('/data/storage/el2/base/files/dialogue-regression.txt'); const paragraphs = await BookTasks.chapter(book, 0);
      book.chapter = 0; book.paragraph = paragraphs.findIndex((text) => text.includes('林夏说：')); book.character = paragraphs[book.paragraph].indexOf('“');
      expect(book.paragraph >= 0 && book.character >= 0).assertTrue();
      const cast = await Speech.cast(book.id); const enabled = await Library.setting('castEnabled', 'true'); const saved = await Library.setting('turns:' + book.id + ':0', ''); cast.enabled = false; await Speech.saveCast(book.id, cast); await Library.setSetting('castEnabled', 'true'); await Library.setSetting('turns:' + book.id + ':0', '');
      let firstRole = ''; let firstVoice = ''; let failure = '';
      const unsubscribe = Speech.subscribePosition((): void => { if (!firstRole) { firstRole = Speech.position.role; firstVoice = Speech.position.voiceId; } });
      const pending = Speech.start(book).catch((error: Error) => { failure = error.message; });
      try {
        const deadline = Date.now() + 20000; while (!firstRole && !failure && Date.now() < deadline) { await new Promise<void>((done) => setTimeout(done, 100)); }
        expect(failure).assertEqual(''); expect(firstRole).assertEqual('旁白'); expect(firstVoice).assertEqual(cast.roles.find((role) => role.name === '旁白')!.voice);
        await Speech.stop(); await pending; expect(await Library.setting('turns:' + book.id + ':0', '')).assertEqual('');
        await Speech.analyze(book, (): void => {}); firstRole = ''; firstVoice = '';
        const analysed = Speech.start(book).catch((error: Error) => { failure = error.message; });
        const ready = Date.now() + 20000; while (!firstRole && !failure && Date.now() < ready) { await new Promise<void>((done) => setTimeout(done, 100)); }
        await Speech.stop(); await analysed;
        expect(failure).assertEqual(''); expect(firstRole).assertEqual('林夏');
        expect(firstVoice).assertEqual((await Speech.cast(book.id)).roles.find((role) => role.name === '林夏')!.voice);
      } finally { unsubscribe(); await Speech.stop(); await pending; await Library.setSetting('castEnabled', enabled); await Library.setSetting('turns:' + book.id + ':0', saved); }
    });
    it('fiveVoicesRemainCorrectAcrossChapterPlayback', 0, async () => {
      const book = await Library.import('/data/storage/el2/base/files/dialogue-regression.txt'); book.chapter = 0; book.paragraph = 0; book.character = 0;
      const cast = await Speech.cast(book.id); const voices = (await Speech.voices()).filter((voice) => voice.voiceId.startsWith('celia:'));
      expect(voices.length >= 5).assertTrue(); expect(cast.roles.length >= 5).assertTrue();
      for (let chapter = 0; chapter < book.chapters.length; chapter++) {
        const source = speechSegments(await BookTasks.chapter(book, chapter)); const cached = JSON.parse(await Library.setting('turns:' + book.id + ':' + chapter, '[]')) as SpeechSegment[];
        expect(speechCacheMatches(source, cached)).assertTrue(); expect(cached.every((turn) => cast.roles.some((role) => role.name === turn.role))).assertTrue();
      }
      const expected: Map<string, string> = new Map();
      cast.roles.forEach((role, index: number) => { role.voice = voices[index % voices.length].id; role.speed = 1.7; expected.set(role.name, role.voice); });
      cast.enabled = true; await Speech.saveCast(book.id, cast); const enabled = await Library.setting('castEnabled', 'true'); await Library.setSetting('castEnabled', 'true');
      // Explicitly analysed chapters retain their assignments while audio is prepared ahead.
      const seen: Set<string> = new Set(); let wrong = false; let failure = ''; const started = Date.now();
      console.info('JYDIALOGUE config enabled=' + (await Speech.cast(book.id)).enabled + ' global=' + await Library.setting('castEnabled', 'true') + ' cachedRoles=' + Array.from(new Set((JSON.parse(await Library.setting('turns:' + book.id + ':0', '[]')) as SpeechSegment[]).map((turn) => turn.role))).join(','));
      const unsubscribe = Speech.subscribePosition((): void => { if (!seen.has(Speech.position.role)) { console.info('JYDIALOGUE heard=' + Speech.position.role + ' voice=' + Speech.position.voiceId); } seen.add(Speech.position.role); if (expected.get(Speech.position.role) !== Speech.position.voiceId) { wrong = true; } });
      const pending = Speech.start(book).catch((error: Error) => { failure = error.message; }); const session = Speech.sessionId();
      try {
        await abilityDelegatorRegistry.getAbilityDelegator().executeShellCommand('uitest uiInput keyEvent Home', 5000);
        while (!failure && !wrong && (seen.size < 5 || Speech.position.chapter < 1) && Date.now() - started < 140000) { await new Promise<void>((done) => setTimeout(done, 500)); if (Speech.sessionId() !== session) { throw new Error('Playback session changed during long regression; do not mix a restarted session into speaker coverage'); } }
        console.info('JYDIALOGUE observed=' + Array.from(seen).join(',') + ' wrong=' + wrong + ' chapter=' + Speech.position.chapter);
        expect(failure).assertEqual(''); expect(wrong).assertFalse(); expect(seen.size >= 5).assertTrue(); expect(Speech.position.chapter >= 1).assertTrue();
        console.info('JYDIALOGUE five voices routed roles=' + seen.size + ' chapter=' + Speech.position.chapter + ' elapsedMs=' + (Date.now() - started));
      } finally { unsubscribe(); await Speech.stop(); await pending; await Library.setSetting('castEnabled', enabled); }
    });
    it('cachedSpeakerRolesSurviveVoiceEditsAndPlayback', 0, async () => {
      const book = await Library.import('/data/storage/el2/base/files/dialogue-regression.txt'); const cast = await Speech.cast(book.id);
      console.info('JYDIALOGUE cast names=' + cast.roles.map((role) => role.name).join(',') + ' enabled=' + cast.enabled);
      for (let chapter = 0; chapter < book.chapters.length; chapter++) {
        const before = speechSegments(await BookTasks.chapter(book, chapter));
        const turns = JSON.parse(await Library.setting('turns:' + book.id + ':' + chapter, '[]')) as SpeechSegment[];
        console.info('JYDIALOGUE cache chapter=' + chapter + ' count=' + turns.length + ' source=' + before.length + ' dialogue=' + turns.filter((turn) => turn.dialogue).length + ' roles=' + Array.from(new Set(turns.map((turn) => turn.role))).join(','));
        expect(speechCacheMatches(before, turns)).assertTrue();
        if (chapter === 1) { expect(turns.some((turn) => turn.role === '许岚')).assertTrue(); }
      }
    });
  });
}
