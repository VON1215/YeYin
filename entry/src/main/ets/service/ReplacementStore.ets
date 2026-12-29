import { fileIo as fs } from '@kit.CoreFileKit';
import { util } from '@kit.ArkTS';
import { cryptoFramework } from '@kit.CryptoArchitectureKit';
import { ReadingDataReplacementV2 } from './ReadingDataReplacementV2';
import { ReplacementRule, combinedRules, normalizeRules, importReplacementRules } from './Replacements';

export class ReplacementSnapshot {
  local: ReplacementRule[] = []; global: ReplacementRule[] = []; rules: ReplacementRule[] = [];
  enabled: boolean = false; version: string = '0';
}
export class ReplacementStore {
  static readonly key: string = 'replacementRules:global';
  static async globals(): Promise<ReplacementRule[]> { return (await ReadingDataReplacementV2.activeScope()).global; }
  static async saveGlobal(rules: ReplacementRule[]): Promise<void> { await ReadingDataReplacementV2.saveRules('',rules); }
  static async saveLocal(bookId: string, rules: ReplacementRule[]): Promise<void> { await ReadingDataReplacementV2.saveRules(bookId,rules); }
  static async snapshot(bookId: string): Promise<ReplacementSnapshot> {
    const scope = await ReadingDataReplacementV2.activeScope(bookId); const result = new ReplacementSnapshot();
    result.local = scope.local; result.enabled = scope.enabled; result.global = scope.global;
    result.rules = combinedRules(result.global,result.local,result.enabled);
    // Invalidate local pagination and narration only when effective literals
    // or their order changes, never transfer this device-local cache version.
    const md = cryptoFramework.createMd('SHA256');
    await md.update({ data: new util.TextEncoder().encodeInto(JSON.stringify(result.rules)) });
    result.version = Array.from((await md.digest()).data).map((value: number): string => value.toString(16).padStart(2,'0')).join('');
    return result;
  }
  static async enable(bookId: string, value: boolean): Promise<void> { await ReadingDataReplacementV2.enable(bookId,value); }
  static async importFile(uri: string): Promise<ReplacementRule[]> {
    const file = await fs.open(uri, fs.OpenMode.READ_ONLY);
    try {
      const size = (await fs.stat(file.fd)).size;
      if (size <= 0 || size > 1048576) { throw new Error('规则文件需为 UTF-8 文本，大小不超过 1 MB'); }
      const buffer = new Uint8Array(size); let offset = 0;
      while (offset < size) { const chunk = new ArrayBuffer(size - offset); const count = await fs.read(file.fd, chunk); if (!count) { throw new Error('规则文件未读取完整'); } buffer.set(new Uint8Array(chunk, 0, count), offset); offset += count; }
      let text: string;
      try { text = util.TextDecoder.create('utf-8', { fatal: true }).decodeToString(buffer); }
      catch (_) { throw new Error('请使用 UTF-8 编码保存规则文件'); }
      // Validate the entire file before touching preferences. Import is an additive merge.
      const incoming = importReplacementRules(text); const existing = await ReplacementStore.globals();
      const merged = normalizeRules(existing.filter((rule: ReplacementRule) => !incoming.some((item: ReplacementRule) => item.from === rule.from)).concat(incoming));
      await ReplacementStore.saveGlobal(merged); return merged;
    } finally { await fs.close(file); }
  }
}
