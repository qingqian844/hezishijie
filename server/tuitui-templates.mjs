// 盒报 78 · 推推模板设计大赛，111 · 入选作品开放使用。
// 本机用四行拼花重温设计，模板里没有网页、外链、签名、头像或玩家文字。
import {randomUUID} from 'node:crypto';
import {ApiError} from './auth.mjs';

export const templateTones=['海盐蓝','葡萄紫','草木绿','蜜桃红','栗子橙'];
export const templateEdges=['星点','绸带','格纹'];
const uuid=/^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/;
function fail(code,message,status=409){throw new ApiError(status,'TEMPLATE_'+code,message);}
function exact(value,fields){
  return value!==null&&typeof value==='object'&&!Array.isArray(value)&&
    Object.keys(value).length===fields.length&&fields.every(k=>Object.hasOwn(value,k));
}
export function isPrint({tone,edge,print}){
  return Number.isInteger(tone)&&tone>=0&&tone<templateTones.length&&Number.isInteger(edge)&&edge>=0&&edge<templateEdges.length&&
    typeof print==='string'&&print.length===16&&/^[0-4]+$/.test(print)&&/[1-4]/.test(print);
}
function check(q){
  const fields=['action','owner','server','scene','page'];
  if(!q||!['read','submit','withdraw','wear','reset'].includes(q.action)||typeof q.owner!=='string'||
     typeof q.scene!=='string'||!Number.isSafeInteger(q.server)||q.server<1||
     !Number.isSafeInteger(q.page)||q.page<1||q.page>100000)bad();
  if(q.action!=='read'){
    fields.push('confirmed','version','requestId');
    if(q.confirmed!==true||!Number.isSafeInteger(q.version)||q.version<0||typeof q.requestId!=='string'||
       !uuid.test(q.requestId)&&!/^[\da-f]{32}$/.test(q.requestId))bad();
    if(q.action==='submit'){
      fields.push('tone','edge','print','publish');
      if(q.publish!==true||!isPrint(q))bad();
    }else{
      fields.push('id');
      if(typeof q.id!=='string'||!uuid.test(q.id))bad();
    }
  }
  if(!exact(q,fields))bad();
  function bad(){fail('FORM','请核对本次操作与拼花样式。',400);}
}

