// 7k7k 530067、530463。三地打怪可得舞龙券，士气越高用券越少，
// 召来金、青、火龙之一并获得隐卫道具。八个场外目标、每胜一券、
// 七券减当天个人士气、等概率及固定小瓶药水，均是本机重温规则。
import {createHash,randomInt} from 'node:crypto';
import {ApiError} from './auth.mjs';
import {onlineGiftDay,ONLINE_GIFT_RULES} from './online-gift-catalog.mjs';
import {tonics} from './kunta-supplies.mjs';
import {expeditionTarget} from './expedition-catalog.mjs';
import {createDragonCard} from './dragon-card.mjs';

const targets=new Set([1072,1073,1512,1513,1106,1107,1176,1177]);
const dragons=['gold','green','fire'];
const prize=tonics.find(t=>t.itemId==='60040002');
const fail=(code,message,status=409)=>{throw new ApiError(status,'DRAGON_SUMMON_'+code,message);};
const changed=()=>fail('STALE','士气、舞龙券或背包已变化，请重新确认召唤。');
const seal=v=>createHash('sha256').update(JSON.stringify(v)).digest('hex');
const natural=n=>Number.isSafeInteger(n)&&n>=0;
const book=result=>{if(result.changes!==1)throw Error('Dragon ledger write was not recorded');};
const checkBalance=n=>{if(!natural(n))fail('BALANCE','舞龙券记录需要核对，请稍后重试。');return n;};

function fieldTarget(b){
  const t=b.target;
  if(!targets.has(t?.id)||t.depth!==0||b.gate!==0||t.raid||b.entry||b.campusRoll!==undefined)return false;
  const source=expeditionTarget(t.id,0);
  return source?.scene===b.scene&&t.scene===b.scene&&t.key===source.key;
}

// 仅保留一场进行中的活动资格。普通探险与校园体验券的在场条件各沿用原规则。
// 旧战斗没有本表开局记录，不能在读档、重播或补发首胜经验时追计舞龙券。
export function createDragonField({db,one,run}){
  db.exec(`CREATE TABLE IF NOT EXISTS dragon_field_starts(
    account TEXT PRIMARY KEY REFERENCES users(account) ON DELETE CASCADE,
    battle TEXT NOT NULL,area INTEGER NOT NULL,started_at INTEGER NOT NULL,
    server INTEGER NOT NULL,scene TEXT NOT NULL,
    session_hash TEXT NOT NULL REFERENCES sessions(token_hash) ON DELETE CASCADE
  ) STRICT;
  CREATE INDEX IF NOT EXISTS dragon_field_session ON dragon_field_starts(session_hash);`);
  const valid=(account,sid,time)=>typeof sid==='string'&&
    one('SELECT 1 FROM sessions WHERE token_hash=? AND account=? AND expires_at>?',sid,account,time);
  function begin(account,b,sid){
    if(!fieldTarget(b)||!valid(account,sid,b.startedAt))return;
    book(run(`INSERT OR REPLACE INTO dragon_field_starts(account,battle,area,started_at,server,scene,session_hash)
      VALUES(?,?,?,?,?,?,?)`,account,b.id,b.target.id,b.startedAt,b.server,b.scene,sid));
  }
  function verify(account,b,time,sid,close=false){
    if(!fieldTarget(b))return false;
    const start=one('SELECT * FROM dragon_field_starts WHERE account=? AND battle=?',account,b.id);
    if(!start)return false;
    const eligible=start.session_hash===sid&&start.server===b.server&&start.scene===b.scene&&
      start.area===b.target.id&&start.started_at===b.startedAt&&b.startedAt<=time&&time<b.expiresAt&&
      onlineGiftDay(b.startedAt)===onlineGiftDay(time)&&!!valid(account,sid,time);
    if(close||!eligible)book(run('DELETE FROM dragon_field_starts WHERE account=? AND battle=?',account,b.id));
    return eligible;
  }
  function finish(account,b,record,time,sid){
    if(!verify(account,b,time,sid,true)||b.status!=='won'||b.enemyHp!==0||!(b.playerHp>0&&b.attacks>0))return;
    const day=onlineGiftDay(time);
    const before=checkBalance(one('SELECT coalesce(sum(amount),0) n FROM dragon_ticket_ledger WHERE account=?',account).n);
    const after=checkBalance(before+1);
    book(run(`INSERT INTO dragon_ticket_ledger(account,source,ref,day,amount,created_at)
      VALUES(?,'field',?,?,1,?)`,account,record.id,day,time));
    record.dragonTickets={day,before,quantity:1,after};
  }
  return {begin,verify,finish};
}

function command(body){
  const {action,day,scene,server,version,ticket,requestId,confirmed,cost,tickets}=body??{};
  const cmd={action,day,scene,server,version,ticket,requestId,confirmed,cost,tickets};
  if(!body||typeof body!=='object'||Array.isArray(body)||Object.keys(body).length!==10||
    Object.keys(cmd).some(k=>!Object.hasOwn(body,k))||action!=='summon'||confirmed!==true||
    typeof day!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(day)||!['1','4'].includes(scene)||
    !natural(server)||!server||!natural(version)||!natural(cost)||!cost||cost>7||!natural(tickets)||
    typeof ticket!=='string'||!/^[a-f0-9]{64}$/.test(ticket)||typeof requestId!=='string'||
    !/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(requestId))
    fail('FIELDS','请确认本次需要的舞龙券和隐卫道具。',400);
  return cmd;
}

