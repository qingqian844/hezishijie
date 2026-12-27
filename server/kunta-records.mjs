import {kuntaGrowth} from './kunta-combat.mjs';
import {ApiError} from './auth.mjs';

// Project existing results, including earlier saves. A solo match has just
// the initiator's settlement. A completed equipment duel has two receipts:
// join the pair once, never count invitations, aborted fights or recruits.
const bouts=`
 bouts AS (
   SELECT 'dojo' AS kind, json_extract(payload,'$.id') AS source, created_at AS at,
     account AS sender, json_extract(payload,'$.opponent') AS receiver,
     CASE json_extract(payload,'$.outcome') WHEN 'won' THEN account
       ELSE json_extract(payload,'$.opponent') END AS winner, payload AS detail
   FROM kunta_events
   WHERE source_kind='sparring' AND json_extract(payload,'$.mode')='challenge'
     AND json_extract(payload,'$.prize')='awarded'
     AND json_extract(payload,'$.outcome') IN ('won','lost')
     AND json_extract(payload,'$.opponent')=json_extract(payload,'$.target')
   UNION ALL
   SELECT 'duel', d.id, a.completed_at, d.challenger, d.recipient,
     CASE WHEN a.outcome='won' THEN a.account WHEN b.outcome='won' THEN b.account END, d.data
   FROM yinwei_duels d
   JOIN yinwei_duel_completions a ON a.duel_id=d.id AND a.account=d.challenger AND a.opponent=d.recipient
   JOIN yinwei_duel_completions b ON b.duel_id=d.id AND b.account=d.recipient AND b.opponent=d.challenger
   WHERE d.status='completed' AND json_extract(d.data,'$.rulesVersion')=2
     AND json_extract(d.data,'$.combatMode')='kunta'
     AND (a.outcome||':'||b.outcome) IN ('won:lost','lost:won','draw:draw')
 )`;
const invalid=()=>{throw new ApiError(400,'KUNTA_RECORD_FIELDS','战绩页参数无效');};
const historySize=5,rankSize=8,cap=1000;
const pagesFor=(total,size)=>Math.max(1,Math.ceil(total/size));
const positive=n=>Number.isSafeInteger(n)&&n>0?n:0;

function history({all,one},viewer,direction,asked){
 const scope=`WITH ${bouts}, mine(viewer,dir) AS (VALUES(?,?)),
   visible AS (
     SELECT bouts.*,viewer,CASE WHEN sender=viewer THEN receiver ELSE sender END AS peer
     FROM bouts,mine
     WHERE (sender=viewer AND dir!='received') OR (receiver=viewer AND dir!='sent')
   )
 `;
 const from=` FROM visible v JOIN kunta_state k ON k.account=v.peer
   JOIN users u ON u.account=v.peer
   LEFT JOIN kunta_events p ON v.kind='dojo' AND v.sender=v.viewer AND
     p.account=v.viewer AND p.source_kind='sparCollect' AND p.source_id=v.source AND p.effect_version=1
   WHERE v.peer<>v.viewer AND NOT EXISTS(
     SELECT 1 FROM social_blocks WHERE (actor=v.viewer AND target=v.peer) OR (target=v.viewer AND actor=v.peer)
   )`;
 const total=one(scope+'SELECT count(*) AS n'+from,viewer,direction).n;
 const pages=pagesFor(total,historySize),page=Math.min(asked,pages);
 // Extract only the requesting player's drops, never the peer's wallet,
 // progression, loadout, action payload, or private combat transcript.
 const list=all(scope+`SELECT v.kind,v.at,v.sender=v.viewer AS sent,v.peer,v.winner,
   json_extract(u.profile,'$.name') AS name,json_extract(k.data,'$.totalXp') AS xp,
   CASE WHEN v.sender=v.viewer AND v.kind='dojo' THEN json_extract(v.detail,'$.xpAdded') END AS experience,
   CASE WHEN v.sender=v.viewer AND v.kind='dojo'
     AND json_type(v.detail,'$.id')='text' AND v.source<>''
     AND json_extract(v.detail,'$.sports.source')=('spar:'||v.source)
     AND json_extract(v.detail,'$.sports.kind')='rush' AND json_extract(v.detail,'$.sports.itemId')='60015'
     AND json_type(v.detail,'$.xpAdded')='integer' AND json_type(v.detail,'$.sports.amount') IN ('integer','real')
    THEN json_extract(v.detail,'$.sports.amount')*10 END AS wingTenths,
   CASE WHEN v.sender=v.viewer AND v.kind='dojo' THEN
    json_extract(v.detail,'$.ordersAdded')+coalesce(json_extract(p.payload,'$.ordersAdded'),0) END AS orders,
   CASE WHEN v.sender=v.viewer AND v.kind='dojo' THEN
    json_extract(v.detail,'$.worldCoins')+coalesce(json_extract(p.payload,'$.worldCoins'),0) END AS coins,
   CASE WHEN v.kind='duel' THEN json_extract(v.detail,'$.sports."'||v.viewer||'".amount') END AS hearts,
   CASE WHEN v.kind='duel' THEN json_extract(v.detail,'$.mapDrops."'||v.viewer||'".amount') END AS pieces,
   EXISTS (SELECT 1 FROM kunta_fortune_envoy e WHERE e.account=v.viewer AND e.source=v.source AND
     e.kind=CASE WHEN v.kind='dojo' THEN 'spar' ELSE 'duel' END) AS doubled,
   (SELECT points FROM kunta_fortune_marks f WHERE f.account=v.viewer AND f.source=v.source AND
     f.kind=CASE WHEN v.kind='dojo' THEN 'spar' ELSE 'duel' END) AS luck
   ${from}
   ORDER BY v.at DESC,v.kind,v.source DESC LIMIT ? OFFSET ?`,
   viewer,direction,historySize,(page-1)*historySize);
 const rows=list.map(r=>({
  kind:r.kind,at:r.at,sent:!!r.sent,account:r.peer,name:r.name,level:kuntaGrowth(r.xp).level,
  outcome:r.winner===null?'draw':r.winner===viewer?'won':'lost',
  rewards:{xp:positive(r.experience),orders:positive(r.orders),coins:positive(r.coins),luck:positive(r.luck),
   capsules:positive(r.luck)?1+r.doubled:0,hearts:positive(r.hearts),pieces:positive(r.pieces),
   // Read the individual receipt. XP alone cannot tell us whether this fight scored.
   ...positive(r.wingTenths)&&r.wingTenths===r.experience&&{wingTenths:r.wingTenths}}
 }));
 return {direction,total,page,pages,rows};
}

