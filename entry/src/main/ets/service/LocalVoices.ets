import { GeneratedServiceGate } from './GeneratedServiceGate';
import { Library } from './Library';
import { LocalModelTasks } from './LocalModelTasks';
import { LocalModel } from './LocalModelFormat';
import { readInstalledModel } from './LocalModelFiles';
import { LocalSynthesis } from './LocalSynthesis';
import { Voice } from '../model/Voice';
import { AudioResult } from '../model/Listening';

export class LocalVoices {
  private static importing: boolean = false;
  private static removingIds: Set<string> = new Set<string>();
  private static recovered:boolean=false;
  private static recoveryJob?:Promise<void>;
  private static catalogueGeneration:number=0;
  private static catalogueModels?:LocalModel[];
  private static catalogueJob?:Promise<LocalModel[]>;
  private static root(): string { return Library.context.filesDir + '/local-tts-v1'; }
  private static invalidateCatalogue():void{
    LocalVoices.catalogueGeneration++;LocalVoices.catalogueModels=undefined;LocalVoices.catalogueJob=undefined;
  }
  private static async recoverPending():Promise<void>{
    if(LocalVoices.recovered){return;}
    let job=LocalVoices.recoveryJob;
    if(!job){job=LocalModelTasks.recover(LocalVoices.root());LocalVoices.recoveryJob=job;}
    try{await job;LocalVoices.recovered=true;}
    finally{if(LocalVoices.recoveryJob===job){LocalVoices.recoveryJob=undefined;}}
  }
  static async models():Promise<LocalModel[]>{
    await LocalVoices.recoverPending();
    const generation=LocalVoices.catalogueGeneration;
    if(LocalVoices.catalogueModels){return LocalVoices.catalogueModels;}
    let job=LocalVoices.catalogueJob;
    if(!job){job=LocalModelTasks.scan(LocalVoices.root());LocalVoices.catalogueJob=job;}
    try{
      const result=await job;
      if(generation!==LocalVoices.catalogueGeneration){return await LocalVoices.models();}
      LocalVoices.catalogueModels=result;return result;
    }finally{if(LocalVoices.catalogueJob===job){LocalVoices.catalogueJob=undefined;}}
  }
  static async list(): Promise<Voice[]> {
    const voices: Voice[] = [];
    for (const model of await LocalVoices.models()) {
      for (let i = 0; i < model.speakers; i++) {
        const voice = new Voice(); voice.id = 'local:' + model.id + ':' + i; voice.provider = 'local'; voice.model = model.id; voice.voiceId = String(i);
        voice.name = model.name + (model.speakers > 1 ? ' · ' + (i + 1) : ''); voice.group = '本地离线'; voice.inferNameMetadata = model.speakers===1; voice.description = 'sherpa-onnx · ' + model.kind.toUpperCase(); voices.push(voice);
      }
    }
    return voices;
  }
  static async install(uri: string): Promise<LocalModel> {
    if (LocalVoices.importing) { throw new Error('已有本地模型正在导入'); } LocalVoices.importing = true;
    let model: LocalModel | undefined;
    try {
      await LocalVoices.recoverPending();
      model = await LocalModelTasks.prepare(uri, LocalVoices.root());
      const probe = await LocalSynthesis.request(model, '', 0, 'import', true); model.speakers = probe.speakers;
      await LocalSynthesis.releaseModel(model.id);
      await LocalModelTasks.publish(LocalVoices.root(),model);
      model.directory = LocalVoices.root()+'/'+model.id+'/data';
      LocalVoices.invalidateCatalogue();return model;
    } catch (e) {
      if (model && /^[a-f0-9]{32}$/.test(model.id)) {
        try { await LocalSynthesis.releaseModel(model.id); await LocalModelTasks.remove(LocalVoices.root(),model.id,true); }
        catch (_) { console.warn('JYLOCAL cleanup deferred until native context exits'); }
      }
      throw e as Error;
    } finally { LocalVoices.importing = false; }
  }
  static async remove(id: string): Promise<void> {
    if (!/^[a-f0-9]{32}$/.test(id)) { throw new Error('本地模型标识无效'); }
    if (LocalVoices.removingIds.has(id)) { throw new Error('本地模型正在删除'); }
    if (!readInstalledModel(LocalVoices.root(), id)) { throw new Error('本地模型已移除或无法读取'); }
    LocalVoices.removingIds.add(id);
    try {
      await LocalSynthesis.releaseModel(id);
      await LocalModelTasks.remove(LocalVoices.root(),id);
    } finally { LocalVoices.removingIds.delete(id); LocalVoices.invalidateCatalogue(); }
  }
  static async synthesize(voice: Voice, text: string, channel: string): Promise<AudioResult> {
    const accountLease = await GeneratedServiceGate.require();
    if (LocalVoices.removingIds.has(voice.model)) { throw new Error('本地模型正在删除'); }
    const model = readInstalledModel(LocalVoices.root(), voice.model);
    if (!model) { throw new Error('此本地模型已移除，请重新导入或选择系统离线音色'); }
    GeneratedServiceGate.assert(accountLease);
    const response = await LocalSynthesis.request(model, text, Number(voice.voiceId), channel);
    GeneratedServiceGate.assert(accountLease);
    const result = new AudioResult(); result.bytes = response.pcm; result.sampleRate = response.sampleRate; result.outputFormat = 'pcm16le'; return result;
  }
}
