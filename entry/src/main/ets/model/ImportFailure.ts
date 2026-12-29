export class ImportFailure { category:string='unknown'; platformCode:number=0; entries:number=0; directoryBytes:number=0; compressedBytes:number=0; pageBytes:number=0; }
const reasons:string[]=['zip_directory','zip_eocd','zip_multidisk','zip64_structure','zip_extra','zip_limit','zip_entry_count_limit','zip_directory_bytes_limit','zip_page_compressed_limit','zip_page_bytes_limit','zip_ratio_limit','zip_path','zip_duplicate','zip_encrypted','zip_flags','zip_method','zip_page_size','zip_no_pages','zip_local_header','zip_name_encoding','zip_inflate','zip_native_inflate_stalled','zip_image_header','zip_page_read','zip_crc','zip_image_animation','zip_cover_limit','zip_cover_unreadable','metadata_limit','source_changed','format','source_size','source_permission','source_missing','source_io','storage_full','database_locked','database','index_timeout','index_worker','image_decode','cover_write','source','identity','index','directory','cover','group','unknown'];
/** Only known native code families are classified; no arbitrary message text
 * or unrelated numeric token can become a telemetry field. */
function nativeCategory(code:number):string{
  if(code===13900001||code===13900012||code===201){return 'source_permission';}
  if(code===13900002){return 'source_missing';}
  if(code===13900025){return 'storage_full';}
  if(code===14800024||code===14800025){return 'database_locked';}
  if(Number.isInteger(code)&&code>=14800000&&code<=14809999){return 'database';}
  if(code===10200058){return 'index_timeout';}
  if(Number.isInteger(code)&&code>=10200000&&code<=10200099){return 'index_worker';}
  if(Number.isInteger(code)&&code>=13900000&&code<=13900099){return 'source_io';}
  if(Number.isInteger(code)&&code>=17800000&&code<=17800099){return 'zip_inflate';}
  if(Number.isInteger(code)&&code>=62980000&&code<=62989999){return 'image_decode';}
  return '';
}
export function importFailure(message:string,code:number=0,stage:string=''):ImportFailure{
  const out=new ImportFailure();
  const marker=/\[R3I:([a-z0-9_]{1,40})\]/.exec(message||'');
  const preserved=/\[R3C:(\d{1,8})\]/.exec(message||'');
  if(marker&&reasons.includes(marker[1])){
    out.category=marker[1];
    const candidate=nativeCategory(code)?code:preserved?Number(preserved[1]):0;
    if(nativeCategory(candidate)===out.category){out.platformCode=candidate;}
    const detail=/\[R3N:(\d{1,11}),(\d{1,11}),(\d{1,11}),(\d{1,11})\]/.exec(message);
    if(detail&&out.category.endsWith('_limit')){out.entries=Number(detail[1]);out.directoryBytes=Number(detail[2]);out.compressedBytes=Number(detail[3]);out.pageBytes=Number(detail[4]);}
    return out;
  }
  // TaskPool may reserialize a BusinessError. Only recognize an explicitly
  // labeled platform code, not arbitrary numbers in a filename or URI.
  const serialized=(message.startsWith('BusinessError')||message.startsWith('Error: BusinessError')||message.startsWith('Error code'))?/\b(?:errCode|code)\s*[:=]\s*(\d{1,8})\b/.exec(message):null;
  const candidate=nativeCategory(code)?code:serialized?Number(serialized[1]):0;
  const native=nativeCategory(candidate);
  if(native){out.category=native;out.platformCode=candidate;}
  else if(message==='Task timed out.'||message==='Task timed out'){out.category='index_timeout';}
  else if(message.includes('文件为空、超过支持大小或格式不受支持')){out.category='source_size';}
  else if(message.includes('文件在导入期间发生变化')||message.includes('文件已更改，请重新导入')||message.includes('原文件已更改')){out.category='source_changed';}
  else if(message.includes('页目录过大')){out.category='metadata_limit';}
  else if(message.includes('图片尺寸超限')||message.includes('图片尺寸超出')){out.category='zip_image_header';}
  else if(message.includes('不支持此书籍格式')||message.includes('支持的电子书文件')){out.category='format';}
  else if(stage==='source'||stage==='identity'||stage==='index'||stage==='directory'||stage==='cover'||stage==='database'||stage==='group'){out.category=stage;}
  return out;
}
export function importFailureFormat(format:string):string{return ['txt','epub','pdf','mobi','azw3','cbz','zip'].includes(format)?format:'unknown';}
export function importFailureLine(item:number,format:string,reason:ImportFailure):string{
  const category=reasons.includes(reason.category)?reason.category:'unknown';
  const raw=reason.platformCode;const code=nativeCategory(raw)===category?raw:0;
  const limited=category.endsWith('_limit')&&(category.startsWith('zip_'));const bounded=(value:number):number=>Number.isSafeInteger(value)&&value>=0&&value<=16*1024*1024*1024?value:0;
  return 'R3IMPORT item failed ordinal='+Math.max(0,Math.floor(Number.isFinite(item)?item:0))+' format='+importFailureFormat(format)+' reason='+category+' code='+code+(limited?' entries='+bounded(reason.entries)+' directoryBytes='+bounded(reason.directoryBytes)+' compressedBytes='+bounded(reason.compressedBytes)+' pageBytes='+bounded(reason.pageBytes):'');
}
export function importFailureLabel(category:string):string{
  if(category==='zip_encrypted'){return '压缩包已加密';}
  if(category==='zip_method'||category==='zip_flags'||category==='zip_multidisk'){return '压缩格式暂不支持';}
  if((category.startsWith('zip_')&&category.endsWith('_limit'))||category==='metadata_limit'||category==='source_size'){return '文件或目录超出支持范围';}
  if(category==='zip_no_pages'){return '未发现支持的漫画图片';}
  if(category==='source_permission'||category==='source_missing'||category==='source_io'){return '原文件无法读取';}
  if(category==='source_changed'){return '原文件已变更';}
  if(category==='storage_full'){return '存储空间不足';}
  if(category==='database'||category==='database_locked'||category==='group'){return '书籍数据暂未保存';}
  if(category==='index_timeout'){return '解析超时';}
  if(category==='format'){return '文件格式不支持';}
  if(category.startsWith('zip_')){return '漫画压缩包或图片无法读取';}
  return '部分书籍无法导入';
}
