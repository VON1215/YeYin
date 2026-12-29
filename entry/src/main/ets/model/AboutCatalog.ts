export interface AboutLicense {
  id: string;
  name: string;
  license: string;
  path: string;
}
export const ABOUT_LICENSES: AboutLicense[] = [
  { id: 'quickjs', name: 'QuickJS HarmonyOS', license: 'MIT', path: 'third-party/quickjs-LICENSE.txt' },
  { id: 'lucide', name: 'Lucide Static 1.94.0', license: 'ISC', path: 'third-party/lucide-LICENSE.txt' },
  { id: 'cccedict', name: 'CC-CEDICT', license: 'CC BY-SA 4.0', path: 'third-party/cc-cedict-ATTRIBUTION.txt' },
  { id: 'foliate-mobi', name: 'Foliate-js MOBI', license: 'MIT', path: 'third-party/foliate-js-LICENSE' },
  { id: 'opencc', name: 'OpenCC 1.4.2', license: 'Apache-2.0', path: 'third-party/opencc-LICENSE.txt' },
  { id: 'sherpa', name: 'sherpa-onnx 1.13.3', license: 'Apache-2.0', path: 'third-party/sherpa-onnx-LICENSE.txt' },
  { id: 'onnx', name: 'ONNX Runtime 1.16.3', license: 'MIT', path: 'third-party/onnxruntime-1.16.3-LICENSE.txt' },
  { id: 'onnx-notices', name: 'ONNX Runtime 1.16.3', license: 'Third Party Notices', path: 'third-party/onnxruntime-1.16.3-ThirdPartyNotices.txt' },
  { id: 'ipa-font', name: 'LXGW Neo ZhiSong / Neo XiHei', license: 'IPA Font License 1.0', path: 'font-licenses/IPA-1.0.txt' },
  { id: 'ofl-font', name: 'LXGW WenKai / Zhuque Fangsong / ZhenKai Slab', license: 'SIL OFL 1.1', path: 'font-licenses/LXGW-Fonts-LICENSE.txt' },
  { id: 'font-source', name: 'LXGW Fonts', license: '来源说明', path: 'font-licenses/LXGW-Fonts-README.md' }
];
export function aboutLicense(id: string): AboutLicense | undefined {
  return ABOUT_LICENSES.find((entry: AboutLicense): boolean => entry.id === id);
}
export class AboutLicenseChunk { key: string = ''; text: string = ''; }
/** Long native notices are lazy list chunks; preserve every character. */
export function aboutLicenseChunks(text: string, maxChars: number = 4000): AboutLicenseChunk[] {
  const result: AboutLicenseChunk[] = [];
  const cap = Math.max(100, Math.min(8000, Math.floor(maxChars)));
  let start = 0;
  while (start < text.length) {
    let end = Math.min(start + cap, text.length);
    if (end < text.length) {
      const line = text.lastIndexOf('\n', end - 1);
      if (line > start) { end = line + 1; }
      const last = text.charCodeAt(end - 1);
      if (last >= 0xD800 && last <= 0xDBFF) { end--; }
    }
    const part = new AboutLicenseChunk(); part.key = String(start); part.text = text.slice(start, end);
    result.push(part); start = end;
  }
  return result;
}
