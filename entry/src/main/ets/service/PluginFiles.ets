import { fileIo as fs } from '@kit.CoreFileKit';
import { taskpool } from '@kit.ArkTS';
import { zlib } from '@kit.BasicServicesKit';
import { checkZip, readText } from './BookParsing';
import { PluginRecord, PluginManifest } from '../model/Listening';
import { bundleScript } from './PluginBundle';
import { selectedVoiceSourceFilename } from './VoiceSourceFilenamePicker';
@Concurrent
async function installPlugin(uri: string, directory: string): Promise<PluginRecord> {
  const sourceFileName = selectedVoiceSourceFilename(uri, '.qyplugin');
  if (!fs.accessSync(directory)) { fs.mkdirSync(directory, true); }
  const file = fs.openSync(uri, fs.OpenMode.READ_ONLY); const archive = directory + '/incoming.zip';
  try { const size = fs.statSync(file.fd).size; if (size <= 0 || size > 8388608) { throw new Error('插件包须小于 8 MB'); } checkZip(file.fd, size); fs.copyFileSync(file.fd, archive); }
  finally { fs.closeSync(file); }
  const unpacked = directory + '/package-' + Date.now(); fs.mkdirSync(unpacked, true);
  try {
    await zlib.decompressFile(archive, unpacked);
    const manifest = JSON.parse(readText(unpacked + '/manifest.json', 131072)) as PluginManifest;
    if (manifest.format !== 'qyplugin' || manifest.formatVersion !== 1 || manifest.runtime !== 'js' || !/^[a-zA-Z0-9._-]{1,100}$/.test(manifest.id)) { throw new Error('不支持此插件格式'); }
    if (!manifest.main || manifest.main.startsWith('/') || manifest.main.split('/').includes('..') || /[:\\]/.test(manifest.main)) { throw new Error('插件入口路径无效'); }
    const modules: Map<string, string> = new Map(); let total = 0;
    for (const listed of fs.listFileSync(unpacked, { recursion: true, listNum: 200 })) {
      const path = listed.replace(/^\/+/, '');
      if (!path.endsWith('.js')) { continue; }
      const source = readText(unpacked + '/' + path, 1048576); total += source.length;
      if (total > 2097152) { throw new Error('插件脚本过大'); } modules.set(path, source);
    }
    const script = bundleScript(modules, manifest.main);
    const output = fs.openSync(unpacked + '/bundle.js', fs.OpenMode.CREATE | fs.OpenMode.WRITE_ONLY | fs.OpenMode.TRUNC);
    try { fs.writeSync(output.fd, script); } finally { fs.closeSync(output); }
    const record = new PluginRecord(); record.manifest = manifest; record.directory = unpacked; record.sourceFileName = sourceFileName; return record;
  } finally { try { fs.unlinkSync(archive); } catch (_) {} }
}
@Concurrent
function pluginScript(directory: string): string { return readText(directory + '/bundle.js', 3145728); }
@Concurrent
function removePluginCopy(root: string, directory: string): void {
  const name = directory.slice(root.length + 1);
  if (directory !== root + '/' + name || !/^package-[0-9]+$/.test(name)) {
    throw new Error('插件目录无效');
  }
  if (!fs.accessSync(directory)) { return; }
  const rootInfo = fs.lstatSync(root);
  const info = fs.lstatSync(directory);
  if (!rootInfo.isDirectory() || rootInfo.isSymbolicLink() || !info.isDirectory() || info.isSymbolicLink()) {
    throw new Error('插件目录无效');
  }
  fs.rmdirSync(directory);
}
@Concurrent
function samplePluginScript(directory: string, main: string): string {
  // Rebuild only exact reviewed executable modules in deterministic order.
  // The caller verifies the digest of this actual script and manifest before execution.
  const paths: string[] = ['src/celia_tts.js','src/edge_tts.js','src/hmac_sha256.js','src/huawei_auth.js','src/huawei_tts.js','src/index.js','src/secrets.js','src/synth_util.js','src/voices.js'];
  const modules: Map<string,string> = new Map();
  for (const path of paths) { modules.set(path,readText(directory + '/' + path,1048576)); }
  return bundleScript(modules,main);
}
export class PluginFiles {
  static async removeCopy(root: string, directory: string): Promise<void> {
    await taskpool.execute(new taskpool.Task(removePluginCopy, root, directory));
  }
  static async sampleScript(directory: string, main: string): Promise<string> { return await taskpool.execute(new taskpool.Task(samplePluginScript,directory,main)) as string; }
  static async install(uri: string, root: string): Promise<PluginRecord> { return await taskpool.execute(new taskpool.Task(installPlugin, uri, root)) as PluginRecord; }
  static async script(directory: string): Promise<string> { return await taskpool.execute(new taskpool.Task(pluginScript, directory)) as string; }
}
