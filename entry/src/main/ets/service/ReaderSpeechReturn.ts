/** Ephemeral same-source Reader return anchor. Never a persisted progress write. */
export class ReaderSpeechAnchor {
  bookId:string=''; fingerprint:string=''; parserVersion:number=0; sessionId:number=-1;
  chapter:number=0; paragraph:number=0; character:number=0;
}
function valid(anchor:ReaderSpeechAnchor):boolean {
  return !!anchor && typeof anchor.bookId==='string' && anchor.bookId.length>0 && anchor.bookId.length<=256 &&
    typeof anchor.fingerprint==='string' && anchor.fingerprint.length>0 && anchor.fingerprint.length<=512 &&
    Number.isSafeInteger(anchor.parserVersion) && anchor.parserVersion>0 && Number.isSafeInteger(anchor.sessionId) && anchor.sessionId>=-1 &&
    Number.isSafeInteger(anchor.chapter) && anchor.chapter>=0 && anchor.chapter<=1000000 &&
    Number.isSafeInteger(anchor.paragraph) && anchor.paragraph>=0 && anchor.paragraph<=100000000 &&
    typeof anchor.character==='number' && Number.isFinite(anchor.character) && anchor.character>=0 && anchor.character<=100000000;
}
export function readerSpeechAnchorMatches(anchor:ReaderSpeechAnchor,bookId:string,fingerprint:string,parserVersion:number,chapterCount:number):boolean {
  return valid(anchor) && anchor.bookId===bookId && anchor.fingerprint===fingerprint && anchor.parserVersion===parserVersion && anchor.chapter<chapterCount;
}
export function captureReaderSpeechAnchor(bookId:string,fingerprint:string,parserVersion:number,chapterCount:number,sessionId:number,chapter:number,paragraph:number,character:number):ReaderSpeechAnchor|undefined {
  const a=new ReaderSpeechAnchor();a.bookId=bookId;a.fingerprint=fingerprint;a.parserVersion=parserVersion;a.sessionId=sessionId;a.chapter=chapter;a.paragraph=paragraph;a.character=character;
  return readerSpeechAnchorMatches(a,bookId,fingerprint,parserVersion,chapterCount)?a:undefined;
}
export function parseReaderSpeechAnchor(raw:string):ReaderSpeechAnchor|undefined {
  if(typeof raw!=='string'||!raw||raw.length>2048){return undefined;}
  try{
    const a=JSON.parse(raw) as ReaderSpeechAnchor;
    if(!valid(a)){return undefined;}
    const clean=new ReaderSpeechAnchor();clean.bookId=a.bookId;clean.fingerprint=a.fingerprint;clean.parserVersion=a.parserVersion;clean.sessionId=a.sessionId;clean.chapter=a.chapter;clean.paragraph=a.paragraph;clean.character=a.character;
    return clean;
  }catch(_){return undefined;}
}
