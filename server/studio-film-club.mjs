// 2013-08-08 盒报 375 观影团，投稿帖 408778、优秀影评 410292。
// 本机借书屋递交文字。独立于故事投稿和任务证据，匿名初审与选登分开。
import {ApiError} from './auth.mjs';
import {randomUUID} from 'node:crypto';
import {topic,uuid,orderKey,isOrder,manuscript} from '../public/legacy/canvas/paint/club-words.mjs';

const fail=(code,message,status=409)=>{throw new ApiError(status,'FILM_'+code,message);};
const fields={
  filmOpen:[],filmJoin:['confirmed'],filmSave:['version','content'],filmErase:['version','confirmed'],
  filmSend:['version','content','requestId','confirmed','original'],
  filmCheck:['requestId'],filmList:['shelf','page'],filmView:['shelf','id'],
  filmWithdraw:['id','requestId','confirmed']
};
export const filmAction=b=>typeof b?.action==='string'&&Object.hasOwn(fields,b.action);
function validate(p,b){
  const keys=['action','owner','server',...fields[b.action]];
  if(!b||typeof b!=='object'||Array.isArray(b)||Object.keys(b).length!==keys.length||!keys.every(k=>Object.hasOwn(b,k))||
    keys.includes('version')&&!uuid(b.version)||keys.includes('id')&&!uuid(b.id)||
    keys.includes('requestId')&&!isOrder(b.requestId)||b.action==='filmSend'&&b.requestId!==orderKey(b.version)||
    keys.includes('shelf')&&!['mine','selected'].includes(b.shelf)||
    keys.includes('page')&&(!Number.isSafeInteger(b.page)||b.page<1||b.page>1000000))
    fail('INPUT','请核对观影团栏目和原稿编号。',400);
  if(b.owner!==p.account||b.server!==p.server)fail('OWNER','角色或站台已经变化，请重新打开观影团。');
  if(keys.includes('confirmed')&&b.confirmed!==true||keys.includes('original')&&b.original!==true)
    fail('CONSENT','请明确确认这次操作，送审时需确认是自己的原创短评。',400);
}
function text(value,sending){
  const content=manuscript(value,sending);
  if(!content)fail('TEXT',sending?'请写 1～24 字标题和 12～320 字原创影评，不要留下链接或联系方式。':
    '请写一点自己的想法。标题最多 24 字、正文最多 320 字，请勿填写链接或联系方式。',400);
  return content;
}
const source=row=>({id:row.id,requestId:row.request_id,station:row.station,state:row.state});
const pageSize=6,zone=28800000,day=86400000;
export function createFilmClub({db,one,run,assertCanSpeak,isDeploymentDraining}){
  db.exec(
    'CREATE TABLE IF NOT EXISTS film_club_members('+
      'account TEXT PRIMARY KEY REFERENCES users(account) ON DELETE CASCADE,'+
      'joined_at INTEGER NOT NULL,station INTEGER NOT NULL CHECK(station BETWEEN 1 AND 120),'+
      'version TEXT NOT NULL,draft TEXT,updated_at INTEGER NOT NULL) STRICT;'+
    'CREATE TABLE IF NOT EXISTS film_club_reviews('+
      'id TEXT PRIMARY KEY,account TEXT NOT NULL REFERENCES film_club_members(account) ON DELETE CASCADE,'+
      'request_id TEXT NOT NULL,station INTEGER NOT NULL CHECK(station BETWEEN 1 AND 120),'+
      'created_at INTEGER NOT NULL,content TEXT,reviewed_at INTEGER,selected_at INTEGER,'+
      "state TEXT NOT NULL CHECK(state IN ('pending','approved','selected','rejected','withdrawn')),"+
      "CHECK((state='withdrawn')=(content IS NULL)),CHECK((state='selected')=(selected_at IS NOT NULL)),"+
      'UNIQUE(account,request_id)) STRICT;'+
    'CREATE INDEX IF NOT EXISTS film_club_authors ON film_club_reviews(account,created_at DESC,id);'+
    'CREATE INDEX IF NOT EXISTS film_club_shelf ON film_club_reviews(state,selected_at DESC,id);');
  function writes(){
    if(isDeploymentDraining?.())fail('PAUSED','书屋正在整理投稿箱，请稍后再试。',503);
  }
  const member=a=>one('SELECT * FROM film_club_members WHERE account=?',a);
  const ticket=(a,key)=>one('SELECT * FROM film_club_reviews WHERE account=? AND request_id=?',a,key);
  function desk(account){
    const m=member(account);
    if(!m)return null;
    const entry=m.draft?ticket(account,orderKey(m.version)):null;
    return {joinedAt:m.joined_at,station:m.station,version:m.version,updatedAt:m.updated_at,
      draft:m.draft?JSON.parse(m.draft):null,receipt:entry?source(entry):null};
  }
  function shelf(p,b){
    const mine=b.shelf==='mine';
    const where=mine?"account=? AND state<>'withdrawn'":
      "state='selected' AND NOT EXISTS(SELECT 1 FROM social_blocks WHERE "+
      '(actor=? AND target=r.account) OR (actor=r.account AND target=?))';
    const url=' FROM film_club_reviews r WHERE '+where;
    const args=mine?[p.account]:[p.account,p.account];
    if(b.action==='filmView'){
      const r=one('SELECT *'+url+' AND id=?',...args,b.id);
      if(!r)fail('GONE','这篇短评不在此处了，请重新打开列表。',404);
      const content=text(JSON.parse(r.content),true);
      return {shelf:b.shelf,work:{id:r.id,content,...(mine?{receipt:source(r)}:{})}};
    }
    const n=one('SELECT COUNT(*) n'+url,...args).n;
    const pages=Math.max(1,Math.ceil(n/pageSize)),page=Math.min(pages,b.page);
    const rows=db.prepare('SELECT *'+url+' ORDER BY '+(mine?'created_at':'selected_at')+' DESC,id LIMIT ? OFFSET ?')
      .all(...args,pageSize,(page-1)*pageSize);
    const works=rows.map(r=>{
      const c=text(JSON.parse(r.content),true);
      // Never return an account, nickname, station, entry key or publication time to readers.
      return {id:r.id,angle:c.angle,title:c.title,...(mine?{receipt:source(r)}:{})};
    });
    return {shelf:b.shelf,page,pages,works};
  }
  function act(p,b,context,time){
    validate(p,b);
    const account=p.account;
    if(b.action==='filmOpen')return {club:desk(account)};
    if(b.action==='filmList'||b.action==='filmView')return shelf(p,b);
    const m=member(account);
    if(b.action==='filmJoin'){
      if(!m){
        writes();
        run('INSERT INTO film_club_members VALUES(?,?,?,?,NULL,?)',account,time,p.server,randomUUID(),time);
      }
      return {club:desk(account),replayed:!!m};
    }
    if(!m)fail('JOIN','请先阅读约定并加入本机观影团。');
    if(b.action==='filmCheck'){
      const r=ticket(account,b.requestId);
      return {requestId:b.requestId,receipt:r?source(r):null};
    }
    if(b.action==='filmWithdraw'){
      const row=ticket(account,b.requestId);
      if(!row||row.id!==b.id)fail('GONE','请从本人稿件里选择要撤回的短评。',404);
      const replayed=row.state==='withdrawn';
      if(!replayed){
        writes();
        const r=run("UPDATE film_club_reviews SET content=NULL,state='withdrawn',selected_at=NULL WHERE account=? AND id=? AND state=?",
          account,b.id,row.state);
        if(r.changes!==1)fail('STALE','影评状态已更新，请重读。');
      }
      return {receipt:source(ticket(account,b.requestId)),replayed};
    }
    const send=b.action==='filmSend',erase=b.action==='filmErase';
    const content=erase?null:JSON.stringify(text(b.content,send));
    if(send){
      const previous=ticket(account,b.requestId);
      if(previous){
        if(previous.content!==content||previous.state==='withdrawn')fail('REPLAY','原单已处理，请重新打开自己的投稿。');
        return {receipt:source(previous),content:JSON.parse(previous.content),replayed:true};
      }
    }
    if(m.version!==b.version)fail('STALE','这页私稿过期了，请先重读。');
    writes();
    if(!send){
      if(erase&&!m.draft)fail('EMPTY','当前没有私稿。');
      if(content&&m.draft===content&&ticket(account,orderKey(m.version))?.state!=='withdrawn')
        return {club:desk(account)};
      const saved=run('UPDATE film_club_members SET version=?,draft=?,updated_at=? WHERE account=? AND version=?',
        randomUUID(),content,time,account,b.version);
      if(saved.changes!==1)fail('STALE','私稿已有更新，请重读。');
      return {club:desk(account)};
    }
    if(!m.draft||m.draft!==content)fail('STALE','请先保存眼前的稿件，再确认送审。');
    assertCanSpeak(account,context.ip);
    // Use the existing studio's local per-author limits, separate from any selection.
    const today=Math.floor((time+zone)/day)*day-zone;
    if(one('SELECT COUNT(*) n FROM film_club_reviews WHERE account=? AND created_at>=?',account,today).n>=8)
      fail('DAILY','今天已送审 8 篇影评，明天再来吧。');
    if(one("SELECT COUNT(*) n FROM film_club_reviews WHERE account=? AND state<>'withdrawn'",account).n>=12)
      fail('FULL','已保留 12 篇影评，请先整理自己的稿件。');
    const canonical=s=>s.normalize('NFKC').replace(/\s+/gu,'');
    const own=db.prepare("SELECT content FROM film_club_reviews WHERE account=? AND state<>'withdrawn'").all(account);
    if(own.some(r=>canonical(JSON.parse(r.content).text)===canonical(JSON.parse(content).text)))
      fail('DUPLICATE','这篇影评已投稿，换标题或角度不会重复投递。');
    run("INSERT INTO film_club_reviews(id,account,request_id,station,created_at,content,state) VALUES(?,?,?,?,?,?,'pending')",
      randomUUID(),account,b.requestId,p.server,time,content);
    return {receipt:source(ticket(account,b.requestId)),content:JSON.parse(content),replayed:false};
  }
  return (p,b,context,time)=>({account:p.account,server:p.server,scene:p.scene,channel:'story',topic,...act(p,b,context,time)});
}
