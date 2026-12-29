// Reproducible conversion of the official OpenCC Simplified-to-Traditional tables.
// Input tables: https://github.com/BYVoid/OpenCC (Apache-2.0).
import fs from 'node:fs';
import path from 'node:path';

const [charactersSource, phrasesSource, targetDirectory] = process.argv.slice(2);
if (!charactersSource || !phrasesSource || !targetDirectory) {
  throw new Error('Usage: node build-chinese-conversion.mjs STCharacters.txt STPhrases.txt TARGET_DIRECTORY');
}

function readTable(file) {
  const entries = new Map();
  for (const rawLine of fs.readFileSync(file, 'utf8').split(/\r?\n/)) {
    const line = rawLine.trimEnd();
    if (!line || line.startsWith('#')) continue;
    const tab = line.indexOf('\t');
    if (tab <= 0) continue;
    const key = line.substring(0, tab);
    const values = line.substring(tab + 1).trim().split(/\s+/);
    if (!key || !values[0]) continue;
    entries.set(key, values[0]);
  }
  return entries;
}

function writeTable(file, entries, title) {
  const keys = [...entries.keys()].sort((a, b) => a < b ? -1 : a > b ? 1 : 0);
  const header = [
    '# Generated from OpenCC ' + title + ' (Apache-2.0)',
    '# Source: https://github.com/BYVoid/OpenCC',
    '# Format: simplified<TAB>traditional; one resolved value per key.',
    ''
  ].join('\n');
  fs.writeFileSync(file, header + keys.map(key => key + '\t' + entries.get(key)).join('\n') + '\n', 'utf8');
  return keys.length;
}

const characters = readTable(charactersSource);
const phrases = readTable(phrasesSource);
fs.mkdirSync(targetDirectory, { recursive: true });
const characterCount = writeTable(path.join(targetDirectory, 's2t-characters.txt'), characters, 'STCharacters.txt');
const phraseCount = writeTable(path.join(targetDirectory, 's2t-phrases.txt'), phrases, 'STPhrases.txt');
console.log(JSON.stringify({ characterCount, phraseCount }));
