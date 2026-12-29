import { fileIo as fs } from '@kit.CoreFileKit';
import { Font } from '@kit.ArkUI';
import { http } from '@kit.NetworkKit';
import { deviceInfo } from '@kit.BasicServicesKit';
import { cryptoFramework } from '@kit.CryptoArchitectureKit';
import { Library } from './Library';
import { ReaderFontOption, SystemFontCatalog } from './FontCatalog';
import {
  BUNDLED_READER_FONTS,
  BundledReaderFont,
  DOWNLOADED_READER_FONT_DIR,
  ReaderFontDownload,
  downloadFontDataMatches,
  downloadFontFileName,
  downloadFontForKey,
  validateFontHeader,
  FONT_IMPORT_CORRUPT,
  FONT_IMPORT_FAILED,
  FONT_IMPORT_SAVE_FAILED,
  FONT_IMPORT_UNSUPPORTED,
  IMPORTED_READER_FONT_DIR,
  IMPORTED_READER_FONTS_KEY,
  ImportedReaderFont,
  externalFontKey,
  fontFileExtension,
  fontFileNameFromUri,
  importedFontDetail,
  isSupportedFontFileName,
  nextExternalFontAlias,
  parseImportedFonts,
  readerFontDisplayName,
  serializeImportedFonts,
  validateFontImport,
} from '../model/ReaderTypography';

export class ReaderFontImportResult {
  ok: boolean = false;
  message: string = '';
  option: ReaderFontOption = { key: '', label: '', family: '', detail: '' };
}

/**
 * N93/N94: owns the runtime side of the reader font catalog:
 * - restores only explicitly downloaded faces at reader startup,
 * - restores externally imported fonts from the app sandbox and preferences,
 * - copies + validates a picked TTF/OTF and registers it as a new alias.
 *
 * The imported font is copied into filesDir/reader-fonts under an ASCII alias
 * so the picker's temporary URI never needs to stay valid across launches.
 */
export class ReaderFontStore {
  /**
   * Opening a page needs only its saved face, not unrelated font files.
   * The picker restores the full directory separately after the first page.
   */
  static async restoreSelected(uiFont: Font, filesDir: string, family: string): Promise<ReaderFontOption[]> {
    const options: ReaderFontOption[] = [SystemFontCatalog.systemOption()];
    if (!family) { return options; }
    const downloaded = BUNDLED_READER_FONTS.find((font: BundledReaderFont) => font.family === family);
    if (downloaded) {
      options.push(ReaderFontStore.restoreDownloadOption(uiFont, filesDir + '/' + DOWNLOADED_READER_FONT_DIR, downloaded));
      return options;
    }
    if (!/^JYExtFont\d+$/.test(family)) { return options; }
    let raw = '';
    try { raw = await Library.setting(IMPORTED_READER_FONTS_KEY, ''); } catch (_) { return options; }
    const imported = parseImportedFonts(raw).find((font: ImportedReaderFont) => font.family === family);
    if (imported) {
      const path = filesDir + '/' + IMPORTED_READER_FONT_DIR + '/' + imported.fileName;
      if (ReaderFontStore.restoreImportedFile(uiFont, imported, path)) {
        // FontCollection.loadFontSync completes before pagination.
        options.push(ReaderFontStore.optionFor(imported));
      }
    }
    return options;
  }

  private static restoreDownloadOption(uiFont: Font, dir: string, font: BundledReaderFont): ReaderFontOption {
    const asset = downloadFontForKey(font.key);
    let installed = false;
    let registered = false;
    if (asset) {
      const path = dir + '/' + downloadFontFileName(font.key);
      if (!ReaderFontStore.downloading) { ReaderFontStore.removeQuietly(path + '.pending'); }
      installed = ReaderFontStore.installedFile(path, asset);
      if (installed) {
        registered = SystemFontCatalog.registerFont(uiFont, font.family, 'file://' + path);
      }
    }
    return SystemFontCatalog.downloadOption(font, installed, registered);
  }

  /** Metadata only: picker never registers an unselected face. */
  static async listOptions(filesDir: string): Promise<ReaderFontOption[]> {
    const downloaded = ReaderFontStore.listDownloaded(filesDir);
    const imported = await ReaderFontStore.listImported(filesDir);
    return downloaded.concat(imported);
  }

