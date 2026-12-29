import { util } from '@kit.ArkTS';
import { fileIo as fs } from '@kit.CoreFileKit';
import { zlib } from '@kit.BasicServicesKit';
import { selectedVoiceSourceFilename } from './VoiceSourceFilenamePicker';
import { LocalModel, ModelZipEntry, MODEL_ARCHIVE_MAX, modelZipDirectory, modelPath, recognizeLocalModel } from './LocalModelFormat';

function bytesAt(fd: number, offset: number, length: number): Uint8Array {
  const bytes = new Uint8Array(length);
  fs.lseek(fd, offset, fs.WhenceType.SEEK_SET);
  if (fs.readSync(fd, bytes.buffer, { length: length }) !== length) { throw new Error('模型 ZIP 数据截断'); }
  return bytes;
}
function directoryOf(fd: number, size: number): ModelZipEntry[] {
  const tailStart = Math.max(0, size - 65557); const tail = bytesAt(fd, tailStart, size - tailStart);
  const v = new DataView(tail.buffer); let end = -1;
  for (let i = tail.length - 22; i >= 0; i--) { if (v.getUint32(i, true) === 0x06054b50 && i + 22 + v.getUint16(i + 20, true) === tail.length) { end = i; break; } }
  if (end < 0 || v.getUint16(end + 4, true) !== 0 || v.getUint16(end + 6, true) !== 0 || v.getUint16(end + 8, true) !== v.getUint16(end + 10, true)) { throw new Error('模型 ZIP 不完整或使用多卷格式'); }
  const count = v.getUint16(end + 10, true); const length = v.getUint32(end + 12, true); const start = v.getUint32(end + 16, true);
  if (count === 65535 || start === 0xffffffff || length > 4194304 || start + length !== tailStart + end) { throw new Error('模型 ZIP 使用不支持的 ZIP64 或目录格式'); }
  const entries = modelZipDirectory(bytesAt(fd, start, length), count, start);
  let previousEnd = 0;
  for (const entry of entries.slice().sort((a: ModelZipEntry, b: ModelZipEntry) => a.offset - b.offset)) {
    const local = bytesAt(fd, entry.offset, 30); const h = new DataView(local.buffer); const n = h.getUint16(26, true); const extra = h.getUint16(28, true);
    if (entry.offset < previousEnd || h.getUint32(0, true) !== 0x04034b50 || h.getUint16(6, true) !== entry.flags || h.getUint16(8, true) !== entry.method) { throw new Error('模型 ZIP 文件头不一致'); }
    const name = bytesAt(fd, entry.offset + 30, n); let value = ''; for (const c of name) { value += String.fromCharCode(c); }
    if (value !== entry.name || entry.offset + 30 + n + extra + entry.packed > start) { throw new Error('模型 ZIP 路径或数据范围不一致'); }
    if ((entry.flags & 8) === 0 && (h.getUint32(14, true) !== entry.crc || h.getUint32(18, true) !== entry.packed || h.getUint32(22, true) !== entry.size)) { throw new Error('模型 ZIP 声明体积不一致'); }
    // Descriptor payload length/CRC are checked independently while streaming.
    previousEnd = entry.offset + 30 + n + extra + entry.packed;
  }
  return entries;
}
async function extractEntry(fd: number, entry: ModelZipEntry, directory: string): Promise<void> {
  const path = directory + '/' + modelPath(entry.name);
  if (entry.name.endsWith('/')) { if (!fs.accessSync(path)) { fs.mkdirSync(path, true); } return; }
  const parent = path.slice(0, path.lastIndexOf('/')); if (!fs.accessSync(parent)) { fs.mkdirSync(parent, true); }
  const output = fs.openSync(path, fs.OpenMode.CREATE | fs.OpenMode.WRITE_ONLY);
  const local = new DataView(bytesAt(fd, entry.offset, 30).buffer); const start = entry.offset + 30 + local.getUint16(26, true) + local.getUint16(28, true);
  const checksum = zlib.createChecksumSync(); let crc = 0; let expanded = 0; let read = 0;
  const zip = zlib.createZipSync(); let stream: zlib.ZStream = {}; let initialized = false;
  try {
    if (entry.method === 8) { await zip.inflateInit2(stream, -15); initialized = true; }
    let finished = entry.method === 0;
    while (read < entry.packed || (entry.method === 8 && !finished)) {
      const length = Math.min(65536, entry.packed - read); const input = bytesAt(fd, start + read, length); let consumed = 0;
      do {
        let bytes: Uint8Array;
        if (entry.method === 0) { bytes = input; consumed = length; }
        else {
          const remaining = input.slice(consumed); const out = new ArrayBuffer(65536);
          // getZStream() returns a read-only native snapshot; use a fresh input object.
          stream = { nextIn: remaining.buffer as ArrayBuffer, availableIn: remaining.length, nextOut: out, availableOut: out.byteLength };
          const status = await zip.inflate(stream, zlib.CompressFlushMode.NO_FLUSH); stream = await zip.getZStream();
          const used = remaining.length - (stream.availableIn || 0); const produced = out.byteLength - (stream.availableOut || 0);
          if (status !== zlib.ReturnStatus.OK && status !== zlib.ReturnStatus.STREAM_END) { throw new Error('模型 ZIP 解压数据损坏'); }
          finished = status === zlib.ReturnStatus.STREAM_END;
          if (!used && !produced && !finished) { throw new Error('模型 ZIP 压缩流提前结束'); }
          consumed += used; bytes = new Uint8Array(stream.nextOut || out, 0, produced);
        }
        expanded += bytes.length;
        // Enforce the declared quota BEFORE writing. The inflater owns only a 64 KiB output block.
        if (expanded > entry.size) { throw new Error('模型 ZIP 实际展开体积超限'); }
        if (bytes.length) {
          crc = await checksum.crc32(crc, bytes.slice().buffer);
          if (fs.writeSync(output.fd, bytes.buffer, { length: bytes.length }) !== bytes.length) { throw new Error('模型存储空间不足'); }
        }
        if (entry.method === 8 && finished) { break; }
      } while (consumed < length || (entry.method === 8 && (stream.availableOut || 0) === 0));
      read += consumed;
      if (entry.method === 8 && finished) { break; }
    }
    if (read !== entry.packed || expanded !== entry.size || (crc >>> 0) !== entry.crc) { throw new Error('模型 ZIP 长度或 CRC 校验失败'); }
  } finally { if (initialized) { try { await zip.inflateEnd(stream); } catch (_) {} } fs.closeSync(output); }
}
export async function prepareModel(uri: string, root: string, id: string): Promise<LocalModel> {
  const sourceFileName = selectedVoiceSourceFilename(uri, '.zip');
  const staging = root + '/pending-' + id; fs.mkdirSync(staging, true);
  const archive = staging + '/incoming.zip'; const unpacked = staging + '/data';
  try {
    const source = fs.openSync(uri, fs.OpenMode.READ_ONLY);
    try {
      const size = fs.statSync(source.fd).size; if (size < 22 || size > MODEL_ARCHIVE_MAX) { throw new Error('本地模型 ZIP 须小于 1 GB'); }
      const copy = fs.openSync(archive, fs.OpenMode.CREATE | fs.OpenMode.WRITE_ONLY); let copied = 0;
      try {
        const block = new ArrayBuffer(65536);
        while (true) {
          const count = fs.readSync(source.fd, block); if (!count) { break; } copied += count;
          if (copied > size || copied > MODEL_ARCHIVE_MAX) { throw new Error('模型 ZIP 在读取期间变大，请重新选择完整文件'); }
          if (fs.writeSync(copy.fd, block, { length: count }) !== count) { throw new Error('模型存储空间不足'); }
        }
        if (copied !== size || fs.statSync(copy.fd).size !== size) { throw new Error('模型 ZIP 在读取期间发生变化'); }
      } finally { fs.closeSync(copy); }
    }
    finally { fs.closeSync(source); }
    const file = fs.openSync(archive, fs.OpenMode.READ_ONLY); let entries: ModelZipEntry[] = [];
    try {
      entries = directoryOf(file.fd, fs.statSync(file.fd).size);
      recognizeLocalModel(entries.filter((e: ModelZipEntry) => !e.name.endsWith('/')).map((e: ModelZipEntry) => e.name));
      fs.mkdirSync(unpacked, true);
      for (const entry of entries) { await extractEntry(file.fd, entry, unpacked); }
    } finally { fs.closeSync(file); }
    const model = recognizeLocalModel(entries.filter((e: ModelZipEntry) => !e.name.endsWith('/')).map((e: ModelZipEntry) => e.name));
    model.id = id; model.directory = unpacked; model.sourceFileName = sourceFileName; fs.unlinkSync(archive); return model;
  } catch (e) { try { fs.rmdirSync(staging); } catch (_) {} throw e as Error; }
}

