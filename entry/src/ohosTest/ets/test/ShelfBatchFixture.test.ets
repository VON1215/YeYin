import { describe, it, beforeAll, expect } from '@ohos/hypium';
import { abilityDelegatorRegistry } from '@kit.TestKit';
import { fileIo as fs } from '@kit.CoreFileKit';
import { util } from '@kit.ArkTS';
import { Library } from '../../../main/ets/service/Library';

// N148 deterministic public samples for the shelf long-press / book-folder regression script.
// N50-A/B/C start on the root shelf; N50-F1/F2 live in the real connected folder N50-Folder.
// A legacy group (N50FolderGroup) is seeded before launch so the restart migration path is covered.
const TOP_TITLES: string[] = ['N50-A', 'N50-B', 'N50-C'];
const FOLDER_NAME: string = 'N50-Folder';
const FOLDER_TITLES: string[] = ['N50-F1', 'N50-F2'];
const GROUPS_KEY: string = 'bookGroups';
const GROUP_FIRST: string = 'N50Group';
const GROUP_SOLO: string = 'N50Solo';
const GROUP_FOLDER: string = 'N50FolderGroup';

interface StoredGroup {
  id: string;
  name: string;
  bookIds: string[];
}

function folderRoot(): string { return Library.context.filesDir + '/' + FOLDER_NAME; }
function topPath(title: string): string { return Library.context.filesDir + '/' + title + '.txt'; }
function folderPath(title: string): string { return folderRoot() + '/' + title + '.txt'; }
function writeSample(path: string, body: string): void {
  const file = fs.openSync(path, fs.OpenMode.CREATE | fs.OpenMode.READ_WRITE | fs.OpenMode.TRUNC);
  try { fs.writeSync(file.fd, new util.TextEncoder().encodeInto(body).buffer); } finally { fs.closeSync(file); }
}
async function readGroups(): Promise<StoredGroup[]> {
  return JSON.parse(await Library.setting(GROUPS_KEY, '[]')) as StoredGroup[];
}
function groupNamed(groups: StoredGroup[], name: string): StoredGroup | undefined {
  return groups.find((group: StoredGroup): boolean => group.name === name);
}
function sameIds(actual: string[], expected: string[]): boolean {
  if (actual.length !== expected.length) { return false; }
  const left: string[] = actual.slice().sort();
  const right: string[] = expected.slice().sort();
  return left.join('|') === right.join('|');
}
function inAnyGroup(groups: StoredGroup[], bookId: string): boolean {
  return groups.some((group: StoredGroup): boolean => group.bookIds.includes(bookId));
}
async function hiddenId(title: string): Promise<string> {
  const rows = await Library.db().querySql('SELECT id FROM books WHERE metadata LIKE ?', ['%' + title + '%']);
  try { if (rows.goToFirstRow()) { return rows.getString(0); } return ''; } finally { rows.close(); }
}
async function fixtureIds(): Promise<string[]> {
  const ids: string[] = [];
  const rows = await Library.db().querySql('SELECT id FROM books WHERE metadata LIKE ?', ['%N50-%']);
  try { while (rows.goToNextRow()) { const id = rows.getString(0); if (!ids.includes(id)) { ids.push(id); } } } finally { rows.close(); }
  return ids;
}
async function cleanup(): Promise<void> {
  const ids: string[] = await fixtureIds();
  const root: string = folderRoot();
  await Library.db().executeSql('DELETE FROM folder_books WHERE root_uri=?', [root]);
  await Library.db().executeSql('DELETE FROM roots WHERE uri=?', [root]);
  for (const id of ids) {
    for (const table of ['marks', 'notes', 'sources', 'books']) {
      await Library.db().executeSql('DELETE FROM ' + table + ' WHERE ' + (table === 'books' ? 'id' : 'book_id') + '=?', [id]);
    }
    await Library.setSetting('replacements:' + id, '[]');
    await Library.setSetting('globalReplacements:' + id, 'false');
    await Library.setSetting('replacementVersion:' + id, '0');
  }
  await Library.setFolderTitle(root, '');
  for (const title of TOP_TITLES) { const path = topPath(title); if (fs.accessSync(path)) { fs.unlinkSync(path); } }
  if (fs.accessSync(root)) {
    for (const title of FOLDER_TITLES) { const path = folderPath(title); if (fs.accessSync(path)) { fs.unlinkSync(path); } }
    fs.rmdirSync(root);
  }
  await Library.setSetting(GROUPS_KEY, '[]');
  await Library.setSetting('shelfType', 'classic');
  await Library.setSetting('shelfSort:root', 'title');
  await Library.setSetting('shelfSort:' + root, 'title');
}