  private static listDownloaded(filesDir: string): ReaderFontOption[] {
    const dir = filesDir + '/' + DOWNLOADED_READER_FONT_DIR;
    const options: ReaderFontOption[] = [SystemFontCatalog.systemOption()];
    for (const font of BUNDLED_READER_FONTS) {
      const asset = downloadFontForKey(font.key);
      const path = dir + '/' + downloadFontFileName(font.key);
      const installed = asset ? ReaderFontStore.installedFile(path, asset) : false;
      options.push(SystemFontCatalog.downloadOption(font, installed, installed && SystemFontCatalog.isRegistered(font.family)));
    }
    return options;
  }

  /** Compatibility: full catalogue restoration is metadata-only. */
  static async restoreDownloaded(_uiFont: Font, filesDir: string): Promise<ReaderFontOption[]> {
    return ReaderFontStore.listDownloaded(filesDir);
  }

  private static downloading: boolean = false;

  private static installedFile(path: string, font: ReaderFontDownload): boolean {
    let fd = -1;
    try {
      const info = fs.lstatSync(path);
      if (!info.isFile() || info.isSymbolicLink() || info.size !== font.size) { return false; }
      fd = fs.openSync(path, fs.OpenMode.READ_ONLY).fd;
      const head = new ArrayBuffer(4);
      return fs.readSync(fd, head) === 4 && validateFontHeader(Array.from(new Uint8Array(head)));
    } catch (_) { return false; }
    finally { if (fd >= 0) { try { fs.closeSync(fd); } catch (_) {} } }
  }

  private static async fetchFont(asset: ReaderFontDownload): Promise<ArrayBuffer> {
    // The fixed mirrors must not redirect; maxRedirects=0 is supported only
    // from API 23. Installed fonts, the system face and local imports stay usable.
    if (!(deviceInfo.sdkApiVersion >= 23)) { throw new Error('当前系统版本不支持安全字体下载，请使用系统字体或导入本地字体。'); }
    for (const url of asset.sources) {
      const client = http.createHttp();
      try {
        const response = await client.request(url, { method: http.RequestMethod.GET,
          expectDataType: http.HttpDataType.ARRAY_BUFFER, connectTimeout: 15000, readTimeout: 120000,
          maxLimit: asset.size + 1, maxRedirects: 0 });
        if (response.responseCode !== 200 || !(response.result instanceof ArrayBuffer)) { continue; }
        const data = response.result as ArrayBuffer;
        if (data.byteLength !== asset.size) { continue; }
        const md = cryptoFramework.createMd('SHA256');
        await md.update({ data: new Uint8Array(data) });
        const digest = Array.from((await md.digest()).data).map((value: number) => value.toString(16).padStart(2, '0')).join('');
        const header = Array.from(new Uint8Array(data, 0, 4));
        if (downloadFontDataMatches(asset, data.byteLength, header, digest)) { return data; }
      } catch (_) {
        // A mirror can be unavailable or have a different release. Never
        // register an unexpected payload; retry the second fixed HTTPS source.
      } finally { client.destroy(); }
    }
    throw new Error('下载失败或字体校验不符，请重试或导入合法字体文件');
  }

