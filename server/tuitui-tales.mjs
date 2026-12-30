import {createHash,randomUUID} from 'node:crypto';
import {ApiError} from './auth.mjs';
import {addMagicStack,magicItem,magicCount} from './magic-catalog.mjs';
import {theme,week,period,story,prizes} from '../public/legacy/canvas/moodnote/tale-book.mjs';

// 2012 年 11 月 1 日至 7 日，入选五人各 40 个魔法权杖，其他参与者各 50 个聚光灯。
// 当前七日轮次、匿名按组合稀有度评选和撤回方式为本机约定。只存题库键，不读玩家文字。
const hash=v=>createHash('sha256').update(JSON.stringify(v)).digest('hex');
const id=x=>typeof x==='string'&&/^(?:[a-f0-9]{32}|[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12})$/i.test(x);
const tag=x=>typeof x==='string'&&/^[a-f0-9]{32}$/.test(x);
const fail=(code,message,status=409)=>{throw new ApiError(status,'TALE_'+code,message);};
function parse(b){
  const bad=()=>fail('FORM','请只选小盒子的虚构趣事，并重新核对本期。',400);
  if(!b||typeof b!=='object'||Array.isArray(b))bad();
  const exact=(...keys)=>{
    if(keys.length!==Object.keys(b).length||keys.some(k=>!Object.hasOwn(b,k)))bad();
  };
  const {action,requestId,owner,server,scene,period:start,parts}=b;
  if(action==='check'){
    exact('action','requestId');if(!id(requestId))bad();return;
  }
  if(!Number.isSafeInteger(start)||start<=0||start>8e15||period(start)!==start)bad();
  if(action==='read'){exact('action','period');return;}
  if(!['preview','enter','withdraw','claim'].includes(action)||typeof owner!=='string'||
     !/^[1-9][0-9]{6}$/.test(owner)||!Number.isSafeInteger(server)||server<1||server>120||
     typeof scene!=='string'||!scene||!tag(b.ticket))bad();
  const keys=['action','period','owner','scene','server','ticket'];
  if(action==='preview'||action==='enter'){
    keys.push('parts');
    if(!story(parts))bad();
  }
  if(action==='enter'){
    keys.push('stamp');if(!tag(b.stamp))bad();
  }
  if(action!=='preview'){
    keys.push('requestId','confirmed');
    if(!id(requestId)||b.confirmed!==true)bad();
  }
  exact(...keys);
}