export function createTemplates({db,transaction,requireProfile,getLiveActor,now,isDeploymentDraining,blocked,assertCanSpeak}){
  db.exec(
    'CREATE TABLE IF NOT EXISTS template_entries('+
      'number INTEGER PRIMARY KEY AUTOINCREMENT,id TEXT UNIQUE NOT NULL,'+
      'owner TEXT UNIQUE NOT NULL REFERENCES users(account) ON DELETE CASCADE,'+
      "state TEXT NOT NULL CHECK(state IN ('waiting','chosen')),"+
      'tone INTEGER NOT NULL,edge INTEGER NOT NULL,print TEXT NOT NULL,'+
      'created INTEGER NOT NULL,chosen INTEGER) STRICT;'+
    'CREATE INDEX IF NOT EXISTS template_show ON template_entries(state,number DESC);'+
    'CREATE TABLE IF NOT EXISTS template_desk('+
      'account TEXT PRIMARY KEY REFERENCES users(account) ON DELETE CASCADE,'+
      'version INTEGER NOT NULL DEFAULT 0,using_id TEXT REFERENCES template_entries(id) ON DELETE SET NULL) STRICT;'+
    'CREATE TABLE IF NOT EXISTS template_log('+
      'account TEXT NOT NULL REFERENCES template_desk(account) ON DELETE CASCADE,'+
      'request_id TEXT NOT NULL,receipt TEXT NOT NULL CHECK(json_valid(receipt)),PRIMARY KEY(account,request_id)) STRICT;'
  );
  const user=db.prepare('SELECT * FROM template_desk WHERE account=?');
  const mine=db.prepare('SELECT * FROM template_entries WHERE owner=?');
  const selected=db.prepare("SELECT * FROM template_entries WHERE id=? AND state='chosen'");
  const gallery=db.prepare("SELECT * FROM template_entries WHERE state='chosen' ORDER BY number DESC");
  const log=db.prepare('SELECT receipt FROM template_log WHERE account=? AND request_id=?');
  const version=account=>user.get(account)?.version??0;
  function available(account,row){
    return !!row&&row.state==='chosen'&&isPrint(row)&&(account===row.owner||!blocked(account,row.owner));
  }
  function card(row){
    if(!row||!isPrint(row))return null;
    const {number,id,tone,edge,print,state}=row;
    return {number,id,tone,edge,print,state};
  }
  function inUse(account){
    const row=selected.get(user.get(account)?.using_id??null);
    return available(account,row)?card(row):null;
  }
  function view(p,page){
    const {account,scene,server}=p,rows=[],size=4;
    let total=0;
    for(const row of gallery.iterate())if(available(account,row)){
      if(Math.floor(total/size)===page-1)rows.push(card(row));
      ++total;
    }
    return {account,server,scene,version:version(account),mine:card(mine.get(account)),active:inUse(account),page,total,rows};
  }
  function templateAction(account,q,ctx){
    check(q);
    const {scene,server,action,page,requestId}=q;
    return transaction(()=>{
      const p=requireProfile(account),live=ctx?.sessionId&&getLiveActor(account,{sessionId:ctx.sessionId});
      if(!live||account!==q.owner||p.scene!==scene||p.server!==server||live.server!==server||live.scene!==scene)
        fail('STATION','请回到当前站台重新打开推推模板。');
      const reply=(receipt,replayed)=>({templates:view(p,page),...(receipt&&{receipt,replayed})});
      if(action==='read')return reply();
      const old=log.get(account,requestId),entry=mine.get(account);
      if(old){
        const r=JSON.parse(old.receipt);
        // 撤稿也抹掉拼花。旧回执只证明当时操作，不再交付已失效的模板。
        if(r.action!==action||r.scene!==scene||r.server!==server||r.version!==q.version+1||
          (action==='submit'?(entry?.id!==r.id||entry.print!==q.print||entry.tone!==q.tone||entry.edge!==q.edge):r.id!==q.id))
          fail('REUSED','原操作有变化或已撤稿，请重新查看。');
        return reply(r,true);
      }
      if(isDeploymentDraining?.())fail('PAUSE','请稍后再试。',503);
      if(q.version!==version(account))fail('CHANGED','记录有变化，请重新查看。');
      let id=q.id;
      const at=now();
      db.prepare('INSERT OR IGNORE INTO template_desk(account) VALUES(?)').run(account);
      if(action==='submit'){
        assertCanSpeak(account,ctx.ip);
        if(entry)fail('EXISTS','一本推推只展出一份设计，换稿前请先撤下旧作。');
        id=randomUUID();
        db.prepare("INSERT INTO template_entries(id,owner,state,tone,edge,print,created) VALUES(?,?,'waiting',?,?,?,?)")
          .run(id,account,q.tone,q.edge,q.print,at);
      }else if(action==='withdraw'){
        if(entry?.id!==id)fail('GONE','已撤下或没有这份设计。');
        // 先让每位使用者的旧确认失效，再由外键复原默认装扮。
        db.prepare('UPDATE template_desk SET version=version+1 WHERE using_id=? AND account<>?').run(id,account);
        db.prepare('DELETE FROM template_entries WHERE id=? AND owner=?').run(id,account);
      }else{
        const current=user.get(account)?.using_id;
        if(action==='wear'){
          if(!available(account,selected.get(id)))fail('GONE','这份设计尚未入选或已下架。');
          if(current===id)fail('SAME','这套模板正在使用。');
        }else if(current!==id)fail('CHANGED','装扮有变化，请重新查看。');
        db.prepare('UPDATE template_desk SET using_id=? WHERE account=?').run(action==='wear'?id:null,account);
      }
      db.prepare('UPDATE template_desk SET version=version+1 WHERE account=?').run(account);
      const receipt={action,id,requestId,version:q.version+1,at,server,scene};
      db.prepare('INSERT INTO template_log VALUES(?,?,?)').run(account,requestId,JSON.stringify(receipt));
      return reply(receipt,false);
    });
  }
  return {templateAction,inUse};
}
