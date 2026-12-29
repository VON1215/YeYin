import { taskpool, util } from '@kit.ArkTS';
import { prepareModel, recoverLocalModels, scanLocalModels, publishLocalModel, deleteLocalModel } from './LocalModelFiles';
import { LocalModel } from './LocalModelFormat';
@Concurrent
async function installModel(uri: string, root: string, id: string): Promise<LocalModel> { return await prepareModel(uri, root, id); }
@Concurrent
function recoverModels(root:string):void{recoverLocalModels(root);}
@Concurrent
function scanModels(root:string):LocalModel[]{return scanLocalModels(root);}
@Concurrent
function publishModel(root:string,metadata:string):void{publishLocalModel(root,metadata);}
@Concurrent
function removeModel(root:string,id:string,pending:boolean):void{deleteLocalModel(root,id,pending);}
export class LocalModelTasks {
  static async prepare(uri: string, root: string): Promise<LocalModel> {
    const id = util.generateRandomUUID().replace(/-/g, '');
    return await taskpool.execute(new taskpool.Task(installModel, uri, root, id)) as LocalModel;
  }
  static async recover(root:string):Promise<void>{await taskpool.execute(new taskpool.Task(recoverModels,root));}
  static async scan(root:string):Promise<LocalModel[]>{return await taskpool.execute(new taskpool.Task(scanModels,root)) as LocalModel[];}
  static async publish(root:string,model:LocalModel):Promise<void>{await taskpool.execute(new taskpool.Task(publishModel,root,JSON.stringify(model)));}
  static async remove(root:string,id:string,pending:boolean=false):Promise<void>{await taskpool.execute(new taskpool.Task(removeModel,root,id,pending));}
}