  /** One explicit download at a time; visibility changes never touch book data. */
  static async downloadFont(_uiFont: Font, key: string, filesDir: string): Promise<ReaderFontImportResult> {
    const result = new ReaderFontImportResult();
    const asset = downloadFontForKey(key);
    const font = BUNDLED_READER_FONTS.find((value: BundledReaderFont) => value.key === key);
    if (!asset || !font) { result.message = '字体不在下载目录中'; return result; }
    if (ReaderFontStore.downloading) { result.message = '已有字体正在下载'; return result; }
    ReaderFontStore.downloading = true;
    const dir = filesDir + '/' + DOWNLOADED_READER_FONT_DIR;
    const path = dir + '/' + downloadFontFileName(key);
    const pending = path + '.pending';
    let promoted = false;
    try {
      if (!ReaderFontStore.installedFile(path, asset)) {
        const data = await ReaderFontStore.fetchFont(asset);
        ReaderFontStore.ensureDir(dir);
        ReaderFontStore.removeQuietly(pending);
        const file = fs.openSync(pending, fs.OpenMode.CREATE | fs.OpenMode.WRITE_ONLY | fs.OpenMode.TRUNC);
        try {
          const written = await fs.write(file.fd, data);
          if (written !== data.byteLength || fs.statSync(file.fd).size !== data.byteLength) { throw new Error('字体存储空间不足'); }
          fs.fsyncSync(file.fd);
        } finally { fs.closeSync(file); }
        fs.renameSync(pending, path);
        promoted = true;
      }
      // Pinned SHA256 and atomic file promotion establish installation.
      // Native registration belongs to explicit activation, not a download.
      result.ok = true;
      result.option = SystemFontCatalog.downloadOption(font, true, false);
    } catch (e) {
      if (promoted) { ReaderFontStore.removeQuietly(path); }
      result.message = (e as Error).message || '字体下载失败，请重试';
    } finally {
      ReaderFontStore.removeQuietly(pending);
      ReaderFontStore.downloading = false;
    }
    return result;
  }

  /** Deletes only a known downloaded face; imported fonts are separate. */
  static removeDownloaded(key: string, filesDir: string): boolean {
    if (ReaderFontStore.downloading || !downloadFontForKey(key)) { return false; }
    const path = filesDir + '/' + DOWNLOADED_READER_FONT_DIR + '/' + downloadFontFileName(key);
    try {
      if (fs.accessSync(path)) { fs.unlinkSync(path); }
      return true;
    } catch (_) { return false; }
  }


  /** Compatibility: list existing imported aliases without loading them. */
  static async restoreImported(_uiFont: Font, filesDir: string): Promise<ReaderFontOption[]> {
    return ReaderFontStore.listImported(filesDir);
  }

  private static async listImported(filesDir: string): Promise<ReaderFontOption[]> {
    let raw = '';
    try { raw = await Library.setting(IMPORTED_READER_FONTS_KEY, ''); } catch (_) { return []; }
    const saved = parseImportedFonts(raw);
    const dir = filesDir + '/' + IMPORTED_READER_FONT_DIR;
    const options: ReaderFontOption[] = [];
    for (const font of saved) {
      const path = dir + '/' + font.fileName;
      if (ReaderFontStore.importedFileExists(font, path)) {
        options.push(ReaderFontStore.optionFor(font, SystemFontCatalog.isRegistered(font.family)));
      }
    }
    return options;
  }

  private static importedFileExists(font: ImportedReaderFont, path: string): boolean {
    try {
      const info = fs.lstatSync(path);
      return info.isFile() && !info.isSymbolicLink() && (font.size <= 0 || info.size === font.size);
    } catch (_) { return false; }
  }

  private static restoreImportedFile(uiFont: Font, font: ImportedReaderFont, path: string): boolean {
    if (!ReaderFontStore.importedFileExists(font, path)) { return false; }
    try { return SystemFontCatalog.registerFont(uiFont, font.family, 'file://' + path); } catch (_) { return false; }
  }