export function createDragonSummon({db,transaction,now,here,isDeploymentDraining,project,isBusy,persist,boxCrystals}){
  db.exec(`CREATE TABLE IF NOT EXISTS dragon_summons(
    account TEXT NOT NULL,source TEXT NOT NULL DEFAULT 'summon' CHECK(source='summon'),
    request_id TEXT NOT NULL,version INTEGER NOT NULL,digest TEXT NOT NULL,
    receipt TEXT NOT NULL CHECK(json_valid(receipt)),
    PRIMARY KEY(account,request_id),UNIQUE(account,version),
    FOREIGN KEY(account,source,request_id) REFERENCES dragon_ticket_ledger(account,source,ref) ON DELETE CASCADE
  ) STRICT;`);
  const team=db.prepare('SELECT team,morale FROM dragon_contest_entries WHERE account=? AND day=?');
  const wallet=db.prepare(`SELECT count(*) version,coalesce(sum(amount),0) tickets,
    coalesce(sum(amount) FILTER(WHERE day=? AND source='field'),0) fieldEarned,
    coalesce(sum(amount) FILTER(WHERE day=? AND source='contest'),0) contestEarned,
    coalesce(sum(-amount) FILTER(WHERE day=? AND source='summon'),0) spent
    FROM dragon_ticket_ledger WHERE account=?`);
  const history=db.prepare('SELECT receipt FROM dragon_summons WHERE account=? ORDER BY version DESC LIMIT 10');
  const old=db.prepare('SELECT digest,receipt FROM dragon_summons WHERE account=? AND request_id=?');
  const spend=db.prepare(`INSERT INTO dragon_ticket_ledger(account,source,ref,day,amount,created_at)
    VALUES(?,'summon',?,?,?,?)`);
  const record=db.prepare('INSERT INTO dragon_summons(account,request_id,version,digest,receipt) VALUES(?,?,?,?,?)');

  function read(p,ctx,time){
    const {account,server,scene}=p,day=onlineGiftDay(time);
    const member=team.get(account,day),morale=member?.morale??0,cost=7-morale;
    const enrolled=!!project(account),busy=!!isBusy(account);
    const bag=p.inventory.items,full=bag.length>=ONLINE_GIFT_RULES.maxItems;
    const stock=bag.filter(row=>row[1]===prize.itemId).length;
    const amounts=wallet.get(day,day,day,account);
    checkBalance(amounts.tickets);
    const ticket=seal(['dragon-summon',account,ctx.sessionId,server,scene,day,member?.team,
      morale,cost,amounts.version,amounts.tickets,enrolled,busy,stock,bag.length,prize.itemId]);
    return {account,server,scene,day,now:time,team:member?.team??null,enrolled,busy,morale,cost,...amounts,
      ticket,stock,full,history:history.all(account).map(row=>JSON.parse(row.receipt))};
  }

  function grant(p,stock){
    p.inventory.items.push([prize.name,prize.itemId,3]);
    persist(p);
    return {...prize,quantity:1,before:stock,after:stock+1};
  }
  const {cardRequest,...cards}=createDragonCard({db,transaction,now,here,isDeploymentDraining,
    wallet:boxCrystals,readSummon:read,ordinary:old,grant});

  function getDragonSummon(account,ctx){
    return transaction(()=>{
      const time=now(),p=here(account,ctx,time);
      return {dragonSummon:read(p,ctx,time)};
    });
  }
  function dragonSummonAction(account,body,ctx){
    const cmd=command(body),{action,server,scene,requestId,day,version,cost,tickets}=cmd;
    return transaction(()=>{
      const at=now(),p=here(account,ctx,at),saved=old.get(account,requestId),digest=seal(cmd);
      if(cardRequest(account,requestId))fail('CONFLICT','这是龙王卡回单，请到原处查看。');
      if(saved){
        if(saved.digest!==digest)fail('CONFLICT','这张回单已经使用，请重新查看召唤记录。');
        return {profile:p,dragonSummon:read(p,ctx,at),receipt:JSON.parse(saved.receipt),replayed:true};
      }
      if(isDeploymentDraining?.())fail('PAUSE','正在更新，请稍后再召唤。',503);
      const v=read(p,ctx,at);
      if(v.day!==day||v.server!==server||v.scene!==scene||version!==v.version||
         cost!==v.cost||tickets!==v.tickets||cmd.ticket!==v.ticket)changed();
      if(!v.enrolled)fail('ENROLL','请先到密道登记成为隐卫。');
      if(v.busy)fail('BUSY','请先完成手头的对战。');
      if(tickets<cost)fail('TICKETS','舞龙券不足，可在三地战胜场外怪物或晚间抢龙头龙尾。');
      if(v.full)fail('FULL','请先为小瓶药水留出一个道具空位。');
      const dragon=dragons[randomInt(dragons.length)];
      book(spend.run(account,requestId,day,-cost,at));
      const reward=grant(p,v.stock);
      const receipt={action,day,server,scene,version,requestId,at,morale:v.morale,dragon,cost,
        before:tickets,after:tickets-cost,reward};
      book(record.run(account,requestId,version,digest,JSON.stringify(receipt)));
      const profile=here(account,ctx,at),dragonSummon=read(profile,ctx,at);
      if(profile.revision!==p.revision||dragonSummon.stock!==reward.after||
        dragonSummon.tickets!==receipt.after||dragonSummon.version!==version+1)changed();
      return {profile,dragonSummon,receipt,replayed:false};
    });
  }
  return {getDragonSummon,dragonSummonAction,...cards};
}
