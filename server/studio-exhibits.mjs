import {ApiError} from './auth.mjs';

// 盒报 90、197 只确认「涂鸦通过并展出可得盒币」。金额、手动领取与去重为本机约定。
// 仅登记新增普通投稿，不从已有画墙、推荐或专题作品推断漏领。
const amount=10;
const fail=(code,text,status=409)=>{throw new ApiError(status,'STUDIO_EXHIBIT_'+code,text);};

export function createExhibitAwards({db,persist,isDeploymentDraining}){
  db.exec(`
    CREATE TABLE IF NOT EXISTS studio_exhibits(
      work_id TEXT PRIMARY KEY REFERENCES studio_works(id) ON DELETE CASCADE,
      account TEXT NOT NULL REFERENCES users(account) ON DELETE CASCADE,
      sha TEXT NOT NULL, amount INTEGER NOT NULL CHECK(amount>0),
      station INTEGER, coins_before INTEGER, claimed_at INTEGER,
      CHECK((station IS NULL)=(claimed_at IS NULL) AND (coins_before IS NULL)=(claimed_at IS NULL))
    ) STRICT;
    CREATE UNIQUE INDEX IF NOT EXISTS studio_exhibit_paid ON studio_exhibits(account,sha) WHERE claimed_at IS NOT NULL;
  `);
  const add=db.prepare('INSERT INTO studio_exhibits(work_id,account,sha,amount) VALUES(?,?,?,?)');
  const entry=db.prepare('SELECT * FROM studio_exhibits WHERE work_id=? AND account=? AND sha=?');
  const prior=db.prepare('SELECT work_id FROM studio_exhibits WHERE account=? AND sha=? AND claimed_at IS NOT NULL');
  const pay=db.prepare('UPDATE studio_exhibits SET station=?,coins_before=?,claimed_at=? WHERE work_id=? AND account=? AND claimed_at IS NULL');
  const register=(id,account,sha)=>add.run(id,account,sha,amount);
  const lookup=w=>w?.channel==='paint'&&!w.spring&&!w.hat_name&&w.entry_period==null&&w.thanks_period==null&&
    w.state==='approved'&&w.reviewed_at!=null&&w.content?entry.get(w.id,w.account,w.sha):null;
  function details(w,mine){
    if(!mine)return {};
    const e=lookup(w);
    if(!e)return {};
    const claimed=e.claimed_at!==null;
    const paidElsewhere=!claimed&&!!prior.get(e.account,e.sha);
    return {exhibit:{claimed,paidElsewhere,amount:e.amount}};
  }
  function settle(p,w,body,time){
    const check=body.action==='checkExhibit';
    if(!check&&(body.confirmed!==true||!Number.isSafeInteger(body.server)))
      fail('CONFIRM','请先确认这幅作品的展出奖励。',400);
    if(p.account!==body.owner||!w||p.account!==w.account)
      fail('OWNER','请从自己的普通涂鸦打开。');
    const e=lookup(w);
    if(!e)fail('WORK','只能领取本次更新后投稿且已通过审核的普通涂鸦奖励。');
    const replayed=e.claimed_at!==null;
    if(check&&!replayed)return {receipt:null,replayed:false};
    if(!check&&body.server!==p.server)fail('STATION','站台已改变，请重新查看作品。');
    if(!replayed){
      if(prior.get(p.account,w.sha))fail('DUPLICATE','这张画已领过展出奖励。');
      if(isDeploymentDraining())fail('PAUSE','画室暂时不能发奖，请稍后再试。',503);
      if(!Number.isSafeInteger(p.coins)||p.coins<0||p.coins>1_000_000_000-e.amount)
        fail('FULL','盒币已满，请留出位置再来。');
      if(pay.run(p.server,p.coins,time,w.id,p.account).changes!==1)
        fail('STALE','作品已更新，请重新查看。');
      p.coins+=e.amount;
      persist(p);
    }
    const {work_id:id,station,coins_before:before,claimed_at:claimedAt,amount}=entry.get(w.id,p.account,w.sha);
    return {receipt:{kind:'exhibit',id,owner:p.account,station,before,amount,after:before+amount,claimedAt},replayed};
  }
  return {register,details,settle};
}