export function createTales({db,transaction,requireProfile,persist,getLiveActor,now,isDeploymentDraining,moderation}){
  db.exec(`
    CREATE TABLE IF NOT EXISTS tuitui_tale_entries(
      account TEXT NOT NULL REFERENCES users(account) ON DELETE CASCADE,
      period INTEGER NOT NULL,token TEXT NOT NULL UNIQUE,
      site TEXT,trick TEXT,ending TEXT,chosen INTEGER NOT NULL DEFAULT 0 CHECK(chosen IN(0,1)),
      claim TEXT CHECK(claim IS NULL OR json_valid(claim)),
      CHECK((site IS NULL)=(trick IS NULL) AND (site IS NULL)=(ending IS NULL)),
      PRIMARY KEY(account,period)
    ) STRICT;
    CREATE INDEX IF NOT EXISTS tuitui_tale_calendar ON tuitui_tale_entries(period) WHERE site IS NOT NULL;
    CREATE TABLE IF NOT EXISTS tuitui_tale_rounds(
      period INTEGER PRIMARY KEY,total INTEGER NOT NULL,picks TEXT NOT NULL CHECK(json_valid(picks))
    ) STRICT;
    CREATE TABLE IF NOT EXISTS tuitui_tale_orders(
      account TEXT NOT NULL REFERENCES users(account) ON DELETE CASCADE,
      request_id TEXT NOT NULL,digest TEXT NOT NULL,receipt TEXT NOT NULL CHECK(json_valid(receipt)),
      PRIMARY KEY(account,request_id)
    ) STRICT;
  `);
  const sql=q=>db.prepare(q);
  const mine=sql('SELECT site,trick,ending,chosen,claim FROM tuitui_tale_entries WHERE account=? AND period=?');
  const history=sql(`SELECT period,claim IS NOT NULL AS claimed FROM tuitui_tale_entries
    WHERE account=? AND period<? AND site IS NOT NULL ORDER BY period DESC`);
  const total=sql('SELECT count(*) n FROM tuitui_tale_entries WHERE period=? AND site IS NOT NULL');
  const result=sql('SELECT total,picks FROM tuitui_tale_rounds WHERE period=?');
  const enter=sql(`INSERT INTO tuitui_tale_entries(account,period,token,site,trick,ending) VALUES(?,?,?,?,?,?)
    ON CONFLICT(account,period) DO UPDATE SET site=excluded.site,trick=excluded.trick,ending=excluded.ending
    WHERE site IS NULL AND claim IS NULL`);
  const withdraw=sql(`UPDATE tuitui_tale_entries SET site=NULL,trick=NULL,ending=NULL
    WHERE account=? AND period=? AND site IS NOT NULL AND claim IS NULL`);
  // 只取故事键和匿名签。同一账号当期重新参加时保留原签，无法靠撤回反复换签。
  const jury=sql(`SELECT site,trick,ending,token FROM tuitui_tale_entries
    WHERE period=? AND site IS NOT NULL
    ORDER BY count(*) OVER (PARTITION BY site,trick,ending),
      count(*) OVER (PARTITION BY trick,ending),count(*) OVER (PARTITION BY site,trick),token LIMIT 5`);
  const select=sql('UPDATE tuitui_tale_entries SET chosen=1 WHERE token=? AND period=?');
  const publish=sql('INSERT INTO tuitui_tale_rounds VALUES(?,?,?)');
  const grant=sql('UPDATE tuitui_tale_entries SET claim=? WHERE account=? AND period=? AND claim IS NULL AND site IS NOT NULL');
  const revision=sql('SELECT count(*) n FROM tuitui_tale_orders WHERE account=?');
  const prior=sql('SELECT digest,receipt FROM tuitui_tale_orders WHERE account=? AND request_id=?');
  const record=sql('INSERT INTO tuitui_tale_orders VALUES(?,?,?,?)');
  const saved=change=>{if(change.changes!==1)fail('CHANGED','记录有变化，请重读本期。');};
  const parts=row=>row?.site?[row.site,row.trick,row.ending]:null;
  function participant(account,ctx){
    const p=requireProfile(account),actor=ctx?.sessionId&&getLiveActor(account,{sessionId:ctx.sessionId});
    if(!actor||actor.scene!==p.scene||actor.server!==p.server||
       actor.account!==undefined&&actor.account!==account||actor.sessionId!==undefined&&actor.sessionId!==ctx.sessionId)
      fail('ROOM','请等自己的角色连接当前站台。');
    return p;
  }
  // 只在期末后，由一位参赛者首次翻阅时一次性定榜。参赛不足五人则全选。
  function settle(start){
    let frozen=result.get(start);
    if(!frozen){
      if(isDeploymentDraining?.())fail('PAUSE','正在更新，请稍后再揭晓。',503);
      const rows=jury.all(start);
      for(const row of rows)saved(select.run(row.token,start));
      const picks=JSON.stringify(rows.map(parts)),count=total.get(start).n;
      saved(publish.run(start,count,picks));
      frozen={total:count,picks};
    }
    return {total:frozen.total,picks:JSON.parse(frozen.picks)};
  }
  function page(p,ctx,time,start=period(time)){
    const {account,server,scene}=p,current=period(time),open=start===current;
    if(!open&&(start>=current||!mine.get(account,start)?.site))fail('PERIOD','请从个人往期中选一期。');
    const {total:count,picks}=open?{total:total.get(start).n,picks:[]}:settle(start);
    const row=mine.get(account,start),entry=parts(row);
    const award=open?null:row.chosen?'chosen':'joined',claim=row?.claim?JSON.parse(row.claim):null;
    const past=history.all(account,current).map(r=>({period:r.period,claimed:!!r.claimed}));
    const ticket=hash([theme,account,ctx.sessionId,server,scene,current,start,revision.get(account).n,award]).slice(0,32);
    return {theme,account,server,scene,now:time,current,period:start,end:start+week,open,ticket,
      entry,total:count,picks,award,claim,past};
  }
  const stamp=(ctx,v,b)=>hash([ctx.sessionId,v.ticket,b.parts]).slice(0,32);
  const getTales=(account,ctx)=>transaction(()=>({tales:page(participant(account,ctx),ctx,now())}));
  function taleAction(account,b,ctx){
    parse(b);
    return transaction(()=>{
      const p=participant(account,ctx),at=now(),{action,period:start}=b;
      if(action==='read')return {tales:page(p,ctx,at,start)};
      const key=b.requestId?.toLowerCase(),old=key&&prior.get(account,key);
      function reply(receipt,replayed){
        const chosen=receipt?.period;
        const periodToRead=chosen<period(at)&&mine.get(account,chosen)?.site?chosen:period(at);
        const result={tales:page(p,ctx,at,periodToRead),receipt,replayed};
        if(receipt?.action==='claim')result.profile=requireProfile(account);
        return result;
      }
      if(action==='check')return reply(old?JSON.parse(old.receipt):null,true);
      if(b.owner!==account||b.scene!==p.scene||b.server!==p.server)
        fail('ROOM','站台或角色有变，请重新打开话题。');
      const digest=hash([action,start,account,p.server,p.scene,b.ticket,b.parts,b.stamp]);
      if(old){
        if(old.digest!==digest)fail('CONFLICT','此回单属于另一次操作，请重新确认。');
        return reply(JSON.parse(old.receipt),true);
      }
      if(action!=='claim'&&(start!==period(at)||result.get(start)))fail('CLOSED','本期已经结束，请看往期评选。');
      const v=page(p,ctx,at,start);
      if(v.ticket!==b.ticket)fail('STALE','期次或参加记录有变，请重新查看。');
      if(action==='preview'||action==='enter'){
        if(v.entry)fail('ENTERED','本期已经参加，换故事前请先撤回。');
        const mark=stamp(ctx,v,b);
        if(action==='preview')return {tales:v,preview:{parts:b.parts,stamp:mark}};
        if(mark!==b.stamp)fail('PREVIEW','故事已变化，请先预览再确认。');
      }
      if(isDeploymentDraining?.())fail('PAUSE','正在更新，请稍后再试。',503);
      const receipt={account,scene:p.scene,server:p.server,at,requestId:key,action,period:start};
      if(action==='enter'){
        moderation.assertCanSpeak(account,ctx.ip);
        saved(enter.run(account,start,randomUUID(),...b.parts));
      }else if(action==='withdraw'){
        if(!v.entry)fail('EMPTY','尚未参加本期。');
        saved(withdraw.run(account,start));
      }else{
        if(v.open)fail('OPEN','本期结束后再来查看评选。');
        if(v.claim)fail('CLAIMED','本期奖励已领过。');
        const {item,sourceId,quantity}=prizes[v.award],magic=magicItem(item);
        if(magic?.sourceId!==sourceId)fail('ITEM','请稍后再查看奖励。');
        const bag=p.inventory.items,before=magicCount(bag,item);
        addMagicStack(bag,magic,quantity,()=>fail('BAG','请先给魔法道具留出空间，再领本期的奖励。'));
        const after=magicCount(bag,item);
        if(after!==before+quantity)fail('BAG','请先整理魔法道具。');
        Object.assign(receipt,{award:v.award,item,sourceId,quantity,before,after});
        saved(grant.run(JSON.stringify(receipt),account,start));
        persist(p);
      }
      saved(record.run(account,key,digest,JSON.stringify(receipt)));
      return reply(receipt,false);
    });
  }
  return {getTales,taleAction};
}
