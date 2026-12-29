import { describe, it, expect } from '@ohos/hypium';
import { abilityDelegatorRegistry } from '@kit.TestKit';
import { common } from '@kit.AbilityKit';
import { preferences } from '@kit.ArkData';
import { fileIo as fs } from '@kit.CoreFileKit';
import { util } from '@kit.ArkTS';
import { Library } from '../../../main/ets/service/Library';
import { BookTasks } from '../../../main/ets/service/BookTasks';
import { Speech } from '../../../main/ets/service/Speech';
import { Cast, Role } from '../../../main/ets/model/Listening';
import { speechSegments, SpeechSegment, speechCacheMatches } from '../../../main/ets/service/SpeechSegments';
import { toPlayerSentences } from '../../../main/ets/service/PlayerView';

class Round3OwnedPlayerFixture {
  tag: string = '';
  id: string = '';
}
const ORIGINAL_PARAGRAPH: string = '青禾说：“今天我们把地图放在书桌上，先沿着窗边的光线寻找屋外的石板路，再慢慢记下每个转弯的位置。请你在纸上画一条蓝线，从入口一直延伸到花园的小门，然后把每一个方向都写清楚。”林舟把木尺放在桌上，仔细比较每段路线。';
function ownedPath(context: common.UIAbilityContext, tag: string): string { return context.filesDir + '/round3-player-' + tag + '.txt'; }
function markerPath(context: common.UIAbilityContext): string { return context.filesDir + '/round3-player-fixture-marker.json'; }
function writeNew(path: string, text: string): void {
  if (fs.accessSync(path)) { throw new Error('Round3 player fixture already exists; do not overwrite'); }
  const file = fs.openSync(path, fs.OpenMode.CREATE | fs.OpenMode.WRITE_ONLY);
  try { fs.writeSync(file.fd, new util.TextEncoder().encodeInto(text).buffer); } finally { fs.closeSync(file); }
}
async function contextForFixture(): Promise<common.UIAbilityContext> {
  const delegator = abilityDelegatorRegistry.getAbilityDelegator();
  const monitor: abilityDelegatorRegistry.AbilityMonitor = { abilityName: 'EntryAbility' };
  await delegator.addAbilityMonitor(monitor);
  let context: common.UIAbilityContext;
  try {
    await delegator.startAbility({ bundleName: 'com.yueting.reader', abilityName: 'EntryAbility' });
    const ability = await delegator.waitAbilityMonitor(monitor, 10000);
    context = ability.context;
  } finally { await delegator.removeAbilityMonitor(monitor); }
  await Library.init(context);
  return context;
}

