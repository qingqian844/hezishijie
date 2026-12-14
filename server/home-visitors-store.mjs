import {ApiError,requireAccount} from './auth.mjs';

export const HOME_VISITOR_RULES=Object.freeze({visitorPageSize:5,activityPageSize:7,history:'authenticated-home-entry',messages:'observed-empty-only'});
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
export function createHomeVisitorsStore({db,transaction,requireProfile,now=Date.now}){
  const where=`owner=? AND NOT EXISTS(SELECT 1 FROM social_blocks b
    WHERE (b.actor=? AND b.target=visitor) OR (b.actor=visitor AND b.target=?))`;
  function appearance(account){
    const p=requireProfile(account),hat=safeText(p.outfit?.hat||p.hat||'default',80);
    return {account:p.account,name:safeText(p.name,24)||'盒子',skin:safeText(p.skin,32),outfit:{hat:hat||'default'}};
  }
  function getHomeVisitors(account,options={}){
    if(!options||typeof options!=='object'||Array.isArray(options)||Object.keys(options).some(k=>!['page','activityPage'].includes(k)))fail('UNKNOWN_FIELD','访客查询包含不允许的字段');
    const requestedPage=pageNumber(options.page),requestedActivityPage=pageNumber(options.activityPage),actor=requireAccount(account);
    return transaction(()=>{
      const p=requireProfile(actor),args=[actor,actor,actor];
      const visitorTotal=db.prepare(`SELECT count(DISTINCT visitor) AS n FROM community_home_visits WHERE ${where}`).get(...args).n;
      const activityTotal=db.prepare(`SELECT count(*) AS n FROM community_home_visits WHERE ${where}`).get(...args).n;
      const visitorPages=Math.max(1,Math.ceil(visitorTotal/HOME_VISITOR_RULES.visitorPageSize)),activityPages=Math.max(1,Math.ceil(activityTotal/HOME_VISITOR_RULES.activityPageSize));
      const page=Math.min(requestedPage,visitorPages),activityPage=Math.min(requestedActivityPage,activityPages);
      const visitors=db.prepare(`SELECT visitor,max(visited_at) AS last_visited_at,count(*) AS visits
        FROM community_home_visits WHERE ${where} GROUP BY visitor ORDER BY last_visited_at DESC,visitor ASC LIMIT ? OFFSET ?`)
        .all(...args,HOME_VISITOR_RULES.visitorPageSize,(page-1)*HOME_VISITOR_RULES.visitorPageSize)
        .map(row=>({visitor:appearance(row.visitor),lastVisitedAt:row.last_visited_at,visits:row.visits}));
      const activity=db.prepare(`SELECT id,visitor,visited_at,
          (SELECT coins FROM yard_visit_gifts WHERE visit=id) AS shared FROM community_home_visits WHERE ${where}
        ORDER BY visited_at DESC,id DESC LIMIT ? OFFSET ?`).all(...args,HOME_VISITOR_RULES.activityPageSize,(activityPage-1)*HOME_VISITOR_RULES.activityPageSize)
        .map(row=>({id:row.id,type:'visit',visitor:appearance(row.visitor),visitedAt:row.visited_at,...(row.shared===1?{sharedCoins:1}:{})}));
      return {homeVisitors:{owner:{account:actor,name:p.name},
        visitors:{page,pageSize:HOME_VISITOR_RULES.visitorPageSize,total:visitorTotal,pages:visitorPages,items:visitors},
        activity:{page:activityPage,pageSize:HOME_VISITOR_RULES.activityPageSize,total:activityTotal,pages:activityPages,items:activity},
        messages:{total:0,items:[],writable:false}},serverTime:now()};
    });
  }
  return {getHomeVisitors};
}
