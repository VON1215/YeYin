import { relationalStore } from '@kit.ArkData';

/** Local display invalidation only. No reading content or account identity
 * is persisted; only one latest numeric change per existing book is kept. */
export class ShelfRevisionStamp {
  structure:number=0;
  progress:number=0;
  presentation:number=0;
  accountGeneration:number=0;
  accountScope:string='';
}
export const SHELF_REVISION_SQL:string[]=[
  'CREATE TABLE IF NOT EXISTS shelf_revision_clock(singleton INTEGER PRIMARY KEY CHECK(singleton=1),structure INTEGER NOT NULL,progress INTEGER NOT NULL)',
  'INSERT OR IGNORE INTO shelf_revision_clock(singleton,structure,progress) VALUES(1,0,0)',
  'CREATE TABLE IF NOT EXISTS shelf_revision_book(id TEXT PRIMARY KEY NOT NULL,version INTEGER NOT NULL)',
  'CREATE INDEX IF NOT EXISTS shelf_revision_book_version ON shelf_revision_book(version)',
  'CREATE TABLE IF NOT EXISTS reading_data_folder_sort_v3(singleton INTEGER PRIMARY KEY CHECK(singleton=1), archive TEXT NOT NULL)',
  'CREATE TRIGGER IF NOT EXISTS shelf_revision_books_insert AFTER INSERT ON books BEGIN UPDATE shelf_revision_clock SET structure=structure+1 WHERE singleton=1; END',
  'CREATE TRIGGER IF NOT EXISTS shelf_revision_books_delete AFTER DELETE ON books BEGIN UPDATE shelf_revision_clock SET structure=structure+1 WHERE singleton=1; DELETE FROM shelf_revision_book WHERE id=OLD.id; END',
  'CREATE TRIGGER IF NOT EXISTS shelf_revision_books_structure AFTER UPDATE OF id,metadata,visible,imported_order ON books WHEN OLD.id IS NOT NEW.id OR OLD.metadata IS NOT NEW.metadata OR OLD.visible IS NOT NEW.visible OR OLD.imported_order IS NOT NEW.imported_order BEGIN UPDATE shelf_revision_clock SET structure=structure+1 WHERE singleton=1; DELETE FROM shelf_revision_book WHERE OLD.id IS NOT NEW.id AND id=OLD.id; END',
  'CREATE TRIGGER IF NOT EXISTS shelf_revision_books_progress AFTER UPDATE OF chapter,paragraph,character,last_read,read_ms,progress_bp ON books WHEN OLD.chapter IS NOT NEW.chapter OR OLD.paragraph IS NOT NEW.paragraph OR OLD.character IS NOT NEW.character OR OLD.last_read IS NOT NEW.last_read OR OLD.read_ms IS NOT NEW.read_ms OR OLD.progress_bp IS NOT NEW.progress_bp BEGIN UPDATE shelf_revision_clock SET progress=progress+1 WHERE singleton=1; UPDATE shelf_revision_book SET version=(SELECT progress FROM shelf_revision_clock WHERE singleton=1) WHERE id=NEW.id; INSERT INTO shelf_revision_book(id,version) SELECT NEW.id,progress FROM shelf_revision_clock WHERE singleton=1 AND NOT EXISTS(SELECT 1 FROM shelf_revision_book WHERE id=NEW.id); END',
  'CREATE TRIGGER IF NOT EXISTS shelf_revision_members_insert AFTER INSERT ON folder_books BEGIN UPDATE shelf_revision_clock SET structure=structure+1 WHERE singleton=1; END',
  'CREATE TRIGGER IF NOT EXISTS shelf_revision_members_delete AFTER DELETE ON folder_books BEGIN UPDATE shelf_revision_clock SET structure=structure+1 WHERE singleton=1; END',
  'CREATE TRIGGER IF NOT EXISTS shelf_revision_members_update AFTER UPDATE ON folder_books BEGIN UPDATE shelf_revision_clock SET structure=structure+1 WHERE singleton=1; END',
  'CREATE TRIGGER IF NOT EXISTS shelf_revision_roots_insert AFTER INSERT ON roots BEGIN UPDATE shelf_revision_clock SET structure=structure+1 WHERE singleton=1; END',
  'CREATE TRIGGER IF NOT EXISTS shelf_revision_roots_delete AFTER DELETE ON roots BEGIN UPDATE shelf_revision_clock SET structure=structure+1 WHERE singleton=1; END',
  'CREATE TRIGGER IF NOT EXISTS shelf_revision_roots_update AFTER UPDATE ON roots BEGIN UPDATE shelf_revision_clock SET structure=structure+1 WHERE singleton=1; END',
  'CREATE TRIGGER IF NOT EXISTS shelf_revision_sources_insert AFTER INSERT ON sources BEGIN UPDATE shelf_revision_clock SET structure=structure+1 WHERE singleton=1; END',
  'CREATE TRIGGER IF NOT EXISTS shelf_revision_sources_delete AFTER DELETE ON sources BEGIN UPDATE shelf_revision_clock SET structure=structure+1 WHERE singleton=1; END',
  'CREATE TRIGGER IF NOT EXISTS shelf_revision_sources_update AFTER UPDATE ON sources BEGIN UPDATE shelf_revision_clock SET structure=structure+1 WHERE singleton=1; END',
  'CREATE TRIGGER IF NOT EXISTS shelf_revision_sort_insert AFTER INSERT ON reading_data_folder_sort_v3 BEGIN UPDATE shelf_revision_clock SET structure=structure+1 WHERE singleton=1; END',
  'CREATE TRIGGER IF NOT EXISTS shelf_revision_sort_delete AFTER DELETE ON reading_data_folder_sort_v3 BEGIN UPDATE shelf_revision_clock SET structure=structure+1 WHERE singleton=1; END',
  'CREATE TRIGGER IF NOT EXISTS shelf_revision_sort_update AFTER UPDATE ON reading_data_folder_sort_v3 BEGIN UPDATE shelf_revision_clock SET structure=structure+1 WHERE singleton=1; END'
];
export function shelfRevisionSameStructure(a:ShelfRevisionStamp,b:ShelfRevisionStamp):boolean{
  return a.structure===b.structure&&a.presentation===b.presentation&&a.accountGeneration===b.accountGeneration&&a.accountScope===b.accountScope;
}
export function shelfRevisionSame(a:ShelfRevisionStamp,b:ShelfRevisionStamp):boolean{
  return shelfRevisionSameStructure(a,b)&&a.progress===b.progress;
}
export class ShelfRevision {
  private static enabled:boolean=false;
  private static presentation:number=0;
  static markPresentation():void{ShelfRevision.presentation++;}
  static async initialize(db:relationalStore.RdbStore):Promise<void>{
    ShelfRevision.enabled=false;
    try{
      // Transactional additive migration, never rebuild or clear user data.
      const tx=await db.createTransaction({transactionType:relationalStore.TransactionType.IMMEDIATE});
      try{for(const sql of SHELF_REVISION_SQL){await tx.execute(sql,[]);}await tx.commit();}
      catch(_){try{await tx.rollback();}catch(__){}return;}
      ShelfRevision.enabled=true;
    }catch(_){/* Unsupported local SQL: retain authoritative full refresh. */}
    finally{console.info('R3SHELF stage=revisionClock enabled='+(ShelfRevision.enabled?1:0));}
  }
  static async stamp(db:relationalStore.RdbStore,accountGeneration:number,accountScope:string):Promise<ShelfRevisionStamp>{
    if(!ShelfRevision.enabled){throw new Error('Shelf revision unavailable');}
    const presentation=ShelfRevision.presentation;
    const rows=await db.querySql('SELECT structure,progress FROM shelf_revision_clock WHERE singleton=1');
    try{
      if(!rows.goToFirstRow()||presentation!==ShelfRevision.presentation){throw new Error('Shelf revision changed');}
      const stamp=new ShelfRevisionStamp();stamp.structure=rows.getLong(0);stamp.progress=rows.getLong(1);
      if(!Number.isSafeInteger(stamp.structure)||stamp.structure<0||!Number.isSafeInteger(stamp.progress)||stamp.progress<0){throw new Error('Shelf revision invalid');}
      stamp.presentation=presentation;stamp.accountGeneration=accountGeneration;stamp.accountScope=accountScope;return stamp;
    }finally{rows.close();}
  }
  static async dirtyIds(db:relationalStore.RdbStore,base:number):Promise<string[]>{
    if(!ShelfRevision.enabled){throw new Error('Shelf revision unavailable');}
    const rows=await db.querySql('SELECT id FROM shelf_revision_book WHERE version>? ORDER BY version LIMIT 17',[base]);
    const ids:string[]=[];try{while(rows.goToNextRow()){ids.push(rows.getString(0));}}finally{rows.close();}
    if(ids.length>16){throw new Error('Shelf revision exceeds delta bound');}
    return ids;
  }
}