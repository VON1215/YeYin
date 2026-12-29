import { describe, it, beforeAll, expect } from '@ohos/hypium';
import { abilityDelegatorRegistry } from '@kit.TestKit';
import { fileIo as fs } from '@kit.CoreFileKit';
import { util } from '@kit.ArkTS';
import { Library } from '../../../main/ets/service/Library';
import { BookTasks } from '../../../main/ets/service/BookTasks';
import { CoverThumbnails } from '../../../main/ets/service/CoverThumbnails';
import { image } from '@kit.ImageKit';

export default function folderUiFixture(): void {
  describe('FolderUiFixture', () => {
    beforeAll(async () => {
      if (Library.context) { return; }
      const delegator = abilityDelegatorRegistry.getAbilityDelegator(); const monitor: abilityDelegatorRegistry.AbilityMonitor = { abilityName: 'EntryAbility' };
      await delegator.addAbilityMonitor(monitor); await delegator.startAbility({ bundleName: 'com.yueting.reader', abilityName: 'EntryAbility' });
      const ability = await delegator.waitAbilityMonitor(monitor, 10000); await Library.init(ability.context); await delegator.removeAbilityMonitor(monitor);
    });
    it('prepareSandboxFolder', 0, async () => {
      const root = Library.context.filesDir + '/folder-sync-regression'; if (!fs.accessSync(root)) { fs.mkdirSync(root); }
      const path = root + '/原有书籍.txt'; const file = fs.openSync(path, fs.OpenMode.CREATE | fs.OpenMode.READ_WRITE | fs.OpenMode.TRUNC);
      try { fs.writeSync(file.fd, new util.TextEncoder().encodeInto('第一章 清晨\n静默同步原有书籍公开测试，2026-12-22。').buffer); } finally { fs.closeSync(file); }
      await Library.root(root); const book = await Library.import(path, false, root); await Library.link(root, book.id);
    });
    it('cleanupSandboxFolder', 0, async () => {
      const root = Library.context.filesDir + '/folder-sync-regression'; const books = await Library.books(root);
      await Library.db().executeSql('DELETE FROM folder_books WHERE root_uri=?', [root]); await Library.db().executeSql('DELETE FROM roots WHERE uri=?', [root]);
      for (const book of books) { for (const table of ['marks', 'notes', 'sources', 'books']) { await Library.db().executeSql('DELETE FROM ' + table + ' WHERE ' + (table === 'books' ? 'id' : 'book_id') + '=?', [book.id]); } }
      for (const name of ['原有书籍.txt', '同步新增.txt']) { const path = root + '/' + name; if (fs.accessSync(path)) { fs.unlinkSync(path); } }
      if (fs.accessSync(root)) { fs.rmdirSync(root); }
    });
    it('rawFolderSourcesRemainReadable', 0, async () => {
      const root = Library.context.filesDir + '/folder-path-regression'; if (!fs.accessSync(root)) { fs.mkdirSync(root); }
      const path = root + '/中文 空格 #1.txt'; const file = fs.openSync(path, fs.OpenMode.CREATE | fs.OpenMode.READ_WRITE | fs.OpenMode.TRUNC);
      try { fs.writeSync(file.fd, new util.TextEncoder().encodeInto('第一章 测试\n本地文件夹路径回归。').buffer); } finally { fs.closeSync(file); }
      try { for (const uri of await BookTasks.folder(root)) { await BookTasks.info(uri); await BookTasks.info(await BookTasks.source(uri, root)); } }
      finally { fs.unlinkSync(path); fs.rmdirSync(root); }
    });
    it('epubThumbnailIsBoundedAndReused', 0, async () => {
      const root = Library.context.cacheDir + '/cover-thumbnail-regression';
      try {
        const book = await BookTasks.index('/data/storage/el2/base/files/thumbnail-fixture.epub', '公开封面.epub', root);
        const thumbnail = await CoverThumbnails.resolve(book); expect(thumbnail.endsWith('/.cover-thumbnail-v1.png')).assertTrue();
        const source = image.createImageSource(thumbnail); const info = await source.getImageInfo(); await source.release();
        expect(info.size.width <= 384 && info.size.height <= 576).assertTrue(); const modified = fs.statSync(thumbnail).mtime;
        expect(await CoverThumbnails.resolve(book)).assertEqual(thumbnail); expect(fs.statSync(thumbnail).mtime).assertEqual(modified);
      } finally { if (fs.accessSync(root)) { fs.rmdirSync(root); } }
    });
    it('prepareEpubCoverFolder', 0, async () => {
      const root = Library.context.filesDir + '/epub-cover-ui-regression'; if (!fs.accessSync(root)) { fs.mkdirSync(root); }
      const path = root + '/公开封面.epub'; fs.copyFileSync('/data/storage/el2/base/files/thumbnail-fixture.epub', path);
      await Library.root(root); const book = await Library.import(path, false, root); await Library.link(root, book.id);
    });
    it('cleanupEpubCoverFolder', 0, async () => {
      const root = Library.context.filesDir + '/epub-cover-ui-regression';
      await Library.db().executeSql('DELETE FROM folder_books WHERE root_uri=?', [root]); await Library.db().executeSql('DELETE FROM roots WHERE uri=?', [root]);
      const path = root + '/公开封面.epub'; if (fs.accessSync(path)) { fs.unlinkSync(path); } if (fs.accessSync(root)) { fs.rmdirSync(root); }
    });
    it('prepareFourCoverFolder', 0, async () => {
      const root = Library.context.filesDir + '/四书封面回归'; if (!fs.accessSync(root)) { fs.mkdirSync(root); }
      await Library.root(root);
      for (let i = 0; i < 5; i++) {
        const path = root + '/' + (i === 0 ? '公开封面.epub' : '在山风与星光之间慢慢读完这本漫长故事' + i + '.txt');
        if (i === 0) { fs.copyFileSync('/data/storage/el2/base/files/thumbnail-fixture.epub', path); }
        else { const file = fs.openSync(path, fs.OpenMode.CREATE | fs.OpenMode.READ_WRITE | fs.OpenMode.TRUNC); try { fs.writeSync(file.fd, new util.TextEncoder().encodeInto('第一章 清晨\n文件夹缩略图公开样本' + i + '。').buffer); } finally { fs.closeSync(file); } }
        const book = await Library.import(path, false, root); book.lastRead = 100 - i; await Library.progress(book); await Library.link(root, book.id);
      }
      const folder = (await Library.books()).find((book) => book.folderUri === root)!;
      expect(folder.bookCount).assertEqual(5); expect(folder.folderPreview.length).assertEqual(4);
      expect(folder.folderPreview[0].format).assertEqual('epub'); expect(folder.folderPreview[1].title.endsWith('1')).assertTrue();
    });
    it('cleanupFourCoverFolder', 0, async () => {
      const root = Library.context.filesDir + '/四书封面回归'; const books = await Library.books(root);
      await Library.db().executeSql('DELETE FROM folder_books WHERE root_uri=?', [root]); await Library.db().executeSql('DELETE FROM roots WHERE uri=?', [root]);
      for (const book of books) { for (const table of ['marks', 'notes', 'sources', 'books']) { await Library.db().executeSql('DELETE FROM ' + table + ' WHERE ' + (table === 'books' ? 'id' : 'book_id') + '=?', [book.id]); } }
      if (fs.accessSync(root)) { fs.rmdirSync(root); }
    });
    it('resetChapterBenchmark', 0, async () => {
      const book = await Library.import('/data/storage/el2/base/files/chapter-benchmark.txt');
      book.chapter = 0; book.paragraph = 0; book.character = 0; await Library.progress(book);
    });
    it('prepareSortFixture', 0, async () => {
      const root = Library.context.filesDir + '/排序回归-文件夹'; if (!fs.accessSync(root)) { fs.mkdirSync(root); } await Library.root(root);
      await Library.setSetting('shelfSort:' + root, 'title'); await Library.setSetting('shelfSort:root', 'title');
      for (let i = 0; i < 5; i++) {
        const names = ['排序回归-第10册', '排序回归-第2册', '第10册', '第2册', '白云'];
        const path = (i < 2 ? Library.context.filesDir : root) + '/' + names[i] + '.txt';
        const file = fs.openSync(path, fs.OpenMode.CREATE | fs.OpenMode.READ_WRITE | fs.OpenMode.TRUNC);
        try { fs.writeSync(file.fd, new util.TextEncoder().encodeInto('第一章 清晨\n排序公开样本第' + i + '项。').buffer); } finally { fs.closeSync(file); }
        const book = await Library.import(path, false, i < 2 ? '' : root); book.lastRead = 100 - i; await Library.progress(book); if (i >= 2) { await Library.link(root, book.id); }
      }
    });
    it('cleanupSortFixture', 0, async () => {
      const root = Library.context.filesDir + '/排序回归-文件夹'; const books = (await Library.books()).filter((book) => book.title.startsWith('排序回归-') && !book.folderUri).concat(await Library.books(root));
      await Library.db().executeSql('DELETE FROM folder_books WHERE root_uri=?', [root]); await Library.db().executeSql('DELETE FROM roots WHERE uri=?', [root]);
      for (const book of books) {
        for (const table of ['marks', 'notes', 'sources', 'books']) { await Library.db().executeSql('DELETE FROM ' + table + ' WHERE ' + (table === 'books' ? 'id' : 'book_id') + '=?', [book.id]); }
        if (fs.accessSync(book.uri)) { fs.unlinkSync(book.uri); }
      }
      await Library.setSetting('shelfSort:root', 'title'); await Library.setSetting('shelfSort:' + root, 'title'); if (fs.accessSync(root)) { fs.rmdirSync(root); }
    });
    it('prepareFolderRenameDeleteFixture', 0, async () => {
      const root = Library.context.filesDir + '/N51-重命名删除回归-文件夹';
      if (!fs.accessSync(root)) { fs.mkdirSync(root); }
      const names = ['N51-原件-1.txt', 'N51-原件-2.txt', 'N51-原件-3.txt'];
      const ids: string[] = [];
      for (const book of await Library.books(root)) { ids.push(book.id); }
      const stale = await Library.db().querySql('SELECT id FROM books WHERE metadata LIKE ?', ['%' + root + '%']);
      try { while (stale.goToNextRow()) { const id = stale.getString(0); if (!ids.includes(id)) { ids.push(id); } } } finally { stale.close(); }
      await Library.db().executeSql('DELETE FROM folder_books WHERE root_uri=?', [root]); await Library.db().executeSql('DELETE FROM roots WHERE uri=?', [root]);
      for (const id of ids) { for (const table of ['marks', 'notes', 'sources', 'books']) { await Library.db().executeSql('DELETE FROM ' + table + ' WHERE ' + (table === 'books' ? 'id' : 'book_id') + '=?', [id]); } }
      await Library.setFolderTitle(root, '');
      await Library.root(root); await Library.setSetting('shelfSort:root', 'title');
      for (let i = 0; i < names.length; i++) {
        const path = root + '/' + names[i]; if (fs.accessSync(path)) { fs.unlinkSync(path); }
        const file = fs.openSync(path, fs.OpenMode.CREATE | fs.OpenMode.READ_WRITE | fs.OpenMode.TRUNC);
        try { fs.writeSync(file.fd, new util.TextEncoder().encodeInto('第一章 清晨\nN51 文件夹管理原件保留公开样本 ' + (i + 1) + '。').buffer); } finally { fs.closeSync(file); }
        const book = await Library.import(path, false, root); await Library.link(root, book.id);
      }
      const folder = (await Library.books()).find((book) => book.folderUri === root);
      expect(!!folder).assertTrue(); expect(folder!.bookCount).assertEqual(3);
    });
    it('verifyRenamedFolderAndOriginals', 0, async () => {
      const root = Library.context.filesDir + '/N51-重命名删除回归-文件夹';
      for (const name of ['N51-原件-1.txt', 'N51-原件-2.txt', 'N51-原件-3.txt']) {
        const path = root + '/' + name; expect(fs.accessSync(path)).assertTrue(); expect(fs.statSync(path).size > 0).assertTrue();
      }
      const folder = (await Library.books()).find((book) => book.folderUri === root);
      expect(!!folder).assertTrue(); expect(folder!.title.endsWith('-R51')).assertTrue(); expect(folder!.bookCount).assertEqual(3);
    });
    it('verifyFolderDeletedOriginalsRemain', 0, async () => {
      const root = Library.context.filesDir + '/N51-重命名删除回归-文件夹';
      for (const name of ['N51-原件-1.txt', 'N51-原件-2.txt', 'N51-原件-3.txt']) {
        const path = root + '/' + name; expect(fs.accessSync(path)).assertTrue(); expect(fs.statSync(path).size > 0).assertTrue();
      }
      expect((await Library.roots()).includes(root)).assertFalse();
      expect((await Library.books()).some((book) => book.folderUri === root)).assertFalse();
      expect((await Library.books(root)).length).assertEqual(0);
    });
    it('cleanupFolderRenameDeleteFixture', 0, async () => {
      const root = Library.context.filesDir + '/N51-重命名删除回归-文件夹';
      const names = ['N51-原件-1.txt', 'N51-原件-2.txt', 'N51-原件-3.txt'];
      const ids: string[] = [];
      for (const book of await Library.books(root)) { ids.push(book.id); }
      const stale = await Library.db().querySql('SELECT id FROM books WHERE metadata LIKE ?', ['%' + root + '%']);
      try { while (stale.goToNextRow()) { const id = stale.getString(0); if (!ids.includes(id)) { ids.push(id); } } } finally { stale.close(); }
      await Library.db().executeSql('DELETE FROM folder_books WHERE root_uri=?', [root]); await Library.db().executeSql('DELETE FROM roots WHERE uri=?', [root]);
      for (const id of ids) { for (const table of ['marks', 'notes', 'sources', 'books']) { await Library.db().executeSql('DELETE FROM ' + table + ' WHERE ' + (table === 'books' ? 'id' : 'book_id') + '=?', [id]); } }
      await Library.setFolderTitle(root, '');
      for (const name of names) { const path = root + '/' + name; if (fs.accessSync(path)) { fs.unlinkSync(path); } }
      if (fs.accessSync(root)) { fs.rmdirSync(root); }
      await Library.setSetting('shelfSort:root', 'title');
    });
  });
}