  /**
   * Copies a picked font URI into the app sandbox, validates the sfnt header,
   * registers it and persists the registry entry. Never throws for bad input.
   */
  static async importFont(uiFont: Font, uri: string, filesDir: string): Promise<ReaderFontImportResult> {
    const result = new ReaderFontImportResult();
    const pickedName = fontFileNameFromUri(uri);
    if (!isSupportedFontFileName(pickedName)) {
      result.message = FONT_IMPORT_UNSUPPORTED;
      return result;
    }
    let srcFd = -1;
    let destPath = '';
    try {
      const source = fs.openSync(uri, fs.OpenMode.READ_ONLY);
      srcFd = source.fd;
      const size = fs.statSync(srcFd).size;
      const buffer = new ArrayBuffer(4);
      const read = fs.readSync(srcFd, buffer);
      const view = new Uint8Array(buffer, 0, read > 0 ? read : 0);
      const header: number[] = [];
      for (let i = 0; i < view.length; i++) { header.push(view[i]); }
      const reason = validateFontImport(pickedName, size, header);
      if (reason) { result.message = reason; return result; }
      // Close the probe handle before reopening a fresh source for the copy:
      // the header read moved its offset, and the copy must start at byte 0.
      try { fs.closeSync(srcFd); } catch (_) { /* best effort */ }
      srcFd = -1;

      let saved: ImportedReaderFont[] = [];
      try { saved = parseImportedFonts(await Library.setting(IMPORTED_READER_FONTS_KEY, '')); } catch (_) { saved = []; }
      const families: string[] = [];
      for (const item of saved) { families.push(item.family); }
      let alias = nextExternalFontAlias(families);
      // An earlier import may have registered an alias and then failed to persist
      // the registry entry (file already cleaned up). Never reuse a live alias.
      while (SystemFontCatalog.isRegistered(alias)) {
        families.push(alias);
        alias = nextExternalFontAlias(families);
      }
      const ext = fontFileExtension(pickedName);
      const diskName = alias + ext;
      const dir = filesDir + '/' + IMPORTED_READER_FONT_DIR;
      ReaderFontStore.ensureDir(dir);
      destPath = dir + '/' + diskName;
      let copyFd = -1;
      let destFd = -1;
      try {
        copyFd = fs.openSync(uri, fs.OpenMode.READ_ONLY).fd;
        destFd = fs.openSync(destPath, fs.OpenMode.CREATE | fs.OpenMode.WRITE_ONLY | fs.OpenMode.TRUNC).fd;
        fs.copyFileSync(copyFd, destFd);
      } catch (_) {
        result.message = FONT_IMPORT_CORRUPT;
        ReaderFontStore.removeQuietly(destPath);
        return result;
      } finally {
        if (destFd >= 0) { try { fs.closeSync(destFd); } catch (_) { /* already closed */ } }
        if (copyFd >= 0) { try { fs.closeSync(copyFd); } catch (_) { /* already closed */ } }
      }

      let copied = 0;
      try { copied = fs.statSync(destPath).size; } catch (_) { copied = 0; }
      if (copied !== size) {
        ReaderFontStore.removeQuietly(destPath);
        result.message = FONT_IMPORT_CORRUPT;
        return result;
      }

      let registered = false;
      try { registered = SystemFontCatalog.registerFont(uiFont, alias, 'file://' + destPath); } catch (_) { registered = false; }
      if (!registered) {
        ReaderFontStore.removeQuietly(destPath);
        result.message = FONT_IMPORT_CORRUPT;
        return result;
      }

      const entry: ImportedReaderFont = {
        key: externalFontKey(alias),
        label: readerFontDisplayName(pickedName),
        family: alias,
        fileName: diskName,
        sourceName: pickedName,
        size: size,
      };
      saved.push(entry);
      try {
        await Library.setSetting(IMPORTED_READER_FONTS_KEY, serializeImportedFonts(saved));
      } catch (_) {
        ReaderFontStore.removeQuietly(destPath);
        result.message = FONT_IMPORT_SAVE_FAILED;
        return result;
      }
      result.ok = true;
      result.option = ReaderFontStore.optionFor(entry);
      return result;
    } catch (_) {
      if (destPath) { ReaderFontStore.removeQuietly(destPath); }
      if (!result.message) { result.message = FONT_IMPORT_FAILED; }
      return result;
    } finally {
      if (srcFd >= 0) { try { fs.closeSync(srcFd); } catch (_) { /* already closed */ } }
    }
  }

  private static optionFor(font: ImportedReaderFont, registered: boolean = true): ReaderFontOption {
    return { key: font.key, label: font.label, family: font.family, detail: importedFontDetail(font), installed: true, registered: registered };
  }

  private static ensureDir(dir: string): void {
    try {
      if (!fs.accessSync(dir)) { fs.mkdirSync(dir, true); }
    } catch (_) {
      try { fs.mkdirSync(dir, true); } catch (_) { /* openSync below reports the real failure */ }
    }
  }

  private static removeQuietly(path: string): void {
    if (!path) { return; }
    try { fs.unlinkSync(path); } catch (_) { /* already gone */ }
  }
}
