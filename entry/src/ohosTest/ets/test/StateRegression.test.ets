import { describe, it, expect, beforeAll } from '@ohos/hypium';
import { abilityDelegatorRegistry } from '@kit.TestKit';
import { fileIo as fs } from '@kit.CoreFileKit';
import { util } from '@kit.ArkTS';
import { Book } from '../../../main/ets/model/Books';
import { Library } from '../../../main/ets/service/Library';
import { BookTasks } from '../../../main/ets/service/BookTasks';
import { Speech } from '../../../main/ets/service/Speech';
import { VoiceLibrary } from '../../../main/ets/service/VoiceLibrary';

export default function stateRegressionTest(): void {
  describe('StateRegression', () => {
    beforeAll(async () => {
      if (Library.context) { await Library.init(Library.context); return; }
      const delegator = abilityDelegatorRegistry.getAbilityDelegator(); const monitor: abilityDelegatorRegistry.AbilityMonitor = { abilityName: 'EntryAbility' };
      await delegator.addAbilityMonitor(monitor); await delegator.startAbility({ bundleName: 'com.yueting.reader', abilityName: 'EntryAbility' });
      const ability = await delegator.waitAbilityMonitor(monitor, 10000); await Library.init(ability.context); await delegator.removeAbilityMonitor(monitor);
    });
    it('fastVoiceChangesKeepBothSavedProfiles', 0, async () => {
      const saved = await Library.setting('voiceProfiles', '[]');
      try {
        const voices = await Speech.voices(true); expect(voices.length >= 2).assertTrue();
        voices[0].name = '并发资料甲'; voices[1].name = '并发资料乙';
        await Promise.all([VoiceLibrary.save(voices[0]), VoiceLibrary.save(voices[1])]);
        const reloaded = await Speech.voices(true);
        expect(reloaded.find((voice) => voice.id === voices[0].id)!.name).assertEqual('并发资料甲');
        expect(reloaded.find((voice) => voice.id === voices[1].id)!.name).assertEqual('并发资料乙');
      } finally { await Library.setSetting('voiceProfiles', saved); }
    });
    it('rapidNotesKeepEveryDistinctEntry', 0, async () => {
      const book = new Book(); book.id = 'regression-rapid-notes'; book.chapter = 2; book.paragraph = 3; book.character = 7;
      try {
        await Library.db().executeSql('DELETE FROM notes WHERE book_id=?', [book.id]);
        await Promise.all([Library.note(book, '引文甲', '想法甲'), Library.note(book, '引文乙', '想法乙'), Library.note(book, '引文丙', '想法丙'), Library.note(book, '引文丁', '想法丁')]);
        const notes = await Library.notes(book.id); expect(notes.length).assertEqual(4); expect(new Set(notes.map((note) => note.id)).size).assertEqual(4);
        expect(notes.every((note) => note.chapter === 2 && note.paragraph === 3 && note.character === 7)).assertTrue();
      } finally { await Library.db().executeSql('DELETE FROM notes WHERE book_id=?', [book.id]); }
    });
    it('folderRemovalAndReconnectPreserveOriginalsAndReadingData', 0, async () => {
      const roots = [Library.context.filesDir + '/shelf-regression-a', Library.context.filesDir + '/shelf-regression-b'];
      const paths = [roots[0] + '/folder-data-a.txt', roots[0] + '/folder-data-b.txt']; const ids: string[] = [];
      try {
        for (const root of roots) { if (!fs.accessSync(root)) { fs.mkdirSync(root); } }
        for (let i = 0; i < paths.length; i++) { const file = fs.openSync(paths[i], fs.OpenMode.CREATE | fs.OpenMode.READ_WRITE | fs.OpenMode.TRUNC); try { fs.writeSync(file.fd, new util.TextEncoder().encodeInto('第一章 清晨\n文件夹回归样本' + i + '，书页轻轻翻动。\n第二章 午后\n微风吹过窗边，故事还在继续。').buffer); } finally { fs.closeSync(file); } }
        const first = await Library.import(paths[0]); const second = await Library.import(paths[1]); ids.push(first.id, second.id);
        first.chapter = 1; first.paragraph = 1; first.character = 3; first.lastRead = Date.now(); await Library.progress(first); await Library.mark(first, '继续阅读'); await Library.note(first, '继续阅读', '保留笔记');
        for (const root of roots) { await Library.root(root); }
        await Library.link(roots[0], first.id); await Library.link(roots[0], second.id); await Library.link(roots[1], first.id);
        const folder = new Book(); folder.folderUri = roots[0]; await Library.remove(folder);
        expect((await Library.roots()).includes(roots[0])).assertFalse(); expect((await Library.books(roots[1])).some((book) => book.id === first.id)).assertTrue();
        expect((await Library.books()).some((book) => book.id === second.id)).assertFalse();
        expect(fs.accessSync(paths[0]) && fs.accessSync(paths[1])).assertTrue();
        await Library.root(roots[0]); const restored = await Library.import(paths[0], false, roots[0]); await Library.link(roots[0], restored.id);
        const ready = await Library.prepare(restored.id); expect(ready.chapter).assertEqual(1); expect(ready.paragraph).assertEqual(1); expect(ready.character).assertEqual(3);
        expect((await Library.marks(first.id)).some((mark) => mark.character === 3)).assertTrue(); expect((await Library.notes(first.id)).some((note) => note.text === '保留笔记')).assertTrue();
        expect((await BookTasks.chapter(ready, 1)).join('')).assertContain('微风吹过窗边');
        const hits = await BookTasks.search(ready, 1, '微风', 20); expect(hits.length).assertEqual(1);
        const paragraphs = await BookTasks.chapter(ready, 1); expect(paragraphs[hits[0].paragraph].substring(hits[0].character, hits[0].character + hits[0].length)).assertEqual('微风');
      } finally {
        for (const root of roots) { await Library.db().executeSql('DELETE FROM folder_books WHERE root_uri=?', [root]); await Library.db().executeSql('DELETE FROM roots WHERE uri=?', [root]); }
        for (const id of ids) { for (const table of ['marks', 'notes', 'sources', 'books']) { await Library.db().executeSql('DELETE FROM ' + table + ' WHERE ' + (table === 'books' ? 'id' : 'book_id') + '=?', [id]); } }
        for (const path of paths) { if (fs.accessSync(path)) { fs.unlinkSync(path); } }
        for (const root of roots) { if (fs.accessSync(root)) { fs.rmdirSync(root); } }
      }
    });
  });
}