function ranking({all,one},viewer,tab,asked){
 // The restored level curve is monotonic. XP orders players within one
 // level. Account number is a stable local tie-breaker for both rankings.
 const byWins=tab==='wins';
 const order=byWins?'score DESC,account':'xp DESC,account';
 const ranked=`WITH ${byWins?bouts+', wins AS (SELECT winner,count(*) AS n FROM bouts WHERE winner IS NOT NULL GROUP BY winner),':''}
   leaders AS (
    SELECT k.account,json_extract(k.data,'$.totalXp') AS xp,
      ${byWins?'coalesce(w.n,0)':'0'} AS score
    FROM kunta_state k ${byWins?'LEFT JOIN wins w ON w.winner=k.account':''}
    ORDER BY ${order} LIMIT ${cap}
   )`;
 // Keep the absolute positions, even across a block. Only the top 1000
 // appear in this projection. Beyond that no exact place is disclosed.
 const top=all(ranked+' SELECT * FROM leaders ORDER BY '+order);
 const total=top.length,pages=pagesFor(total,rankSize),page=Math.min(asked,pages);
 const own=top.findIndex(row=>row.account===viewer);
 const offset=(page-1)*rankSize;
 const rows=top.slice(offset,offset+rankSize).map(({account,xp,score},i)=>{
  const rank=offset+i+1;
  const peer=one(`SELECT json_extract(profile,'$.name') AS name FROM users WHERE account=? AND
    NOT EXISTS (SELECT 1 FROM social_blocks WHERE (actor=? AND target=?) OR (actor=? AND target=?))`,
    account,account,viewer,viewer,account);
  if(!peer)return {rank,hidden:true};
  return {rank,account,name:peer.name,level:kuntaGrowth(xp).level,...byWins&&{wins:score}};
 });
 return {page,pages,total,rank:own<0?null:own+1,rows};
}

export function readKuntaRecords(sql,profile,options={}){
 if(!options||typeof options!=='object'||Array.isArray(options)||Object.keys(options).some(k=>!['page','tab','direction'].includes(k)))invalid();
 const {tab='history',direction='all',page=1}=options;
 if(!['history','levels','wins'].includes(tab)||!Number.isSafeInteger(page)||page<1||page>999999||
    !['all','received','sent'].includes(direction)||(tab!=='history'&&Object.hasOwn(options,'direction')))invalid();
 const {account,server,scene}=profile;
 const view=tab==='history'?history(sql,account,direction,page):ranking(sql,account,tab,page);
 return {account,server,scene,tab,...view};
}
