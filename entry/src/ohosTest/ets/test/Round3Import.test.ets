import { describe, it, expect } from '@ohos/hypium';
import { abilityDelegatorRegistry } from '@kit.TestKit';
import { common } from '@kit.AbilityKit';
import { fileIo as fs } from '@kit.CoreFileKit';
import { util } from '@kit.ArkTS';
import { Library } from '../../../main/ets/service/Library';

// Only UUID-tagged original text written by this test is imported. No user book,
// role/API setting or existing row is read or changed by the fixture itself.
export default function round3ImportTest(): void {
  describe('Round3Import', () => {
    it('duplicatesPreserveProgressAndSameNameDifferentContentSurvives', 0, async () => {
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
      const tag = util.generateRandomUUID(); const root = context.cacheDir + '/r3-import-' + tag; fs.mkdirSync(root, true);
      const ownedIds: string[] = [];
      const text = '第一章 山路\n原创导入测试 ' + tag + '\n小雨说：“我们去图书馆吧。”\n陈叔说：“带好书签。”\n';
      const write = (name: string, content: string): string => { const path = root + '/' + name; const file = fs.openSync(path, fs.OpenMode.CREATE | fs.OpenMode.WRITE_ONLY); try { fs.writeSync(file.fd, content); } finally { fs.closeSync(file); } return path; };
      try {
        const path = write('original.txt', text); const started = Date.now();
        const book = await Library.import(path); ownedIds.push(book.id); const coldMs = Date.now() - started;
        const order = book.importedOrder; book.paragraph = 2; book.character = 3; book.lastRead = 100;
        await Library.progress(book, 1234);
        const sameSourceMs: number[] = []; const sameContentMs: number[] = [];
        for (let i = 0; i < 5; i++) {
          const start = Date.now(); const again = await Library.import(path); sameSourceMs.push(Date.now() - start);
          expect(again.id).assertEqual(book.id); expect(again.paragraph).assertEqual(2); expect(again.character).assertEqual(3); expect(again.importedOrder).assertEqual(order);
        }
        for (let i = 0; i < 5; i++) {
          const copy = write('copy-' + i + '.txt', text); const start = Date.now(); const again = await Library.import(copy); sameContentMs.push(Date.now() - start);
          expect(again.id).assertEqual(book.id); expect(again.paragraph).assertEqual(2); expect(again.character).assertEqual(3); expect(again.importedOrder).assertEqual(order);
        }
        // Same filename under a different selected path has different content.
        fs.mkdirSync(root + '/other', true); const otherPath = write('other/original.txt', text + '第二章 新一天\n这是另一部原创书。\n');
        const other = await Library.import(otherPath); ownedIds.push(other.id); expect(other.id !== book.id).assertTrue();
        const row = await Library.db().querySql('SELECT chapter,paragraph,character,progress_bp,imported_order FROM books WHERE id=?', [book.id]);
        try { expect(row.goToFirstRow()).assertTrue(); expect(row.getLong(1)).assertEqual(2); expect(row.getDouble(2)).assertEqual(3); expect(row.getLong(3)).assertEqual(1234); expect(row.getLong(4)).assertEqual(order); } finally { row.close(); }
        console.info('R3IMPORT BENCH coldMs=' + coldMs + ' sameSourceMs=' + sameSourceMs.join(',') + ' sameContentMs=' + sameContentMs.join(','));
      } finally {
        for (const id of ownedIds) {
          await Library.db().executeSql('DELETE FROM sources WHERE book_id=?', [id]);
          await Library.db().executeSql('DELETE FROM books WHERE id=?', [id]);
        }
        if (root.startsWith(context.cacheDir + '/r3-import-') && fs.accessSync(root)) { fs.rmdirSync(root); }
      }
    });
  });
}