export function readInstalledModel(root: string, id: string): LocalModel | undefined {
    if (!/^[a-f0-9]{32}$/.test(id)) { return undefined; }
    const path = root + '/' + id + '/model.json';
    try {
      const file = fs.openSync(path, fs.OpenMode.READ_ONLY); let raw = '';
      try { const size = fs.statSync(file.fd).size; if (size > 65536) { return undefined; } const buffer = new ArrayBuffer(size); const n = fs.readSync(file.fd, buffer); raw = util.TextDecoder.create().decodeToString(new Uint8Array(buffer, 0, n)); }
      finally { fs.closeSync(file); }
      const model = JSON.parse(raw) as LocalModel;
      if (model.id !== id || (model.kind !== 'vits' && model.kind !== 'matcha') || !Number.isInteger(model.speakers) || model.speakers < 1 || model.speakers > 1024) { return undefined; }
      for (const p of [model.model, model.tokens, model.vocoder, model.dataDir].concat(model.lexicon.split(','), model.ruleFsts.split(','))) { if (p) { modelPath(p); } }
      model.directory = root + '/' + id + '/data'; return model;
    } catch (_) { console.warn('JYLOCAL skipped invalid model metadata'); return undefined; }
}

/** Installed metadata is app-private and immutable until explicit mutation.
 * Recovery/scan/publish/delete perform disk IO outside the UI thread. */
