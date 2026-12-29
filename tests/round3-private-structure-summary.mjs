// Explicitly provided files only; prints structure counts, never book text/titles.
import fs from 'node:fs';
import zlib from 'node:zlib';
const [kind,file]=process.argv.slice(2);
if(!file || !['txt','epub'].includes(kind))throw new Error('usage: <txt|epub> <explicitly-authorized-file>');
const bytes=fs.readFileSync(file);
if(kind==='txt'){
 let encoding='utf-8';try{new TextDecoder('utf-8',{fatal:true}).decode(bytes);}catch{encoding='gb18030';}
 const text=new TextDecoder(encoding).decode(bytes);const lines=text.split(/\r?\n/);const counts={bytes:bytes.length,encoding,lines:lines.length,numberedChapter:0,spacedChapter:0,bracketedChapter:0,numberedOnly:0,standaloneNumericPrefix:0,longestLine:0};
 const forms={};
 for(const line of lines){const s=line.trim();counts.longestLine=Math.max(counts.longestLine,s.length);
 if(/^第[零〇一二三四五六七八九十百千万两\d０-９]+[章节回卷部篇集]/.test(s))counts.numberedChapter++;
 if(/^第\s+[零〇一二三四五六七八九十百千万两\d０-９]+\s*[章节回卷部篇集]/.test(s))counts.spacedChapter++;
 if(/^[【\[（(]\s*第?[零〇一二三四五六七八九十百千万两\d０-９]+[章节回卷部篇集]?/.test(s))counts.bracketedChapter++;
 if(/^[零〇一二三四五六七八九十百千万两\d０-９]+\s*$/.test(s))counts.numberedOnly++;
 if(/^\d+[.、：:\s]/.test(s)&&s.length<=80)counts.standaloneNumericPrefix++;
 const m=/^([【\[（(]?\s*第?\s*[零〇一二三四五六七八九十百千万两\d０-９]+\s*[章节回卷部篇集][】\]）)]?)/.exec(s);
 if(m){const form=m[1].replace(/[零〇一二三四五六七八九十百千万两\d０-９]+/g,'N').replace(/\s+/g,' ');forms[form]=(forms[form]||0)+1;}
 }console.log(JSON.stringify({counts,headingForms:forms},null,2));
}else{
 const eocd=bytes.lastIndexOf(Buffer.from([0x50,0x4b,0x05,0x06]));if(eocd<0)throw new Error('zip missing EOCD');
 const count=bytes.readUInt16LE(eocd+10);let p=bytes.readUInt32LE(eocd+16);const stats={bytes:bytes.length,entries:count,xhtml:0,ncx:0,navDocuments:0,css:0,paragraphs:0,divs:0,headings:0,anchors:0,fragmentLinks:0,links:0,titles:0,inlineIndent:0,ncxNavPoints:0,ncxEmptyLabels:0,ncxGenericLabels:0,ncxNumberedLabels:0};const indentValues={};const headingTagCounts={};let hrefRootCount=0;
 for(let i=0;i<count;i++){if(bytes.readUInt32LE(p)!==0x02014b50)throw new Error('bad central');const nl=bytes.readUInt16LE(p+28),el=bytes.readUInt16LE(p+30),cl=bytes.readUInt16LE(p+32),method=bytes.readUInt16LE(p+10),packed=bytes.readUInt32LE(p+20),size=bytes.readUInt32LE(p+24),offset=bytes.readUInt32LE(p+42);const name=bytes.subarray(p+46,p+46+nl).toString('utf8');p+=46+nl+el+cl;
 if(!/\.(x?html?|ncx|css|opf)$/i.test(name)||size>8*1024*1024)continue;
 const dataStart=offset+30+bytes.readUInt16LE(offset+26)+bytes.readUInt16LE(offset+28);const data=bytes.subarray(dataStart,dataStart+packed);const text=(method===8?zlib.inflateRawSync(data,{maxOutputLength:8*1024*1024}):data).toString('utf8');
 if(/\.ncx$/i.test(name)){stats.ncx++;stats.ncxNavPoints+=(text.match(/<(?:\w+:)?navPoint\b/gi)||[]).length;for(const m of text.matchAll(/<(?:\w+:)?navLabel\b[^>]*>[\s\S]*?<(?:\w+:)?text\b[^>]*>([\s\S]*?)<\/(?:\w+:)?text>/gi)){const label=m[1].replace(/<[^>]*>/g,'').trim();if(!label)stats.ncxEmptyLabels++;if(/^正文(?:\s*[·.\d０-９]+)?$/.test(label))stats.ncxGenericLabels++;if(/^第\s*[零〇一二三四五六七八九十百千万两\d０-９]+\s*[章节回卷部篇集]/.test(label))stats.ncxNumberedLabels++;}}
 if(/\.css$/i.test(name))stats.css++;
 if(/\.x?html?$/i.test(name)){stats.xhtml++;stats.paragraphs+=(text.match(/<p\b/gi)||[]).length;stats.divs+=(text.match(/<div\b/gi)||[]).length;stats.headings+=(text.match(/<h[1-6]\b/gi)||[]).length;stats.titles+=(text.match(/<title\b/gi)||[]).length;stats.links+=(text.match(/<a\b/gi)||[]).length;stats.anchors+=(text.match(/\bid\s*=/gi)||[]).length;stats.fragmentLinks+=(text.match(/<a\b[^>]*\bhref\s*=\s*["'][^"']*#/gi)||[]).length;stats.navDocuments+=/<nav\b/i.test(text)?1:0;hrefRootCount+=(text.match(/\bhref\s*=\s*["']\//gi)||[]).length;for(const tag of text.match(/<h[1-6]\b[^>]*>/gi)||[]) {const k=tag.substring(1,3).toLowerCase();headingTagCounts[k]=(headingTagCounts[k]||0)+1;}}
 for(const m of text.matchAll(/text-indent\s*:\s*([^;}"']+)/gi)){const v=m[1].trim().toLowerCase();if(/^-?[\d.]+(?:em|px|pt|rem|%)?$/.test(v))indentValues[v]=(indentValues[v]||0)+1;stats.inlineIndent++;}
 }console.log(JSON.stringify({stats,indentValues,headingTagCounts,rootRelativeLinks:hrefRootCount},null,2));
}
