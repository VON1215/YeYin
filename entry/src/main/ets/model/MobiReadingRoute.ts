/** MOBI/AZW3 chapter paths encode their original parser section index. Worker
 * metadata is chapter-local, so callers must never use its array index. */
export function mobiChapterPath(index:number):string {
  if(!Number.isSafeInteger(index)||index<0||index>=20000){throw new Error('Invalid MOBI section');}return 'mobi:'+index;
}
export function mobiChapterIndex(path:string):number {
  if(!/^mobi:(0|[1-9]\d{0,4})$/.test(path)){throw new Error('Invalid MOBI chapter identity');}
  const n=Number(path.substring(5)); if(n>=20000){throw new Error('Invalid MOBI section');}return n;
}
export function mobiRecordIndex(src:string):number {
  if(!/^mobi-record:(0|[1-9]\d{0,4})$/.test(src)){return -1;}
  const n=Number(src.substring(12));return n<65535?n:-1;
}
export function mobiCacheOwned(path:string,id:string):boolean {
  return /^[a-f0-9]{64}$/.test(id)&&path.startsWith('/')&&path.endsWith('/mobi/'+id)&&!/[\\\x00-\x1f\x7f]/.test(path)&&!path.split('/').includes('..')&&!path.split('/').includes('.');
}
export function mobiImageSuffix(bytes:Uint8Array):string {
  if(bytes.length>=8&&bytes[0]===137&&bytes[1]===80&&bytes[2]===78&&bytes[3]===71&&bytes[4]===13&&bytes[5]===10&&bytes[6]===26&&bytes[7]===10)return '.png';
  if(bytes.length>=3&&bytes[0]===255&&bytes[1]===216&&bytes[2]===255)return '.jpg';
  if(bytes.length>=6&&bytes[0]===71&&bytes[1]===73&&bytes[2]===70&&bytes[3]===56&&(bytes[4]===55||bytes[4]===57)&&bytes[5]===97)return '.gif';
  if(bytes.length>=12&&bytes[0]===82&&bytes[1]===73&&bytes[2]===70&&bytes[3]===70&&bytes[8]===87&&bytes[9]===69&&bytes[10]===66&&bytes[11]===80)return '.webp';
  return '';
}
