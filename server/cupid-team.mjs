import {randomUUID} from 'node:crypto';
import {ApiError} from './auth.mjs';

// 7k7k 540876, lines 120/123. The 70,000 flights and the cap are
// documented. Cross-station totals, one own flight, starter tiers,
// wording, one-to-one calls and their lifetime are local replay rules.
const duration=86400000,hat='10272';
const gifts=[
 {action:'teamBud',need:2,seeds:[{id:'22000001',quantity:2}]},
 {action:'teamBloom',need:6,seeds:[{id:'22000002',quantity:1},{id:'22000003',quantity:1}]},
 {action:'teamWing',need:70000}
];
const calls={teamCall:'waiting',teamAccept:'accepted',teamDecline:'declined',teamRecall:'withdrawn'};
const fail=(code,message)=>{throw new ApiError(409,'CUPID_'+code,message);};
const isCall=action=>typeof action==='string'&&Object.hasOwn(calls,action);
export function createCupidTeam({db,grantSeeds,persist,ticket}){
 db.exec(`CREATE TABLE IF NOT EXISTS cupid_team_log(
   account TEXT NOT NULL REFERENCES users(account) ON DELETE CASCADE,action TEXT NOT NULL,
   request_id TEXT NOT NULL, detail TEXT NOT NULL CHECK(json_valid(detail)),
   PRIMARY KEY(account,request_id)
  ) STRICT;
  CREATE UNIQUE INDEX IF NOT EXISTS cupid_team_gifts ON cupid_team_log(account,action)
   WHERE action IN ('teamBud','teamBloom','teamWing');
  CREATE TABLE IF NOT EXISTS cupid_calls(
   account_low TEXT NOT NULL REFERENCES users(account) ON DELETE CASCADE,
   account_high TEXT NOT NULL REFERENCES users(account) ON DELETE CASCADE,
   friendship_at INTEGER NOT NULL, acceptance INTEGER NOT NULL, id TEXT NOT NULL UNIQUE,
   sender TEXT NOT NULL, started INTEGER NOT NULL,
   state TEXT NOT NULL CHECK(state IN ('waiting','accepted','declined','withdrawn')),
   CHECK(account_low<account_high),CHECK(sender IN (account_low,account_high)),
   PRIMARY KEY(account_low,account_high)
  ) STRICT;`);
 const total=db.prepare('SELECT coalesce(sum(flights),0) AS total,count(*) AS people FROM cupid_lights WHERE flights>0');
 const prior=db.prepare('SELECT detail FROM cupid_team_log WHERE account=? AND request_id=?');
 const gift=db.prepare('SELECT detail FROM cupid_team_log WHERE account=? AND action=? LIMIT 1');
 const save=db.prepare('INSERT INTO cupid_team_log VALUES(?,?,?,?)');
 const summon=db.prepare(`INSERT INTO cupid_calls VALUES(?,?,?,?,?,?,?,'waiting')
   ON CONFLICT(account_low,account_high) DO UPDATE SET friendship_at=excluded.friendship_at,
   acceptance=excluded.acceptance,id=excluded.id,sender=excluded.sender,started=excluded.started,state='waiting'`);
 const finish=db.prepare("UPDATE cupid_calls SET state=? WHERE id=? AND state='waiting'");
 // The friend store installs its tables after Cupid. Read it only on entry.
 // The latest accepted request distinguishes a remove/re-add at the same ms.
 let pairs;
 function contacts(account){
  pairs??=db.prepare(`WITH peers(lo,hi,since,peer) AS (
    SELECT account_low,account_high,created_at,account_high FROM friendships WHERE account_low=?
    UNION ALL SELECT account_low,account_high,created_at,account_low FROM friendships WHERE account_high=?
   )
   SELECT f.lo,f.hi,f.since,f.peer,json_extract(u.profile,'$.name') AS name,
    coalesce((SELECT max(r.id) FROM friend_requests r WHERE r.account_low=f.lo AND r.account_high=f.hi AND r.state='accepted'),0) AS link,
    c.friendship_at,c.acceptance,c.id,c.sender,c.started,c.state
   FROM peers f JOIN users u ON u.account=f.peer
   LEFT JOIN cupid_calls c ON c.account_low=f.lo AND c.account_high=f.hi
   WHERE NOT EXISTS(SELECT 1 FROM social_blocks b WHERE
    (b.actor=f.lo AND b.target=f.hi) OR (b.actor=f.hi AND b.target=f.lo))
   ORDER BY f.since,f.peer`);
  return pairs.all(account,account);
 }
 function view(account,stamp,time){
  const board=total.get();
  const earned=gifts.map(g=>JSON.parse(gift.get(account,g.action)?.detail||'null'));
  const links=[];
  const friends=contacts(account).map(row=>{
   const fresh=row.id&&row.since===row.friendship_at&&row.link===row.acceptance&&row.started+duration>time;
   const call=fresh?{id:row.id,sent:row.sender===account,at:row.started,until:row.started+duration,state:row.state}:null;
   links.push([row.peer,row.since,row.link,call?.id,call?.state]);
   return {account:row.peer,name:row.name,call};
  });
  // Another player's flight must not invalidate a valid call or confirmation.
  const key=ticket(['cupid-team',stamp,earned.map(r=>r?.id),links]);
  return {...board,earned,friends,ticket:key};
 }
 function call(c,body,receipt){
  const {account,lights,team}=c,{action,target}=body,at=receipt.at;
  const peer=team.friends.find(f=>f.account===target);
  if(!peer)fail('FRIEND','请与现在的好友一起放飞。');
  const row=peer.call,reply=calls[action];
  if(action==='teamCall'){
   if(!lights.active)fail('ROUTE','开启放飞后才能发布召集令。');
   if(row)fail('WAIT','你们已有召集记录，两人之间每 24 小时限一次。');
   const pair=contacts(account).find(v=>v.peer===target);
   if(!pair)fail('FRIEND','好友资料已变化，请重新查看。');
   summon.run(pair.lo,pair.hi,pair.since,pair.link,receipt.id,account,at);
  }else{
   if(row?.state!=='waiting'||row.sent!==(action==='teamRecall'))fail('CALL','这份召集令无法执行该操作。');
   if(!finish.run(reply,row.id).changes)fail('CALL','这份召集令已处理。');
  }
  Object.assign(receipt,{target,callId:row?.id??receipt.id,state:reply});
 }
 function award(p,c,action,receipt){
  const index=gifts.findIndex(g=>g.action===action),g=gifts[index];
  if(c.team.earned[index])fail('TAKEN','这份团队礼已经领取。');
  if(!c.lights.flights)fail('MINE','请先亲自放飞一次。');
  if(c.team.total<g.need)fail('TOTAL','团队放飞次数还没有达到这一档。');
  Object.assign(receipt,{total:c.team.total,mine:c.lights.flights,need:g.need});
  if(g.seeds){
   grantSeeds(p.account,g.seeds,receipt.at);receipt.seeds=structuredClone(g.seeds);
  }else{
   if(c.claim||c.held||c.listed||c.teamWings)fail('OWNED','爱之翼已经领过、持有或寄售中。');
   if(p.inventory.caps.length>=10000)fail('LIMIT','请给爱之翼留一个盒帽位置。');
   p.inventory.caps.push([hat,'爱之翼',0,'Infinity','cupid-v1']);persist(p);
   Object.assign(receipt,{itemId:hat,name:'爱之翼'});
  }
 }
 function action(p,c,body,at){
  if(c.scene!=='4'||!c.team)fail('EAST','到巴拉布城东找猪比特。');
  if(body.ticket!==c.team.ticket)fail('CHANGED','房间、好友或进度有变化，请重读。');
  const receipt={action:body.action,id:randomUUID(),requestId:body.requestId,ticket:body.ticket,at};
  if(isCall(body.action))call(c,body,receipt);else award(p,c,body.action,receipt);
  save.run(p.account,body.action,body.requestId,JSON.stringify(receipt));
  return receipt;
 }
 return {handles:a=>isCall(a)||gifts.some(g=>g.action===a),isCall,
  previous:(a,key)=>prior.get(a,key),hasWings:a=>!!gift.get(a,'teamWing'),view,action};
}
