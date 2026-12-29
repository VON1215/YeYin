// Reproducible conversion of the unmodified CC-CEDICT v1 source into first-character buckets.
// The generated dictionary data remains licensed under CC BY-SA 4.0.
import fs from 'node:fs';
import path from 'node:path';
const [source, target] = process.argv.slice(2);
if (!source || !target) throw new Error('Usage: node build-dictionary.mjs SOURCE TARGET_DIRECTORY');
const buckets = new Map();
let entries = 0;
for (const line of fs.readFileSync(source, 'utf8').split(/\r?\n/)) {
  if (line.startsWith('#')) continue;
  const found = /^(\S+) (\S+) \[(.*)\] \/(.*)\/$/.exec(line);
  if (!found) continue;
  const row = [found[1], found[2], found[3].replace(/^\[|\]$/g,''), found[4]].join('\t') + '\n';
  for (const cp of new Set([found[1].codePointAt(0), found[2].codePointAt(0)])) {
    if (!buckets.has(cp)) buckets.set(cp, []);
    buckets.get(cp).push(row);
  }
  entries++;
}
fs.mkdirSync(target, {recursive:true});
const keys = [...buckets.keys()].sort((a,b) => a-b);
const index = Buffer.alloc(keys.length*12); const content = []; let offset=0;
keys.forEach((cp,i) => { const bytes=Buffer.from(buckets.get(cp).join(''),'utf8'); index.writeUInt32LE(cp,i*12); index.writeUInt32LE(offset,i*12+4); index.writeUInt32LE(bytes.length,i*12+8); content.push(bytes); offset+=bytes.length; });
fs.writeFileSync(path.join(target,'index.bin'),index);
fs.writeFileSync(path.join(target,'entries.bin'),Buffer.concat(content));
console.log(JSON.stringify({entries,buckets:keys.length,bytes:offset}));
