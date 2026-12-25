import {createHash,randomUUID} from 'node:crypto';
import {ApiError} from './auth.mjs';
import {createRingPodium,isBelt} from './ring-podium.mjs';
import {playSparring} from './kunta-sparring.mjs';

// 密道 1016。每九级一段沿用 MyJobData 的顺序；当前等级上限不变。
// 周五晚的具体时刻、每日次数、守擂快照和票数为本地重建规则。
const dayMs=86400000,weekMs=7*dayMs,friday=dayMs+12*3600000;
const circuits=['mystery','battle','all'];
const periodAt=time=>Math.floor((time-friday)/weekMs)*weekMs+friday;
const specials=['attacks','defenses'];
const stage=['神秘隐卫','战斗隐卫','大师隐卫','精灵隐卫'];
const labels=['神秘擂台','战斗擂台','群侠擂台'];
const costs={matches:8,letters:5};
const seal=(...parts)=>createHash('sha256').update(JSON.stringify(parts)).digest('hex').slice(0,32);
const fail=(code,message,status=409)=>{throw new ApiError(status,'RING_'+code,message);};
const changed=()=>fail('STALE','擂台或资料有变化，请重新看榜再选择。');
const visible=`NOT EXISTS(SELECT 1 FROM social_blocks b WHERE b.actor=? AND b.target=u.account)
  AND NOT EXISTS(SELECT 1 FROM social_blocks b WHERE b.target=? AND b.actor=u.account)`;
// 空擂只用教学木人，初始隐卫最少两点伤害，最多承受四次反击。
const puppet={name:'守擂木人',level:1,stamina:10,strength:3,agility:4,art:'assets/ring-dummy.svg'};
const card=(p,k)=>({name:p.name,level:k.level,stamina:k.stamina,strength:k.strength,agility:k.agility,
  avatar:k.avatar,loadout:k.loadout,...(k.capMask&&{capMask:k.capMask})});
function command(body){
  const {action,key,ticket,requestId}=body||{};
  if(!body||Array.isArray(body)||Object.keys(body).length!==4||
    !['fight','support','invite','belt'].includes(action)||typeof key!=='string'||
    (action==='invite'?!/^[a-f0-9]{32}$/.test(key):action==='belt'?!isBelt(key):!circuits.includes(key))||
    typeof ticket!=='string'||!/^[a-f0-9]{32}$/.test(ticket)||
    typeof requestId!=='string'||!/^[-_a-zA-Z0-9]{12,80}$/.test(requestId))
    fail('FIELDS','请从擂台现场选择操作。',400);
  return {action,key,ticket,requestId};
}

