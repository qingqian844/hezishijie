// 51921 写明日均五条、每周三千盒币归主号。本机按原开场日的星期四起算完整周。
// 只统计同一主题号按投稿日归属的公开稿。结算时冻结七天的数量，不复制原文。
import {ApiError} from './auth.mjs';
import {positive,channelId} from './tuitui-themes.mjs';
import {themeDay} from './theme-stream.mjs';

export const themeWeek=day=>Math.floor(day/7)*7;
export const weekTarget=35,weekCoins=3000;
const nat=n=>Number.isSafeInteger(n)&&n>=0;
const weekId=n=>nat(n)&&n%7===0;
const fail=(kind,message,status=409)=>{throw new ApiError(status,'THEMEPAY_'+kind,message);};
function parse(q){
  const bad=()=>fail('FORM','请重新打开主题周薪。',400);
  if(!q||typeof q!=='object'||Array.isArray(q))bad();
  const {owner,server,scene,action,week,channel,revision,requestId}=q;
  if(!positive(server)||typeof owner!=='string'||!owner||typeof scene!=='string'||!scene)bad();
  const fields=extra=>{
    const b={action,owner,scene,server,week,...extra},keys=Object.keys(b);
    if(keys.length!==Object.keys(q).length||!keys.every(k=>Object.hasOwn(q,k)))bad();
    return b;
  };
  if(action==='read'&&(week===null||weekId(week)))return fields({});
  if(action!=='claim'||!weekId(week)||!channelId(channel)||!nat(revision)||q.confirmed!==true||
    !channelId(requestId)&&!(typeof requestId==='string'&&/^[0-9a-f]{32}$/.test(requestId)))bad();
  return fields({channel,revision,requestId,confirmed:true});
}

