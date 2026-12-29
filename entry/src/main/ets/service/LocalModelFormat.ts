// App-owned offline model packages. No plugin runtime or network dependency.
export class LocalModel {
  id: string = '';
  name: string = '';
  sourceFileName?: string;
  kind: string = '';
  directory: string = '';
  model: string = '';
  vocoder: string = '';
  tokens: string = '';
  lexicon: string = '';
  dataDir: string = '';
  ruleFsts: string = '';
  speakers: number = 1;
}
export class ModelZipEntry {
  name: string = '';
  size: number = 0;
  packed: number = 0;
  offset: number = 0;
  flags: number = 0;
  method: number = 0;
  crc: number = 0;
}
export const MODEL_ARCHIVE_MAX: number = 1073741824;
export const MODEL_EXPANDED_MAX: number = 2147483648;
export function modelPath(name: string): string {
  // sherpa packages use ASCII paths; reject ambiguous OS/Unicode interpretations.
  if (!name || name.length > 240 || /[^\x20-\x7e]|[\\:\x00]|^\//.test(name)) { throw new Error('模型 ZIP 包含不安全或不支持的路径'); }
  const path = name.endsWith('/') ? name.slice(0, -1) : name;
  if (!path || path.split('/').some((part: string) => !part || part === '.' || part === '..' || /[. ]$/.test(part))) { throw new Error('模型 ZIP 路径越界或含歧义'); }
  return path;
}
export function modelZipDirectory(bytes: Uint8Array, count: number, start: number): ModelZipEntry[] {
  if (count <= 0 || count >= 10000 || bytes.length > 4194304) { throw new Error('模型 ZIP 条目数量或目录过大'); }
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const entries: ModelZipEntry[] = []; const names: Set<string> = new Set(); let pos = 0; let total = 0;
  for (let i = 0; i < count; i++) {
    if (pos + 46 > bytes.length || view.getUint32(pos, true) !== 0x02014b50) { throw new Error('模型 ZIP 目录损坏'); }
    const n = view.getUint16(pos + 28, true); const next = pos + 46 + n + view.getUint16(pos + 30, true) + view.getUint16(pos + 32, true);
    if (next > bytes.length) { throw new Error('模型 ZIP 目录截断'); }
    let name = ''; for (let j = 0; j < n; j++) { name += String.fromCharCode(bytes[pos + 46 + j]); }
    const path = modelPath(name); const key = path.toLowerCase();
    if (names.has(key)) { throw new Error('模型 ZIP 含重复路径'); } names.add(key);
    const entry = new ModelZipEntry(); entry.name = name; entry.flags = view.getUint16(pos + 8, true); entry.method = view.getUint16(pos + 10, true);
    entry.crc = view.getUint32(pos + 16, true); entry.packed = view.getUint32(pos + 20, true); entry.size = view.getUint32(pos + 24, true); entry.offset = view.getUint32(pos + 42, true);
    const mode = view.getUint32(pos + 38, true) >>> 16; const fileType = mode & 0xf000;
    if ((entry.flags & ~0x0808) !== 0 || (entry.method !== 0 && entry.method !== 8) || (fileType !== 0 && fileType !== 0x8000 && fileType !== 0x4000) || entry.offset + 30 + n + entry.packed > start) { throw new Error('模型 ZIP 含加密、链接或不支持的条目'); }
    if (name.endsWith('/') && (entry.size || entry.packed || fileType === 0x8000)) { throw new Error('模型 ZIP 目录条目无效'); }
    if (!name.endsWith('/') && fileType === 0x4000) { throw new Error('模型 ZIP 文件类型不一致'); }
    total += entry.size;
    if (entry.size > MODEL_ARCHIVE_MAX || total > MODEL_EXPANDED_MAX || (entry.size > 1048576 && entry.size > Math.max(1, entry.packed) * 300)) { throw new Error('模型 ZIP 解压体积或压缩比超限'); }
    entries.push(entry); pos = next;
  }
  if (pos !== bytes.length) { throw new Error('模型 ZIP 含额外目录数据'); }
  // A file must never also be the parent of another entry.
  for (const entry of entries) {
    const parts = modelPath(entry.name).split('/'); parts.pop();
    while (parts.length) {
      const parent = parts.join('/').toLowerCase();
      if (entries.some((e: ModelZipEntry) => !e.name.endsWith('/') && e.name.toLowerCase() === parent)) { throw new Error('模型 ZIP 路径冲突'); }
      parts.pop();
    }
  }
  return entries;
}
export function recognizeLocalModel(files: string[]): LocalModel {
  const tokens = files.filter((f: string) => /(^|\/)tokens\.txt$/.test(f));
  if (tokens.length !== 1) { throw new Error('未找到唯一的 tokens.txt；请导入单个 sherpa-onnx VITS 或 Matcha 模型 ZIP'); }
  const root = tokens[0].slice(0, -'tokens.txt'.length);
  const direct = files.filter((f: string) => f.startsWith(root) && f.slice(root.length).indexOf('/') < 0);
  const onnx = direct.filter((f: string) => f.endsWith('.onnx'));
  const model = new LocalModel(); model.tokens = tokens[0];
  const acoustic = onnx.filter((f: string) => /(^|\/)model[-_]steps[-_]\d+.*\.onnx$/.test(f));
  const vocoders = onnx.filter((f: string) => /vocos|vocoder|hifigan/.test(f));
  if (acoustic.length === 1 && vocoders.length === 1 && onnx.length === 2) {
    model.kind = 'matcha'; model.model = acoustic[0]; model.vocoder = vocoders[0];
  } else if (onnx.length === 1 && !/kokoro|kitten|encoder|decoder|vocoder|vocos|acoustic|model[-_]steps/.test(onnx[0]) && !direct.some((f: string) => /voices.*\.bin$/.test(f))) {
    model.kind = 'vits'; model.model = onnx[0];
  } else { throw new Error('此模型类型暂不支持或缺少文件；当前支持 VITS / Matcha（需同时包含声码器）'); }
  const lexicons = direct.filter((f: string) => /(^|\/)lexicon(?:[-_][a-z]+)?\.txt$/.test(f));
  model.lexicon = lexicons.join(','); model.ruleFsts = direct.filter((f: string) => f.endsWith('.fst')).sort().join(',');
  if (files.some((f: string) => f.startsWith(root + 'espeak-ng-data/'))) { model.dataDir = root + 'espeak-ng-data'; }
  model.name = root.split('/').filter((p: string) => !!p).pop() || '本地离线音色';
  return model;
}
export function localPcm(samples: Float32Array, rate: number): Uint8Array {
  if (!Number.isInteger(rate) || rate < 8000 || rate > 96000 || !samples.length || samples.length > 2621440) { throw new Error('本地合成音频长度或采样率无效'); }
  const bytes = new Uint8Array(samples.length * 2); const view = new DataView(bytes.buffer);
  for (let i = 0; i < samples.length; i++) {
    const value = Number.isFinite(samples[i]) ? Math.max(-1, Math.min(1, samples[i])) : 0;
    view.setInt16(i * 2, Math.round(value * (value < 0 ? 32768 : 32767)), true);
  }
  return bytes;
}
