export class ConvertedText {
  text: string = '';
  anchors: number[] = [];
}

export class ChineseConversionTable {
  characters: Map<string, string> = new Map<string, string>();
  phrases: Map<string, string> = new Map<string, string>();
  phraseLengths: Map<string, number[]> = new Map<string, number[]>();
}

function firstCharacter(value: string): string {
  const code = value.codePointAt(0);
  return code === undefined ? '' : String.fromCodePoint(code);
}

export function addChineseEntries(table: ChineseConversionTable, content: string, phrase: boolean): void {
  for (const rawLine of content.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) { continue; }
    const tab = line.indexOf('\t');
    if (tab <= 0) { continue; }
    const key = line.substring(0, tab);
    const values = line.substring(tab + 1).trim().split(/\s+/);
    if (!key || !values[0]) { continue; }
    if (!phrase) { table.characters.set(key, values[0]); continue; }
    table.phrases.set(key, values[0]);
    const first = firstCharacter(key);
    let lengths = table.phraseLengths.get(first);
    if (!lengths) { lengths = []; table.phraseLengths.set(first, lengths); }
    if (!lengths.includes(key.length)) { lengths.push(key.length); lengths.sort((a: number, b: number): number => b - a); }
  }
}

function identity(source: string): ConvertedText {
  const result = new ConvertedText();
  result.text = source;
  for (let i = 0; i <= source.length; i++) { result.anchors.push(i); }
  return result;
}

export function convertToTraditional(source: string, table: ChineseConversionTable): ConvertedText {
  if (!source) { return identity(source); }
  if (!table.characters.size && !table.phrases.size) { return identity(source); }
  const pieces: string[] = [];
  const anchors: number[] = [];
  let index = 0;
  while (index < source.length) {
    const first = firstCharacter(source.substring(index));
    let mapped = '';
    let consumed = 0;
    const lengths = table.phraseLengths.get(first);
    if (lengths) {
      for (const length of lengths) {
        if (index + length > source.length) { continue; }
        const value = table.phrases.get(source.substring(index, index + length));
        if (value !== undefined) { mapped = value; consumed = length; break; }
      }
    }
    if (!consumed) {
      const code = source.codePointAt(index);
      const character = code === undefined ? source.substring(index, index + 1) : String.fromCodePoint(code);
      consumed = character.length;
      const value = table.characters.get(character);
      mapped = value !== undefined ? value : character;
    }
    for (let offset = 0; offset < mapped.length; offset++) {
      anchors.push(index + Math.floor(offset * consumed / mapped.length));
    }
    pieces.push(mapped);
    index += consumed;
  }
  anchors.push(source.length);
  const result = new ConvertedText();
  result.text = pieces.join('');
  result.anchors = anchors;
  return result;
}

export function convertWithAnchors(source: string, sourceAnchors: number[], table: ChineseConversionTable): ConvertedText {
  const converted = convertToTraditional(source, table);
  if (!sourceAnchors.length) { return converted; }
  const last = sourceAnchors.length - 1;
  converted.anchors = converted.anchors.map((index: number): number => sourceAnchors[Math.min(last, Math.max(0, index))]);
  return converted;
}
