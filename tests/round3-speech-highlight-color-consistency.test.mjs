import test from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs';
const read=p=>fs.readFileSync('entry/src/main/ets/'+p,'utf8');
test('same opaque selected speech color and shared readable foreground render on both Reader and Player',async()=>{
 const {speechHighlightBackground,speechHighlightInk,contrastRatio}=await import('../entry/src/main/ets/model/ColorContrast.ts');
 for(const color of ['#dce6c9','#f4dfad','#d5e6f3','#efd6e0','#808080','#000000','#ffffff','#2A114D','#F8423B']){assert.equal(speechHighlightBackground(color),color);assert.ok(contrastRatio(speechHighlightInk(color),color)>=4.5,color);}
 for(const color of ['','#12345678','red','#xyzxyz'])assert.equal(speechHighlightBackground(color),'#dce6c9');
 const player=read('pages/Player.ets'),reader=read('pages/Reader.ets');
 assert.match(player,/\.fontColor\(sentence.index === paragraph.activeSentence \? speechHighlightInk\(this.highlightColor\) : this.tv\(\).text\)/);
 assert.match(player,/textBackgroundStyle\(\{ color: sentence.index === paragraph.activeSentence \? speechHighlightBackground\(this.highlightColor\) : Color.Transparent, radius: 3 \}\)/);
 assert.match(reader,/private highlightInk\(\): string \{ return speechHighlightInk\(this.highlightColor\); \}/);
 assert.match(reader,/this.highlightInk\(\), speechHighlightBackground\(this.highlightColor\)/);
 assert.match(reader,/fontColor\(this.highlightInk\(\)\)\.textBackgroundStyle\(\{ color: speechHighlightBackground\(this.highlightColor\), radius: 3 \}\)/);
});
test('new swatch invalidates active-only lazy row and rich span paint keys even when contrast ink equal',()=>{
 const player=read('pages/Player.ets'),reader=read('pages/Reader.ets'),source=read('service/PlayerParagraphSource.ets');
 assert.match(player,/this.paragraphSource.invalidateActive\(this.activeIndex\)/);
 assert.match(player,/playerParagraphRenderKey\(paragraph\) \+ \(paragraph.activeSentence >= 0 \? ':' \+ this.highlightColor : ''\)/);
 assert.match(source,/invalidateActive\(sentence: number\): void \{[\s\S]*?rowOf\(sentence\)[\s\S]*?onDataChange\(row\)/);
 assert.equal((reader.match(/this.highlightInk\(\) \+ '-' \+ this.highlightColor/g)||[]).length,2);
});
