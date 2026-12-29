/** Large-page logs contain no source identifier, paths, image data, or raw
 * exception message. The stage and numeric OS code are independently bounded. */
const stages:string[]=['root_validation','entry_validation','source_open','source_stat','local_header','cache_root','temp_directory','temp_open','read','write','write_validate','write_crc','write_file','inflate_advance','inflate_create','inflate_init','inflate_call','inflate_state','inflate_totals','inflate_end_check','inflate_no_progress','inflate_release','verify_crc','source_restat','temp_close_write','temp_open_read','header_read','header_dimensions','source_close','temp_cleanup','stage','image_source','image_info','image_bounds','image_frames','image_decode','pixel_release','image_release','worker','unknown'];
export function comicLargeStage(phase:string,code:number=0):string{
  const stage=stages.includes(phase)?phase:'unknown';
  const nativeCode=Number.isSafeInteger(code)&&(code===401||code===801||code===201||code>=13900000&&code<=13900099||code>=17800000&&code<=17800099||code>=62980000&&code<=62989999||code>=10200000&&code<=10200099)?code:0;
  return 'R3COMIC_LARGE failure stage='+stage+' code='+nativeCode;
}
export function comicLargeTotalFailure(totalIn:number,totalOut:number,remainingIn:number,remainingOut:number,expectedIn:number,expectedOut:number):string{
  const safe=(n:number):number=>Number.isSafeInteger(n)&&n>=0&&n<=64*1024*1024?n:-1;
  return 'R3COMIC_LARGE totals in='+safe(totalIn)+' out='+safe(totalOut)+' remainingIn='+safe(remainingIn)+' remainingOut='+safe(remainingOut)+' expectedIn='+safe(expectedIn)+' expectedOut='+safe(expectedOut);
}

/** Native status is separate from BusinessError.code. Fixed numeric output
 * distinguishes a real zero-progress call from a negative codec status. */
export function comicLargeInflateStatus(status:number,consumed:number,produced:number,totalIn:number,totalOut:number,remaining:number):string{
  const safe=(n:number):number=>Number.isSafeInteger(n)&&n>=0&&n<=64*1024*1024?n:-1;
  const result=Number.isSafeInteger(status)&&status>=-5&&status<=2?status:-999;
  return 'R3COMIC_LARGE inflate status='+result+' consumed='+safe(consumed)+' produced='+safe(produced)+' in='+safe(totalIn)+' out='+safe(totalOut)+' remaining='+safe(remaining);
}

export function comicIoFailure(stage:string,code:number=0):string{
  const allowed:string[]=['source_open','source_stat','local_header','source_payload','source_restat','source_close','cover_decode','cover_packer','cache_root','cover_temp_open','cover_temp_write','cover_temp_stat','cover_temp_rename'];
  const phase=allowed.includes(stage)?stage:'unknown';
  const native=Number.isSafeInteger(code)&&(code>=13900000&&code<=13900099||code===201||code>=17800000&&code<=17800099||code>=62980000&&code<=62989999)?code:0;
  return 'R3COMIC_IO failure stage='+phase+' code='+native;
}
