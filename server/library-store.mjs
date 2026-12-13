import {randomUUID} from 'node:crypto';
import {ApiError,requireAccount} from './auth.mjs';
import {LIBRARY_CONTENT_VERSION,LIBRARY_TASK_POLICY,libraryBook,libraryContentHash,libraryCatalog} from './library-catalog.mjs';

const fail=(status,code,message)=>{throw new ApiError(status,code,message);};
const fields=body=>{if(!body||typeof body!=='object'||Array.isArray(body)||Object.keys(body).some(key=>!['bookId','version','nonce'].includes(key)))fail(400,'LIBRARY_FIELDS','阅读请求包含不允许的字段');};
export function createLibraryStore({db,one,run,transaction,now=Date.now,requireProfile,persist,missionHooks,uuid=randomUUID}={}){
  if(!db||![one,run,transaction,now,requireProfile,persist,missionHooks?.bookRead,uuid].every(fn=>typeof fn==='function'&&fn.constructor.name!=='AsyncFunction'))throw new TypeError('Library reading requires synchronous trusted callbacks');
  db.exec(`CREATE TABLE IF NOT EXISTS library_read_receipts(
    account TEXT NOT NULL REFERENCES users(account) ON DELETE CASCADE,nonce TEXT NOT NULL,receipt_id TEXT NOT NULL UNIQUE,
    book_id TEXT NOT NULL,content_version TEXT NOT NULL,content_hash TEXT NOT NULL CHECK(length(content_hash)=64),
    scene TEXT NOT NULL CHECK(scene='book'),server INTEGER NOT NULL CHECK(server BETWEEN 1 AND 120),visit_owner TEXT NOT NULL,
    recorded_at INTEGER NOT NULL,mission_context TEXT NOT NULL CHECK(json_valid(mission_context)),PRIMARY KEY(account,nonce)) STRICT;`);
  function response(profile,row,{replayed=false,changed=false,missions}={}){
    const book=libraryBook(row.book_id);
    return {profile,book:{...book,sections:[...book.sections],paragraphs:[...book.paragraphs]},libraryRead:{bookId:row.book_id,version:row.content_version,contentHash:row.content_hash,nonce:row.nonce,receiptId:row.receipt_id,recordedAt:row.recorded_at,context:{account:row.account,scene:row.scene,server:row.server,visitOwner:String(row.visit_owner||row.account||'')},replayed,taskAdvanced:changed},...(missions?{missions}:{}),serverTime:now()};
  }
  function readLibraryBook(account,body){
    fields(body);requireAccount(account);
    const book=libraryBook(body.bookId);if(!book)fail(404,'LIBRARY_BOOK','这本书暂时不可用');
    if(body.version!==LIBRARY_CONTENT_VERSION)fail(409,'LIBRARY_VERSION','阅读内容已更新，请刷新后再打开');
    if(typeof body.nonce!=='string'||!/^[A-Za-z0-9_-]{16,80}$/.test(body.nonce))fail(400,'LIBRARY_NONCE','阅读请求标识无效');
    return transaction(()=>{
      const profile=requireProfile(account),contentHash=libraryContentHash(book);
      if(profile.scene!==LIBRARY_TASK_POLICY.scene||!Number.isSafeInteger(profile.server)||profile.server<1||profile.server>120)fail(409,'LIBRARY_SCENE','请在盒子书屋打开书本');
      const previous=one('SELECT * FROM library_read_receipts WHERE account=? AND nonce=?',account,body.nonce);
      if(previous){
        if(previous.book_id!==book.id||previous.content_version!==body.version||previous.content_hash!==contentHash)fail(409,'LIBRARY_NONCE_CONFLICT','这个阅读标识已用于其他书本');
        return response(profile,previous,{replayed:true});
      }
      const progress=one('SELECT data FROM mission_progress WHERE account=?',account),data=progress?JSON.parse(progress.data):null;
      const missionContext=data?{activeId:data.activeId,step:data.step,dialogueIndex:data.dialogueIndex,acceptedAt:data.acceptedAt}:null;
      const receiptId='library-read:'+uuid(),time=now(),visitOwner=String(profile.visitOwner||profile.account||'');
      run('INSERT INTO library_read_receipts VALUES(?,?,?,?,?,?,?,?,?,?,?)',account,body.nonce,receiptId,book.id,body.version,contentHash,profile.scene,profile.server,visitOwner,time,JSON.stringify(missionContext));
      const result=missionHooks.bookRead(profile,{receiptId});
      if(result.changed)persist(profile);
      return response(profile,one('SELECT * FROM library_read_receipts WHERE account=? AND nonce=?',account,body.nonce),result);
    });
  }
  return {libraryCatalog,readLibraryBook};
}
