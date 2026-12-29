import { describe, it, expect, beforeAll } from '@ohos/hypium';
import { abilityDelegatorRegistry } from '@kit.TestKit';
import { fileIo as fs } from '@kit.CoreFileKit';
import { Library } from '../../../main/ets/service/Library';
import { BookTasks } from '../../../main/ets/service/BookTasks';
import { Book } from '../../../main/ets/model/Books';

const RICH_FIT_ID: string = '06fb65c2dc7d5fbdab620c44158a29314cc91ed7312b822e04ea215b788dc864';
const RICH_FIT_NAME: string = 'r3-epub-rich-fit.epub';
function richFitPath(): string { return Library.context.filesDir + '/' + RICH_FIT_NAME; }
function richFitMarker(): string { return Library.context.filesDir + '/r3-epub-rich-fit-owned.marker'; }
function richFitCache(): string { return Library.context.filesDir + '/epub/' + RICH_FIT_ID; }
function writeRichFitNew(path: string, bytes: ArrayBuffer): void {
  if (fs.accessSync(path)) { throw new Error('Rich fit fixture path already exists; refuse overwrite'); }
  const file = fs.openSync(path, fs.OpenMode.CREATE | fs.OpenMode.WRITE_ONLY | fs.OpenMode.NOFOLLOW);
  let written = false;
  try { if (fs.writeSync(file.fd, bytes) !== bytes.byteLength) { throw new Error('Synthetic fixture write incomplete'); } written = true; }
  finally { fs.closeSync(file); if (!written && fs.accessSync(path)) { fs.unlinkSync(path); } }
}
export default function round3UiFixtureTest(): void {
  describe('Round3UiFixture', () => {
    beforeAll(async () => {
      const delegator = abilityDelegatorRegistry.getAbilityDelegator();
      const monitor: abilityDelegatorRegistry.AbilityMonitor = { abilityName: 'EntryAbility' };
      await delegator.addAbilityMonitor(monitor);
      try {
        await delegator.startAbility({ bundleName: 'com.yueting.reader', abilityName: 'EntryAbility' });
        const ability = await delegator.waitAbilityMonitor(monitor, 10000);
        await Library.init(ability.context);
      } finally { await delegator.removeAbilityMonitor(monitor); }
    });
    it('prepareOriginalBooks', 0, async () => {
      const txtPath = Library.context.filesDir + '/r3-dot-original-txt.txt';
      const epubPath = Library.context.filesDir + '/r3-dot-original.epub';
      // Fixture resources are included only in the test HAP. Let the test
      // process write its own sandbox through standard app file APIs.
      const testContext = Library.context.createModuleContext('entry_test');
      for (const name of ['r3-dot-original-txt.txt', 'r3-dot-original.epub']) {
        const path = Library.context.filesDir + '/' + name;
        if (fs.accessSync(path)) { throw new Error('Round3 fixture path already exists; run exact fixture cleanup first'); }
        const bytes = await testContext.resourceManager.getRawFileContent(name);
        const file = fs.openSync(path, fs.OpenMode.CREATE | fs.OpenMode.WRITE_ONLY);
        try { fs.writeSync(file.fd, bytes.buffer); } finally { fs.closeSync(file); }
      }
      const txt = await Library.import(txtPath);
      const epub = await Library.import(epubPath);
      expect(txt.chapters.length).assertEqual(3);
      expect(epub.chapters.length).assertEqual(3);
      const pageLink = await BookTasks.link(epub, 0, 'c2.xhtml');
      expect(pageLink?.chapter).assertEqual(1);
      console.info('R3UI FIXTURE txt=' + txt.id + ' epub=' + epub.id);
    });
    it('prepareRichFit', 0, async () => {
      const path = richFitPath(); const marker = richFitMarker(); const cache = richFitCache();
      if (fs.accessSync(path) || fs.accessSync(marker) || fs.accessSync(cache)) {
        throw new Error('Rich fit fixture paths already exist; refuse takeover');
      }
      const db = Library.db();
      // Check this exact synthetic content ID and owned source path only. No
      // title search, real book metadata, user annotations or settings access.
      const collisions = await db.querySql('SELECT id FROM books WHERE id=? UNION SELECT book_id FROM sources WHERE book_id=? OR uri=? UNION SELECT book_id FROM pending_reading_backup WHERE book_id=? UNION SELECT book_id FROM marks WHERE book_id=? UNION SELECT book_id FROM notes WHERE book_id=? UNION SELECT book_id FROM folder_books WHERE book_id=?',
        [RICH_FIT_ID, RICH_FIT_ID, path, RICH_FIT_ID, RICH_FIT_ID, RICH_FIT_ID, RICH_FIT_ID]);
      try { if (collisions.goToFirstRow()) { throw new Error('Rich fit fixture identity collision; refuse takeover'); } }
      finally { collisions.close(); }
      let sourceCreated = false; let markerWritten = false;
      try {
        const testContext = Library.context.createModuleContext('entry_test');
        const bytes = await testContext.resourceManager.getRawFileContent(RICH_FIT_NAME);
        writeRichFitNew(path, bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength)); sourceCreated = true;
        if (await BookTasks.identity(path) !== RICH_FIT_ID) { throw new Error('Unexpected synthetic fixture content identity'); }
        const markerBytes: ArrayBuffer = new ArrayBuffer(RICH_FIT_ID.length);
        const markerView = new Uint8Array(markerBytes);
        for (let i = 0; i < RICH_FIT_ID.length; i++) { markerView[i] = RICH_FIT_ID.charCodeAt(i); }
        writeRichFitNew(marker, markerBytes);
        markerWritten = true;
        const book = await Library.import(path);
        expect(book.id).assertEqual(RICH_FIT_ID); expect(book.uri).assertEqual(path); expect(book.chapters.length).assertEqual(3);
        if (book.id !== RICH_FIT_ID || book.uri !== path || book.cache !== cache) { throw new Error('Fixture imported with unexpected ownership'); }
        const first = await BookTasks.chapterRich(book, 0);
        const firstPlain = await BookTasks.chapter(book, 0);
        expect(first.valid).assertTrue();
        expect(JSON.stringify(first.paragraphs)).assertEqual(JSON.stringify(firstPlain));
        expect(first.extras.length).assertEqual(2);
        expect(first.extras.every(extra => extra.kind === 'image' && !!extra.path && extra.imageWidth === 240 && extra.imageHeight === 420)).assertTrue();
        const firstText = first.paragraphs.join('');
        let previous = firstText.indexOf('A000');
        expect(previous >= 0).assertTrue();
        for (let i = 1; i <= 45; i++) {
          const label = '段内检查' + String(i).padStart(3, '0');
          const position = firstText.indexOf(label);
          if (position <= previous || firstText.indexOf(label, position + label.length) >= 0) { throw new Error('Missing, duplicated or out-of-order synthetic text marker'); }
          previous = position;
        }
        expect(firstText.indexOf('Z999') > previous).assertTrue();
        const images = await BookTasks.chapterRich(book, 1);
        const imagesPlain = await BookTasks.chapter(book, 1);
        expect(images.valid).assertTrue(); expect(imagesPlain.length).assertEqual(0);
        expect(images.paragraphs.length).assertEqual(0); expect(images.items.length).assertEqual(0);
        expect(images.extras.length).assertEqual(3);
        expect(images.extras.every(extra => extra.kind === 'image' && !!extra.path && extra.path === images.extras[0].path &&
          extra.imageWidth === 240 && extra.imageHeight === 420 && extra.paragraph === 0)).assertTrue();
        const last = await BookTasks.chapterRich(book, 2);
        expect(last.valid).assertTrue(); expect(last.paragraphs.join('').includes('C001')).assertTrue();
        console.info('R3RICHFIT_FIXTURE_READY id=' + RICH_FIT_ID);
      } finally {
        // Retain an owned marker after import failure for explicit exact cleanup.
        if (!markerWritten && sourceCreated && fs.accessSync(path)) { fs.unlinkSync(path); }
      }
    });
    it('prepareSingletonImage', 0, async () => {
      const id = 'aeebc2c54f1834d09f0de1be26a6b02b57b79b72885835c24bba053a479f5564';
      const name = 'r3-single-image-original.epub';
      const path = Library.context.filesDir + '/' + name;
      const marker = Library.context.filesDir + '/r3-single-image-original-owned.marker';
      const cache = Library.context.filesDir + '/epub/' + id;
      if (fs.accessSync(path) || fs.accessSync(marker) || fs.accessSync(cache)) {
        throw new Error('Singleton image fixture paths already exist; refuse takeover');
      }
      const db = Library.db();
      // Exact synthetic identity and path only; no reads of source contents,
      // user notes, settings or unrelated books.
      const identityPattern = '%"' + id + '"%';
      const collisions = await db.querySql('SELECT id FROM books WHERE id=? UNION SELECT book_id FROM sources WHERE book_id=? OR uri=? UNION SELECT book_id FROM pending_reading_backup WHERE book_id=? UNION SELECT book_id FROM marks WHERE book_id=? UNION SELECT book_id FROM notes WHERE book_id=? UNION SELECT book_id FROM folder_books WHERE book_id=? UNION SELECT entity_key FROM pending_reading_data_v2 WHERE entity_key LIKE ? UNION SELECT entity_key FROM reading_data_revision_journal WHERE entity_key LIKE ?',
        [id, id, path, id, id, id, id, identityPattern, identityPattern]);
      try { if (collisions.goToFirstRow()) { throw new Error('Singleton image fixture identity collision; refuse takeover'); } }
      finally { collisions.close(); }
      let sourceCreated = false; let markerWritten = false;
      try {
        const testContext = Library.context.createModuleContext('entry_test');
        const bytes = await testContext.resourceManager.getRawFileContent(name);
        if (bytes.byteLength !== 49388) { throw new Error('Unexpected synthetic fixture length'); }
        writeRichFitNew(path, bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength)); sourceCreated = true;
        if (await BookTasks.identity(path) !== id) { throw new Error('Unexpected synthetic fixture content identity'); }
        const markerBytes: ArrayBuffer = new ArrayBuffer(id.length);
        const markerView = new Uint8Array(markerBytes);
        for (let i = 0; i < id.length; i++) { markerView[i] = id.charCodeAt(i); }
        writeRichFitNew(marker, markerBytes); markerWritten = true;
        const book = await Library.import(path);
        if (book.id !== id || book.uri !== path || book.cache !== cache || book.chapters.length !== 3) {
          throw new Error('Fixture imported with unexpected ownership or chapter count');
        }
        for (let index = 0; index < 2; index++) {
          const chapter = await BookTasks.chapterRich(book, index);
          const plain = await BookTasks.chapter(book, index);
          expect(chapter.valid).assertTrue(); expect(plain.length).assertEqual(0);
          expect(chapter.paragraphs.length).assertEqual(0); expect(chapter.items.length).assertEqual(0);
          expect(chapter.extras.length).assertEqual(1);
          const extra = chapter.extras[0];
          expect(extra.kind).assertEqual('image');
          expect(extra.path.startsWith(cache + '/')).assertTrue(); expect(fs.accessSync(extra.path)).assertTrue();
          expect(extra.imageWidth).assertEqual(index === 0 ? 600 : 1600);
          expect(extra.imageHeight).assertEqual(index === 0 ? 1200 : 900);
          expect(extra.widthRatio).assertEqual(index === 0 ? 1 : 0.25);
        }
        const mixed = await BookTasks.chapterRich(book, 2);
        const mixedPlain = await BookTasks.chapter(book, 2);
        expect(mixed.valid).assertTrue(); expect(mixed.extras.length).assertEqual(1);
        expect(JSON.stringify(mixed.paragraphs)).assertEqual(JSON.stringify(mixedPlain));
        expect(JSON.stringify(mixedPlain)).assertEqual(JSON.stringify(['M001 Original opening paragraph.', 'M999 Original closing paragraph.']));
        const extra = mixed.extras[0];
        expect(extra.kind).assertEqual('image');
        expect(extra.path.startsWith(cache + '/')).assertTrue(); expect(fs.accessSync(extra.path)).assertTrue();
        expect(extra.imageWidth).assertEqual(480); expect(extra.imageHeight).assertEqual(600);
        expect(extra.widthRatio).assertEqual(0.5);
        console.info('R3SINGLETON_FIXTURE_READY id=' + id + ' chapters=3');
      } finally {
        // Once marker exists, retain exact owned fixture for isolated visual QA.
        if (!markerWritten && sourceCreated && fs.accessSync(path)) { fs.unlinkSync(path); }
      }
    });
    it('cleanupRichFit', 0, async () => {
      const path = richFitPath(); const marker = richFitMarker(); const cache = richFitCache();
      if (!fs.accessSync(marker)) { console.info('R3RICHFIT_FIXTURE_NO_MARKER'); return; }
      const markerStat = fs.lstatSync(marker);
      if (!markerStat.isFile() || markerStat.isSymbolicLink() || fs.readTextSync(marker) !== RICH_FIT_ID ||
          !fs.accessSync(path) || !fs.lstatSync(path).isFile() || fs.lstatSync(path).isSymbolicLink() ||
          await BookTasks.identity(path) !== RICH_FIT_ID) { throw new Error('Rich fit fixture ownership changed; refuse cleanup'); }
      const db = Library.db();
      const sources = await db.querySql('SELECT uri,book_id FROM sources WHERE book_id=? OR uri=?', [RICH_FIT_ID, path]);
      try { while (sources.goToNextRow()) { if (sources.getString(0) !== path || sources.getString(1) !== RICH_FIT_ID) { throw new Error('Unexpected source shares fixture identity; refuse cleanup'); } } }
      finally { sources.close(); }
      const row = await db.querySql('SELECT metadata FROM books WHERE id=?', [RICH_FIT_ID]);
      try {
        if (row.goToFirstRow()) {
          const book = JSON.parse(row.getString(0)) as Book;
          if (book.id !== RICH_FIT_ID || book.uri !== path || book.cache !== cache) { throw new Error('Fixture metadata ownership changed; refuse cleanup'); }
        }
      } finally { row.close(); }
      const linked = await db.querySql('SELECT book_id FROM folder_books WHERE book_id=? UNION SELECT book_id FROM pending_reading_backup WHERE book_id=?', [RICH_FIT_ID, RICH_FIT_ID]);
      try { if (linked.goToFirstRow()) { throw new Error('Unexpected folder or pending data associated with fixture; refuse cleanup'); } }
      finally { linked.close(); }
      if (fs.accessSync(cache)) {
        const cacheStat = fs.lstatSync(cache);
        if (!cacheStat.isDirectory() || cacheStat.isSymbolicLink()) { throw new Error('Unexpected fixture cache path; refuse cleanup'); }
      }
      if (Library.current?.id === RICH_FIT_ID) { Library.current = undefined; }
      db.beginTransaction();
      try {
        await db.executeSql('DELETE FROM marks WHERE book_id=?', [RICH_FIT_ID]);
        await db.executeSql('DELETE FROM notes WHERE book_id=?', [RICH_FIT_ID]);
        await db.executeSql('DELETE FROM sources WHERE book_id=? AND uri=?', [RICH_FIT_ID, path]);
        await db.executeSql('DELETE FROM books WHERE id=?', [RICH_FIT_ID]);
        db.commit();
      } catch (error) { db.rollBack(); throw error as Error; }
      // Only the exact app-owned unzip directory generated after the ownership
      // preflight (no pre-existing path and no symlink) can be removed.
      if (fs.accessSync(cache)) { fs.rmdirSync(cache); }
      fs.unlinkSync(path); fs.unlinkSync(marker);
      console.info('R3RICHFIT_FIXTURE_CLEANUP id=' + RICH_FIT_ID);
    });
    it('cleanupOriginalBooks', 0, async () => {
      // Only exact fixture files created by the companion script and their
      // content IDs are touched, never a title-based search through the library.
      for (const name of ['r3-dot-original-txt.txt', 'r3-dot-original.epub']) {
        const path = Library.context.filesDir + '/' + name;
        if (!fs.accessSync(path)) { continue; }
        const id = await BookTasks.identity(path);
        const sources = await Library.db().querySql('SELECT uri FROM sources WHERE book_id=?', [id]);
        try {
          while (sources.goToNextRow()) {
            if (sources.getString(0) !== path) { throw new Error('An unexpected source shares the fixture ID; refuse cleanup'); }
          }
        } finally { sources.close(); }
        await Library.db().executeSql('DELETE FROM marks WHERE book_id=?', [id]);
        await Library.db().executeSql('DELETE FROM notes WHERE book_id=?', [id]);
        await Library.db().executeSql('DELETE FROM sources WHERE book_id=? AND uri=?', [id, path]);
        await Library.db().executeSql('DELETE FROM books WHERE id=?', [id]);
        fs.unlinkSync(path);
      }
    });
  });
}
