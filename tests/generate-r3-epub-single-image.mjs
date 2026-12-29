import {deflateSync} from 'node:zlib';
import {mkdirSync,writeFileSync,existsSync} from 'node:fs';
import {join} from 'node:path';
import {createHash} from 'node:crypto';
// Entirely original synthetic edge-marker images: full image vs clipping is
// visible by four distinct edge colors. No external assets or book content.
const dest=process.argv[2];if(!dest)throw Error('output directory required');mkdirSync(dest,{recursive:true});
const crcTable=Uint32Array.from({length:256},(_,n)=>{let c=n;for(let i=0;i<8;i++)c=c&1?0xedb88320^(c>>>1):c>>>1;return c>>>0;});
const crc32=bytes=>{let c=0xffffffff;for(const b of bytes)c=crcTable[(c^b)&255]^(c>>>8);return(c^0xffffffff)>>>0};
const le=(n,size)=>{const b=Buffer.alloc(size);size===2?b.writeUInt16LE(n):b.writeUInt32LE(n);return b};
const be=n=>{const b=Buffer.alloc(4);b.writeUInt32BE(n);return b};
function chunk(name,data){const type=Buffer.from(name);return Buffer.concat([be(data.length),type,data,be(crc32(Buffer.concat([type,data])))])}
function png(w,h){const body=Buffer.alloc((w*3+1)*h);const edge=Math.floor(Math.min(w,h)*.06);for(let y=0;y<h;y++)for(let x=0;x<w;x++){const pos=y*(w*3+1)+1+x*3;let rgb;
 if(y<edge)rgb=[245,60,45];else if(y>=h-edge)rgb=[230,185,15];else if(x<edge)rgb=[20,175,90];else if(x>=w-edge)rgb=[25,100,220];else rgb=(Math.floor(x/80)+Math.floor(y/80))%2?[183,200,221]:[234,240,246];body[pos]=rgb[0];body[pos+1]=rgb[1];body[pos+2]=rgb[2];}
 return Buffer.concat([Buffer.from([137,80,78,71,13,10,26,10]),chunk('IHDR',Buffer.concat([be(w),be(h),Buffer.from([8,2,0,0,0])])),chunk('IDAT',deflateSync(body)),chunk('IEND',Buffer.alloc(0))]);}
const files=new Map();
files.set('mimetype','application/epub+zip');
files.set('META-INF/container.xml','<?xml version="1.0"?><container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container"><rootfiles><rootfile full-path="OEBPS/package.opf" media-type="application/oebps-package+xml"/></rootfiles></container>');
files.set('OEBPS/package.opf','<?xml version="1.0"?><package xmlns="http://www.idpf.org/2007/opf" version="3.0" unique-identifier="uid"><metadata xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:identifier id="uid">r3-singleton-fit-original-v1</dc:identifier><dc:title>Original Single Image Fit</dc:title><dc:creator>Original Test Fixture</dc:creator><dc:language>en</dc:language><meta property="dcterms:modified">2026-12-26T00:00:00Z</meta></metadata><manifest><item id="nav" href="nav.xhtml" media-type="application/xhtml+xml" properties="nav"/><item id="p" href="portrait.xhtml" media-type="application/xhtml+xml"/><item id="l" href="landscape.xhtml" media-type="application/xhtml+xml"/><item id="m" href="mixed.xhtml" media-type="application/xhtml+xml"/><item id="pimg" href="portrait.png" media-type="image/png"/><item id="limg" href="landscape.png" media-type="image/png"/><item id="mimg" href="mixed.png" media-type="image/png"/></manifest><spine><itemref idref="p"/><itemref idref="l"/><itemref idref="m"/></spine></package>');
const page=(title,body)=>'<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops"><head><title>'+title+'</title></head><body>'+body+'</body></html>';
files.set('OEBPS/nav.xhtml',page('Table of contents','<nav epub:type="toc"><ol><li><a href="portrait.xhtml">Portrait original</a></li><li><a href="landscape.xhtml">Landscape original</a></li><li><a href="mixed.xhtml">Mixed original</a></li></ol></nav>'));
files.set('OEBPS/portrait.xhtml',page('Portrait original','<img src="portrait.png" alt="PORTRAIT FOUR EDGE MARKERS"/>'));
files.set('OEBPS/landscape.xhtml',page('Landscape original','<img src="landscape.png" style="width:25%" alt="LANDSCAPE FOUR EDGE MARKERS"/>'));
files.set('OEBPS/mixed.xhtml',page('Mixed original','<p>M001 Original opening paragraph.</p><img src="mixed.png" style="width:50%" alt="MIXED FOUR EDGE MARKERS"/><p>M999 Original closing paragraph.</p>'));
files.set('OEBPS/portrait.png',png(600,1200));files.set('OEBPS/landscape.png',png(1600,900));files.set('OEBPS/mixed.png',png(480,600));
let offset=0;const locals=[],central=[];
for(const [name,raw] of files){const n=Buffer.from(name),data=Buffer.from(raw),crc=crc32(data);const local=Buffer.concat([le(0x04034b50,4),le(20,2),le(0,2),le(0,2),le(0,2),le(0,2),le(crc,4),le(data.length,4),le(data.length,4),le(n.length,2),le(0,2),n,data]);locals.push(local);central.push(Buffer.concat([le(0x02014b50,4),le(20,2),le(20,2),le(0,2),le(0,2),le(0,2),le(0,2),le(crc,4),le(data.length,4),le(data.length,4),le(n.length,2),le(0,2),le(0,2),le(0,2),le(0,2),le(0,4),le(offset,4),n]));offset+=local.length;}
const cd=Buffer.concat(central);const end=Buffer.concat([le(0x06054b50,4),le(0,2),le(0,2),le(files.size,2),le(files.size,2),le(cd.length,4),le(offset,4),le(0,2)]);
const epub=Buffer.concat([...locals,cd,end]);const out=join(dest,'r3-single-image-original.epub');if(existsSync(out))throw Error('Refusing overwrite original fixture');writeFileSync(out,epub);
const sha=createHash('sha256').update(epub).digest('hex');console.log(JSON.stringify({path:out,sha256:sha,bytes:epub.length,spine:3,dimensions:[[600,1200],[1600,900],[480,600]]}));
