import { describe, it, expect, beforeAll } from '@ohos/hypium';
import { abilityDelegatorRegistry } from '@kit.TestKit';
import { fileIo as fs } from '@kit.CoreFileKit';
import { util } from '@kit.ArkTS';
import { Library } from '../../../main/ets/service/Library';
import { BookTasks } from '../../../main/ets/service/BookTasks';
import { Book } from '../../../main/ets/model/Books';
import { BOOK_GROUPS_SETTING, BookGroup, parseBookGroups, serializeBookGroups } from '../../../main/ets/service/BookGroups';

const RICH_FIT_ID: string = '06fb65c2dc7d5fbdab620c44158a29314cc91ed7312b822e04ea215b788dc864';
const OWNER: string = 'Round3ShelfLayoutFixture-20261226-v1';
const MARKER: string = '.r3-owned';
interface ShelfFixtureBook { title: string; id: string; text: string; }
const FIXTURE_BOOKS: ShelfFixtureBook[] = [
  { title: "晨光札记", id: "42720e57a414425e58ca18ac675d4acce93fc0d1f85cfcb16788032dd8809e05", text: "Chapter 1\nR3 Shelf Layout Original Fixture 01\nThe morning light moves across a quiet page.\nA small walk becomes an independent story.\n" } as ShelfFixtureBook,
  { title: "雾中车站", id: "33e6e406c2428e73a29e21595710215adee6df9da1ba7cf569cd16671a111fc5", text: "Chapter 1\nR3 Shelf Layout Original Fixture 02\nThe morning light moves across a quiet page.\nA small walk becomes an independent story.\n" } as ShelfFixtureBook,
  { title: "星河之外", id: "50eab566a4bc238d82d5e5464054e11d312bff35702d29636e5697666c50fc71", text: "Chapter 1\nR3 Shelf Layout Original Fixture 03\nThe morning light moves across a quiet page.\nA small walk becomes an independent story.\n" } as ShelfFixtureBook,
  { title: "远山来信", id: "4128a68ded0d5153ba2b4d7ce82571893c205ed0124d345f5705e5a41d96badf", text: "Chapter 1\nR3 Shelf Layout Original Fixture 04\nThe morning light moves across a quiet page.\nA small walk becomes an independent story.\n" } as ShelfFixtureBook,
  { title: "雨夜小径", id: "a14826e09e7709ae055cf842d95d8dd995f1bd6b96748d9b8ecd4dceb8523d3a", text: "Chapter 1\nR3 Shelf Layout Original Fixture 05\nThe morning light moves across a quiet page.\nA small walk becomes an independent story.\n" } as ShelfFixtureBook,
  { title: "山川行记", id: "faa7e18a72b84c897114e743ee05d99c178a23e2badfa5a819b9c72ea8c04dc1", text: "Chapter 1\nR3 Shelf Layout Original Fixture 06\nThe morning light moves across a quiet page.\nA small walk becomes an independent story.\n" } as ShelfFixtureBook,
  { title: "风过旧城", id: "eef08fa01d81cd67d55c2548c7c95907cdae0132be7f13098a4ca465830c8838", text: "Chapter 1\nR3 Shelf Layout Original Fixture 07\nThe morning light moves across a quiet page.\nA small walk becomes an independent story.\n" } as ShelfFixtureBook,
  { title: "海岸漫步", id: "86490856c0c9e179bc972dd297ea66eff29d5655849df52c440d5c7fc52fc2f1", text: "Chapter 1\nR3 Shelf Layout Original Fixture 08\nThe morning light moves across a quiet page.\nA small walk becomes an independent story.\n" } as ShelfFixtureBook,
  { title: "湖畔清晨", id: "f1108ed495183db45e7e13fc090dfa4826c0e4ae9cb95290b0b292e8fbdafd22", text: "Chapter 1\nR3 Shelf Layout Original Fixture 09\nThe morning light moves across a quiet page.\nA small walk becomes an independent story.\n" } as ShelfFixtureBook,
  { title: "森林日记", id: "9bbc6e4e3d46bee659b2adeab978ce6a420472fcd92ffb0e7e4d2addc1067643", text: "Chapter 1\nR3 Shelf Layout Original Fixture 10\nThe morning light moves across a quiet page.\nA small walk becomes an independent story.\n" } as ShelfFixtureBook,
  { title: "春花秋叶", id: "8a8ee52987baec915c7549c00d334f9c5d380e9e650581e42cb7542cc0674888", text: "Chapter 1\nR3 Shelf Layout Original Fixture 11\nThe morning light moves across a quiet page.\nA small walk becomes an independent story.\n" } as ShelfFixtureBook,
  { title: "山间微风", id: "b2259cce4e74c7b5e0b16e41a88797c756ba76cf4fc6078991e40b786e2b70cc", text: "Chapter 1\nR3 Shelf Layout Original Fixture 12\nThe morning light moves across a quiet page.\nA small walk becomes an independent story.\n" } as ShelfFixtureBook,
  { title: "星夜观测", id: "3a6660604154e83d3573b6e6976928b4ba1fa18b15e55711079ee47a9305b527", text: "Chapter 1\nR3 Shelf Layout Original Fixture 13\nThe morning light moves across a quiet page.\nA small walk becomes an independent story.\n" } as ShelfFixtureBook,
  { title: "窗边随笔", id: "8c7e48381827cb7f6b024c950b2776e23fdc8d28e8de5eddb136e5593e76ad38", text: "Chapter 1\nR3 Shelf Layout Original Fixture 14\nThe morning light moves across a quiet page.\nA small walk becomes an independent story.\n" } as ShelfFixtureBook,
  { title: "纸上风景", id: "cbf1873aefada7d9c5f4f2b7e4431ea1a3bad563206c9c84fa2031b153d0fc10", text: "Chapter 1\nR3 Shelf Layout Original Fixture 15\nThe morning light moves across a quiet page.\nA small walk becomes an independent story.\n" } as ShelfFixtureBook,
  { title: "午后故事", id: "43bada9e98ef1c92cc3d34c603665931135eb579b7e6c2c83acbe39053f07208", text: "Chapter 1\nR3 Shelf Layout Original Fixture 16\nThe morning light moves across a quiet page.\nA small walk becomes an independent story.\n" } as ShelfFixtureBook,
  { title: "灯下漫谈", id: "7e07e3ed36bec3b9ef148ce4aaa31bba6231037789fae174f94cf61fdc08ffd8", text: "Chapter 1\nR3 Shelf Layout Original Fixture 17\nThe morning light moves across a quiet page.\nA small walk becomes an independent story.\n" } as ShelfFixtureBook
];
function fixtureRoot(): string { return Library.context.filesDir + '/r3-shelf-layout-fixture-v1'; }
function fixturePath(book: ShelfFixtureBook): string { return fixtureRoot() + '/' + book.title + '.txt'; }
function fixtureGroups(): BookGroup[] {
  return [
    { id: 'r3-shelf-layout-travel-v1', name: '\u65c5\u884c\u7b14\u8bb0', bookIds: FIXTURE_BOOKS.slice(5,9).map((b: ShelfFixtureBook): string => b.id) } as BookGroup,
    { id: 'r3-shelf-layout-nature-v1', name: '\u81ea\u7136\u89c2\u5bdf', bookIds: FIXTURE_BOOKS.slice(9,13).map((b: ShelfFixtureBook): string => b.id) } as BookGroup,
    { id: 'r3-shelf-layout-essay-v1', name: '\u968f\u7b14\u96c6\u9526', bookIds: FIXTURE_BOOKS.slice(13,17).map((b: ShelfFixtureBook): string => b.id) } as BookGroup
  ];
}
function writeNew(path: string, text: string): void {
  if (fs.accessSync(path)) { throw new Error('Fixture refuses existing path'); }
  const bytes = new util.TextEncoder().encodeInto(text);
  const file = fs.openSync(path, fs.OpenMode.CREATE | fs.OpenMode.WRITE_ONLY | fs.OpenMode.NOFOLLOW);
  let done = false;
  try { if (fs.writeSync(file.fd, bytes.buffer) !== bytes.byteLength) { throw new Error('Fixture write incomplete'); } done = true; }
  finally { fs.closeSync(file); if (!done && fs.accessSync(path)) { fs.unlinkSync(path); } }
}
async function refuseForeignBook(id: string, path: string): Promise<void> {
  const rows = await Library.db().querySql('SELECT id FROM books WHERE id=? UNION SELECT book_id FROM sources WHERE book_id=? OR uri=? UNION SELECT book_id FROM pending_reading_backup WHERE book_id=? UNION SELECT book_id FROM marks WHERE book_id=? UNION SELECT book_id FROM notes WHERE book_id=? UNION SELECT book_id FROM folder_books WHERE book_id=?', [id,id,path,id,id,id,id]);
  try { if (rows.goToFirstRow()) { throw new Error('Fixture identity collision; refuse takeover'); } }
  finally { rows.close(); }
}
async function verifyOwnedRow(spec: ShelfFixtureBook): Promise<void> {
  const path = fixturePath(spec);
  if (fs.accessSync(path)) {
    const stat = fs.lstatSync(path);
    if (!stat.isFile() || stat.isSymbolicLink() || await BookTasks.identity(path) !== spec.id) { throw new Error('Fixture source ownership changed'); }
  }
  const db = Library.db();
  const sources = await db.querySql('SELECT uri,book_id FROM sources WHERE book_id=? OR uri=?', [spec.id,path]);
  try { while (sources.goToNextRow()) { if (sources.getString(0) !== path || sources.getString(1) !== spec.id) { throw new Error('Fixture source collision'); } } } finally { sources.close(); }
  const rows = await db.querySql('SELECT metadata FROM books WHERE id=?', [spec.id]);
  try { if (rows.goToFirstRow()) { const b = JSON.parse(rows.getString(0)) as Book; if (b.id !== spec.id || b.uri !== path || b.format !== 'txt' || !fs.accessSync(path)) { throw new Error('Fixture metadata ownership changed'); } } }
  finally { rows.close(); }
  const links = await db.querySql('SELECT book_id FROM folder_books WHERE book_id=? UNION SELECT book_id FROM pending_reading_backup WHERE book_id=?', [spec.id,spec.id]);
  try { if (links.goToFirstRow()) { throw new Error('Unexpected linked or pending fixture data'); } } finally { links.close(); }
}
export default function round3ShelfLayoutFixture(): void {
  describe('Round3ShelfLayoutFixture', () => {
    beforeAll(async () => {
      const d = abilityDelegatorRegistry.getAbilityDelegator();
      const m: abilityDelegatorRegistry.AbilityMonitor = { abilityName: 'EntryAbility' };
      await d.addAbilityMonitor(m);
      try {
        await d.startAbility({ bundleName: 'com.yueting.reader', abilityName: 'EntryAbility' });
        const ability = await d.waitAbilityMonitor(m, 10000);
        await Library.init(ability.context);
      } finally { await d.removeAbilityMonitor(m); }
    });
    it('prepareFiveRecentAndFolders', 0, async () => {
      // Only the isolated simulator's authorized rich-fit book may already be visible.
      const foreign = await Library.db().querySql('SELECT COUNT(*) FROM books WHERE visible=1 AND id<>?', [RICH_FIT_ID]);
      try { if (!foreign.goToFirstRow() || foreign.getLong(0) !== 0) { throw new Error('Fixture requires isolated shelf'); } } finally { foreign.close(); }
      if (parseBookGroups(await Library.setting(BOOK_GROUPS_SETTING, '[]')).length || fs.accessSync(fixtureRoot())) { throw new Error('Fixture requires no existing groups and a new directory'); }
      for (const spec of FIXTURE_BOOKS) { await refuseForeignBook(spec.id, fixturePath(spec)); }
      fs.mkdirSync(fixtureRoot());
      writeNew(fixtureRoot() + '/' + MARKER, OWNER);
      const now = Date.now();
      for (let i = 0; i < FIXTURE_BOOKS.length; i++) {
        const spec = FIXTURE_BOOKS[i]; const path = fixturePath(spec);
        writeNew(path, spec.text);
        if (await BookTasks.identity(path) !== spec.id) { throw new Error('Unexpected synthetic fixture ID'); }
        const book = await Library.import(path);
        if (book.id !== spec.id || book.uri !== path || !book.chapters.length) { throw new Error('Unexpected imported fixture'); }
        if (i < 5) {
          book.chapter = 0; book.paragraph = 0; book.character = 1; book.lastRead = now - (4-i)*100;
          await Library.progress(book, 1000 + i*1500);
        }
      }
      if (parseBookGroups(await Library.setting(BOOK_GROUPS_SETTING, '[]')).length) { throw new Error('Shelf groups changed during fixture setup'); }
      await Library.setSetting(BOOK_GROUPS_SETTING, serializeBookGroups(fixtureGroups()));
      const recent = await Library.recent();
      expect(recent.length).assertEqual(5);
      for (let i = 0; i < 5; i++) { expect(recent[i].id).assertEqual(FIXTURE_BOOKS[4-i].id); }
      const groups = parseBookGroups(await Library.setting(BOOK_GROUPS_SETTING, '[]'));
      expect(groups.length).assertEqual(3); expect(groups.every((group: BookGroup): boolean => group.bookIds.length === 4)).assertTrue();
      console.info('R3SHELFLAYOUT_FIXTURE_READY recent=5 groups=3 members=12');
    });
    it('cleanupFiveRecentAndFolders', 0, async () => {
      const root = fixtureRoot(); const marker = root + '/' + MARKER;
      if (!fs.accessSync(root)) { return; }
      const stat = fs.lstatSync(root);
      if (!stat.isDirectory() || stat.isSymbolicLink() || !fs.accessSync(marker) ||
          !fs.lstatSync(marker).isFile() || fs.lstatSync(marker).isSymbolicLink() || fs.readTextSync(marker) !== OWNER) { throw new Error('Fixture marker invalid; refuse cleanup'); }
      const allowed: string[] = [MARKER].concat(FIXTURE_BOOKS.map((spec: ShelfFixtureBook): string => spec.title + '.txt'));
      if (fs.listFileSync(root).some((name: string): boolean => !allowed.includes(name))) { throw new Error('Unowned files in fixture directory'); }
      for (const spec of FIXTURE_BOOKS) { await verifyOwnedRow(spec); }
      const ownedGroups = fixtureGroups();
      const groups = parseBookGroups(await Library.setting(BOOK_GROUPS_SETTING, '[]'));
      const ids: string[] = FIXTURE_BOOKS.map((spec: ShelfFixtureBook): string => spec.id);
      for (const group of groups) {
        const owned = ownedGroups.find((candidate: BookGroup): boolean => candidate.id === group.id);
        if (owned) {
          if (owned.name !== group.name || JSON.stringify(owned.bookIds) !== JSON.stringify(group.bookIds)) { throw new Error('Owned fixture group changed; refuse cleanup'); }
        } else if (group.bookIds.some((id: string): boolean => ids.includes(id))) { throw new Error('Foreign group owns fixture member'); }
      }
      await Library.setSetting(BOOK_GROUPS_SETTING, serializeBookGroups(groups.filter((group: BookGroup): boolean => !ownedGroups.some((owned: BookGroup): boolean => owned.id === group.id))));
      const db = Library.db();
      db.beginTransaction();
      try {
        for (const spec of FIXTURE_BOOKS) {
          if (Library.current?.id === spec.id) { Library.current = undefined; }
          await db.executeSql('DELETE FROM marks WHERE book_id=?', [spec.id]);
          await db.executeSql('DELETE FROM notes WHERE book_id=?', [spec.id]);
          await db.executeSql('DELETE FROM sources WHERE book_id=? AND uri=?', [spec.id,fixturePath(spec)]);
          await db.executeSql('DELETE FROM books WHERE id=?', [spec.id]);
        }
        db.commit();
      } catch (error) { db.rollBack(); throw error as Error; }
      for (const spec of FIXTURE_BOOKS) { const path = fixturePath(spec); if (fs.accessSync(path)) { fs.unlinkSync(path); } }
      fs.unlinkSync(marker); fs.rmdirSync(root);
      console.info('R3SHELFLAYOUT_FIXTURE_CLEANUP');
    });
  });
}
