import {ApiError,requireAccount} from './auth.mjs';
import {publicOutfit} from './transport-rules.mjs';

export const HOME_VISITOR_RULES=Object.freeze({visitorPageSize:5,activityPageSize:7,history:'authenticated-home-entry',messages:'owner-and-visitor'});
const fail=(code,message)=>{throw new ApiError(400,code,message);};
function pageNumber(value){
  if(value===undefined)return 1;
  if(typeof value==='string'&&/^[1-9]\d{0,6}$/.test(value))value=Number(value);
  if(!Number.isSafeInteger(value)||value<1||value>1000000)fail('INVALID_HOME_VISIT_PAGE','请选择有效的访客页码');
  return value;
}
const safeText=(value,max)=>typeof value==='string'&&value.length<=max&&!/[\x00-\x1f\x7f]/.test(value)?value:null;
// This reader only exposes the session actor's own house records. It creates
// no history, message, activity, reward or economy transaction of its own.
export function createHomeVisitorsStore({db,transaction,requireProfile,ownerPage,now=Date.now}){
  const where=`owner=? AND NOT EXISTS(SELECT 1 FROM social_blocks b
    WHERE (b.actor=? AND b.target=visitor) OR (b.actor=visitor AND b.target=?))`;
  // Only actual entrances count towards the five flowers. The seven-row
  // activity column also sees real watering receipts and level crossings
  // during an active friendship. Never republish a dream or a receipt UUID.
  const events=`WITH friends(peer,since) AS (
    SELECT account_high,created_at FROM friendships WHERE account_low=?
    UNION ALL SELECT account_low,created_at FROM friendships WHERE account_high=?
  ), events(id,visitor,visited_at,type,level) AS (
    SELECT id,visitor,visited_at,'visit',NULL FROM community_home_visits WHERE owner=?
    UNION ALL SELECT rowid,actor,created_at,'water',NULL FROM dream_receipts
      WHERE owner=? AND kind='water' AND actor<>owner
    UNION ALL SELECT h.id,h.account,h.created_at,'level',h.level
      FROM friends f JOIN home_level_events h ON h.account=f.peer AND h.created_at>=f.since
  )`;
  const visible=`FROM events e WHERE NOT EXISTS(SELECT 1 FROM social_blocks b
    WHERE (b.actor=? AND b.target=e.visitor) OR (b.actor=e.visitor AND b.target=?))`;
  function appearance(account){
    const p=requireProfile(account),outfit=publicOutfit(p);
    return {account:p.account,name:safeText(p.name,24)||'盒子',skin:safeText(p.skin,32),outfit:{...outfit,hat:safeText(outfit.hat,80)||'default'}};
  }
  function getHomeVisitors(account,options={}){
    if(!options||typeof options!=='object'||Array.isArray(options)||Object.keys(options).some(k=>!['page','activityPage','messagePage'].includes(k)))fail('UNKNOWN_FIELD','访客查询包含不允许的字段');
    const requestedPage=pageNumber(options.page),requestedActivityPage=pageNumber(options.activityPage),actor=requireAccount(account);
    return transaction(()=>{
      const p=requireProfile(actor),args=[actor,actor,actor];
      const visitorTotal=db.prepare(`SELECT count(DISTINCT visitor) AS n FROM community_home_visits WHERE ${where}`).get(...args).n;
      const feedArgs=[actor,actor,actor,actor,actor,actor];
      const activityTotal=db.prepare(`${events} SELECT count(*) AS n ${visible}`).get(...feedArgs).n;
      const visitorPages=Math.max(1,Math.ceil(visitorTotal/HOME_VISITOR_RULES.visitorPageSize)),activityPages=Math.max(1,Math.ceil(activityTotal/HOME_VISITOR_RULES.activityPageSize));
      const page=Math.min(requestedPage,visitorPages),activityPage=Math.min(requestedActivityPage,activityPages);
      const visitors=db.prepare(`SELECT visitor,max(visited_at) AS last_visited_at,count(*) AS visits
        FROM community_home_visits WHERE ${where} GROUP BY visitor ORDER BY last_visited_at DESC,visitor ASC LIMIT ? OFFSET ?`)
        .all(...args,HOME_VISITOR_RULES.visitorPageSize,(page-1)*HOME_VISITOR_RULES.visitorPageSize)
        .map(row=>({visitor:appearance(row.visitor),lastVisitedAt:row.last_visited_at,visits:row.visits}));
      const activity=db.prepare(`${events} SELECT e.*,
          EXISTS(SELECT 1 FROM friends WHERE peer=e.visitor) AS friend,
          CASE WHEN type='visit' THEN (SELECT coins FROM yard_visit_gifts WHERE visit=e.id) END AS shared
          ${visible} ORDER BY visited_at DESC,type ASC,id DESC LIMIT ? OFFSET ?`)
        .all(...feedArgs,HOME_VISITOR_RULES.activityPageSize,(activityPage-1)*HOME_VISITOR_RULES.activityPageSize)
        .map(row=>({id:row.id,type:row.type,visitor:appearance(row.visitor),visitedAt:row.visited_at,
          ...(row.friend?{canVisit:true}:{}),...(row.type==='level'?{level:row.level}:{}),
          ...(row.shared===1?{sharedCoins:1}:{})}));
      return {homeVisitors:{owner:{account:actor,name:p.name},
        visitors:{page,pageSize:HOME_VISITOR_RULES.visitorPageSize,total:visitorTotal,pages:visitorPages,items:visitors},
        activity:{page:activityPage,pageSize:HOME_VISITOR_RULES.activityPageSize,total:activityTotal,pages:activityPages,items:activity},
        // Clients before the guestbook explicitly reject non-empty messages.
        messages:ownerPage&&options.messagePage!==undefined?ownerPage(actor,options.messagePage):{total:0,items:[],writable:false}},serverTime:now()};
    });
  }
  return {getHomeVisitors};
}