// Explicitly run alone on the coordinator's disposable, account-free emulator.
// This test stores only per-fixture analysis cache; no remote analysis is needed.
export default function round3PlayerFixture(): void {
  describe('Round3PlayerFixture', () => {
    it('prepare', 0, async () => {
      const context = await contextForFixture();
      if (fs.accessSync(markerPath(context))) { throw new Error('Existing Round3 player marker: run explicit cleanup before preparing again'); }
      if (Speech.activeBookId) { throw new Error('Do not prepare with an active listening session'); }
      if ((await Library.setting('castEnabled', 'true')) !== 'true') { throw new Error('Use a disposable emulator with default multirole enabled; test does not modify preferences'); }
      const voice = (await Speech.voices()).find((item) => item.id === 'system:13' && item.provider === 'system' && !item.downloadable);
      expect(!!voice).assertTrue();
      if (!voice) { throw new Error('Preinstalled offline system:13 required; no online voice substitution'); }
      const owned = new Round3OwnedPlayerFixture(); owned.tag = util.generateRandomUUID();
      const path = ownedPath(context, owned.tag);
      const titles: string[] = ['第一章 地图', '第二章 山路', '第三章 花园'];
      const paragraphs: string[] = [];
      for (const title of titles) {
        paragraphs.push(title);
        paragraphs.push(ORIGINAL_PARAGRAPH);
        for (let i = 1; i <= 28; i++) {
          paragraphs.push('原创段落 ' + i + '。林舟沿着木桥慢慢走过，青禾把地图折好收进帆布包，静静听着风吹过树梢的声音。我们在石阶转角处休息了一会儿。');
        }
      }
      paragraphs.push('Round3 自测唯一标记 ' + owned.tag);
      writeNew(path, paragraphs.join('\n'));
      let markerWritten = false;
      try {
        owned.id = await BookTasks.identity(path);
        const collision = await Library.db().querySql('SELECT id FROM books WHERE id=?', [owned.id]);
        try { if (collision.goToFirstRow()) { throw new Error('Fixture collision; refuse to mutate an existing book'); } } finally { collision.close(); }
        writeNew(markerPath(context), JSON.stringify(owned)); markerWritten = true;
        console.info('R3PLAYER_FIXTURE created tag=' + owned.tag);
        const book = await Library.import(path);
        if (book.id !== owned.id || book.uri !== path || book.chapters.length !== 3) { throw new Error('Round3 three-chapter fixture mismatch'); }
        const cast = new Cast(); cast.updated = Date.now();
        const narrator = new Role(); narrator.name = '旁白'; narrator.voice = voice.id; narrator.voiceSelection = 'manual'; narrator.speed = 0.5;
        const actor = new Role(); actor.name = '青禾'; actor.voice = voice.id; actor.voiceSelection = 'manual'; actor.speed = 0.5;
        cast.roles = [narrator, actor];
        // Deliberately avoid Speech.saveCast which updates the global castBooks.
        await Library.setSetting('cast:' + book.id, JSON.stringify(cast));
        let targetParagraph = -1; let targetSpan = -1; let targetStart = -1; let targetSegment = -1;
        for (let chapter = 0; chapter < 3; chapter++) {
          const source = await BookTasks.chapter(book, chapter);
          const segments = speechSegments(source);
          for (const segment of segments) { if (segment.dialogue) { segment.role = actor.name; } }
          if (!speechCacheMatches(speechSegments(source), segments) || !segments.every((item: SpeechSegment) => item.role === narrator.name || item.role === actor.name)) {
            throw new Error('Unusable offline fixture turn cache');
          }
          await Library.setSetting('turns:' + book.id + ':' + chapter, JSON.stringify(segments));
          if (chapter === 0) {
            targetParagraph = source.findIndex((line: string) => line === ORIGINAL_PARAGRAPH);
            const turns = toPlayerSentences(segments);
            const target = turns.find((item) => item.paragraph === targetParagraph && item.dialogue);
            if (!target) { throw new Error('No clickable dialogue in fixture'); }
            targetSpan = target.index; targetStart = target.start;
            const original = segments.find((item: SpeechSegment) => item.paragraph === targetParagraph && item.start === targetStart);
            if (!original) { throw new Error('Expected source coordinate missing'); }
            targetSegment = original.id;
          }
          if (chapter === 2) {
            const point = segments.find((item: SpeechSegment) => item.paragraph >= 2 && item.start > 0);
            if (!point) { throw new Error('No nonzero chapter start fixture coordinate'); }
            book.chapter = chapter; book.paragraph = point.paragraph; book.character = point.start;
          }
        }
        expect(targetParagraph >= 0 && targetSpan >= 0 && targetStart > 0 && targetSegment >= 0).assertTrue();
        await Library.progress(book, 7000);
        console.info('R3PLAYER_FIXTURE ready tag=' + owned.tag + ' id=' + owned.id +
          ' paragraph=' + targetParagraph + ' span=' + targetSpan + ' character=' + targetStart + ' segment=' + targetSegment);
      } finally {
        // A written marker intentionally survives preparation failure so that
        // the explicit cleanup case can prove ownership and undo this fixture.
        if (!markerWritten && fs.accessSync(path)) { fs.unlinkSync(path); }
      }
    });
    it('cleanup', 0, async () => {
      const context = await contextForFixture();
      const marker = markerPath(context);
      if (!fs.accessSync(marker)) { console.info('R3PLAYER_FIXTURE cleanup no marker'); return; }
      const owned = JSON.parse(fs.readTextSync(marker)) as Round3OwnedPlayerFixture;
      if (!/^[a-f0-9-]{36}$/i.test(owned.tag) || !/^[a-f0-9]{64}$/i.test(owned.id)) { throw new Error('Unrecognized ownership marker; refuse cleanup'); }
      const path = ownedPath(context, owned.tag);
      if (!fs.accessSync(path) || await BookTasks.identity(path) !== owned.id) { throw new Error('Owned fixture content not found or changed; refuse cleanup'); }
      if (Speech.activeBookId && Speech.activeBookId !== owned.id) { throw new Error('A different book is speaking; refuse cleanup'); }
      if (Speech.activeBookId === owned.id) { await Speech.stop('r3-player-cleanup'); }
      const rows = await Library.db().querySql('SELECT uri FROM sources WHERE book_id=?', [owned.id]);
      try { while (rows.goToNextRow()) { if (rows.getString(0) !== path) { throw new Error('Unexpected source shares fixture id; refuse cleanup'); } } } finally { rows.close(); }
      // Remove only exact per-fixture state. No global preferences are changed.
      const pref = await preferences.getPreferences(context, { name: 'reading' });
      await pref.delete('cast:' + owned.id);
      for (let chapter = 0; chapter < 3; chapter++) { await pref.delete('turns:' + owned.id + ':' + chapter); }
      await pref.flush();
      const db = Library.db();
      db.beginTransaction();
      try {
        await db.executeSql('DELETE FROM marks WHERE book_id=?', [owned.id]);
        await db.executeSql('DELETE FROM notes WHERE book_id=?', [owned.id]);
        await db.executeSql('DELETE FROM folder_books WHERE book_id=?', [owned.id]);
        await db.executeSql('DELETE FROM sources WHERE book_id=? AND uri=?', [owned.id, path]);
        await db.executeSql('DELETE FROM books WHERE id=?', [owned.id]);
        db.commit();
      } catch (error) { db.rollBack(); throw error as Error; }
      fs.unlinkSync(path); fs.unlinkSync(marker);
      console.info('R3PLAYER_FIXTURE cleanup done tag=' + owned.tag);
    });
  });
}
