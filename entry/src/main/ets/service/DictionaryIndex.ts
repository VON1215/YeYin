// Exact byte lengths for the licensed CC-CEDICT resource snapshot. Updating
// the dictionary requires rebuilding both files and updating these constants.
export const DICTIONARY_INDEX_BYTES: number = 173160;
export const DICTIONARY_ENTRIES_BYTES: number = 12259476;
export function dictionaryDataLength(index: Uint8Array): number {
  if (!index.length || index.length % 12 !== 0) { return -1; }
  const view = new DataView(index.buffer,index.byteOffset,index.byteLength);
  return view.getUint32(index.length-8,true) + view.getUint32(index.length-4,true);
}
export class DictionaryEntry { word: string = ''; pinyin: string = ''; meaning: string = ''; }
export function dictionaryBucket(index: Uint8Array, word: string): number[] {
  if (!word || index.length % 12 !== 0) { return []; }
  const code = word.codePointAt(0) || 0; const view = new DataView(index.buffer, index.byteOffset, index.byteLength);
  let low = 0; let high = index.length / 12 - 1;
  while (low <= high) { const middle = Math.floor((low + high) / 2); const value = view.getUint32(middle * 12, true); if (value === code) { return [view.getUint32(middle * 12 + 4, true), view.getUint32(middle * 12 + 8, true)]; } if (value < code) { low = middle + 1; } else { high = middle - 1; } }
  return [];
}
export function dictionaryEntries(content: string, word: string): DictionaryEntry[] {
  const entries: DictionaryEntry[] = [];
  for (const line of content.split('\n')) {
    const fields = line.split('\t'); if (fields.length !== 4 || fields[0] !== word && fields[1] !== word) { continue; }
    const entry = new DictionaryEntry(); entry.word = word; entry.pinyin = fields[2]; entry.meaning = fields[3].replace(/\//g, '; '); entries.push(entry);
    if (entries.length >= 8) { break; }
  }
  return entries;
}

// Convert authentic CC-CEDICT numbered syllables to display pinyin. Preserve
// source numbers in DictionaryEntry and leave non-pinyin tokens intact.
export function dictionaryPinyinLabel(source: string): string {
  return source.replace(/[A-Za-züÜvV:]+[1-5](?![A-Za-z0-9])/g,(token: string): string => {
    const tone = Number(token[token.length-1]);
    const syllable = token.substring(0,token.length-1).replace(/u:|v/g,'ü').replace(/U:|V/g,'Ü');
    if (tone === 5) { return syllable; }
    const lower = syllable.toLowerCase();
    let place = lower.indexOf('a');
    if (place < 0) { place = lower.indexOf('e'); }
    if (place < 0) { place = lower.indexOf('ou'); }
    if (place < 0) {
      for (let i = 0; i < lower.length; i++) { if ('aeiouü'.includes(lower[i])) { place = i; } }
    }
    if (place < 0) { return token; }
    const vowels: string = 'aeiouüAEIOUÜ';
    const tones: string[] = ['āáǎà','ēéěè','īíǐì','ōóǒò','ūúǔù','ǖǘǚǜ','ĀÁǍÀ','ĒÉĚÈ','ĪÍǏÌ','ŌÓǑÒ','ŪÚǓÙ','ǕǗǙǛ'];
    const index = vowels.indexOf(syllable[place]);
    return index < 0 ? token : syllable.substring(0,place)+tones[index][tone-1]+syllable.substring(place+1);
  });
}