export function recoverLocalModels(root:string):void{
  if(!fs.accessSync(root)){return;}
  for(const name of fs.listFileSync(root)){
    if(!/^pending-[a-f0-9]{32}$/.test(name)){continue;}
    try{
      const path=root+'/'+name;const info=fs.lstatSync(path);
      if(info.isDirectory()&&!info.isSymbolicLink()){fs.rmdirSync(path);}
    }catch(_){console.warn('JYLOCAL pending cleanup deferred');}
  }
}
export function scanLocalModels(root:string):LocalModel[]{
  if(!fs.accessSync(root)){return [];}
  const models:LocalModel[]=[];
  for(const id of fs.listFileSync(root)){const model=readInstalledModel(root,id);if(model){models.push(model);}}
  return models;
}
export function publishLocalModel(root:string,metadata:string):void{
  const model=JSON.parse(metadata) as LocalModel;
  if(!/^[a-f0-9]{32}$/.test(model.id)){throw new Error('本地模型标识无效');}
  const staging=root+'/pending-'+model.id;const destination=root+'/'+model.id;
  const file=fs.openSync(staging+'/model.json',fs.OpenMode.CREATE|fs.OpenMode.WRITE_ONLY);
  try{fs.writeSync(file.fd,metadata);fs.fsyncSync(file.fd);}finally{fs.closeSync(file);}
  fs.renameSync(staging,destination);
}
export function deleteLocalModel(root:string,id:string,pending:boolean):void{
  if(!/^[a-f0-9]{32}$/.test(id)){throw new Error('本地模型标识无效');}
  const path=root+'/'+(pending?'pending-':'')+id;
  if(fs.accessSync(path)){
    const info=fs.lstatSync(path);
    if(!info.isDirectory()||info.isSymbolicLink()){throw new Error('本地模型目录无效');}
    fs.rmdirSync(path);
  }
}
