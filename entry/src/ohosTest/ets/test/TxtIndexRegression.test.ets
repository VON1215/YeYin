import { describe, it, expect, beforeAll } from '@ohos/hypium';
import { abilityDelegatorRegistry } from '@kit.TestKit';
import { fileIo as fs } from '@kit.CoreFileKit';
import { util } from '@kit.ArkTS';
import { Book, Chapter } from '../../../main/ets/model/Books';
import { Library } from '../../../main/ets/service/Library';
import { BookTasks } from '../../../main/ets/service/BookTasks';

const SOURCE = '第一章：起点\r\n简页目录回归2026-12-22公开样本。\r\n第二章：远方\r\n先前的故事还在继续。\r\n第一部电影，是今年上映的作品。\r\n小舟继续读着窗边的那封信，春风吹过。\r\n第三章：重逢\r\n故事走向远方。';
async function fixture(): Promise<Book> {
  const path = Library.context.filesDir + '/txt-index-regression.txt'; const file = fs.openSync(path, fs.OpenMode.CREATE | fs.OpenMode.READ_WRITE | fs.OpenMode.TRUNC);
  try { fs.writeSync(file.fd, new util.TextEncoder().encodeInto(SOURCE).buffer); } finally { fs.closeSync(file); }
  return await BookTasks.index(path, '公开目录回归.txt', Library.context.cacheDir + '/txt-index-regression');
}
async function cleanup(book: Book): Promise<void> {
  for (const table of ['marks', 'notes', 'sources', 'books']) { await Library.db().executeSql('DELETE FROM ' + table + ' WHERE ' + (table === 'books' ? 'id' : 'book_id') + '=?', [book.id]); }
  for (const chapter of [0, 1, 2, 3]) { await Library.setSetting('turns:' + book.id + ':' + chapter, ''); }
  await Library.setSetting('castChapters:' + book.id, '[]'); if (fs.accessSync(book.uri)) { fs.unlinkSync(book.uri); }
}
export default function txtIndexRegressionTest(): void {
  describe('TxtIndexRegression', () => {
    beforeAll(async () => {
      if (Library.context) { return; }
      const delegator = abilityDelegatorRegistry.getAbilityDelegator(); const monitor: abilityDelegatorRegistry.AbilityMonitor = { abilityName: 'EntryAbility' };
      await delegator.addAbilityMonitor(monitor); await delegator.startAbility({ bundleName: 'com.yueting.reader', abilityName: 'EntryAbility' });
      const ability = await delegator.waitAbilityMonitor(monitor, 10000); await Library.init(ability.context); await delegator.removeAbilityMonitor(monitor);
    });
    it('numberedFilmsRemainBodyText', 0, async () => {
      const book = await fixture();
      try { expect(book.chapters.length).assertEqual(3); expect((await BookTasks.chapter(book, 1)).join('')).assertContain('第一部电影，是今年上映的作品。'); }
      finally { await cleanup(book); }
    });
    for (const reopen of [true, false]) {
      it(reopen ? 'openingLegacyIndexPreservesSourceAnchors' : 'reimportingLegacyIndexPreservesSourceAnchors', 0, async () => {
        const book = await fixture(); const encoder = new util.TextEncoder(); const old = JSON.parse(JSON.stringify(book)) as Book; old.parserVersion = 2; old.chapters = [];
        for (const title of ['第一章：起点', '第二章：远方', '第一部电影，是今年上映的作品。', '第三章：重逢']) { const chapter = new Chapter(); chapter.title = title; const offset = SOURCE.indexOf(title); chapter.start = offset > 0 ? encoder.encodeInto(SOURCE.substring(0, offset)).length : 0; if (old.chapters.length) { old.chapters[old.chapters.length - 1].end = chapter.start; } old.chapters.push(chapter); }
        old.chapters[old.chapters.length - 1].end = encoder.encodeInto(SOURCE).length; old.chapter = 2; old.paragraph = 1; old.character = 5; old.lastRead = Date.now(); old.fingerprint = await BookTasks.info(old.uri);
        try {
          await Library.db().executeSql('INSERT OR REPLACE INTO books(id,metadata,visible,chapter,paragraph,last_read,character) VALUES(?,?,1,?,?,?,?)', [old.id, JSON.stringify(old), old.chapter, old.paragraph, old.lastRead, old.character]);
          await Library.mark(old, '读着窗边'); await Library.note(old, '读着窗边', '目录升级保留原文位置'); await Library.setSetting('turns:' + old.id + ':2', '[{"role":"旧片段"}]'); await Library.setSetting('castChapters:' + old.id, '[2]');
          const ready = reopen ? await Library.prepare(old.id) : await Library.import(old.uri);
          expect(ready.chapters.length).assertEqual(3); const paragraphs = await BookTasks.chapter(ready, ready.chapter);
          expect(paragraphs[ready.paragraph].substring(ready.character)).assertEqual('着窗边的那封信，春风吹过。');
          const mark = (await Library.marks(old.id))[0]; const note = (await Library.notes(old.id))[0];
          expect(mark.chapter).assertEqual(ready.chapter); expect(mark.paragraph).assertEqual(ready.paragraph); expect(mark.character).assertEqual(5);
          expect(note.chapter).assertEqual(ready.chapter); expect(note.paragraph).assertEqual(ready.paragraph); expect(note.text).assertEqual('目录升级保留原文位置');
          expect(await Library.setting('turns:' + old.id + ':2', '')).assertEqual(''); expect(await Library.setting('castChapters:' + old.id, '[]')).assertEqual('[]');
        } finally { await cleanup(book); }
      });
    }
  });
}
