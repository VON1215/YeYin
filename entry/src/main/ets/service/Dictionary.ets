import { fileIo as fs } from '@kit.CoreFileKit';
import { taskpool, util } from '@kit.ArkTS';
import { Library } from './Library';
import { DictionaryEntry, dictionaryBucket, dictionaryEntries, dictionaryDataLength, DICTIONARY_INDEX_BYTES, DICTIONARY_ENTRIES_BYTES } from './DictionaryIndex';
@Concurrent
function lookup(word: string, root: string): DictionaryEntry[] {
  const indexFile = fs.openSync(root + '/index.bin');
  try {
    const data = fs.openSync(root + '/entries.bin');
    try {
      if (fs.statSync(indexFile.fd).size !== DICTIONARY_INDEX_BYTES || fs.statSync(data.fd).size !== DICTIONARY_ENTRIES_BYTES) {
        throw new Error('Dictionary cache size mismatch');
      }
      const index = new ArrayBuffer(DICTIONARY_INDEX_BYTES);
      if (fs.readSync(indexFile.fd,index) !== index.byteLength ||
          dictionaryDataLength(new Uint8Array(index)) !== DICTIONARY_ENTRIES_BYTES) { throw new Error('Dictionary index mismatch'); }
      const range = dictionaryBucket(new Uint8Array(index),word);
      if (!range.length) { return []; }
      if (range[1] <= 0 || range[1] > 2097152 || range[0] + range[1] > DICTIONARY_ENTRIES_BYTES) { throw new Error('Invalid dictionary bucket'); }
      const bytes = new ArrayBuffer(range[1]);
      const count = fs.readSync(data.fd,bytes,{offset:range[0],length:range[1]});
      if (count !== range[1]) { throw new Error('Incomplete dictionary read'); }
      return dictionaryEntries(util.TextDecoder.create().decodeToString(new Uint8Array(bytes)),word);
    } finally { fs.closeSync(data); }
  } finally { fs.closeSync(indexFile); }
}
export class Dictionary {
  private static preparing?: Promise<string>;
  private static async files(): Promise<string> {
    const root = Library.context.filesDir + '/dictionary-v2';
    if (!fs.accessSync(root)) { await fs.mkdir(root, true); }
    for (const name of ['entries.bin', 'index.bin']) {
      const path = root + '/' + name;
      const expected = name === 'index.bin' ? DICTIONARY_INDEX_BYTES : DICTIONARY_ENTRIES_BYTES;
      if (fs.accessSync(path) && fs.statSync(path).size === expected) { continue; }
      const bytes = await Library.context.resourceManager.getRawFileContent('dictionary/' + name);
      if (bytes.byteLength !== expected ||
          (name === 'index.bin' && dictionaryDataLength(bytes) !== DICTIONARY_ENTRIES_BYTES)) { throw new Error('Dictionary resource not intact'); }
      const file = await fs.open(path + '.tmp',fs.OpenMode.CREATE | fs.OpenMode.WRITE_ONLY | fs.OpenMode.TRUNC);
      try {
        // slice() owns the exact Uint8Array window even when the raw resource
        // manager returns a view into a larger buffer.
        const content = bytes.slice().buffer;
        if (await fs.write(file.fd,content) !== expected) { throw new Error('Dictionary cache write incomplete'); }
      } finally { await fs.close(file); }
      await fs.rename(path + '.tmp',path);
    } return root;
  }
  static async lookup(word: string): Promise<DictionaryEntry[]> {
    const clean = word.trim(); if (!clean || clean.length > 24) { return []; }
    if (!Dictionary.preparing) { Dictionary.preparing = Dictionary.files().catch((error: Error) => { Dictionary.preparing = undefined; throw error; }); }
    const root = await Dictionary.preparing;
    try { return await taskpool.execute(new taskpool.Task(lookup,clean,root)) as DictionaryEntry[]; }
    catch (_) { Dictionary.preparing = undefined; throw new Error('Dictionary lookup unavailable'); }
  }
}
