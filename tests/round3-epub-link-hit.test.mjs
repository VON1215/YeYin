import {test} from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs';
const reader=fs.readFileSync(new URL('../entry/src/main/ets/pages/Reader.ets',import.meta.url),'utf8');
test('R3-21 only actual EPUB hyperlink spans attach click handlers and suppress incidental reader page taps',()=>{
 const end=reader.indexOf("}, (segment: EpubPaintSpan, index: number) => 'cur:'"); const region=reader.slice(reader.lastIndexOf('ForEach(this.richSpans(block)',end),end);
 assert.match(region,/if \(segment\.href\)/);
 const clickLines=region.split(/\r?\n/).filter(line=>line.includes('.onClick('));
 assert.equal(clickLines.length,2);for(const line of clickLines){assert.match(line,/this\.followEpubLink\(segment\.href\)/);assert.match(line,/epubLink_/);}
 const plain=region.split(/\r?\n/).filter(line=>line.includes('Span(segment.text)')&&!line.includes('.onClick('));
 assert.equal(plain.length,2); assert.match(reader,/private async followEpubLink\(href: string\)[\s\S]*?suppressTapUntil = Date\.now\(\) \+ 400/);
});