export default function shelfBatchFixture(): void {
  describe('ShelfBatchFixture', () => {
    beforeAll(async () => {
      if (Library.context) { return; }
      const delegator = abilityDelegatorRegistry.getAbilityDelegator(); const monitor: abilityDelegatorRegistry.AbilityMonitor = { abilityName: 'EntryAbility' };
      await delegator.addAbilityMonitor(monitor); await delegator.startAbility({ bundleName: 'com.yueting.reader', abilityName: 'EntryAbility' });
      const ability = await delegator.waitAbilityMonitor(monitor, 10000); await Library.init(ability.context); await delegator.removeAbilityMonitor(monitor);
    });
    it('prepareShelfBatchFixture', 0, async () => {
      await cleanup();
      const root: string = folderRoot(); if (!fs.accessSync(root)) { fs.mkdirSync(root); }
      await Library.root(root);
      let aId: string = '';
      for (const title of TOP_TITLES) {
        const body: string = title === 'N50-A'
          ? '第一章 清晨\nN50原文标记：批量导出替换规则公开样本。\n山风翻开第一页。'
          : '第一章 清晨\n' + title + ' 公开样本。';
        writeSample(topPath(title), body);
        const book = await Library.import(topPath(title), false, '');
        if (title === 'N50-A') { aId = book.id; }
      }
      await Library.setSetting('replacements:' + aId, '[{"from":"N50原文标记","to":"N50替换后标记"}]');
      let firstFolderId: string = ''; let secondFolderId: string = '';
      for (const title of FOLDER_TITLES) {
        writeSample(folderPath(title), '第一章 清晨\n' + title + ' 文件夹公开样本。');
        const book = await Library.import(folderPath(title), false, root); await Library.link(root, book.id);
        if (title === 'N50-F1') { firstFolderId = book.id; } else { secondFolderId = book.id; }
      }
      // N148: seed one legacy group whose members already live inside the real folder. The shelf
      // must migrate it to a book-folder card without hiding or changing the real folder contents.
      await Library.setSetting(GROUPS_KEY, JSON.stringify([
        { id: 'legacy-folder', name: GROUP_FOLDER, bookIds: [firstFolderId, secondFolderId] }
      ] as StoredGroup[]));
      await Library.setSetting('shelfType', 'classic');
      await Library.setSetting('shelfSort:root', 'title');
      await Library.setSetting('shelfSort:' + root, 'title');
      const books = await Library.books('');
      const titles: string[] = books.filter((book): boolean => !book.folderUri).map((book): string => book.title);
      for (const title of TOP_TITLES) { expect(titles.includes(title)).assertTrue(); }
      const folder = books.find((book): boolean => book.folderUri === root);
      expect(!!folder).assertTrue(); expect(folder!.bookCount).assertEqual(2);
      expect((await Library.setting('replacements:' + aId, '')).includes('N50替换后标记')).assertTrue();
      expect((await Library.books(root)).length).assertEqual(2);
      const seeded: StoredGroup[] = await readGroups();
      expect(seeded.length).assertEqual(1); expect(seeded[0].id).assertEqual('legacy-folder');
      expect(seeded[0].bookIds.length).assertEqual(2);
    });
    it('verifyShelfBatchAfterCreate', 0, async () => {
      const aId: string = await hiddenId('N50-A'); const bId: string = await hiddenId('N50-B'); const cId: string = await hiddenId('N50-C');
      const f1Id: string = await hiddenId('N50-F1'); const f2Id: string = await hiddenId('N50-F2');
      const groups: StoredGroup[] = await readGroups();
      expect(groups.length).assertEqual(2);
      const legacy = groupNamed(groups, GROUP_FOLDER);
      expect(!!legacy).assertTrue(); expect(legacy!.id).assertEqual('legacy-folder');
      expect(sameIds(legacy!.bookIds, [f1Id, f2Id])).assertTrue();
      const created = groupNamed(groups, GROUP_FIRST);
      expect(!!created).assertTrue(); expect(sameIds(created!.bookIds, [aId, bId, cId])).assertTrue();
      // The book-folder is virtual: grouping must not unlink or move the real books/files.
      const top = await Library.books('');
      const rawTitles: string[] = top.filter((book): boolean => !book.folderUri).map((book): string => book.title);
      for (const title of TOP_TITLES) { expect(rawTitles.includes(title)).assertTrue(); expect(fs.accessSync(topPath(title))).assertTrue(); }
      const folder = top.find((book): boolean => book.folderUri === folderRoot());
      expect(!!folder).assertTrue(); expect(folder!.bookCount).assertEqual(2);
      expect((await Library.books(folderRoot())).length).assertEqual(2);
    });
    it('verifyShelfBatchAfterMove', 0, async () => {
      const aId: string = await hiddenId('N50-A'); const bId: string = await hiddenId('N50-B'); const cId: string = await hiddenId('N50-C');
      const f1Id: string = await hiddenId('N50-F1'); const f2Id: string = await hiddenId('N50-F2');
      const groups: StoredGroup[] = await readGroups();
      expect(groups.length).assertEqual(3);
      const legacy = groupNamed(groups, GROUP_FOLDER);
      expect(!!legacy).assertTrue(); expect(sameIds(legacy!.bookIds, [f1Id, f2Id])).assertTrue();
      const first = groupNamed(groups, GROUP_FIRST);
      expect(!!first).assertTrue(); expect(sameIds(first!.bookIds, [aId])).assertTrue();
      const solo = groupNamed(groups, GROUP_SOLO);
      expect(!!solo).assertTrue(); expect(sameIds(solo!.bookIds, [bId, cId])).assertTrue();
      // Books moved between virtual folders stay in the library and their original files remain.
      const rawTitles: string[] = (await Library.books('')).filter((book): boolean => !book.folderUri).map((book): string => book.title);
      for (const title of TOP_TITLES) { expect(rawTitles.includes(title)).assertTrue(); expect(fs.accessSync(topPath(title))).assertTrue(); }
      expect(sameIds(first!.bookIds.concat(solo!.bookIds), [aId, bId, cId])).assertTrue();
    });
    it('verifyShelfBatchAfterLeave', 0, async () => {
      const aId: string = await hiddenId('N50-A'); const bId: string = await hiddenId('N50-B'); const cId: string = await hiddenId('N50-C');
      const groups: StoredGroup[] = await readGroups();
      expect(groups.length).assertEqual(3);
      const first = groupNamed(groups, GROUP_FIRST);
      expect(!!first).assertTrue(); expect(sameIds(first!.bookIds, [aId])).assertTrue();
      const solo = groupNamed(groups, GROUP_SOLO);
      expect(!!solo).assertTrue(); expect(sameIds(solo!.bookIds, [cId])).assertTrue();
      expect(inAnyGroup(groups, bId)).assertFalse();
      const b = await Library.find(bId, true);
      expect(!!b).assertTrue(); expect(!b!.folderUri).assertTrue();
      expect(fs.accessSync(topPath('N50-B'))).assertTrue();
      expect((await Library.books('')).filter((book): boolean => !book.folderUri).some((book): boolean => book.title === 'N50-B')).assertTrue();
    });
    it('verifyShelfBatchAfterDissolve', 0, async () => {
      const aId: string = await hiddenId('N50-A'); const cId: string = await hiddenId('N50-C');
      const groups: StoredGroup[] = await readGroups();
      expect(groups.length).assertEqual(2);
      expect(groupNamed(groups, GROUP_FIRST) === undefined).assertTrue();
      const legacy = groupNamed(groups, GROUP_FOLDER);
      expect(!!legacy).assertTrue(); expect(legacy!.bookIds.length).assertEqual(2);
      const solo = groupNamed(groups, GROUP_SOLO);
      expect(!!solo).assertTrue(); expect(sameIds(solo!.bookIds, [cId])).assertTrue();
      // Dissolving a book folder releases its books back to the root shelf; the file is untouched.
      const a = await Library.find(aId, true);
      expect(!!a).assertTrue(); expect(!a!.folderUri).assertTrue();
      expect(fs.accessSync(topPath('N50-A'))).assertTrue();
      expect((await Library.books('')).filter((book): boolean => !book.folderUri).some((book): boolean => book.title === 'N50-A')).assertTrue();
    });
    it('verifyShelfBatchAfterDelete', 0, async () => {
      const aId: string = await hiddenId('N50-A'); const bId: string = await hiddenId('N50-B'); const cId: string = await hiddenId('N50-C');
      const aPath: string = topPath('N50-A');
      expect(fs.accessSync(aPath)).assertTrue(); expect(fs.statSync(aPath).size > 0).assertTrue();
      expect(!!(await Library.find(aId))).assertTrue();
      expect((await Library.find(aId, true)) === undefined).assertTrue();
      const groups: StoredGroup[] = await readGroups();
      expect(groups.length).assertEqual(2);
      const legacy = groupNamed(groups, GROUP_FOLDER);
      expect(!!legacy).assertTrue(); expect(legacy!.bookIds.length).assertEqual(2);
      const solo = groupNamed(groups, GROUP_SOLO);
      expect(!!solo).assertTrue(); expect(sameIds(solo!.bookIds, [cId])).assertTrue();
      const rawTitles: string[] = (await Library.books('')).filter((book): boolean => !book.folderUri && book.title.startsWith('N50-')).map((book): string => book.title);
      expect(sameIds(rawTitles, ['N50-B', 'N50-C'])).assertTrue();
      expect(!!bId && !!cId).assertTrue();
    });
    it('verifyShelfBatchAfterLocalDelete', 0, async () => {
      const aPath: string = topPath('N50-A');
      expect(fs.accessSync(aPath)).assertTrue();
      expect(fs.accessSync(topPath('N50-B'))).assertFalse();
      expect(fs.accessSync(topPath('N50-C'))).assertTrue();
      const bId: string = await hiddenId('N50-B'); const cId: string = await hiddenId('N50-C');
      expect(!!(await Library.find(bId))).assertTrue();
      expect((await Library.find(bId, true)) === undefined).assertTrue();
      const groups: StoredGroup[] = await readGroups();
      expect(groups.length).assertEqual(2);
      const legacy = groupNamed(groups, GROUP_FOLDER);
      expect(!!legacy).assertTrue(); expect(legacy!.bookIds.length).assertEqual(2);
      const solo = groupNamed(groups, GROUP_SOLO);
      expect(!!solo).assertTrue(); expect(sameIds(solo!.bookIds, [cId])).assertTrue();
      const rawTitles: string[] = (await Library.books('')).filter((book): boolean => !book.folderUri && book.title.startsWith('N50-')).map((book): string => book.title);
      expect(sameIds(rawTitles, ['N50-C'])).assertTrue();
    });
    it('verifyShelfBatchAfterFolderDelete', 0, async () => {
      const root: string = folderRoot();
      const top = await Library.books('');
      const folder = top.find((book): boolean => book.folderUri === root);
      expect(!!folder).assertTrue(); expect(folder!.bookCount).assertEqual(1);
      const members = await Library.books(root);
      expect(members.length).assertEqual(1); expect(members[0].title).assertEqual('N50-F1');
      const f2Path: string = folderPath('N50-F2');
      expect(fs.accessSync(f2Path)).assertTrue(); expect(fs.statSync(f2Path).size > 0).assertTrue();
      const f2Id: string = await hiddenId('N50-F2'); const cId: string = await hiddenId('N50-C');
      expect(f2Id.length > 0).assertTrue(); expect(!!(await Library.find(f2Id))).assertTrue();
      expect((await Library.find(f2Id, true)) === undefined).assertTrue();
      expect((await Library.books(root)).some((book): boolean => book.title === 'N50-F2')).assertFalse();
      const groups: StoredGroup[] = await readGroups();
      expect(groups.length).assertEqual(2);
      const legacy = groupNamed(groups, GROUP_FOLDER);
      expect(!!legacy).assertTrue(); expect(sameIds(legacy!.bookIds, [members[0].id])).assertTrue();
      const solo = groupNamed(groups, GROUP_SOLO);
      expect(!!solo).assertTrue(); expect(sameIds(solo!.bookIds, [cId])).assertTrue();
      const rawTitles: string[] = top.filter((book): boolean => !book.folderUri && book.title.startsWith('N50-')).map((book): string => book.title);
      expect(sameIds(rawTitles, ['N50-C'])).assertTrue();
      expect(fs.accessSync(topPath('N50-A'))).assertTrue();
      expect(fs.accessSync(topPath('N50-B'))).assertFalse();
      expect(fs.accessSync(topPath('N50-C'))).assertTrue();
    });
    it('verifyShelfBatchAfterDissolveDeleteBooks', 0, async () => {
      const cPath: string = topPath('N50-C');
      const cId: string = await hiddenId('N50-C');
      // The opt-in only hides the grouped books from the shelf. Local files stay intact.
      expect(fs.accessSync(cPath)).assertTrue();
      expect(fs.statSync(cPath).size > 0).assertTrue();
      expect(!!(await Library.find(cId))).assertTrue();
      expect((await Library.find(cId, true)) === undefined).assertTrue();
      const groups: StoredGroup[] = await readGroups();
      expect(groups.length).assertEqual(1);
      expect(groupNamed(groups, GROUP_SOLO) === undefined).assertTrue();
      const legacy = groupNamed(groups, GROUP_FOLDER);
      expect(!!legacy).assertTrue(); expect(legacy!.bookIds.length).assertEqual(1);
      const top = await Library.books('');
      expect(top.some((book): boolean => book.title === 'N50-C')).assertFalse();
      const rawTitles: string[] = top.filter((book): boolean => !book.folderUri && book.title.startsWith('N50-')).map((book): string => book.title);
      expect(rawTitles.length).assertEqual(0);
    });
    it('cleanupShelfBatchFixture', 0, async () => {
      await cleanup();
      expect((await readGroups()).length).assertEqual(0);
      expect((await Library.books('')).some((book): boolean => book.title.startsWith('N50-') || book.folderUri === folderRoot())).assertFalse();
    });
  });
}