export function createThemePay({db,transaction,requireProfile,getLiveActor,now,isDeploymentDraining,persist}){
  db.exec(`CREATE TABLE IF NOT EXISTS theme_payments(
    account TEXT NOT NULL REFERENCES users(account) ON DELETE CASCADE,
    week INTEGER NOT NULL CHECK(week>=0 AND week%7=0),
    request_id TEXT,receipt TEXT NOT NULL CHECK(json_valid(receipt)),
    PRIMARY KEY(account,week),UNIQUE(account,request_id)
  ) STRICT;`);
  const active=db.prepare(`SELECT c.id,c.title,c.number,c.opened,coalesce(n.revision,0) AS revision
    FROM theme_channels c LEFT JOIN theme_notebooks n ON n.channel=c.id WHERE c.owner=? AND c.state='open'`);
  const totals=db.prepare(`SELECT day,count(*) AS posts FROM theme_entries
    WHERE channel=? AND day BETWEEN ? AND ? AND state='published' GROUP BY day`);
  const receipts=db.prepare('SELECT min(week) AS oldest,max(week) AS latest FROM theme_payments WHERE account=? AND week<? AND request_id IS NOT NULL');
  const paid=db.prepare('SELECT request_id,receipt FROM theme_payments WHERE account=? AND week=?');
  const known=db.prepare('SELECT receipt FROM theme_payments WHERE account=? AND request_id=?');
  const insert=db.prepare(`INSERT INTO theme_payments VALUES(?,?,?,?) ON CONFLICT(account,week)
    DO UPDATE SET request_id=excluded.request_id,receipt=excluded.receipt WHERE theme_payments.request_id IS NULL`);
  const outstanding=db.prepare(`SELECT e.day-e.day%7 AS period FROM theme_entries e
    WHERE e.channel=? AND e.day<? AND e.state='published'
      AND NOT EXISTS(SELECT 1 FROM theme_payments p WHERE p.account=? AND p.week=e.day-e.day%7)
    GROUP BY period HAVING count(*)>=? ORDER BY period DESC LIMIT 1`);

  const reserve=db.prepare('INSERT INTO theme_payments VALUES(?,?,NULL,?) ON CONFLICT(account,week) DO NOTHING');
  const settled=db.prepare(`SELECT min(week) AS oldest,max(CASE WHEN week<? THEN week END) AS due
    FROM theme_payments WHERE account=? AND request_id IS NULL AND week<=?`);
  const qualifies=db.prepare(`SELECT day-day%7 AS period FROM theme_entries
    WHERE channel=? AND day<=? AND state='published' GROUP BY period HAVING count(*)>=?`);
  function breakdown(id,week,end){
    const counts=Array(7).fill(0);
    for(const x of totals.all(id,week,end))counts[x.day-week]=x.posts;
    return counts;
  }
  // 只在停办前保存已达标各周的数字。正文、笔名和盒粉信息仍按停办流程清除。
  function keepThemeWages(p,id,time){
    const m=active.get(p.account);
    if(!m||m.id!==id)return;
    const day=themeDay(time);
    for(const {period:week}of qualifies.all(id,day,weekTarget)){
      const counts=breakdown(id,week,Math.min(day,week+6));
      reserve.run(p.account,week,JSON.stringify({channel:id,number:m.number,version:m.revision,counts}));
    }
  }

  function summary(p,which,day){
    const {account,scene,server,coins}=p,current=themeWeek(day),week=which??current;
    const m=active.get(account);
    let channel=m?{id:m.id,title:m.title,number:m.number,revision:m.revision}:null;
    const history=receipts.get(account,current);
    const frozen=settled.get(current,account,current);
    const oldest=Math.min(history.oldest??current,frozen.oldest??current,m?themeWeek(themeDay(m.opened)):current,current);
    if(week<oldest||week>current)fail('WEEK','请重新选择结算周。');
    const recent=history.latest;
    const candidate=m?outstanding.get(m.id,current,account,weekTarget)?.period??null:null;
    const ready=candidate===null?frozen.due:Math.max(candidate,frozen.due??0);
    const r=paid.get(account,week);
    const record=r?JSON.parse(r.receipt):null;
    const receipt=r?.request_id?record:null;
    if(record)channel={id:record.channel,number:record.number,revision:record.version,title:m?.id===record.channel?m.title:null};
    const counts=record?.counts??(m?breakdown(m.id,week,Math.min(day,week+6)):Array(7).fill(0));
    const total=counts.reduce((a,b)=>a+b,0);
    const status=receipt?'claimed':week===current?'current':total>=weekTarget?'ready':'short';
    return {account,scene,server,day,week,current,oldest,ready,recent,channel,counts,total,coins,status,
      receipt,amount:weekCoins,goal:weekTarget};
  }

  function themePayAction(account,raw,ctx){
    const b=parse(raw);
    return transaction(()=>{
      const p=requireProfile(account),time=now(),day=themeDay(time);
      const live=ctx?.sessionId&&getLiveActor(account,{sessionId:ctx.sessionId});
      if(!live||live.scene!==p.scene||live.server!==p.server||b.owner!==account||b.scene!==p.scene||b.server!==p.server)
        fail('ROOM','请回当前角色所在的站台再试。');
      const pay=()=>summary(p,b.week,day);
      if(b.action==='read')return {pay:pay()};
      const key=b.requestId.replaceAll('-','');
      const cached=known.get(account,key);
      if(cached){
        const r=JSON.parse(cached.receipt);
        if(r.week!==b.week||r.channel!==b.channel||r.version!==b.revision||
          r.requestId!==b.requestId||r.scene!==b.scene||r.server!==b.server)
          fail('CONFLICT','本次操作与原周薪回单不符。');
        return {pay:pay(),replayed:true,profile:p};
      }
      if(isDeploymentDraining?.())fail('PAUSE','正在更新，请稍后再试。',503);
      const v=pay(),m=v.channel;
      if(v.receipt)fail('PAID','这周已经领过，请核对回单。');
      if(!m||m.id!==b.channel)fail('OWNER','请先核对本人的主题号。');
      if(m.revision!==b.revision)fail('STALE','稿件有变化，请先刷新周薪单。');
      if(v.status!=='ready')fail('DUE','请在整周结束且公开稿满三十五条后再领。');
      const before=p.coins;
      if(!nat(before)||before>1_000_000_000-weekCoins)fail('BALANCE','请先为三千盒币留出余额。');
      p.coins+=weekCoins;persist(p);
      const receipt={requestId:b.requestId,week:b.week,version:m.revision,at:time,server:p.server,scene:p.scene,
        channel:m.id,number:m.number,counts:v.counts,total:v.total,before,after:p.coins,revision:p.revision};
      if(insert.run(account,b.week,key,JSON.stringify(receipt)).changes!==1)fail('PAID','请核对原周薪单。');
      return {pay:pay(),profile:p,replayed:false};
    });
  }
  return {themePayAction,keepThemeWages};
}