export function createRingStore({db,transaction,now,requireProfile,getLiveActor,isDeploymentDraining,
  project,isBusy,blocked,deliverRingLetter,recordRingTitle,persist,reserved}){
  const podium=createRingPodium({db,blocked,reserved,persist,fail});
  db.exec(`CREATE TABLE IF NOT EXISTS ring_holders(
    server INTEGER NOT NULL,season INTEGER NOT NULL,arena TEXT NOT NULL,
    owner TEXT NOT NULL REFERENCES users(account) ON DELETE CASCADE,
    streak INTEGER NOT NULL CHECK(streak>0),card TEXT NOT NULL CHECK(json_valid(card)),
    token TEXT NOT NULL,PRIMARY KEY(server,season,arena)
  ) STRICT;
  CREATE TABLE IF NOT EXISTS ring_scores(
    server INTEGER NOT NULL,season INTEGER NOT NULL,arena TEXT NOT NULL,
    account TEXT NOT NULL REFERENCES users(account) ON DELETE CASCADE,
    attacks INTEGER NOT NULL,defenses INTEGER NOT NULL,best INTEGER NOT NULL,reached INTEGER NOT NULL,
    PRIMARY KEY(server,season,arena,account)
  ) STRICT;
  CREATE INDEX IF NOT EXISTS ring_best ON ring_scores(server,season,arena,best DESC,reached,account);
  CREATE TABLE IF NOT EXISTS ring_support(
    server INTEGER NOT NULL,season INTEGER NOT NULL,arena TEXT NOT NULL,
    fan TEXT NOT NULL REFERENCES users(account) ON DELETE CASCADE,
    athlete TEXT NOT NULL REFERENCES users(account) ON DELETE CASCADE,CHECK(fan<>athlete),
    PRIMARY KEY(server,season,arena,fan)
  ) STRICT;
  CREATE INDEX IF NOT EXISTS ring_votes ON ring_support(server,season,arena,athlete);
  CREATE INDEX IF NOT EXISTS ring_fan ON ring_support(fan,season);
  CREATE TABLE IF NOT EXISTS ring_bonus(
    account TEXT NOT NULL REFERENCES users(account) ON DELETE CASCADE,
    season INTEGER NOT NULL,PRIMARY KEY(account,season)
  ) STRICT;
  CREATE TABLE IF NOT EXISTS ring_actions(
    account TEXT PRIMARY KEY REFERENCES users(account) ON DELETE CASCADE,
    serial INTEGER NOT NULL,day INTEGER NOT NULL,plays INTEGER NOT NULL,
    last TEXT NOT NULL CHECK(json_valid(last))
  ) STRICT;`);
  // 只记每服每周的五项最高纪录。按期号区分进行中和已结束的榜单，不靠定时任务，
  // 读荣誉墙不触发结算、发奖或付费。助威和屏蔽不改变获奖人。
  db.exec(`CREATE TABLE IF NOT EXISTS ring_honors(
    server INTEGER NOT NULL,season INTEGER NOT NULL,kind TEXT NOT NULL,
    account TEXT NOT NULL REFERENCES users(account) ON DELETE CASCADE,
    amount INTEGER NOT NULL CHECK(amount>0),reached INTEGER NOT NULL,
    PRIMARY KEY(server,season,kind)
  ) STRICT;
  CREATE INDEX IF NOT EXISTS ring_earned ON ring_honors(account,season,kind);
  CREATE INDEX IF NOT EXISTS ring_by_owner ON ring_scores(server,season,account);`);
  const award=db.prepare(`INSERT INTO ring_honors VALUES(?,?,?,?,?,?)
    ON CONFLICT(server,season,kind) DO UPDATE SET
      amount=excluded.amount,account=excluded.account,reached=excluded.reached
    WHERE excluded.amount>amount OR
      (excluded.amount=amount AND (excluded.reached,excluded.account)<(reached,account))`);
  const earned=db.prepare('SELECT DISTINCT kind FROM ring_honors WHERE account=? AND season<?');
  const winners=db.prepare(`SELECT h.kind,h.account,h.amount,json_extract(u.profile,'$.name') AS name
    FROM ring_honors h JOIN users u USING(account) WHERE h.server=? AND h.season=?`);
  const totals=db.prepare(`SELECT SUM(attacks) AS attacks,SUM(defenses) AS defenses
    FROM ring_scores WHERE server=? AND season=? AND account=?`);
  // 兼容已玩过第一版擂台的存档。旧累计数没有最后一场的时间，同分取较早的档内纪录。
  if(db.prepare('SELECT 1 FROM ring_scores LIMIT 1').get()&&!db.prepare('SELECT 1 FROM ring_honors LIMIT 1').get()){
    transaction(()=>{
      for(const row of db.prepare('SELECT * FROM ring_scores WHERE best>0').iterate()){
        award.run(row.server,row.season,row.arena,row.account,row.best,row.reached);
      }
      const groups=db.prepare(`SELECT server,season,account,sum(attacks) AS attacks,sum(defenses) AS defenses,
        max(reached) AS reached FROM ring_scores GROUP BY server,season,account`);
      for(const row of groups.iterate())for(const kind of specials)if(row[kind]>0)
        award.run(row.server,row.season,kind,row.account,row[kind],row.reached);
    });
  }
  function ringAwards(account,time){
    return new Set(earned.all(account,periodAt(time)).map(r=>'ring-'+r.kind));
  }
  const state=db.prepare('SELECT * FROM ring_actions WHERE account=?');
  const hold=db.prepare('SELECT * FROM ring_holders WHERE server=? AND season=?');
  const replace=db.prepare(`INSERT INTO ring_holders VALUES(?,?,?,?,?,?,?)
    ON CONFLICT(server,season,arena) DO UPDATE SET owner=excluded.owner,streak=excluded.streak,
      card=excluded.card,token=excluded.token`);
  const score=db.prepare(`INSERT INTO ring_scores VALUES(?,?,?,?,?,?,?,?)
    ON CONFLICT(server,season,arena,account) DO UPDATE SET attacks=attacks+excluded.attacks,
      defenses=defenses+excluded.defenses,reached=CASE WHEN best<excluded.best THEN excluded.reached ELSE reached END,
      best=max(best,excluded.best)`);
  const leaders=db.prepare(`SELECT s.arena,s.best,s.attacks,s.defenses,s.account=? AS mine,
    json_extract(u.profile,'$.name') AS name,
    (SELECT count(*) FROM ring_support v WHERE v.server=s.server AND v.season=s.season AND v.arena=s.arena AND v.athlete=s.account) AS votes
    FROM ring_scores s JOIN users u USING(account) WHERE s.server=? AND s.season=? AND s.arena=?
      AND s.best>0 AND ${visible} ORDER BY s.best DESC,s.reached,s.account LIMIT 10`);
  const personal=db.prepare(`SELECT s.arena,s.best,s.attacks,s.defenses,
    (SELECT count(*) FROM ring_support v WHERE v.server=s.server AND v.season=s.season AND v.arena=s.arena AND v.athlete=s.account) AS votes
    FROM ring_scores s WHERE s.server=? AND s.season=? AND s.account=?`);
  const votes=db.prepare('SELECT arena,athlete FROM ring_support WHERE server=? AND season=? AND fan=?');
  const cheer=db.prepare('INSERT INTO ring_support VALUES(?,?,?,?,?)');
  // 上周给本服该擂周冠军投过票，即获本周一次额外挑战。三擂、所有服共享，
  // 不需要重复领票；用完每天的机会才可确认消耗。不显示被支持者和所在服。
  const entitled=db.prepare(`SELECT 1 FROM ring_support v JOIN ring_honors h
    ON h.server=v.server AND h.season=v.season AND h.kind=v.arena AND h.account=v.athlete
    WHERE v.fan=? AND v.season=? AND v.arena IN ('mystery','battle','all') LIMIT 1`);
  const spent=db.prepare('SELECT 1 FROM ring_bonus WHERE account=? AND season=?');
  const redeem=db.prepare('INSERT INTO ring_bonus VALUES(?,?) ON CONFLICT DO NOTHING');
  const sent=db.prepare(`SELECT recipient FROM postal_letters WHERE sender=? AND created_at>=? AND request_id GLOB 'leitai:*'`);
  const friends=db.prepare(`WITH peers(other,since) AS (
      SELECT account_high,created_at FROM friendships WHERE account_low=? UNION ALL
      SELECT account_low,created_at FROM friendships WHERE account_high=?
    ) SELECT u.account,json_extract(u.profile,'$.name') AS name,peers.since FROM peers
      JOIN users u ON u.account=peers.other WHERE ${visible} ORDER BY name,u.account LIMIT 500`);
  const save=db.prepare(`INSERT INTO ring_actions VALUES(?,?,?,?,?)
    ON CONFLICT(account) DO UPDATE SET serial=excluded.serial,day=excluded.day,plays=excluded.plays,last=excluded.last`);

  function current(who,ctx){
    const profile=requireProfile(who),live=ctx?.sessionId&&getLiveActor(who,{sessionId:ctx.sessionId});
    if(!live||live.scene!=='leitai'||profile.scene!==live.scene||profile.server!==live.server||
      live.owner||live.teamId||profile.visitOwner||profile.visitTeamId)
      fail('ROOM','从中央车站经密道进入擂台，等场景连接好再试。');
    return profile;
  }
  function read(p,ctx,time){
    const {account,server,scene}=p,period=periodAt(time);
    const today=Math.floor((time+8*3600000)/dayMs)*dayMs-8*3600000;
    const record=state.get(account),serial=record?.serial||0,used=record?.day===today?record.plays:0;
    const k=project(account),me=k?card(p,k):null,tier=k?Math.floor((k.level-1)/9):-1;
    const holders=hold.all(server,period),mine=votes.all(server,period,account),stats=personal.all(server,period,account);
    const bonus=spent.get(account,period)?'used':entitled.get(account,period-weekMs)?'ready':'';
    const results=winners.all(server,period-weekMs);
    // 每个分擂独立确认。只绑定本人资料与选中的擂台，不因另一座擂台易主打断挑战。
    const issue=(...target)=>seal('ring-action',account,server,ctx.sessionId,serial,today,period,me,bonus,...target);
    function previous(kind){
      const row=results.find(r=>r.kind===kind);
      if(!row||blocked(account,row.account))return null;
      return {name:row.name,mine:row.account===account,best:row.amount};
    }
    const rings=circuits.map((id,i)=>{
      const row=holders.find(h=>h.arena===id),own=row?.owner===account;
      const unavailable=!!row&&!own&&blocked(account,row.owner);
      const last=previous(id);
      const ranked=leaders.all(account,server,period,id,account,account).map(r=>({...r,mine:!!r.mine}));
      return {id,label:labels[i],eligible:!!me&&(i===2||tier===i),own,unavailable,
        ticket:issue(id,row?.token,unavailable),foe:unavailable?null:row?JSON.parse(row.card):puppet,empty:!row,
        streak:unavailable?0:row?.streak||0,supported:mine.some(r=>r.arena===id),ranked,last,
        mine:stats.find(s=>s.arena===id)??null};
    });
    const mailed=sent.all(account,today);
    const peers=friends.all(account,account,account,account).map(r=>({
      ...r,key:seal('leitai-friend',account,r.account,r.since),sent:mailed.some(x=>x.recipient===r.account)
    }));
    // 旧版客户端仍可使用全场票，但不能代替新版确认消耗一周一次的助威加场。
    const ticket=seal('leitai',account,server,ctx.sessionId,serial,today,period,me,
      rings.map(r=>[holders.find(x=>x.arena===r.id)?.token,r.unavailable]));
    const ring={account,server,scene,ticket,inviteTicket:issue('invite'),bonus,seasonEnd:period+weekMs,serverTime:time,me,title:stage[tier]||'观众',
      remaining:Math.max(0,costs.matches-used),letters:Math.max(0,costs.letters-mailed.length),
      friends:peers.map(({name,key,sent})=>({name,key,sent})),rings,
      daily:podium.read(p,today,issue),lastAttacker:previous('attacks'),lastDefender:previous('defenses')};
    return {ring,serial,used,today,period,peers,holders,last:record&&JSON.parse(record.last)};
  }
  function getRing(who,ctx){
    const profile=current(who,ctx);
    return {profile,ring:read(profile,ctx,now()).ring};
  }

  function ringAction(who,body,ctx){
    const cmd=command(body),{action,key,ticket,requestId}=cmd;
    return transaction(()=>{
      const profile=current(who,ctx),time=now(),{server}=profile;
      const {ring,serial,period,today,used,holders,last,peers}=read(profile,ctx,time);
      const binding=seal(ctx.sessionId,server);
      if(last?.receipt.requestId===requestId){
        if(last.binding!==binding||last.receipt.ticket!==ticket||last.receipt.action!==action||last.receipt.key!==key||
          last.peer&&blocked(who,last.peer)||
          action==='belt'&&last.receipt.hat?.day!==ring.daily.previous.day)changed();
        return {profile,ring,receipt:last.receipt,replayed:true};
      }
      const selected=action==='belt'?ring.daily.award?.ticket:
        action==='invite'?ring.inviteTicket:ring.rings.find(r=>r.id===key).ticket;
      const extra=action==='fight'&&!ring.remaining&&ring.bonus==='ready';
      if(ticket!==selected&&(action==='belt'||ticket!==ring.ticket||extra))changed();
      if(isDeploymentDraining?.())fail('PAUSE','正在更新，请稍后再试。',503);
      const receipt={...cmd,changed:false};
      let delivery,peer;
      if(action==='belt'){
        receipt.hat=podium.claim(profile,ring.daily,key,time);
        receipt.changed=true;
      }else if(action==='invite'){
        const contact=peers.find(r=>r.key===key);
        if(!contact||contact.sent||!ring.letters)fail('MAIL','今天不能再寄给这位好友了，请刷新名单。');
        peer=contact.account;
        delivery=deliverRingLetter(profile,requireProfile(peer),time);
        receipt.name=contact.name;
      }else{
        const match=ring.rings.find(r=>r.id===key),defender=holders.find(h=>h.arena===key);
        peer=defender?.owner;
        if(match.unavailable||match.own)fail('RIVAL','暂时不能挑战或支持这位擂主。');
        if(action==='support'){
          if(!peer||match.supported)fail('VOTE','每周每座擂台只能为一位擂主助威。');
          cheer.run(server,period,key,who,peer);
        }else{
          if(!match.eligible)fail('LEVEL','请先登记为隐卫，并选择符合段位的擂台。');
          if(!ring.remaining&&!extra)fail('LIMIT','今天的挑战次数已经用完，明天再来吧。');
          if(isBusy(who))fail('BUSY','请先结束正在进行的战斗或修炼。');
          if(extra&&redeem.run(who,period).changes!==1)changed();
          // 与道场切磋共用服务端招式；守擂人只使用当初夺位时留下的公开快照。
          const result=playSparring(ring.me,match.foe),victory=result.outcome==='won';
          const streak=victory?1:match.streak+1,winner=victory?who:peer;
          const id=randomUUID();
          if(winner)replace.run(server,period,key,winner,streak,JSON.stringify(victory?ring.me:match.foe),id);
          score.run(server,period,key,who,1,0,victory?1:0,time);
          if(peer)score.run(server,period,key,peer,0,1,victory?0:streak,time);
          podium.record(server,today,winner,time);
          if(winner)award.run(server,period,key,winner,streak,time);
          award.run(server,period,'attacks',who,totals.get(server,period,who).attacks,time);
          if(peer)award.run(server,period,'defenses',peer,totals.get(server,period,peer).defenses,time);
          if(victory)recordRingTitle(who,time);
          receipt.fight={id,extra,me:ring.me,enemy:match.foe,...result,streak:winner?streak:0};
        }
      }
      save.run(who,serial+1,today,used+Number(action==='fight'&&!extra),JSON.stringify({binding,peer,receipt}));
      return {profile,ring:read(profile,ctx,time).ring,receipt,replayed:false,...(delivery?{delivery}:{})};
    });
  }
  return {getRing,ringAction,ringAwards};
}
