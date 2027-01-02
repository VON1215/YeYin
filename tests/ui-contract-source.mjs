import { readFileSync } from 'node:fs';
import { localizeText } from '../entry/src/main/ets/service/AppLanguage.ts';

// Legacy layout/behavior checks describe the Simplified Chinese presentation.
// Normalize only static UI text wrappers whose zh-Hans output is the exact
// original literal; dynamic expressions, callbacks, geometry and branches stay
// untouched. Tests of localization itself always inspect and execute raw source.
export function readUiContractSource(path, options) {
  const source=readFileSync(path,options);
  if(typeof source!=='string'||!String(path).endsWith('.ets')) return source;
  return source.replace(/appUiText\(('(?:\\.|[^'\\])*'), (?:this\.(?:appUiLanguage|uiLanguage)|'')\)/g,
    (call,literal)=> {
      const original=literal.slice(1,-1);
      return localizeText(original,'zh-Hans')===original ? literal : call;
    });
}

export function simplifiedUiText(source) { return localizeText(source, 'zh-Hans'); }
