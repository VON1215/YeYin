// Reproducible original synthetic EPUB; no external assets or private source.
import {deflateSync} from 'node:zlib';
import {writeFileSync} from 'node:fs';
const crcTable=Uint32Array.from({length:256},(_,n)=>{let c=n;for(let i=0;i<8;i++)c=c&1?0xedb88320^(c>>>1):c>>>1;return c>>>0;});
const crc32=bytes=>{let c=0xffffffff;for(const b of bytes)c=crcTable[(c^b)&255]^(c>>>8);return(c^0xffffffff)>>>0};
const le=(n,size)=>{const b=Buffer.alloc(size);size===2?b.writeUInt16LE(n):b.writeUInt32LE(n);return b};
const be=n=>{const b=Buffer.alloc(4);b.writeUInt32BE(n);return b};
function pngChunk(name,data){const type=Buffer.from(name);return Buffer.concat([be(data.length),type,data,be(crc32(Buffer.concat([type,data])))])}
function png(w,h){const body=Buffer.alloc((w*3+1)*h);for(let y=0;y<h;y++){for(let x=0;x<w;x++){const pos=y*(w*3+1)+1+x*3;body[pos]=x<w/2?45:200;body[pos+1]=y<h/2?110:155;body[pos+2]=(Math.floor(x/40)+Math.floor(y/40))%2?120:215;}}return Buffer.concat([Buffer.from([137,80,78,71,13,10,26,10]),pngChunk('IHDR',Buffer.concat([be(w),be(h),Buffer.from([8,2,0,0,0])])),pngChunk('IDAT',deflateSync(body)),pngChunk('IEND',Buffer.alloc(0))])}
const files=new Map();
files.set('mimetype','application/epub+zip');
files.set('META-INF/container.xml','<?xml version="1.0"?><container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container"><rootfiles><rootfile full-path="OEBPS/package.opf" media-type="application/oebps-package+xml"/></rootfiles></container>');
files.set('OEBPS/package.opf','<?xml version="1.0"?><package xmlns="http://www.idpf.org/2007/opf" version="3.0" unique-identifier="uid"><metadata xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:identifier id="uid">round3-original-rich-fit</dc:identifier><dc:title>原创图文分页校验</dc:title><dc:language>zh-CN</dc:language><meta property="dcterms:modified">2026-12-26T00:00:00Z</meta></metadata><manifest><item id="nav" href="nav.xhtml" media-type="application/xhtml+xml" properties="nav"/><item id="a" href="a.xhtml" media-type="application/xhtml+xml"/><item id="b" href="b.xhtml" media-type="application/xhtml+xml"/><item id="c" href="c.xhtml" media-type="application/xhtml+xml"/><item id="img" href="fixture.png" media-type="image/png"/></manifest><spine><itemref idref="a"/><itemref idref="b"/><itemref idref="c"/></spine></package>');
const page=body=>'<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops"><head><title>原创校验</title></head><body>'+body+'</body></html>';
files.set('OEBPS/nav.xhtml',page('<nav epub:type="toc"><ol><li><a href="a.xhtml">第一章 青石桥</a></li><li><a href="b.xhtml">第二章 纯图</a></li><li><a href="c.xhtml">第三章 归来</a></li></ol></nav>'));
const phrase=i=>'段内检查'+String(i).padStart(3,'0')+'：清晨的青石桥下，一枚蓝色纸船经过水纹，岸边的观察者依次写下编号和方向。';
let mixed='<h2>第一章 青石桥</h2><p>起始标记 A000。</p><img src="fixture.png" alt="几何校验图"/><img src="fixture.png" alt="重复图实例"/><p>';
for(let i=1;i<=45;i++)mixed+=(i===11||i===29?'<span style="font-size:140%;font-weight:bold">'+phrase(i)+'</span>':phrase(i));
mixed+='续段末尾 Z999。</p><p>末段检查：一条回家路在夕阳里继续。</p>';
files.set('OEBPS/a.xhtml',page(mixed));
files.set('OEBPS/b.xhtml',page('<img src="fixture.png" alt="纯图一"/><img src="fixture.png" alt="纯图二"/><img src="fixture.png" alt="纯图三"/>'));
files.set('OEBPS/c.xhtml',page('<h2>第三章 归来</h2><p>终点检查 C001：水面恢复宁静，所有检查标记应当只出现一次。</p>'));
files.set('OEBPS/fixture.png',png(240,420));
let offset=0;const locals=[],central=[];
for(const [name,value] of files){
 const n=Buffer.from(name),data=Buffer.from(value),crc=crc32(data);
 const local=Buffer.concat([le(0x04034b50,4),le(20,2),le(0,2),le(0,2),le(0,2),le(0,2),le(crc,4),le(data.length,4),le(data.length,4),le(n.length,2),le(0,2),n,data]);
 locals.push(local);
 central.push(Buffer.concat([le(0x02014b50,4),le(20,2),le(20,2),le(0,2),le(0,2),le(0,2),le(0,2),le(crc,4),le(data.length,4),le(data.length,4),le(n.length,2),le(0,2),le(0,2),le(0,2),le(0,2),le(0,4),le(offset,4),n]));
 offset+=local.length;
}
const cdir=Buffer.concat(central);
const eocd=Buffer.concat([le(0x06054b50,4),le(0,2),le(0,2),le(files.size,2),le(files.size,2),le(cdir.length,4),le(offset,4),le(0,2)]);
writeFileSync(new URL('../entry/src/ohosTest/resources/rawfile/r3-epub-rich-fit.epub',import.meta.url),Buffer.concat([...locals,cdir,eocd]));
