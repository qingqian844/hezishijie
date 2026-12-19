// Only the sender and a local operator can read the mailbox. No profile,
// chat, public submissions, or upstream Flash service is involved.
import {createHash,randomUUID} from 'node:crypto';
import {ApiError} from './auth.mjs';

const editions=new Set('help 27 28 29 30 31 32 33 34 35 36 37 20100403 20100422 40 41 42 43 20100901 45 46'.split(' '));
const DAY=86400000,limit=3;
export const keepFeedback=30*DAY;
const fail=(code,message,status=400)=>{throw new ApiError(status,'FEEDBACK_'+code,message);};
const fields={list:[],send:['requestId','source','subject','message'],read:['id'],discard:['id']};

export function letterText(value,subject=false){
  if(typeof value!=='string'||value.length>1200)fail('TEXT','请写下普通文字。');
  const text=value.replace(/\r\n?/g,'\n').trim().normalize('NFC');
  if(!text.replace(/[\s\p{M}\p{Cf}]/gu,''))fail('EMPTY',subject?'你还没有输入题目！':'你还没有输入内容！');
  if([...text].length>(subject?30:300)||subject&&text.includes('\n')||
      /[<>\p{Cs}\u0000-\u0009\u000B-\u001F\u007F-\u009F\u2028-\u202E\u2066-\u2069]/u.test(text))
    fail('TEXT',subject?'题目请用一行普通文字，最多 30 字。':'内容请用普通文字，最多 300 字。');
  return text;
}

export function createFeedbackStore({db,one,run,transaction,now,requireProfile,getLiveActor,assertCanSpeak}){
  db.exec("CREATE TABLE IF NOT EXISTS feedback_letters ("+
    "id TEXT PRIMARY KEY,author TEXT NOT NULL REFERENCES users(account) ON DELETE CASCADE,"+
    "request_id TEXT NOT NULL,digest TEXT NOT NULL,source TEXT NOT NULL,created INTEGER NOT NULL,"+
    "subject TEXT, message TEXT, reply TEXT, replied INTEGER, opened INTEGER, UNIQUE(author,request_id),"+
    "CHECK((subject IS NULL)=(message IS NULL)), CHECK((reply IS NULL)=(replied IS NULL)),"+
    "CHECK(reply IS NULL OR message IS NOT NULL), CHECK(opened IS NULL OR reply IS NOT NULL)) STRICT;"+
    "CREATE INDEX IF NOT EXISTS feedback_author ON feedback_letters(author,created);"+
    "CREATE INDEX IF NOT EXISTS feedback_created ON feedback_letters(created);");

  function feedbackAction(account,b,context){
    if(typeof b?.action!=='string'||!Object.hasOwn(fields,b.action))fail('ACTION','请选择信箱里的操作。');
    const expected=['action','account','scene','server',...fields[b.action]];
    if(Object.keys(b).length!==expected.length||expected.some(k=>!Object.hasOwn(b,k)))
      fail('FIELDS','请重新打开盒子信箱。');
    return transaction(()=>{
      const p=requireProfile(account),actor=context?.sessionId&&getLiveActor(account,{sessionId:context.sessionId});
      if(!actor||b.account!==account||p.server!==b.server||p.scene!==b.scene||actor.scene!==p.scene||actor.server!==p.server)
        fail('SCENE','请在场景连接后重新打开信箱。',409);
      const at=now();
      // Remove text immediately on discard. Keep the request marker only
      // through the mailbox retention period so a late retry stays harmless.
      run('DELETE FROM feedback_letters WHERE created<=?',at-keepFeedback);
      let id=null,letter=null,replayed=false;
      const count=()=>one('SELECT count(*) AS n FROM feedback_letters WHERE author=? AND created>?',account,at-DAY).n;
      if(b.action==='send'){
        if(!editions.has(b.source)||typeof b.requestId!=='string'||!/^[\w-]{12,80}$/.test(b.requestId))
          fail('SOURCE','请从操作帮助或本期盒报重新打开。');
        const subject=letterText(b.subject,true),message=letterText(b.message);
        const digest=createHash('sha256').update(JSON.stringify([b.source,subject,message])).digest('hex');
        const prior=one('SELECT id,digest,message FROM feedback_letters WHERE author=? AND request_id=?',account,b.requestId);
        if(prior){
          if(prior.digest!==digest||!prior.message)fail('CHANGED','原留言已变动，请刷新信箱。',409);
          id=prior.id;replayed=true;
        }else{
          assertCanSpeak(account,context.ip);
          if(count()>=limit)fail('LIMIT','24 小时内最多寄 3 封，请稍后再试。',429);
          id=randomUUID();
          run('INSERT INTO feedback_letters(id,author,request_id,digest,source,created,subject,message) VALUES(?,?,?,?,?,?,?,?)',
            id,account,b.requestId,digest,b.source,at,subject,message);
        }
      }else if(b.action!=='list'){
        if(typeof b.id!=='string'||!/^[a-f0-9-]{36}$/.test(b.id))fail('ID','请从信箱中选择来信。');
        id=b.id;
        const row=one('SELECT id,source,subject,message,created,reply,replied,opened FROM feedback_letters WHERE id=? AND author=? AND message IS NOT NULL',id,account);
        if(!row)fail('MISSING','这封信不在你的信箱里。',404);
        if(b.action==='read'){
          if(row.reply&&row.opened===null){
            row.opened=Math.max(at,row.replied);
            run('UPDATE feedback_letters SET opened=? WHERE id=? AND author=?',row.opened,id,account);
          }
          letter=row;
        }else{
          run('UPDATE feedback_letters SET subject=NULL,message=NULL,reply=NULL,replied=NULL,opened=NULL WHERE id=? AND author=?',id,account);
        }
      }
      const letters=db.prepare('SELECT id,source,subject,created,replied,opened FROM feedback_letters WHERE author=? AND message IS NOT NULL ORDER BY created DESC,rowid DESC LIMIT 90').all(account);
      return {account,server:p.server,scene:p.scene,action:b.action,id,letter,letters,replayed,remaining:Math.max(0,limit-count())};
    });
  }
  return {feedbackAction};
}
