import { asset } from '@kit.AssetStoreKit';
import { util } from '@kit.ArkTS';
import { BusinessError, deviceInfo } from '@kit.BasicServicesKit';
export class SecureStore {
  private static key(name: string): Uint8Array { return new util.TextEncoder().encodeInto('jianye:' + name); }
  static async get(name: string): Promise<string> {
    const query: asset.AssetMap = new Map(); query.set(asset.Tag.ALIAS, SecureStore.key(name)); query.set(asset.Tag.RETURN_TYPE, asset.ReturnType.ALL);
    try { const rows = await asset.query(query); const value = rows.length ? rows[0].get(asset.Tag.SECRET) : undefined; return value instanceof Uint8Array ? util.TextDecoder.create().decodeToString(value) : ''; }
    catch (e) { if ((e as BusinessError).code === 24000002) { return ''; } throw new Error('无法读取安全存储，请确认设备已解锁'); }
  }
  /** Import-only writes of distinct new aliases, no change to existing key
   * access controls. Keep chunks well below the API's 100-item limit and IPC
   * capacity. A partial native failure is never published as a catalogue. */
  static async setImportBatch(names:string[], values:string[]):Promise<void>{
    if(names.length!==values.length||names.length>200||new Set<string>(names).size!==names.length||
      values.some((value:string):boolean=>!value)){throw new Error('音色安全配置无效');}
    if(deviceInfo.sdkApiVersion<26||typeof asset.batchAdd!=='function'){
      for(let i=0;i<names.length;i++){await SecureStore.set(names[i],values[i]);}return;
    }
    for(let first=0;first<names.length;first+=32){
      const rows:asset.AssetMap[]=[];const bytes:Uint8Array[]=[];
      try{
        for(let i=first;i<Math.min(names.length,first+32);i++){
          const data=new util.TextEncoder().encodeInto(values[i]);bytes.push(data);
          const attributes:asset.AssetMap=new Map();attributes.set(asset.Tag.ALIAS,SecureStore.key(names[i]));
          attributes.set(asset.Tag.SECRET,data);attributes.set(asset.Tag.CONFLICT_RESOLUTION,asset.ConflictResolution.OVERWRITE);
          attributes.set(asset.Tag.ACCESSIBILITY,asset.Accessibility.DEVICE_FIRST_UNLOCKED);rows.push(attributes);
        }
        const result=await asset.batchAdd(rows);
        if(result.failedCount!==0){throw new Error('无法保存音色安全配置');}
      }finally{for(const data of bytes){data.fill(0);}}
    }
  }
  static async set(name: string, value: string): Promise<void> {
    if (!value) { const q: asset.AssetMap = new Map(); q.set(asset.Tag.ALIAS, SecureStore.key(name)); try { await asset.remove(q); } catch (_) {} return; }
    const attributes: asset.AssetMap = new Map(); attributes.set(asset.Tag.ALIAS, SecureStore.key(name));
    attributes.set(asset.Tag.SECRET, new util.TextEncoder().encodeInto(value)); attributes.set(asset.Tag.CONFLICT_RESOLUTION, asset.ConflictResolution.OVERWRITE);
    attributes.set(asset.Tag.ACCESSIBILITY, asset.Accessibility.DEVICE_FIRST_UNLOCKED); await asset.add(attributes);
  }
}
