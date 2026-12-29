/** Only raster image formats already supported by the book readers. */
export function imageSaveSuffix(bytes:Uint8Array):string{
  if(bytes.length>=8&&bytes[0]===137&&bytes[1]===80&&bytes[2]===78&&bytes[3]===71&&bytes[4]===13&&bytes[5]===10&&bytes[6]===26&&bytes[7]===10)return '.png';
  if(bytes.length>=3&&bytes[0]===255&&bytes[1]===216&&bytes[2]===255)return '.jpg';
  if(bytes.length>=6&&bytes[0]===71&&bytes[1]===73&&bytes[2]===70&&bytes[3]===56&&(bytes[4]===55||bytes[4]===57)&&bytes[5]===97)return '.gif';
  if(bytes.length>=12&&bytes[0]===82&&bytes[1]===73&&bytes[2]===70&&bytes[3]===70&&bytes[8]===87&&bytes[9]===69&&bytes[10]===66&&bytes[11]===80)return '.webp';
  return '';
}
export function imageSaveName(suggested:string,suffix:string):string{
  if(!['.png','.jpg','.gif','.webp'].includes(suffix))return '';
  let name=suggested.replace(/\\/g,'/').split('/').pop()||'';
  name=name.replace(/[<>:"|?*\u0000-\u001f\u007f]/g,'_').trim().replace(/^\.+/,'').replace(/[. ]+$/,'');
  const existing=name.match(/\.[A-Za-z0-9]{1,8}$/)?.[0]||'';
  const extension=suffix==='.jpg'&&existing.toLowerCase()==='.jpeg'?'.jpeg':suffix;
  if(existing)name=name.slice(0,-existing.length);
  name=name.trim().replace(/[. ]+$/,'').slice(0,80);
  return (name||'图片')+extension;
}
export function imageSavePrivatePath(path:string,filesDir:string,cacheDir:string):boolean{
  return !!path&&!path.includes('/../')&&!path.endsWith('/..')&&!path.includes('\\')&&
    ((!!filesDir&&path.startsWith(filesDir+'/'))||(!!cacheDir&&path.startsWith(cacheDir+'/')));
}
